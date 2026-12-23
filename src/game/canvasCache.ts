// Browser-only Canvas 2D caching helpers (ImageData rasterization & pre-baked gradients).
// Never imported by deterministic simulation modules.

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 4;
const rgbaCache = new Map<string, number>();
let probeCtx: CanvasRenderingContext2D | null | undefined;

/** Keeps raster caches bounded while evicting one old entry instead of flushing all reuse. */
export function cacheSetBounded<K, V>(cache: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (!cache.has(key) && cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
}

function packRgba(r: number, g: number, b: number, a: number): number {
  return IS_LITTLE_ENDIAN
    ? ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff)
    : ((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (a & 0xff);
}

/** Parses any CSS color into a packed 32-bit RGBA word suitable for ImageData Uint32Array. */
export function colorToRgba32(color: string): number {
  const hit = rgbaCache.get(color);
  if (hit !== undefined) return hit;

  let packed = 0;
  if (color.startsWith("#")) {
    const hex = color.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      const a = hex.length === 4 ? parseInt(hex[3]! + hex[3]!, 16) : 255;
      if (!Number.isNaN(r + g + b + a)) {
        packed = packRgba(r, g, b, a);
        cacheSetBounded(rgbaCache, color, packed, 512);
        return packed;
      }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : 255;
      if (!Number.isNaN(r + g + b + a)) {
        packed = packRgba(r, g, b, a);
        cacheSetBounded(rgbaCache, color, packed, 512);
        return packed;
      }
    }
  }

  if (probeCtx === undefined && typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    probeCtx = c.getContext("2d", { willReadFrequently: true });
  }
  if (probeCtx) {
    probeCtx.clearRect(0, 0, 1, 1);
    probeCtx.fillStyle = color;
    probeCtx.fillRect(0, 0, 1, 1);
    const d = probeCtx.getImageData(0, 0, 1, 1).data;
    packed = packRgba(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, d[3] ?? 0);
  }
  cacheSetBounded(rgbaCache, color, packed, 512);
  return packed;
}

/** Rasterizes a 1px-indexed color array to a crisp offscreen canvas via ImageData. */
export function rasterizePixels(
  w: number,
  h: number,
  pixels: readonly (string | null | undefined)[],
  tintOverride?: string,
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;
  if (typeof ctx.createImageData === "function") {
    const img = ctx.createImageData(w, h);
    const buf = new Uint32Array(img.data.buffer);
    const tint = tintOverride ? colorToRgba32(tintOverride) : 0;
    for (let i = 0; i < w * h; i++) {
      const col = pixels[i];
      if (!col) continue;
      buf[i] = tintOverride ? tint : colorToRgba32(col);
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = pixels[y * w + x];
      if (!col) continue;
      ctx.fillStyle = tintOverride ?? col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

/** Rasterizes a grid getter `(x, y) => color | null` via ImageData. */
export function rasterizeGrid(
  w: number,
  h: number,
  get: (x: number, y: number) => string | null | undefined,
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.imageSmoothingEnabled = false;
  if (typeof ctx.createImageData === "function") {
    const img = ctx.createImageData(w, h);
    const buf = new Uint32Array(img.data.buffer);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const col = get(x, y);
        if (col) buf[row + x] = colorToRgba32(col);
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = get(x, y);
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

const glowCache = new Map<string, HTMLCanvasElement>();

/** Cached circular radial glow sprite, drawn with drawImage instead of per-frame createRadialGradient. */
export function radialGlowCanvas(
  stops: readonly (readonly [number, string])[],
  size = 96,
): HTMLCanvasElement {
  const key = `${size}|${stops.map(([o, c]) => `${o}:${c}`).join("|")}`;
  const hit = glowCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const half = size / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    for (const [offset, color] of stops) g.addColorStop(offset, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  cacheSetBounded(glowCache, key, c, 128);
  return c;
}

const vGradCache = new Map<string, HTMLCanvasElement>();

/** Cached 1px-wide vertical gradient strip, stretched horizontally with drawImage. */
export function verticalGradientCanvas(
  stops: readonly (readonly [number, string])[],
  height = 270,
): HTMLCanvasElement {
  const key = `${height}|${stops.map(([o, c]) => `${o}:${c}`).join("|")}`;
  const hit = vGradCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 1;
  c.height = height;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    for (const [offset, color] of stops) g.addColorStop(offset, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1, height);
  }
  cacheSetBounded(vGradCache, key, c, 64);
  return c;
}
