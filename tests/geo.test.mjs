import test from 'node:test';
import assert from 'node:assert/strict';

import {
  haversineDistance,
  initialBearing,
  normalizeAngle,
  shortestAngleDelta,
  formatDistance,
  simplifyRoute,
  encodePolyline,
  decodePolyline,
  serializeRouteHash,
  parseRouteHash,
  computeNavigationState
} from '../js/geo.js';
import { DESTINATION } from '../js/config.js';
import { generateQrMatrix } from '../js/qr.js';

// --- Geodetic & Navigation Tests ---

test('haversineDistance computes accurate distances in Brno', () => {
  assert.equal(haversineDistance(DESTINATION, DESTINATION), 0);
  const staraOsada = { lat: 49.2007, lng: 16.6366 };
  const d = haversineDistance(staraOsada, DESTINATION);
  assert.ok(d > 620 && d < 710, `Expected ~660m, got ${d}`);
});

test('initialBearing handles cardinal and Brno diagonal directions', () => {
  const origin = { lat: 49.19, lng: 16.63 };
  assert.ok(Math.abs(initialBearing(origin, { lat: 49.20, lng: 16.63 }) - 0) < 0.2);
  assert.ok(Math.abs(initialBearing(origin, { lat: 49.19, lng: 16.64 }) - 90) < 0.2);
  assert.ok(Math.abs(initialBearing(origin, { lat: 49.18, lng: 16.63 }) - 180) < 0.2);
  assert.ok(Math.abs(initialBearing(origin, { lat: 49.19, lng: 16.62 }) - 270) < 0.2);
});

test('shortestAngleDelta wraps cleanly across 359 <-> 1 degrees', () => {
  assert.equal(shortestAngleDelta(359, 1), 2);
  assert.equal(shortestAngleDelta(1, 359), -2);
  assert.equal(shortestAngleDelta(270, 90), 180);
  assert.equal(normalizeAngle(-45), 315);
  assert.equal(normalizeAngle(725), 5);
});

test('formatDistance produces Czech labels', () => {
  assert.equal(formatDistance(18.4), '18 m');
  assert.equal(formatDistance(940), '940 m');
  assert.equal(formatDistance(1250), '1,3 km');
});

test('URL-safe polyline encode/decode round-trips within 1.5 m and matches [A-Za-z0-9-_]+', () => {
  const pts = [
    { lat: 49.20071, lng: 16.63661 },
    { lat: 49.19842, lng: 16.63280 },
    { lat: 49.19752, lng: 16.63490 },
    { lat: 49.19488, lng: 16.63835 },
    { lat: -33.86882, lng: 151.20929 }
  ];
  const encoded = encodePolyline(pts);
  assert.match(encoded, /^[A-Za-z0-9\-_]+$/);

  const decoded = decodePolyline(encoded);
  assert.equal(decoded.length, pts.length);
  for (let i = 0; i < pts.length; i++) {
    const err = haversineDistance(pts[i], decoded[i]);
    assert.ok(err < 1.5, `Point ${i} round-trip error ${err}m too large`);
  }

  const hash = serializeRouteHash(pts, 24);
  const parsed = parseRouteHash(hash);
  assert.ok(parsed);
  assert.equal(parsed.arrivalRadiusM, 24);
  assert.equal(parsed.points.length, pts.length);
});

test('simplifyRoute keeps sharp corners and drops collinear noise', () => {
  const straightPlusTurn = [
    { lat: 49.1950, lng: 16.6300 },
    { lat: 49.1950, lng: 16.6310 },
    { lat: 49.195001, lng: 16.6320 }, // collinear noise (< 0.2 m)
    { lat: 49.1950, lng: 16.6330 }, // 90 deg corner
    { lat: 49.1960, lng: 16.6330 }
  ];
  const simplified = simplifyRoute(straightPlusTurn, 5);
  assert.equal(simplified.length, 3);
  assert.deepEqual(simplified[0], straightPlusTurn[0]);
  assert.deepEqual(simplified[1], straightPlusTurn[3]);
  assert.deepEqual(simplified[2], straightPlusTurn[4]);
});

