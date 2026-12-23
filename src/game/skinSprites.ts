// Turns the pure skin Grids into cached canvases (browser only). Cosmetic: never read by the sim.
import { rasterizeGrid } from "./canvasCache";
import { paintSkin, poseKey, type Grid, type Pose, type SkinDef } from "./skins";

export function toCanvas(g: Grid): HTMLCanvasElement {
  return rasterizeGrid(g.w, g.h, (x, y) => g.get(x, y));
}

const cache = new Map<string, HTMLCanvasElement>();

/** One animation frame of a skin; null for the original character (it keeps its own sprite). */
export function getSkinCanvas(def: SkinDef, pose: Pose): HTMLCanvasElement | null {
  if (!def.paint) return null;
  const key = poseKey(def.id, pose);
  let c = cache.get(key);
  if (!c) {
    const g = paintSkin(def, pose);
    if (!g) return null;
    c = toCanvas(g);
    cache.set(key, c);
  }
  return c;
}

/** Tinted silhouette used for the dash afterimage. */
export function getSkinGhost(def: SkinDef, pose: Pose = { st: "dash", ph: 0 }): HTMLCanvasElement | null {
  const base = getSkinCanvas(def, pose);
  if (!base) return null;
  const key = `${poseKey(def.id, pose)}:ghost`;
  let c = cache.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = base.width;
    c.height = base.height;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0);
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = def.fx.ghost;
    ctx.fillRect(0, 0, c.width, c.height);
    cache.set(key, c);
  }
  return c;
}
