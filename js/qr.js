// Self-contained ISO/IEC 18004 QR Code encoder (Byte mode, EC L & M, Versions 1..20)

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
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const work = new Uint8Array(data.length + ecCount);
  work.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const factor = work[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        work[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return work.slice(data.length);
}

// [ecCodewordsPerBlock, g1Blocks, g1DataCW, g2Blocks, g2DataCW] for Versions 1..20
const EC_TABLE = {
  L: [
    null,
    [7, 1, 19, 0, 0],
    [10, 1, 34, 0, 0],
    [15, 1, 55, 0, 0],
    [20, 1, 80, 0, 0],
    [26, 1, 108, 0, 0],
    [18, 2, 68, 0, 0],
    [20, 2, 78, 0, 0],
    [24, 2, 97, 0, 0],
    [30, 2, 116, 0, 0],
    [18, 2, 68, 2, 69],
    [20, 4, 81, 0, 0],
    [24, 2, 92, 2, 93],
    [26, 4, 107, 0, 0],
    [30, 3, 115, 1, 116],
    [22, 5, 87, 1, 88],
    [24, 5, 98, 1, 99],
    [28, 1, 107, 5, 108],
    [30, 5, 120, 1, 121],
    [28, 3, 113, 4, 114],
    [28, 3, 107, 5, 108]
  ],
  M: [
    null,
    [10, 1, 16, 0, 0],
    [16, 1, 28, 0, 0],
    [26, 1, 44, 0, 0],
    [18, 2, 32, 0, 0],
    [24, 2, 43, 0, 0],
    [16, 4, 27, 0, 0],
    [18, 4, 31, 0, 0],
    [22, 2, 38, 2, 39],
    [22, 3, 36, 2, 37],
    [26, 4, 43, 1, 44],
    [30, 1, 50, 4, 51],
    [22, 6, 36, 2, 37],
    [22, 8, 37, 1, 38],
    [24, 4, 40, 5, 41],
    [24, 5, 41, 5, 42],
    [28, 7, 45, 3, 46],
    [28, 10, 46, 1, 47],
    [26, 9, 43, 4, 44],
    [26, 3, 44, 11, 45],
    [26, 3, 41, 13, 42]
  ]
};

const ALIGNMENT_POSITIONS = [
  null,
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
  [6, 26, 50, 74],
  [6, 30, 54, 78],
  [6, 30, 56, 82],
  [6, 30, 58, 86],
  [6, 34, 62, 90]
];

const EC_FORMAT_BITS = {
  M: 0b00,
  L: 0b01
};

function selectVersion(byteLength, ecLevel) {
  const table = EC_TABLE[ecLevel];
  if (!table) throw new Error(`Unsupported EC level: ${ecLevel}`);

  for (let v = 1; v <= 20; v++) {
    const [, g1B, g1D, g2B, g2D] = table[v];
    const totalDataCodewords = g1B * g1D + g2B * g2D;
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + byteLength * 8;
    if (neededBits <= totalDataCodewords * 8) {
      return v;
    }
  }
  throw new Error(`Input too long for QR versions 1..20 (${byteLength} bytes)`);
}

function buildDataCodewords(bytes, version, ecLevel) {
  const [, g1B, g1D, g2B, g2D] = EC_TABLE[ecLevel][version];
  const totalDataCW = g1B * g1D + g2B * g2D;
  const maxBits = totalDataCW * 8;
  const bits = [];

  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator (0100)
  pushBits(0b0100, 4);
  // Character count
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  // Payload bytes
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }
  // Terminator (up to 4 zero bits)
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }
  // Convert to bytes and pad with 0xEC, 0x11
  const codewords = new Uint8Array(totalDataCW);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i + j];
    }
    codewords[byteIdx++] = b;
  }
  const padBytes = [0xec, 0x11];
  let padTurn = 0;
  while (byteIdx < totalDataCW) {
    codewords[byteIdx++] = padBytes[padTurn & 1];
    padTurn++;
  }
  return codewords;
}

function interleaveBlocks(dataCodewords, version, ecLevel) {
  const [ecPerBlock, g1B, g1D, g2B, g2D] = EC_TABLE[ecLevel][version];
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;

  for (let i = 0; i < g1B; i++) {
    const block = dataCodewords.slice(offset, offset + g1D);
    offset += g1D;
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, ecPerBlock));
  }
  for (let i = 0; i < g2B; i++) {
    const block = dataCodewords.slice(offset, offset + g2D);
    offset += g2D;
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, ecPerBlock));
  }

  const maxDataLen = Math.max(g1D, g2D);
  const out = [];

  for (let col = 0; col < maxDataLen; col++) {
    for (let b = 0; b < dataBlocks.length; b++) {
      if (col < dataBlocks[b].length) {
        out.push(dataBlocks[b][col]);
      }
    }
  }
  for (let col = 0; col < ecPerBlock; col++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      out.push(ecBlocks[b][col]);
    }
  }

  return new Uint8Array(out);
}