test('computeNavigationState tracks straight segments, holds corners, recovers off-route, and guards early loop arrival', () => {
  // L-shaped route: South -> North (100m), then East (100m)
  const route = [
    { lat: 49.19400, lng: 16.63500 },
    { lat: 49.19490, lng: 16.63500 }, // ~100m north (sharp 90 deg right turn)
    { lat: 49.19490, lng: 16.63638 }  // ~100m east
  ];

  // 1. Mid-way along first leg (15m before corner): corner-aware lookahead holds northward bearing (~0 deg) instead of cutting northeast
  const beforeCorner = computeNavigationState({ lat: 49.19476, lng: 16.63500 }, route, 0);
  assert.ok(beforeCorner.targetBearing < 10 || beforeCorner.targetBearing > 350, `Expected north bearing, got ${beforeCorner.targetBearing}`);
  assert.equal(beforeCorner.arrived, false);
  assert.ok(beforeCorner.remainingMeters > 100 && beforeCorner.remainingMeters < 130);

  // 2. Right at the corner: arrow swings east (~90 deg)
  const atCorner = computeNavigationState({ lat: 49.19490, lng: 16.63502 }, route, 0);
  assert.ok(Math.abs(atCorner.targetBearing - 90) < 10, `Expected east bearing ~90, got ${atCorner.targetBearing}`);

  // 3. Off-route recovery: 60m west of first leg -> points east (~90 deg) back to route
  const offRoute = computeNavigationState({ lat: 49.19445, lng: 16.63415 }, route, 0);
  assert.ok(offRoute.offRouteDist > 50);
  assert.ok(offRoute.targetBearing > 60 && offRoute.targetBearing < 115, `Expected rejoin east, got ${offRoute.targetBearing}`);

  // 4. Loop route passing near end at the very start should NOT falsely trigger arrival
  const loopRoute = [
    { lat: 49.19488, lng: 16.63835 }, // start right next to dest
    { lat: 49.19650, lng: 16.63835 }, // walk 180m north
    { lat: 49.19650, lng: 16.63980 }, // walk east
    { lat: 49.19488, lng: 16.63835 }  // return to dest
  ];
  const atLoopStart = computeNavigationState({ lat: 49.19488, lng: 16.63835 }, loopRoute, 0);
  assert.equal(atLoopStart.arrived, false, 'Must not trigger arrival at start of loop');

  const atLoopEnd = computeNavigationState({ lat: 49.19492, lng: 16.63835 }, loopRoute, 2);
  assert.equal(atLoopEnd.arrived, true, 'Must trigger arrival at end of route');
});

// --- Mathematical ISO/IEC 18004 QR Code Proof ---

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

const TEST_EC_TABLE = {
  L: [
    null,
    [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0],
    [26, 1, 108, 0, 0], [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0],
    [30, 2, 116, 0, 0], [18, 2, 68, 2, 69], [20, 4, 81, 0, 0], [24, 2, 92, 2, 93],
    [26, 4, 107, 0, 0], [30, 3, 115, 1, 116], [22, 5, 87, 1, 88], [24, 5, 98, 1, 99],
    [28, 1, 107, 5, 108], [30, 5, 120, 1, 121], [28, 3, 113, 4, 114], [28, 3, 107, 5, 108]
  ],
  M: [
    null,
    [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0],
    [24, 2, 43, 0, 0], [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39],
    [22, 3, 36, 2, 37], [26, 4, 43, 1, 44], [30, 1, 50, 4, 51], [22, 6, 36, 2, 37],
    [22, 8, 37, 1, 38], [24, 4, 40, 5, 41], [24, 5, 41, 5, 42], [28, 7, 45, 3, 46],
    [28, 10, 46, 1, 47], [26, 9, 43, 4, 44], [26, 3, 44, 11, 45], [26, 3, 41, 13, 42]
  ]
};

const TEST_ALIGN = [
  null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38],
  [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62],
  [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
  [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]
];

