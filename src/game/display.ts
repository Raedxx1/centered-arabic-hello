/** Browser-safe display policy; never affects simulation or replay inputs. */
export function isAppDisplay(displayMode: boolean, iosStandalone: boolean, nativeShell: boolean): boolean {
  return displayMode || iosStandalone || nativeShell;
}

export function isNativeGameShell(userAgent: string, capacitorNative: boolean): boolean {
  return capacitorNative || /\bElectron\/|; wv\)|\bWebView\b/i.test(userAgent);
}

export function availableGameViewport(width: number, height: number) {
  return { width: Math.max(1, width), height: Math.max(1, height) };
}

/** Backing-canvas density for crisp text and pixel art, capped by the caller's device tier. */
export function gameCanvasScale(zoom: number, devicePixelRatio: number, maxDpr = 4): number {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const safeCap = Number.isFinite(maxDpr) && maxDpr > 0 ? maxDpr : 4;
  return Math.min(4, Math.max(2, Math.ceil(safeZoom * Math.min(safeDpr, safeCap))));
}
