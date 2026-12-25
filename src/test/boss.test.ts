import { describe, expect, it } from "vitest";
import { BOSS_RULES, EV_BOSS_DEFEAT, createBoss, updateBoss, bossNose, hashBoss, damageBoss } from "../game/boss";
import { KHASHMRITA_TRIAL, WORLDS, CAMPAIGN_LEVELS } from "../game/level";
import { chooseChest, completeTransition, createSim, step, hashState, SUB, EV_PHASE } from "../game/sim";
import { InputRecorder, decodeRLE } from "../game/recorder";
import { createCinematic, advanceCinematic, cinematicLine, recordGameplayStep } from "../game/bossCinematic";
import { GAME_VERSION, assertCurrentGameVersion, verifySegment } from "../game/run";
import bossReplay from "./fixtures/boss-replay.json";
import world1Replay from "./fixtures/world-1-replay.json";

const arena = KHASHMRITA_TRIAL.boss;
if (!arena) throw new Error("Missing boss arena");
describe("Khashmrita boss encounter", () => {
  it("places only the first of the planned three bosses after world two for now", () => {
    expect(WORLDS.map(w => !!w.boss)).toEqual([false, false, false, false, false]);
    expect(CAMPAIGN_LEVELS.map(w => w.id)).toEqual(["w1", "w2", "khashmrita", "w3", "w4", "solatri", "w5", "xdream_dark"]);
  });
  it("never advances the timer or input recording during any cinematic including phase2", () => {
    for (const kind of ["intro", "phase2", "defeat"] as const) {
      const s = createSim(KHASHMRITA_TRIAL); const rec = new InputRecorder(); const before = hashState(s);
      const scene = createCinematic(kind, "اكس دريم", false);
      for (let i = 0; i < 1080; i++) recordGameplayStep(KHASHMRITA_TRIAL, s, rec, 2, scene);
      expect(s.frame).toBe(0); expect(rec.frames).toHaveLength(0); expect(hashState(s)).toBe(before);
      recordGameplayStep(KHASHMRITA_TRIAL, s, rec, 2, null);
      expect(s.frame).toBe(1); expect(rec.frames).toEqual([2]);
    }
  });
  it("locks first-view intro and allows skipping only once seen", () => {
    expect(createCinematic("intro", "اكس دريم", false).canSkip).toBe(false);
    expect(createCinematic("intro", "بطوط", true).canSkip).toBe(true);
  });
  it("keeps dialogue on the same line indefinitely without player confirmation", () => {
    for (const kind of ["intro", "defeat"] as const) {
      const scene = createCinematic(kind, "اكس دريم", false);
      const initial = cinematicLine(scene);
      scene.elapsed = 600_000;
      expect(cinematicLine(scene)).toEqual(initial);
      expect(scene.lineIndex).toBe(0);
      expect(advanceCinematic(scene)).toBe(false);
      expect(scene.lineIndex).toBe(1);
      expect(cinematicLine(scene)).not.toEqual(initial);
    }
  });
  it("requires five intro confirmations or three phase2/defeat confirmations to end the scene", () => {
    const intro = createCinematic("intro", "اكس دريم", false);
    for (let i = 0; i < 4; i++) expect(advanceCinematic(intro)).toBe(false);
    expect(intro.lineIndex).toBe(4); expect(advanceCinematic(intro)).toBe(true);
    const phase2 = createCinematic("phase2", "اكس دريم", false);
    expect(phase2.canSkip).toBe(true);
    expect(advanceCinematic(phase2)).toBe(false); expect(advanceCinematic(phase2)).toBe(false);
    expect(phase2.lineIndex).toBe(2); expect(advanceCinematic(phase2)).toBe(true);
    const defeat = createCinematic("defeat", "بطوط", false);
    expect(advanceCinematic(defeat)).toBe(false); expect(advanceCinematic(defeat)).toBe(false);
    expect(defeat.lineIndex).toBe(2); expect(advanceCinematic(defeat)).toBe(true);
  });
  it("has distinct nose rush, aimed leap/slam and parryable sneeze attacks", () => {
    const s = createSim(KHASHMRITA_TRIAL); const b = createBoss(arena);
    b.phase = "recover";
    const attacks = new Set<string>();
    for (let i = 0; i < 700; i++) { updateBoss(arena, b, s.player, () => false); attacks.add(b.phase); b.playerHp = 3; }
    expect(attacks.has("rush")).toBe(true); expect(attacks.has("leap")).toBe(true); expect(attacks.has("slam")).toBe(true); expect(attacks.has("sneeze")).toBe(true);
  });
  it("uses the same warned nose box and active hitbox, with a safe invulnerable dash", () => {
    const s = createSim(KHASHMRITA_TRIAL); const b = createBoss(arena);
    b.phase = "windup"; b.attack = 0; b.timer = 30;
    const warning = bossNose(b, true); b.phase = "rush";
    expect(bossNose(b)).toEqual(warning);
    if (!warning) throw new Error("Missing warning");
    s.player.x = (warning.x + 10) * SUB; s.player.y = warning.y * SUB; s.player.dashTimer = 5;
    updateBoss(arena, b, s.player, () => false); expect(b.playerHp).toBe(3);
    s.player.dashTimer = 0; b.timer = 30;
    updateBoss(arena, b, s.player, () => false); expect(b.playerHp).toBe(2);
    updateBoss(arena, b, s.player, () => false); expect(b.playerHp).toBe(2);
  });
  it("resets health and boss progress after death instead of granting a shortcut", () => {
    const s = createSim(KHASHMRITA_TRIAL);
    if (!s.boss) throw new Error("Missing boss");
    s.boss.hp = BOSS_RULES.phase2Hp + 1; s.boss.playerHp = 0; s.deadTimer = 1;
    step(KHASHMRITA_TRIAL, s, 0);
    expect(s.boss.stage).toBe(1);
    expect(s.boss.hp).toBe(BOSS_RULES.health); expect(s.boss.playerHp).toBe(3);
    expect(s.boss.phase).toBe("dormant");
  });
  it("restarts from phase 2 instead of phase 1 when dying during phase 2", () => {
    const s = createSim(KHASHMRITA_TRIAL);
    if (!s.boss) throw new Error("Missing boss");
    s.boss.stage = 2; s.boss.hp = 3; s.boss.playerHp = 0; s.deadTimer = 1;
    step(KHASHMRITA_TRIAL, s, 0);
    expect(s.boss.stage).toBe(2);
    expect(s.boss.hp).toBe(BOSS_RULES.phase2Hp);
    expect(s.boss.playerHp).toBe(BOSS_RULES.playerHealth);
    expect(s.boss.phase).toBe("recover");
  });
  it("cannot finish by running through the arena before defeating the boss", () => {
    const s = createSim(KHASHMRITA_TRIAL); s.player.x = 31 * 16 * SUB;
    step(KHASHMRITA_TRIAL, s, 0); expect(s.finished).toBe(false);
  });
  it("includes attack clocks, health and projectiles in replay integrity", () => {
    const b = createBoss(arena); const initial = hashBoss(b);
    b.hp--; expect(hashBoss(b)).not.toBe(initial);
    const changed = hashBoss(b); b.projectiles.push({ x: 0, y: 0, vx: 1, vy: 0, life: 100, kind: "wave" }); expect(hashBoss(b)).not.toBe(changed);
  });
  it("triggers phase 2 transition at the phase 2 threshold and unlocks enraged barrage & mucus attacks", () => {
    const s = createSim(KHASHMRITA_TRIAL);
    const b = s.boss;
    if (!b) throw new Error("Missing boss");
    b.phase = "recover";
    b.playerHp = 1;
    damageBoss(b, BOSS_RULES.health - BOSS_RULES.phase2Hp + 3, false);
    expect(b.hp).toBe(BOSS_RULES.phase2Hp);
    expect(b.transition).toBe(true);
    step(KHASHMRITA_TRIAL, s, 0);
    expect(s.pendingTransition).toBe(1);

    completeTransition(KHASHMRITA_TRIAL, s);
    expect(s.pendingTransition).toBe(-1);
    expect(b.stage).toBe(2);
    expect(b.transition).toBe(false);
    expect(b.playerHp).toBe(BOSS_RULES.playerHealth);

    const p2Phases = new Set<string>();
    const projKinds = new Set<string>();
    for (let i = 0; i < 900; i++) {
      updateBoss(arena, b, s.player, () => false);
      p2Phases.add(b.phase);
      for (const p of b.projectiles) projKinds.add(p.kind);
      b.playerHp = BOSS_RULES.playerHealth;
    }
    expect(p2Phases.has("rush")).toBe(true);
    expect(p2Phases.has("leap")).toBe(true);
    expect(p2Phases.has("slam")).toBe(true);
    expect(p2Phases.has("sneeze")).toBe(true);
    expect(p2Phases.has("barrage")).toBe(true);
    expect(projKinds.has("mucus")).toBe(true);

    // Sword slash breaks airborne mucus globs cleanly
    b.projectiles = [{ x: s.player.x + 16 * SUB, y: s.player.y, vx: 0, vy: 0, life: 60, kind: "mucus" }];
    s.player.attackTimer = 5;
    updateBoss(arena, b, s.player, () => true);
    expect(b.projectiles).toHaveLength(0);
  });
  it("completes the separate official boss entry across both phases and verifies its replay", () => {
    const world = CAMPAIGN_LEVELS[2]; if (!world) throw new Error("Missing boss entry");
    const s = createSim(world); const phases = new Set<string>(); const stages = new Set<number>();
    for (const input of decodeRLE(bossReplay.inputRle)) {
      if (s.pendingTransition >= 0) completeTransition(world, s);
      step(world, s, input);
      if (s.boss) { phases.add(s.boss.phase); stages.add(s.boss.stage); }
    }
    expect(s.boss?.hp).toBe(0); expect(s.boss?.phase).toBe("defeated"); expect(s.deaths).toBe(0);
    expect(stages.has(1)).toBe(true); expect(stages.has(2)).toBe(true);
    expect(phases.has("sneeze")).toBe(true); expect(phases.has("leap")).toBe(true);
    for (const pick of bossReplay.exitPick) if (s.pendingChest >= 0) chooseChest(s, pick);
    verifySegment(CAMPAIGN_LEVELS[0]!, world1Replay, 0);
    expect(verifySegment(world, bossReplay, 2).finishFrame).toBe(s.frame);
  });
  it("does not mistake a desert phase change for the boss defeat jingle", () => {
    expect(EV_PHASE & EV_BOSS_DEFEAT).toBe(0);
  });
  it("rejects recordings from the previous boss-free rules", () => {
    expect(GAME_VERSION).toBe("20"); expect(() => assertCurrentGameVersion("13")).toThrow("تغيّرت قواعد اللعبة");
  });
});