function decodeAndVerifyQr(qr) {
  const { version, size, ecLevel, mask } = qr;
  assert.equal(size, 17 + 4 * version);

  // 1. Check finder patterns + separators
  const checkFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        const expected = inOuter && (dist === 3 || dist <= 1) ? 1 : 0;
        assert.equal(qr.get(r, c), expected, `Finder mismatch at (${r},${c})`);
      }
    }
  };
  checkFinder(0, 0);
  checkFinder(0, size - 7);
  checkFinder(size - 7, 0);

  // 2. Check timing patterns
  for (let i = 8; i < size - 8; i++) {
    assert.equal(qr.get(6, i), i % 2 === 0 ? 1 : 0, `Horizontal timing mismatch at ${i}`);
    assert.equal(qr.get(i, 6), i % 2 === 0 ? 1 : 0, `Vertical timing mismatch at ${i}`);
  }

  // 3. Check dark module
  assert.equal(qr.get(size - 8, 8), 1, 'Dark module must be 1');

  // 4. Check alignment patterns & mark function grid
  const isFunc = new Uint8Array(size * size);
  const markFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r >= 0 && c >= 0 && r < size && c < size) isFunc[r * size + c] = 1;
      }
    }
  };
  markFinder(0, 0);
  markFinder(0, size - 7);
  markFinder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) {
    isFunc[6 * size + i] = 1;
    isFunc[i * size + 6] = 1;
  }
  isFunc[(size - 8) * size + 8] = 1;
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunc[8 * size + i] = 1;
      isFunc[i * size + 8] = 1;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8 * size + (size - 1 - i)] = 1;
    if (i < 7) isFunc[(size - 1 - i) * size + 8] = 1;
  }
  if (version >= 7) {
    for (let r = 0; r < 6; r++) {
      for (let c = size - 11; c < size - 8; c++) {
        isFunc[r * size + c] = 1;
        isFunc[c * size + r] = 1;
      }
    }
  }
  const centers = TEST_ALIGN[version];
  for (const cr of centers) {
    for (const cc of centers) {
      if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 9) || (cr >= size - 9 && cc <= 8)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          assert.equal(qr.get(cr + dr, cc + dc), dist === 2 || dist === 0 ? 1 : 0);
          isFunc[(cr + dr) * size + (cc + dc)] = 1;
        }
      }
    }
  }

  // 5. Read & verify both format info copies
  const c1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  const c2 = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8],
    [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5],
    [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]
  ];
  let f1 = 0;
  let f2 = 0;
  for (let i = 0; i < 15; i++) {
    f1 = (f1 << 1) | qr.get(c1[i][0], c1[i][1]);
    f2 = (f2 << 1) | qr.get(c2[i][0], c2[i][1]);
  }
  assert.equal(f1, f2, 'Format info copies must match');
  const unmaskedFmt = f1 ^ 0x5412;
  // BCH(15,5) check: remainder mod 0x537 must be 0
  let checkRem = unmaskedFmt;
  for (let bit = 14; bit >= 10; bit--) {
    if ((checkRem >>> bit) & 1) checkRem ^= 0x537 << (bit - 10);
  }
  assert.equal(checkRem, 0, 'Format BCH syndrome must be 0');
  const readMask = (unmaskedFmt >>> 10) & 0b111;
  assert.equal(readMask, mask);

  // 6. Unmask and extract zig-zag bits
  const maskFn = (pat, r, c) => {
    switch (pat) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  const bits = [];
  let up = true;
  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step++) {
      const r = up ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = rightCol - dc;
        if (!isFunc[r * size + c]) {
          let bit = qr.get(r, c);
          if (maskFn(readMask, r, c)) bit ^= 1;
          bits.push(bit);
        }
      }
    }
    up = !up;
  }

  const [ecPerBlock, g1B, g1D, g2B, g2D] = TEST_EC_TABLE[ecLevel][version];
  const totalDataCW = g1B * g1D + g2B * g2D;
  const totalBlocks = g1B + g2B;
  const totalCW = totalDataCW + totalBlocks * ecPerBlock;
  assert.ok(bits.length >= totalCW * 8);

  const allCW = new Uint8Array(totalCW);
  for (let i = 0; i < totalCW; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k];
    allCW[i] = b;
  }

  // 7. De-interleave blocks & verify Reed-Solomon syndrome == 0 for every block
  const blockData = Array.from({ length: totalBlocks }, (_, idx) =>
    new Uint8Array(idx < g1B ? g1D : g2D)
  );
  const blockEc = Array.from({ length: totalBlocks }, () => new Uint8Array(ecPerBlock));

  let cwIdx = 0;
  const maxDataLen = Math.max(g1D, g2D);
  for (let col = 0; col < maxDataLen; col++) {
    for (let b = 0; b < totalBlocks; b++) {
      if (col < blockData[b].length) {
        blockData[b][col] = allCW[cwIdx++];
      }
    }
  }
  for (let col = 0; col < ecPerBlock; col++) {
    for (let b = 0; b < totalBlocks; b++) {
      blockEc[b][col] = allCW[cwIdx++];
    }
  }

  for (let b = 0; b < totalBlocks; b++) {
    const fullBlock = new Uint8Array(blockData[b].length + ecPerBlock);
    fullBlock.set(blockData[b], 0);
    fullBlock.set(blockEc[b], blockData[b].length);
    for (let rootExp = 0; rootExp < ecPerBlock; rootExp++) {
      let evalRes = 0;
      const root = GF_EXP[rootExp];
      for (let i = 0; i < fullBlock.length; i++) {
        evalRes = gfMul(evalRes, root) ^ fullBlock[i];
      }
      assert.equal(evalRes, 0, `RS syndrome != 0 in block ${b}, root ${rootExp}`);
    }
  }

  // 8. Reconstruct bitstream & decode Byte mode string
  const dataBits = [];
  for (const blk of blockData) {
    for (const byte of blk) {
      for (let k = 7; k >= 0; k--) dataBits.push((byte >>> k) & 1);
    }
  }
  const readInt = (offset, len) => {
    let val = 0;
    for (let i = 0; i < len; i++) val = (val << 1) | dataBits[offset + i];
    return val;
  };
  const mode = readInt(0, 4);
  assert.equal(mode, 0b0100, 'Expected Byte mode 0100');
  const countBits = version <= 9 ? 8 : 16;
  const byteCount = readInt(4, countBits);
  const outBytes = new Uint8Array(byteCount);
  let pos = 4 + countBits;
  for (let i = 0; i < byteCount; i++) {
    outBytes[i] = readInt(pos, 8);
    pos += 8;
  }
  return new TextDecoder().decode(outBytes);
}

