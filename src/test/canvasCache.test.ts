import { describe, expect, it } from "vitest";
import { cacheSetBounded } from "../game/canvasCache";

describe("bounded canvas cache entries", () => {
  it("evicts the oldest key and keeps the configured capacity", () => {
    const cache = new Map<string, number>();
    cacheSetBounded(cache, "first", 1, 2);
    cacheSetBounded(cache, "second", 2, 2);
    cacheSetBounded(cache, "third", 3, 2);

    expect([...cache.keys()]).toEqual(["second", "third"]);
    expect(cache.size).toBe(2);
  });
});
