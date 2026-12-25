// Replay-safe boss rules. Only integer positions, fixed-step clocks and authored attacks.
import type { Box, Player } from "./sim";

const SUB = 256;
export const BOSS_RULES = {
  health: 28,
  phase2Hp: 18,
  playerHealth: 3,
  invulnerability: 72,
  windup: 42,
  windupP2: 30,
  recovery: 66,
  recoveryP2: 46,
  rushSpeed: 1792,
  rushSpeedP2: 2304,
} as const;
export const EV_BOSS_HIT = 32768;
export const EV_BOSS_HURT = 65536;
export const EV_BOSS_DEFEAT = 131072;
export interface BossArena { left: number; right: number; floor: number }
export type BossPhase = "dormant" | "windup" | "rush" | "leap" | "slam" | "sneeze" | "barrage" | "recover" | "defeated";
export interface BossProjectile { x: number; y: number; vx: number; vy: number; life: number; kind: "wave" | "spark" | "mucus" }
export interface BossState {
  phase: BossPhase; x: number; y: number; facing: number; timer: number;
  hp: number; playerHp: number; invuln: number; hitFlash: number; cycle: number;
  attack: number; targetX: number; projectiles: BossProjectile[];
  stage: 1 | 2; rep: number; transition: boolean;
}
export function createBoss(arena: BossArena, stage: 1 | 2 = 1): BossState {
  const p2 = stage === 2;
  return { phase: p2 ? "recover" : "dormant", x: (arena.right - 92) * SUB, y: (arena.floor - 64) * SUB,
    facing: -1, timer: p2 ? 42 : 0, hp: p2 ? BOSS_RULES.phase2Hp : BOSS_RULES.health, playerHp: BOSS_RULES.playerHealth, invuln: 0, hitFlash: 0, cycle: 0,
    attack: 0, targetX: 0, projectiles: [], stage, rep: 0, transition: false };
}
export function bossBody(b: BossState): Box { return { x: Math.floor(b.x / SUB) - 16, y: Math.floor(b.y / SUB), w: 32, h: 64 }; }
export function bossNose(b: BossState, warning = false): Box | null {
  if (b.phase !== "rush" && !(warning && b.phase === "windup" && b.attack === 0)) return null;
  const x = Math.floor(b.x / SUB);
  return { x: b.facing > 0 ? x + 7 : x - 56, y: Math.floor(b.y / SUB) + 40, w: 49, h: 18 };
}
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export function damageBoss(b: BossState, damage: number, stagger = false): number {
  if (b.phase === "defeated" || b.phase === "dormant" || b.transition || (b.hitFlash > 0 && !stagger)) return 0;
  b.hp = Math.max(0, b.hp - damage); b.hitFlash = 18;
  if (b.stage === 1 && b.hp <= BOSS_RULES.phase2Hp) {
    b.hp = BOSS_RULES.phase2Hp; b.transition = true; b.phase = "recover"; b.timer = 42; b.projectiles = [];
    return EV_BOSS_HIT;
  }
  if (b.hp === 0) { b.phase = "defeated"; b.timer = 0; b.projectiles = []; return EV_BOSS_HIT | EV_BOSS_DEFEAT; }
  if (stagger) { b.phase = "recover"; b.timer = b.stage === 2 ? 72 : 90; }
  return EV_BOSS_HIT;
}
const bossHalted = (b: BossState) => b.phase === "defeated" || b.transition;
export function updateBoss(arena: BossArena, b: BossState, p: Player, hits: (box: Box) => boolean, absorbHit: (boss: BossState) => boolean = () => false): { events: number; lethal: boolean } {
  let events = 0;
  if (bossHalted(b)) return { events, lethal: false };
  if (b.phase === "dormant") {
    if (p.x < (arena.left + 30) * SUB) return { events, lethal: false };
    b.phase = "recover"; b.timer = 30;
  }
  if (b.invuln > 0) b.invuln--;
  if (b.hitFlash > 0) b.hitFlash--;
  // Every slash connects once, including during the readable recovery windows.
  if (p.attackTimer >= 3 && p.attackTimer <= 8 && b.hitFlash === 0 && hits(bossBody(b))) {
    events |= damageBoss(b, 1, false);
    if (p.attackDirY > 0 && p.y + 18 * SUB <= b.y + 24 * SUB) p.vy = -900;
    if (bossHalted(b)) return { events, lethal: false };
  }
  b.timer--;
  const recov = b.stage === 2 ? BOSS_RULES.recoveryP2 : BOSS_RULES.recovery;
  if (b.phase === "recover" && b.timer <= 0) {
    b.attack = b.cycle % (b.stage === 2 ? 4 : 3); b.cycle++; b.phase = "windup"; b.rep = 0;
    b.timer = b.stage === 2 ? BOSS_RULES.windupP2 : BOSS_RULES.windup;
    b.facing = p.x < b.x ? -1 : 1;
    b.targetX = Math.max((arena.left + 40) * SUB, Math.min((arena.right - 40) * SUB, p.x));
  } else if (b.phase === "windup" && b.timer <= 0) {
    b.phase = b.attack === 0 ? "rush" : b.attack === 1 ? "leap" : b.attack === 2 ? "sneeze" : "barrage";
    b.timer = b.attack === 0 ? (b.stage === 2 ? 36 : 45) : b.attack === 1 ? (b.stage === 2 ? 42 : 54) : b.attack === 2 ? 36 : 52;
  }
  const oldX = b.x;
  if (b.phase === "rush") {
    b.x += b.facing * (b.stage === 2 ? BOSS_RULES.rushSpeedP2 : BOSS_RULES.rushSpeed);
    if (b.x <= (arena.left + 55) * SUB || b.x >= (arena.right - 55) * SUB || b.timer <= 0) {
      b.x = Math.max((arena.left + 55) * SUB, Math.min((arena.right - 55) * SUB, b.x));
      if (b.stage === 2 && b.rep === 0) {
        b.rep = 1; b.phase = "windup"; b.attack = 0; b.timer = 18;
        b.facing = p.x < b.x ? -1 : 1;
      } else {
        b.phase = "recover"; b.timer = recov;
      }
    }
  } else if (b.phase === "leap") {
    const dur = b.stage === 2 ? 42 : 54;
    const denom = b.stage === 2 ? 441 : 729;
    const age = dur - b.timer;
    b.x += Math.trunc((b.targetX - b.x) / Math.max(1, b.timer + 1));
    b.y = (arena.floor - 64) * SUB - Math.trunc(age * (dur - age) * 100 * SUB / denom);
    if (b.timer <= 0) {
      b.y = (arena.floor - 64) * SUB; b.phase = "slam"; b.timer = 12;
      const waveSpeed = b.stage === 2 ? 1280 : 1100;
      for (const facing of [-1, 1]) b.projectiles.push({ x: b.x, y: (arena.floor - 6) * SUB, vx: facing * waveSpeed, vy: 0, life: 100, kind: "wave" });
      if (b.stage === 2) {
        for (const vx of [-560, -280, 280, 560]) b.projectiles.push({ x: b.x, y: b.y + 20 * SUB, vx, vy: -960, life: 140, kind: "mucus" });
      }
    }
  } else if (b.phase === "sneeze") {
    if (b.stage === 2) {
      if (b.timer === 35 || b.timer === 17) {
        const vys = b.timer === 35 ? [-480, -240, -20, 180] : [-380, -160, 40, 240];
        for (const vy of vys) b.projectiles.push({ x: b.x + b.facing * 44 * SUB, y: b.y + 26 * SUB, vx: b.facing * 920, vy, life: 115, kind: "spark" });
      }
    } else if (b.timer === 35) {
      for (const vy of [-420, -120, 180]) b.projectiles.push({ x: b.x + b.facing * 44 * SUB, y: b.y + 26 * SUB, vx: b.facing * 850, vy, life: 115, kind: "spark" });
    }
    if (b.timer <= 0) { b.phase = "recover"; b.timer = recov; }
  } else if (b.phase === "barrage") {
    // Phase 2 angry nose barrage: lobs 6 arcing mucus globs across the arena.
    if (b.timer >= 8 && b.timer <= 48 && b.timer % 8 === 0) {
      const k = Math.trunc((48 - b.timer) / 8);
      const speed = 320 + k * 145;
      b.projectiles.push({
        x: b.x + b.facing * 40 * SUB,
        y: b.y + 18 * SUB,
        vx: b.facing * speed,
        vy: -920 - (k % 2) * 180,
        life: 160,
        kind: "mucus",
      });
    }
    if (b.timer <= 0) { b.phase = "recover"; b.timer = recov; }
  } else if (b.phase === "slam" && b.timer <= 0) { b.phase = "recover"; b.timer = recov; }
  const pb = { x: Math.floor(p.x / SUB), y: Math.floor(p.y / SUB) + (p.crouched ? 8 : 0), w: 10, h: p.crouched ? 10 : 18 };
  const hurt = () => {
    if (b.invuln > 0 || p.dashTimer > 0) return;
    if (absorbHit(b)) { b.invuln = BOSS_RULES.invulnerability; events |= EV_BOSS_HURT; return; }
    b.playerHp--; b.invuln = BOSS_RULES.invulnerability; events |= EV_BOSS_HURT;
    p.vx = (p.x < b.x ? -1 : 1) * 900; p.vy = -700;
  };
  const nose = bossNose(b);
  if (nose) {
    const dx = Math.floor((oldX - b.x) / SUB);
    if (overlaps(pb, { ...nose, x: nose.x + Math.min(0, dx), w: nose.w + Math.abs(dx) })) hurt();
  }
  if (b.phase === "leap" || b.phase === "slam") { if (overlaps(pb, bossBody(b))) hurt(); }
  for (const shot of b.projectiles) {
    const old = shot.x; const oldY = shot.y;
    if (shot.kind === "mucus") shot.vy += 28;
    shot.x += shot.vx; shot.y += shot.vy; shot.life--;
    const radius = shot.kind === "wave" ? 6 : shot.kind === "mucus" ? 5 : 4;
    const box = { x: Math.floor(shot.x / SUB) - radius, y: Math.floor(shot.y / SUB) - radius, w: radius * 2, h: radius * 2 };
    if ((shot.kind === "spark" || shot.kind === "mucus") && p.attackTimer >= 3 && p.attackTimer <= 8 && hits(box)) { shot.life = 0; events |= EV_BOSS_HIT; }
    else if (overlaps(pb, { x: Math.floor(Math.min(old, shot.x) / SUB) - radius, y: Math.floor(Math.min(oldY, shot.y) / SUB) - radius, w: Math.ceil(Math.abs(old - shot.x) / SUB) + radius * 2, h: Math.ceil(Math.abs(oldY - shot.y) / SUB) + radius * 2 })) hurt();
    if (shot.x < arena.left * SUB || shot.x > arena.right * SUB || shot.y > arena.floor * SUB) shot.life = 0;
  }
  b.projectiles = b.projectiles.filter(s => s.life > 0);
  p.x = Math.max((arena.left + 6) * SUB, Math.min((arena.right - 16) * SUB, p.x));
  return { events, lethal: b.playerHp <= 0 };
}
export function hashBoss(b: BossState): string {
  return [b.phase, b.x, b.y, b.facing, b.timer, b.hp, b.playerHp, b.invuln, b.hitFlash, b.cycle, b.attack, b.targetX, b.stage, b.rep, b.transition ? 1 : 0,
    b.projectiles.map(s => `${s.x}:${s.y}:${s.vx}:${s.vy}:${s.life}:${s.kind}`).join(";")].join(":");
}