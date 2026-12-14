import { deflateSync } from "node:zlib";

// Test-only PNG encoder: writes 8-bit PNGs of every colour type, with a chosen row filter,
// so the decoder can be checked against images whose pixels are known.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

export interface EncodeOptions {
  colorType?: 0 | 2 | 3 | 4 | 6;
  filter?: 0 | 1 | 2 | 3 | 4;
  palette?: number[][];
  transparency?: number[];
}

/**
 * Encode raw samples (channels per colour type: 0→1, 2→3, 3→1 palette index, 4→2, 6→4).
 */
export function encodePng(width: number, height: number, samples: Uint8Array | number[], opts: EncodeOptions = {}): Buffer {
  const colorType = opts.colorType ?? 6;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  const filter = opts.filter ?? 0;
  const stride = width * channels;
  const px = Uint8Array.from(samples);
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const v = px[y * stride + x];
      const left = x >= channels ? px[y * stride + x - channels] : 0;
      const up = y > 0 ? px[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= channels ? px[(y - 1) * stride + x - channels] : 0;
      const pred = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : paeth(left, up, upLeft);
      raw[y * (stride + 1) + 1 + x] = (v - pred) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  const parts = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr)];
  if (colorType === 3) parts.push(chunk("PLTE", Buffer.from((opts.palette ?? []).flat())));
  if (opts.transparency) parts.push(chunk("tRNS", Buffer.from(opts.transparency)));
  // Split IDAT in two to exercise multi-chunk concatenation.
  const data = deflateSync(raw);
  const mid = Math.floor(data.length / 2);
  parts.push(chunk("IDAT", data.subarray(0, mid)), chunk("IDAT", data.subarray(mid)), chunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(parts);
}

/** A white RGBA image with an optional coloured rectangle, as a quick stand-in for a screenshot. */
export function screenshot(width: number, height: number, rect?: { x: number; y: number; w: number; h: number; rgb: [number, number, number] }): Buffer {
  const px = new Uint8Array(width * height * 4).fill(255);
  if (rect) {
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        const o = (y * width + x) * 4;
        px[o] = rect.rgb[0]; px[o + 1] = rect.rgb[1]; px[o + 2] = rect.rgb[2];
      }
    }
  }
  return encodePng(width, height, px, { colorType: 6, filter: 4 });
}