function bitLength(n) {
  let len = 0;
  while (n > 0) {
    n >>>= 1;
    len++;
  }
  return len;
}

function computeFormatBits(ecLevel, maskPattern) {
  const data5 = (EC_FORMAT_BITS[ecLevel] << 3) | (maskPattern & 0b111);
  let rem = data5 << 10;
  while (bitLength(rem) >= 11) {
    rem ^= 0x537 << (bitLength(rem) - 11);
  }
  return ((data5 << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version) {
  let rem = version << 12;
  while (bitLength(rem) >= 13) {
    rem ^= 0x1f25 << (bitLength(rem) - 13);
  }
  return (version << 12) | rem;
}

function createFunctionGrid(version) {
  const size = 17 + version * 4;
  const modules = new Uint8Array(size * size);
  const isFunc = new Uint8Array(size * size);

  const setFunc = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    const idx = r * size + c;
    modules[idx] = dark ? 1 : 0;
    isFunc[idx] = 1;
  };

  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        const dark = inOuter && (dist === 3 || dist <= 1);
        setFunc(r, c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    setFunc(6, i, dark);
    setFunc(i, 6, dark);
  }

  // Alignment patterns
  const centers = ALIGNMENT_POSITIONS[version];
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      const cr = centers[i];
      const cc = centers[j];
      // Skip corners occupied by finder patterns
      if (
        (cr <= 8 && cc <= 8) ||
        (cr <= 8 && cc >= size - 9) ||
        (cr >= size - 9 && cc <= 8)
      ) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(cr + dr, cc + dc, dist === 2 || dist === 0);
        }
      }
    }
  }

  // Dark module
  setFunc(size - 8, 8, true);

  // Reserve format info slots
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    if (i < 7) {
      setFunc(size - 1 - i, 8, false);
    }
  }

  // Version information for V >= 7
  if (version >= 7) {
    const vBits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(b, a, dark);
      setFunc(a, b, dark);
    }
  }

  return { size, modules, isFunc };
}

function drawFormatBits(modules, size, ecLevel, maskPattern) {
  const format15 = computeFormatBits(ecLevel, maskPattern);
  const bit = (posFromMsb) => ((format15 >>> (14 - posFromMsb)) & 1);

  // Copy 1 around top-left finder
  const coords1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  // Copy 2 along bottom-left and top-right
  const coords2 = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8],
    [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5],
    [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]
  ];

  for (let i = 0; i < 15; i++) {
    const val = bit(i);
    const [r1, c1] = coords1[i];
    const [r2, c2] = coords2[i];
    modules[r1 * size + c1] = val;
    modules[r2 * size + c2] = val;
  }
}

function placeDataBits(modules, isFunc, size, allCodewords) {
  let bitIndex = 0;
  const totalBits = allCodewords.length * 8;
  let goingUp = true;

  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step++) {
      const r = goingUp ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = rightCol - dc;
        const idx = r * size + c;
        if (!isFunc[idx]) {
          let val = 0;
          if (bitIndex < totalBits) {
            const byte = allCodewords[bitIndex >>> 3];
            val = (byte >>> (7 - (bitIndex & 7))) & 1;
            bitIndex++;
          }
          modules[idx] = val;
        }
      }
    }
    goingUp = !goingUp;
  }
}

function maskBit(pattern, r, c) {
  switch (pattern) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function applyMask(baseModules, isFunc, size, pattern) {
  const out = new Uint8Array(baseModules);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const idx = r * size + c;
      if (!isFunc[idx] && maskBit(pattern, r, c)) {
        out[idx] ^= 1;
      }
    }
  }
  return out;
}

