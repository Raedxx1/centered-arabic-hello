import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChestOverlay } from "@/components/game/ChestOverlay";
import { emptyLoadout } from "@/game/cards";

describe("ChestOverlay gamepad navigation & highlight", () => {
  let rafQueue: FrameRequestCallback[] = [];
  let padState = { axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };

  beforeEach(() => {
    rafQueue = [];
    padState = { axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) };
    vi.useFakeTimers();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });
    Object.defineProperty(navigator, "getGamepads", {
      writable: true,
      configurable: true,
      value: () => [{ connected: true, axes: padState.axes, buttons: padState.buttons }],
    });
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function stepRaf(nowMs: number) {
    const callbacks = rafQueue.splice(0, rafQueue.length);
    for (const cb of callbacks) cb(nowMs);
  }

  it("moves exactly one card per press on held gamepad input, highlights it, and picks on confirm", () => {
    const onPick = vi.fn();
    render(
      <ChestOverlay
        offer={[0, 1, 2, 3]}
        picks={[]}
        loadout={emptyLoadout()}
        boss={true}
        bossName="خشمريتا"
        onPick={onPick}
      />,
    );

    // Reveal the cards
    act(() => { vi.advanceTimersByTime(700); });
    const cards = screen.getAllByRole("listitem");
    expect(cards).toHaveLength(4);
    expect(cards[0]?.className).toContain("is-focused");

    // Hold D-pad Left (button 14) in RTL across 5 consecutive animation frames (~80ms)
    padState.buttons[14] = { pressed: true };
    act(() => {
      for (let f = 1; f <= 5; f++) stepRaf(f * 16);
    });

    // Must advance by only 1 card (to index 1), NOT skip rapidly through cards!
    expect(cards[1]?.className).toContain("is-focused");
    expect(cards[0]?.className).not.toContain("is-focused");
    expect(cards[1]?.textContent).toContain("جاهز للاختيار");

    // Holding past 340ms repeats one more step cleanly (to index 2)
    act(() => { stepRaf(400); });
    expect(cards[2]?.className).toContain("is-focused");

    // Release D-pad and press Confirm (button 0)
    padState.buttons[14] = { pressed: false };
    padState.buttons[0] = { pressed: true };
    act(() => {
      stepRaf(416);
      vi.advanceTimersByTime(250);
    });

    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(2);
  });
});
