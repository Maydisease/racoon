/**
 * Zero-dependency ISO/IEC 18004 QR Code (Byte mode, EC Level M, Versions 1..10) SVG generator.
 * Supports UTF-8 URLs up to 213 bytes and produces crisp vector SVG with standard 4-module quiet zone.
 */

// [totalCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCodewordsGroup1, numBlocksGroup2, dataCodewordsGroup2]
// Standard ISO/IEC 18004 EC Level M table for Versions 1..10
const VERSION_M_SPEC: ReadonlyArray<[number, number, number, number, number, number]> = [
  [0, 0, 0, 0, 0, 0], // placeholder for 1-based indexing
  [26, 10, 1, 16, 0, 0],   // V1  (21x21, cap 14 bytes)
  [44, 16, 1, 28, 0, 0],   // V2  (25x25, cap 26 bytes)
  [70, 26, 1, 44, 0, 0],   // V3  (29x29, cap 42 bytes)
  [100, 18, 2, 32, 0, 0],  // V4  (33x33, cap 62 bytes)
  [134, 24, 2, 43, 0, 0],  // V5  (37x37, cap 84 bytes)
  [172, 16, 4, 27, 0, 0],  // V6  (41x41, cap 106 bytes)
  [196, 18, 4, 31, 0, 0],  // V7  (45x45, cap 122 bytes)
  [242, 22, 2, 38, 2, 39], // V8  (49x49, cap 152 bytes)
  [292, 22, 3, 36, 2, 37], // V9  (53x53, cap 180 bytes)
  [346, 26, 4, 43, 1, 44], // V10 (57x57, cap 213 bytes)
];

const ALIGNMENT_POSITIONS: ReadonlyArray<ReadonlyArray<number>> = [
  [],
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
];

// Format info bits for EC Level M (00) + mask 0..7, pre-BCH + XOR 0x5412
const FORMAT_INFO_M: ReadonlyArray<number> = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0,
];

// Version info bits for Versions 7..10 (18-bit Golay code)
const VERSION_INFO: Record<number, number> = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
  10: 0x0a4d3,
};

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

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecLen - 1; j++) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[ecLen - 1] = gfMul(gen[ecLen], factor);
  }
  return rem;
}

function pickVersion(byteLen: number): number {
  for (let v = 1; v <= 10; v++) {
    const [, , b1, d1, b2, d2] = VERSION_M_SPEC[v];
    const totalDataBytes = b1 * d1 + b2 * d2;
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + byteLen * 8;
    if (neededBits <= totalDataBytes * 8) {
      return v;
    }
  }
  throw new Error('QR payload exceeds supported Version 10 capacity (213 bytes)');
}

function encodeCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const [totalCw, ecPerBlock, b1, d1, b2, d2] = VERSION_M_SPEC[version];
  const totalDataCw = b1 * d1 + b2 * d2;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode: Byte (0100)
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  // Terminator (up to 4 zero bits)
  const capBits = totalDataCw * 8;
  const term = Math.min(4, capBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw = new Uint8Array(totalDataCw);
  let pos = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k];
    dataCw[pos++] = b;
  }
  let padToggle = 0;
  while (pos < totalDataCw) {
    dataCw[pos++] = padToggle === 0 ? 0xec : 0x11;
    padToggle ^= 1;
  }

  // Split into blocks + compute RS error correction
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < b1; i++) {
    const blk = dataCw.subarray(offset, offset + d1);
    offset += d1;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }
  for (let i = 0; i < b2; i++) {
    const blk = dataCw.subarray(offset, offset + d2);
    offset += d2;
    dataBlocks.push(blk);
    ecBlocks.push(rsRemainder(blk, ecPerBlock));
  }

  // Interleave data codewords, then EC codewords
  const out = new Uint8Array(totalCw);
  let outPos = 0;
  const maxDataLen = Math.max(d1, d2);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out[outPos++] = blk[i];
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      out[outPos++] = ec[i];
    }
  }
  return out;
}