test('QR encoder produces valid ISO/IEC 18004 matrices with zero RS syndrome and exact URL round-trip', () => {
  const sampleRoute = [
    { lat: 49.2007, lng: 16.6366 },
    { lat: 49.19842, lng: 16.63280 },
    { lat: 49.19752, lng: 16.63490 },
    { lat: 49.19660, lng: 16.63525 },
    { lat: 49.19618, lng: 16.63710 },
    { lat: 49.19540, lng: 16.63765 },
    { lat: 49.19488, lng: 16.63835 }
  ];
  const encodedHash = serializeRouteHash(sampleRoute, 18);

  const shortUrl = 'https://mojmir-cyril.github.io/sipka-nav/';
  const mediumUrl = `${shortUrl}${encodedHash}`; // ~90 chars
  // Long ~450-char route URL (triggers multi-block V>=7 version info + interleaving)
  const manyPts = Array.from({ length: 110 }, (_, i) => ({
    lat: 49.2000 - i * 0.00023 + Math.sin(i * 0.7) * 0.0012,
    lng: 16.6300 + i * 0.00031 + Math.cos(i * 0.5) * 0.0015
  }));
  const longUrl = `${shortUrl}${serializeRouteHash(manyPts, 20)}`;
  assert.ok(longUrl.length > 320, `Expected longUrl > 320 chars, got ${longUrl.length}`);

  for (const url of [shortUrl, mediumUrl, longUrl]) {
    for (const ecLevel of ['M', 'L']) {
      const qr = generateQrMatrix(url, ecLevel);
      const decoded = decodeAndVerifyQr(qr);
      assert.equal(decoded, url, `QR decode mismatch for ecLevel=${ecLevel}, len=${url.length}`);
    }
  }
});
