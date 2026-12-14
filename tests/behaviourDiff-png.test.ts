import { describe, it, expect } from "vitest";
import {
  CELL_TOLERANCE,
  compareFingerprints,
  decodePng,
  fingerprintImage,
  FINGERPRINT_GRID,
  isPng,
} from "../src/behaviourDiff/png.js";
import { encodePng, screenshot } from "./helpers/pngEncoder.js";

// ─── Decoder ──────────────────────────────────────────────────────────────────

describe("decodePng", () => {
  const W = 5;
  const H = 4;
  const rgba = Array.from({ length: W * H * 4 }, (_, i) => (i * 37 + 11) % 256);

  for (const filter of [0, 1, 2, 3, 4] as const) {
    it(`decodes RGBA rows written with filter ${filter}`, () => {
      const img = decodePng(encodePng(W, H, rgba, { colorType: 6, filter }));
      expect(img).toBeDefined();
      expect(img!.width).toBe(W);
      expect(img!.height).toBe(H);
      expect(Array.from(img!.data)).toEqual(rgba);
    });
  }

  it("decodes RGB, adding opaque alpha", () => {
    const rgb = [10, 20, 30, 40, 50, 60];
    const img = decodePng(encodePng(2, 1, rgb, { colorType: 2, filter: 1 }));
    expect(Array.from(img!.data)).toEqual([10, 20, 30, 255, 40, 50, 60, 255]);
  });

  it("decodes greyscale and grey + alpha", () => {
    expect(Array.from(decodePng(encodePng(2, 1, [0, 200], { colorType: 0 }))!.data)).toEqual([0, 0, 0, 255, 200, 200, 200, 255]);
    expect(Array.from(decodePng(encodePng(1, 1, [90, 128], { colorType: 4 }))!.data)).toEqual([90, 90, 90, 128]);
  });

  it("decodes palette images, with tRNS transparency", () => {
    const img = decodePng(encodePng(3, 1, [0, 1, 2], {
      colorType: 3,
      palette: [[255, 0, 0], [0, 255, 0], [0, 0, 255]],
      transparency: [0, 128],
    }));
    expect(Array.from(img!.data)).toEqual([255, 0, 0, 0, 0, 255, 0, 128, 0, 0, 255, 255]);
  });

  it("returns undefined for data that is not a supported PNG", () => {
    expect(isPng(Buffer.from("not a png"))).toBe(false);
    expect(decodePng(Buffer.from("not a png"))).toBeUndefined();
    expect(decodePng(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBeUndefined(); // JPEG magic
    // 16-bit depth is not produced by Playwright and is not supported.
    const png = encodePng(1, 1, [1, 2, 3, 4]);
    png[24] = 16; // IHDR bit depth (CRC now wrong, which the decoder does not check)
    expect(decodePng(png)).toBeUndefined();
  });

  it("returns undefined for a truncated file", () => {
    const png = encodePng(4, 4, new Array(64).fill(7));
    expect(decodePng(png.subarray(0, png.length - 30))).toBeUndefined();
  });

  it("returns undefined when the image data does not inflate", () => {
    const png = encodePng(2, 2, new Array(16).fill(1));
    const bad = Buffer.from(png);
    const idat = bad.indexOf(Buffer.from("IDAT"));
    bad.fill(0, idat + 4, idat + 8);
    expect(decodePng(bad)).toBeUndefined();
  });
});

// ─── Fingerprints ─────────────────────────────────────────────────────────────

describe("fingerprintImage / compareFingerprints", () => {
  it("produces a GRID×GRID luminance grid", () => {
    const fp = fingerprintImage(decodePng(screenshot(64, 64))!);
    const grid = Buffer.from(fp, "base64");
    expect(grid.length).toBe(FINGERPRINT_GRID * FINGERPRINT_GRID);
    expect(grid.every(v => v === 255)).toBe(true);
  });

  it("treats identical images as unchanged", () => {
    const a = fingerprintImage(decodePng(screenshot(128, 96, { x: 10, y: 10, w: 30, h: 20, rgb: [37, 99, 235] }))!);
    const b = fingerprintImage(decodePng(screenshot(128, 96, { x: 10, y: 10, w: 30, h: 20, rgb: [37, 99, 235] }))!);
    expect(compareFingerprints(a, b)).toEqual({ changedRatio: 0, changedCells: [] });
  });

  it("reports the share and position of a changed area", () => {
    const before = fingerprintImage(decodePng(screenshot(128, 128))!);
    const after = fingerprintImage(decodePng(screenshot(128, 128, { x: 0, y: 0, w: 32, h: 32, rgb: [0, 0, 0] }))!);
    const cmp = compareFingerprints(before, after)!;
    // A black 32×32 block in a 128×128 image covers the top-left 8×8 cells of the 32×32 grid.
    expect(cmp.changedRatio).toBeCloseTo(64 / 1024, 5);
    expect(cmp.changedCells).toContain(0);
    expect(cmp.changedCells).toContain(7 * 32 + 7);
    expect(cmp.changedCells).not.toContain(8);
  });

  it("ignores changes below the cell tolerance (rendering noise)", () => {
    const before = fingerprintImage(decodePng(screenshot(64, 64, { x: 0, y: 0, w: 64, h: 64, rgb: [200, 200, 200] }))!);
    const after = fingerprintImage(decodePng(screenshot(64, 64, { x: 0, y: 0, w: 64, h: 64, rgb: [200 + CELL_TOLERANCE - 2, 200, 200] }))!);
    expect(compareFingerprints(before, after)!.changedRatio).toBe(0);
  });

  it("composites transparency over white", () => {
    const transparent = fingerprintImage(decodePng(encodePng(1, 1, [0, 0, 0, 0]))!);
    expect(Buffer.from(transparent, "base64")[0]).toBe(255);
  });

  it("cannot compare grids of different sizes", () => {
    expect(compareFingerprints("AAAA", "AAAAAAAA")).toBeUndefined();
    expect(compareFingerprints("", "")).toBeUndefined();
  });
});