function evaluatePenalty(modules, size) {
  let penalty = 0;

  // N1: 5+ consecutive same-color modules in row/col
  for (let r = 0; r < size; r++) {
    let runColor = modules[r * size];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      const val = modules[r * size + c];
      if (val === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runColor = modules[c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      const val = modules[r * size + c];
      if (val === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // N2: 2x2 same-color blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r * size + c];
      if (
        v === modules[r * size + c + 1] &&
        v === modules[(r + 1) * size + c] &&
        v === modules[(r + 1) * size + c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // N3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side
  const matchesFinder = (arr, start) =>
    arr[start] === 1 &&
    arr[start + 1] === 0 &&
    arr[start + 2] === 1 &&
    arr[start + 3] === 1 &&
    arr[start + 4] === 1 &&
    arr[start + 5] === 0 &&
    arr[start + 6] === 1;

  for (let r = 0; r < size; r++) {
    const row = modules.subarray(r * size, (r + 1) * size);
    for (let c = 0; c <= size - 11; c++) {
      if (
        (row[c] === 0 && row[c + 1] === 0 && row[c + 2] === 0 && row[c + 3] === 0 && matchesFinder(row, c + 4)) ||
        (matchesFinder(row, c) && row[c + 7] === 0 && row[c + 8] === 0 && row[c + 9] === 0 && row[c + 10] === 0)
      ) {
        penalty += 40;
      }
    }
  }
  const colBuf = new Uint8Array(size);
  for (let c = 0; c < size; c++) {
    for (let r = 0; r < size; r++) colBuf[r] = modules[r * size + c];
    for (let r = 0; r <= size - 11; r++) {
      if (
        (colBuf[r] === 0 && colBuf[r + 1] === 0 && colBuf[r + 2] === 0 && colBuf[r + 3] === 0 && matchesFinder(colBuf, r + 4)) ||
        (matchesFinder(colBuf, r) && colBuf[r + 7] === 0 && colBuf[r + 8] === 0 && colBuf[r + 9] === 0 && colBuf[r + 10] === 0)
      ) {
        penalty += 40;
      }
    }
  }

  // N4: dark module balance around 50%
  let darkCount = 0;
  for (let i = 0; i < modules.length; i++) darkCount += modules[i];
  const pct = (darkCount * 100) / modules.length;
  const k = Math.floor(Math.abs(pct - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export function generateQrMatrix(text, ecLevel = 'M') {
  const bytes = new TextEncoder().encode(String(text));
  const version = selectVersion(bytes.length, ecLevel);
  const dataCW = buildDataCodewords(bytes, version, ecLevel);
  const allCW = interleaveBlocks(dataCW, version, ecLevel);

  const { size, modules: baseModules, isFunc } = createFunctionGrid(version);
  placeDataBits(baseModules, isFunc, size, allCW);

  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestModules = null;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(baseModules, isFunc, size, mask);
    drawFormatBits(candidate, size, ecLevel, mask);
    const penalty = evaluatePenalty(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  return {
    version,
    size,
    ecLevel,
    mask: bestMask,
    modules: bestModules,
    get(r, c) {
      return bestModules[r * size + c];
    }
  };
}

export function renderQrToCanvas(canvas, text, options = {}) {
  const {
    ecLevel = 'M',
    quietZone = 4,
    darkColor = '#14110F',
    lightColor = '#FFFFFF',
    pixelSize = 360
  } = options;

  const qr = generateQrMatrix(text, ecLevel);
  const totalModules = qr.size + quietZone * 2;
  const scale = Math.max(2, Math.floor(pixelSize / totalModules));
  const actualPx = totalModules * scale;

  canvas.width = actualPx;
  canvas.height = actualPx;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = lightColor;
  ctx.fillRect(0, 0, actualPx, actualPx);

  ctx.fillStyle = darkColor;
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.get(r, c)) {
        ctx.fillRect((c + quietZone) * scale, (r + quietZone) * scale, scale, scale);
      }
    }
  }

  return qr;
}

export function renderQrToSvg(text, options = {}) {
  const {
    ecLevel = 'M',
    quietZone = 4,
    darkColor = '#14110F',
    lightColor = '#FFFFFF',
    sizePx = 512
  } = options;

  const qr = generateQrMatrix(text, ecLevel);
  const total = qr.size + quietZone * 2;
  const parts = [];

  for (let r = 0; r < qr.size; r++) {
    let runStart = -1;
    for (let c = 0; c <= qr.size; c++) {
      const dark = c < qr.size ? qr.get(r, c) === 1 : false;
      if (dark && runStart === -1) {
        runStart = c;
      } else if (!dark && runStart !== -1) {
        parts.push(`M${runStart + quietZone},${r + quietZone}h${c - runStart}v1h-${c - runStart}z`);
        runStart = -1;
      }
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges">`,
    `<rect width="${total}" height="${total}" fill="${lightColor}"/>`,
    `<path d="${parts.join('')}" fill="${darkColor}"/>`,
    `</svg>`
  ].join('');
}