function buildMatrix(version: number, codewords: Uint8Array): { size: number; modules: Uint8Array } {
  const size = version * 4 + 17;
  const isFunc = new Uint8Array(size * size);
  const base = new Uint8Array(size * size);

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    const idx = r * size + c;
    isFunc[idx] = 1;
    base[idx] = dark ? 1 : 0;
  };

  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const aligns = ALIGNMENT_POSITIONS[version];
  for (let i = 0; i < aligns.length; i++) {
    for (let j = 0; j < aligns.length; j++) {
      const r0 = aligns[i];
      const c0 = aligns[j];
      const overlapsFinder =
        (i === 0 && j === 0) ||
        (i === 0 && j === aligns.length - 1) ||
        (i === aligns.length - 1 && j === 0);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(r0 + dr, c0 + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format info strips + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    setFunc(size - 1 - i, 8, false);
  }
  setFunc(size - 8, 8, true);

  // Version info blocks (V7+)
  const vBits = VERSION_INFO[version];
  if (vBits !== undefined) {
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Place data bits in upward/downward 2-column zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((size - 1 - right) >> 1) % 2 === 0;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        const idx = r * size + c;
        if (isFunc[idx]) continue;
        let dark = 0;
        if (bitIdx < totalBits) {
          dark = (codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
        }
        base[idx] = dark;
        bitIdx++;
      }
    }
  }

  // Evaluate all 8 masks and pick the lowest penalty
  const maskBit = (mask: number, r: number, c: number): boolean => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  let bestPenalty = Infinity;
  let bestModules = base;

  for (let mask = 0; mask < 8; mask++) {
    const m = new Uint8Array(base);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const idx = r * size + c;
        if (!isFunc[idx] && maskBit(mask, r, c)) {
          m[idx] ^= 1;
        }
      }
    }

    // Write format info for EC level M + this mask
    const fmt = FORMAT_INFO_M[mask];
    const fmtBit = (i: number) => (fmt >>> i) & 1;
    for (let i = 0; i <= 5; i++) m[i * size + 8] = fmtBit(i);
    m[7 * size + 8] = fmtBit(6);
    m[8 * size + 8] = fmtBit(7);
    m[8 * size + 7] = fmtBit(8);
    for (let i = 9; i < 15; i++) m[8 * size + (14 - i)] = fmtBit(i);
    for (let i = 0; i < 8; i++) m[8 * size + (size - 1 - i)] = fmtBit(i);
    for (let i = 8; i < 15; i++) m[(size - 15 + i) * size + 8] = fmtBit(i);

    const pen = computePenalty(m, size);
    if (pen < bestPenalty) {
      bestPenalty = pen;
      bestModules = m;
    }
  }

  return { size, modules: bestModules };
}

function computePenalty(m: Uint8Array, size: number): number {
  let pen = 0;
  // Rule 1: adjacent runs >= 5
  for (let r = 0; r < size; r++) {
    let runColor = m[r * size];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      const v = m[r * size + c];
      if (v === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) pen += 3 + (runLen - 5);
        runColor = v;
        runLen = 1;
      }
    }
    if (runLen >= 5) pen += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runColor = m[c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      const v = m[r * size + c];
      if (v === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) pen += 3 + (runLen - 5);
        runColor = v;
        runLen = 1;
      }
    }
    if (runLen >= 5) pen += 3 + (runLen - 5);
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = m[r * size + c];
      if (v === m[r * size + c + 1] && v === m[(r + 1) * size + c] && v === m[(r + 1) * size + c + 1]) {
        pen += 3;
      }
    }
  }
  // Rule 4: balance of dark modules
  let dark = 0;
  for (let i = 0; i < m.length; i++) dark += m[i];
  const pct = (dark * 100) / m.length;
  pen += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return pen;
}

export function generateQrDataUrl(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const version = pickVersion(bytes.length);
  const codewords = encodeCodewords(bytes, version);
  const { size, modules } = buildMatrix(version, codewords);
  const border = 4;
  const full = size + border * 2;
  const parts: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r * size + c]) {
        parts.push(`M${c + border},${r + border}h1v1h-1z`);
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges"><rect width="${full}" height="${full}" fill="#FFFFFF"/><path d="${parts.join('')}" fill="#000000"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
