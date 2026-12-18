export type GraphicsQuality = "full" | "calm";

export const GRAPHICS_QUALITY_KEY = "xdm-graphics-quality";

export function isGraphicsQuality(value: unknown): value is GraphicsQuality {
  return value === "full" || value === "calm";
}

export function loadGraphicsQuality(): GraphicsQuality {
  try {
    const saved = localStorage.getItem(GRAPHICS_QUALITY_KEY);
    return isGraphicsQuality(saved) ? saved : "full";
  } catch {
    return "full";
  }
}

export function saveGraphicsQuality(quality: GraphicsQuality) {
  try {
    localStorage.setItem(GRAPHICS_QUALITY_KEY, quality);
  } catch {
    // The choice still applies for this session.
  }
}
