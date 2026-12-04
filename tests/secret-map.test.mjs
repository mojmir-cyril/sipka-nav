import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createMultiTapDetector,
  splitRouteAtProgress,
  projectPointsToSvgBox
} from '../js/secret-map.js';

test('createMultiTapDetector triggers only on 5 rapid taps and resets afterward', () => {
  let triggered = 0;
  const detector = createMultiTapDetector({
    requiredTaps: 5,
    maxIntervalMs: 650,
    maxTotalMs: 2200,
    onTrigger: () => {
      triggered++;
    }
  });

  assert.equal(detector.registerTap(1000), false);
  assert.equal(detector.registerTap(1200), false);
  assert.equal(detector.registerTap(1400), false);
  assert.equal(detector.registerTap(1600), false);
  assert.equal(triggered, 0);

  // 5th tap within interval and total window triggers
  assert.equal(detector.registerTap(1800), true);
  assert.equal(triggered, 1);

  // Immediately tapping a 6th time must not trigger again
  assert.equal(detector.registerTap(1950), false);
  assert.equal(triggered, 1);
});

test('createMultiTapDetector resets when gap exceeds maxIntervalMs or window exceeds maxTotalMs', () => {
  let triggered = 0;
  const detector = createMultiTapDetector({
    requiredTaps: 5,
    maxIntervalMs: 650,
    maxTotalMs: 2200,
    onTrigger: () => {
      triggered++;
    }
  });

  // 4 taps, then pause 700ms (> 650ms) -> count resets to 1
  detector.registerTap(1000);
  detector.registerTap(1200);
  detector.registerTap(1400);
  detector.registerTap(1600);
  assert.equal(detector.registerTap(2301), false);
  assert.equal(triggered, 0);

  // Prunes taps older than maxTotalMs (2200ms) even if each step <= 650ms
  detector.reset();
  detector.registerTap(1000);
  detector.registerTap(1600); // +600
  detector.registerTap(2200); // +600
  detector.registerTap(2800); // +600
  // At t=3400, tap at 1000 is 2400ms old (> 2200ms) so pruned -> only 4 valid taps remain
  assert.equal(detector.registerTap(3400), false);
  assert.equal(triggered, 0);
  // One more rapid tap completes 5 taps within [1600..3600] (span 2000ms <= 2200ms)
  assert.equal(detector.registerTap(3600), true);
  assert.equal(triggered, 1);
});

test('splitRouteAtProgress splits route at projectedPoint and handles edge cases', () => {
  const route = [
    { lat: 49.190, lng: 16.630 },
    { lat: 49.192, lng: 16.632 },
    { lat: 49.194, lng: 16.635 },
    { lat: 49.196, lng: 16.638 }
  ];

  // Null / missing navState keeps full route as remaining
  const unstarted = splitRouteAtProgress(route, null);
  assert.equal(unstarted.walked.length, 0);
  assert.equal(unstarted.remaining.length, 4);

  // Mid-segment split at segIdx=1
  const proj = { lat: 49.193, lng: 16.6335 };
  const mid = splitRouteAtProgress(route, { segIdx: 1, projectedPoint: proj });
  assert.deepEqual(mid.walked, [route[0], route[1], proj]);
  assert.deepEqual(mid.remaining, [proj, route[2], route[3]]);

  // Short / empty routes
  assert.deepEqual(splitRouteAtProgress([], { segIdx: 0, projectedPoint: proj }), {
    walked: [],
    remaining: []
  });
  assert.deepEqual(splitRouteAtProgress([route[0]], { segIdx: 0, projectedPoint: proj }), {
    walked: [],
    remaining: [route[0]]
  });

  // Out-of-bounds segIdx is clamped safely
  const clamped = splitRouteAtProgress(route, { segIdx: 99, projectedPoint: proj });
  assert.deepEqual(clamped.walked, [route[0], route[1], route[2], proj]);
  assert.deepEqual(clamped.remaining, [proj, route[3]]);
});

test('projectPointsToSvgBox handles single point, bounds padding, and north-up orientation', () => {
  assert.deepEqual(projectPointsToSvgBox([]), []);

  // Single point and coincident points center cleanly without NaN
  const single = projectPointsToSvgBox([{ lat: 49.19488, lng: 16.63835 }], 320, 420, 28);
  assert.deepEqual(single, [{ x: 160, y: 210 }]);

  const coincident = projectPointsToSvgBox(
    [
      { lat: 49.19488, lng: 16.63835 },
      { lat: 49.19488, lng: 16.63835 }
    ],
    320,
    420,
    28
  );
  assert.deepEqual(coincident, [
    { x: 160, y: 210 },
    { x: 160, y: 210 }
  ]);

  // SW to NE diagonal: North has smaller y, East has larger x
  const pts = [
    { lat: 49.190, lng: 16.630 }, // SW
    { lat: 49.200, lng: 16.640 }  // NE
  ];
  const projected = projectPointsToSvgBox(pts, 320, 420, 28);
  assert.equal(projected.length, 2);
  assert.ok(projected[1].x > projected[0].x, 'East should have larger x');
  assert.ok(projected[1].y < projected[0].y, 'North should have smaller y');

  for (const p of projected) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    assert.ok(p.x >= 28 - 1e-6 && p.x <= 320 - 28 + 1e-6);
    assert.ok(p.y >= 28 - 1e-6 && p.y <= 420 - 28 + 1e-6);
  }
});
