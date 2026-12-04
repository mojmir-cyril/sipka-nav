import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createRerouteController,
  ensureRouteEndsAtDestination
} from '../js/reroute.js';

test('createRerouteController requires sustained off-route (>= 4s) and resists brief GPS spikes', () => {
  const ctrl = createRerouteController({
    rerouteThresholdM: 42,
    rerouteConfirmMs: 4000,
    rerouteCooldownMs: 12000,
    rerouteMaxBackoffMs: 60000
  });

  // On-route stays false
  assert.equal(ctrl.evaluate({ offRouteDist: 10, directDistToDest: 400, arrivalRadiusM: 18, nowMs: 1000 }), false);

  // Brief off-route spike (< 4s), then returns on-route -> resets timer
  assert.equal(ctrl.evaluate({ offRouteDist: 55, directDistToDest: 400, arrivalRadiusM: 18, nowMs: 2000 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 55, directDistToDest: 400, arrivalRadiusM: 18, nowMs: 5500 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 20, directDistToDest: 400, arrivalRadiusM: 18, nowMs: 5800 }), false);

  // Sustained off-route starts fresh at 6000ms -> triggers at 10000ms
  assert.equal(ctrl.evaluate({ offRouteDist: 55, directDistToDest: 400, arrivalRadiusM: 18, nowMs: 6000 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 55, directDistToDest: 400, arrivalRadiusM: 18, nowMs: 9999 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 55, directDistToDest: 400, arrivalRadiusM: 18, nowMs: 10000 }), true);
});

test('createRerouteController scales threshold by GPS accuracy and skips near destination', () => {
  const ctrl = createRerouteController({
    rerouteThresholdM: 42,
    rerouteConfirmMs: 4000
  });

  // With accuracy 60m, effective threshold is max(42, 66) = 66m
  assert.equal(
    ctrl.evaluate({ offRouteDist: 60, directDistToDest: 500, arrivalRadiusM: 18, accuracyM: 60, nowMs: 1000 }),
    false
  );
  assert.equal(
    ctrl.evaluate({ offRouteDist: 60, directDistToDest: 500, arrivalRadiusM: 18, accuracyM: 60, nowMs: 6000 }),
    false
  );

  // 70m exceeds 66m -> triggers after 4s
  assert.equal(
    ctrl.evaluate({ offRouteDist: 70, directDistToDest: 500, arrivalRadiusM: 18, accuracyM: 60, nowMs: 7000 }),
    false
  );
  assert.equal(
    ctrl.evaluate({ offRouteDist: 70, directDistToDest: 500, arrivalRadiusM: 18, accuracyM: 60, nowMs: 11000 }),
    true
  );

  // Near destination guard: arrivalRadiusM=18 -> minDestDist=35m
  ctrl.reset();
  assert.equal(
    ctrl.evaluate({ offRouteDist: 80, directDistToDest: 30, arrivalRadiusM: 18, nowMs: 12000 }),
    false
  );
  assert.equal(
    ctrl.evaluate({ offRouteDist: 80, directDistToDest: 30, arrivalRadiusM: 18, nowMs: 17000 }),
    false
  );
});

test('createRerouteController enforces inFlight guard, cooldown, and exponential backoff', () => {
  const ctrl = createRerouteController({
    rerouteThresholdM: 42,
    rerouteConfirmMs: 4000,
    rerouteCooldownMs: 12000,
    rerouteMaxBackoffMs: 60000
  });

  // Initial trigger at t=5000
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 1000 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 5000 }), true);

  // While inFlight, evaluate must return false
  ctrl.markStarted(5000);
  assert.equal(ctrl.isInFlight(), true);
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 25000 }), false);

  // Success resets consecutiveFailures and offRouteSinceMs, enforces 12s cooldown
  ctrl.markSucceeded(6000);
  assert.equal(ctrl.isInFlight(), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 10000 }), false); // sets offRouteSince=10000
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 17999 }), false); // < 6000+12000
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 18000 }), true);

  // Failure backoff: 1st fail -> 24s, 2nd fail -> 48s, 3rd fail -> 60s cap
  ctrl.markStarted(18000);
  ctrl.markFailed(19000); // consecutiveFailures = 1 -> cooldown = 24000ms (until 43000)
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 42999 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 43000 }), true);

  ctrl.markStarted(43000);
  ctrl.markFailed(44000); // consecutiveFailures = 2 -> cooldown = 48000ms (until 92000)
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 91999 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 92000 }), true);

  ctrl.markStarted(92000);
  ctrl.markFailed(93000); // consecutiveFailures = 3 -> cooldown = min(60000, 96000) = 60000ms (until 153000)
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 152999 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 153000 }), true);

  // Returning on-route resets consecutiveFailures
  assert.equal(ctrl.evaluate({ offRouteDist: 10, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 154000 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 154500 }), false);
  assert.equal(ctrl.evaluate({ offRouteDist: 60, directDistToDest: 300, arrivalRadiusM: 18, nowMs: 158500 }), true);
});

test('ensureRouteEndsAtDestination appends destination if endpoint is >3m away and avoids duplicates', () => {
  const dest = { lat: 49.19488, lng: 16.63835 };

  // Snapped endpoint ~18m north of destination -> destination appended
  const snappedShort = [
    { lat: 49.19600, lng: 16.63835 },
    { lat: 49.19505, lng: 16.63835 }
  ];
  const fixed = ensureRouteEndsAtDestination(snappedShort, dest);
  assert.equal(fixed.length, 3);
  assert.deepEqual(fixed[2], dest);
  // Original array not mutated
  assert.equal(snappedShort.length, 2);

  // Already within 3m -> no duplicate appended
  const alreadyAtDoor = [
    { lat: 49.19600, lng: 16.63835 },
    { lat: 49.19489, lng: 16.63835 } // ~1.1 m away
  ];
  const unchanged = ensureRouteEndsAtDestination(alreadyAtDoor, dest);
  assert.equal(unchanged.length, 2);
});
