import { inflateSync } from "node:zlib";

// ─── Minimal PNG decoder ──────────────────────────────────────────────────────
// Zero-dependency decoder for the PNGs Playwright writes: 8-bit, non-interlaced,
// greyscale / RGB / palette / grey+alpha / RGBA. Anything else returns undefined
// and the caller falls back to comparing file hashes.

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface DecodedImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel, row-major. */
  data: Uint8Array;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

export function isPng(buf: Uint8Array): boolean {
  return buf.length >= 8 && PNG_SIGNATURE.equals(Buffer.from(buf.subarray(0, 8)));
}

export function decodePng(input: Uint8Array): DecodedImage | undefined {
  const buf = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (!isPng(buf)) return undefined;

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  let palette: Buffer | undefined;
  let transparency: Buffer | undefined;
  const idat: Buffer[] = [];

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("latin1", offset + 4, offset + 8);
    const start = offset + 8;
    const end = start + length;
    if (end + 4 > buf.length) return undefined;
    const chunk = buf.subarray(start, end);
    if (type === "IHDR") {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      interlace = chunk[12];
    } else if (type === "PLTE") {
      palette = chunk;
    } else if (type === "tRNS") {
      transparency = chunk;
    } else if (type === "IDAT") {
      idat.push(chunk);
    } else if (type === "IEND") {
      break;
    }
    offset = end + 4; // skip CRC
  }

  const channels = CHANNELS[colorType];
  if (!width || !height || bitDepth !== 8 || interlace !== 0 || channels === undefined) return undefined;
  if (colorType === 3 && !palette) return undefined;
  // Guard against absurd dimensions (corrupt headers) before allocating.
  if (width * height > 64_000_000) return undefined;

  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch {
    return undefined;
  }

  const stride = width * channels;
  if (raw.length < height * (stride + 1)) return undefined;

  const pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    const prev = dst - stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[src + x];
      const left = x >= channels ? pixels[dst + x - channels] : 0;
      const up = y > 0 ? pixels[prev + x] : 0;
      const upLeft = y > 0 && x >= channels ? pixels[prev + x - channels] : 0;
      let out: number;
      switch (filter) {
        case 0: out = value; break;
        case 1: out = value + left; break;
        case 2: out = value + up; break;
        case 3: out = value + ((left + up) >> 1); break;
        case 4: out = value + paeth(left, up, upLeft); break;
        default: return undefined;
      }
      pixels[dst + x] = out & 0xff;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += channels) {
    const o = i * 4;
    switch (colorType) {
      case 0:
        rgba[o] = rgba[o + 1] = rgba[o + 2] = pixels[p];
        rgba[o + 3] = 255;
        break;
      case 2:
        rgba[o] = pixels[p]; rgba[o + 1] = pixels[p + 1]; rgba[o + 2] = pixels[p + 2];
        rgba[o + 3] = 255;
        break;
      case 3: {
        const idx = pixels[p];
        rgba[o] = palette![idx * 3] ?? 0;
        rgba[o + 1] = palette![idx * 3 + 1] ?? 0;
        rgba[o + 2] = palette![idx * 3 + 2] ?? 0;
        rgba[o + 3] = transparency && idx < transparency.length ? transparency[idx] : 255;
        break;
      }
      case 4:
        rgba[o] = rgba[o + 1] = rgba[o + 2] = pixels[p];
        rgba[o + 3] = pixels[p + 1];
        break;
      case 6:
        rgba[o] = pixels[p]; rgba[o + 1] = pixels[p + 1]; rgba[o + 2] = pixels[p + 2];
        rgba[o + 3] = pixels[p + 3];
        break;
    }
  }
  return { width, height, data: rgba };
}

// ─── Visual fingerprint ───────────────────────────────────────────────────────

/** Fingerprint grid size: GRID × GRID cells of average luminance. */
export const FINGERPRINT_GRID = 32;

/**
 * Reduce an image to a GRID×GRID grid of average luminance (0–255), composited
 * over white. Small rendering noise averages out; real layout or text changes do not.
 * Returned as base64 so it can be stored in JSON.
 */
export function fingerprintImage(img: DecodedImage, grid = FINGERPRINT_GRID): string {
  const sums = new Float64Array(grid * grid);
  const counts = new Uint32Array(grid * grid);
  for (let y = 0; y < img.height; y++) {
    const gy = Math.min(grid - 1, Math.floor((y * grid) / img.height));
    for (let x = 0; x < img.width; x++) {
      const gx = Math.min(grid - 1, Math.floor((x * grid) / img.width));
      const o = (y * img.width + x) * 4;
      const a = img.data[o + 3] / 255;
      const lum = 0.299 * img.data[o] + 0.587 * img.data[o + 1] + 0.114 * img.data[o + 2];
      const cell = gy * grid + gx;
      sums[cell] += lum * a + 255 * (1 - a);
      counts[cell] += 1;
    }
  }
  const out = Buffer.alloc(grid * grid);
  for (let i = 0; i < out.length; i++) {
    out[i] = counts[i] ? Math.round(sums[i] / counts[i]) : 255;
  }
  return out.toString("base64");
}

export interface FingerprintComparison {
  /** Share of grid cells whose luminance moved more than the cell tolerance (0–1). */
  changedRatio: number;
  /** Indexes of the changed cells, row-major in a GRID×GRID grid. */
  changedCells: number[];
}

/** Luminance difference (0–255) a cell must exceed to count as changed. */
export const CELL_TOLERANCE = 10;

export function compareFingerprints(a: string, b: string, tolerance = CELL_TOLERANCE): FingerprintComparison | undefined {
  const ga = Buffer.from(a, "base64");
  const gb = Buffer.from(b, "base64");
  if (ga.length === 0 || ga.length !== gb.length) return undefined;
  const changedCells: number[] = [];
  for (let i = 0; i < ga.length; i++) {
    if (Math.abs(ga[i] - gb[i]) > tolerance) changedCells.push(i);
  }
  return { changedRatio: changedCells.length / ga.length, changedCells };
}
