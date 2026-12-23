import { describe, expect, it } from "vitest";
import { fastCos, fastSin } from "../game/cosmeticMath";

describe("cosmetic trigonometry lookup", () => {
  it("wraps negative angles and full turns with bounded approximation error", () => {
    const angles = [-100 * Math.PI - 0.37, -Math.PI / 2, -0.001, 0, Math.PI / 3, Math.PI * 2 + 0.5, 80 * Math.PI + 1.2];
    for (const angle of angles) {
      expect(Math.abs(fastSin(angle) - Math.sin(angle))).toBeLessThanOrEqual(0.0062);
      expect(Math.abs(fastCos(angle) - Math.cos(angle))).toBeLessThanOrEqual(0.0062);
    }
  });
});
