import { paintKhashmrita, type BossPalette } from "./bossArt";
import { radialGlowCanvas, rasterizeGrid } from "./canvasCache";
import { fastCos, fastSin } from "./cosmeticMath";
import { bossNose, BOSS_RULES, type BossState, type BossArena } from "./boss";
import { cinematicLine, cinematicLineCount, type BossCinematic } from "./bossCinematic";
import { getSkinCanvas } from "./skinSprites";
import { skinById, type SkinId } from "./skins";
import { drawBossScenery } from "./bossScenery";

let palette: BossPalette | null = null;
function colors(): BossPalette {
  if (palette) return palette;
  const css = getComputedStyle(document.documentElement);
  const roles = ["ink", "skin", "skinLight", "skinShade", "cloth", "clothShade", "red", "redLight", "gold", "glow", "arena", "stone", "cloak", "cloakShade", "aura", "rage"] as const;
  palette = Object.fromEntries(roles.map(key => [key, css.getPropertyValue(`--boss-${key}`).trim()])) as unknown as BossPalette;
  return palette;
}
const sprites = new Map<string, HTMLCanvasElement>();
function sprite(b: BossState, frame: number, tint?: string) {
  const phase = Math.floor(frame / 5) % 8;
  const key = `${b.stage}:${b.phase}:${phase}`;
  let base = sprites.get(key);
  if (!base) {
    const grid = paintKhashmrita(b.phase, phase, colors(), b.stage);
    base = rasterizeGrid(grid.w, grid.h, (x, y) => grid.get(x, y));
    sprites.set(key, base);
  }
  if (!tint) return base;
  const tkey = `${key}:${tint}`;
  const cached = sprites.get(tkey); if (cached) return cached;
  const c = document.createElement("canvas"); c.width = base.width; c.height = base.height;
  const ctx = c.getContext("2d");
  if (ctx) { ctx.drawImage(base, 0, 0); ctx.globalCompositeOperation = "source-atop"; ctx.fillStyle = tint; ctx.fillRect(0, 0, c.width, c.height); }
  sprites.set(tkey, c); return c;
}
/** Cosmetic pseudo-random in [0,1) - renderer only, never touches the sim. */
const rnd = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
function drawAura(ctx: CanvasRenderingContext2D, b: BossState, frame: number) {
  if (b.phase === "defeated") return;
  const P = colors(); const enraged = b.stage === 2; const col = enraged ? P.rage : P.aura;
  const charge = b.phase === "windup" ? 0.3 : b.phase === "rush" ? 0.15 : 0;
  const pulse = 1 + fastSin(frame / (enraged ? 6 : 9)) * 0.08 + charge;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const auraGlow = radialGlowCanvas([[0, col], [1, "rgba(0,0,0,0)"]], 112);
  ctx.globalAlpha = enraged ? 0.44 : 0.32;
  ctx.drawImage(auraGlow, -38 * pulse, -46 - 56 * pulse, 76 * pulse, 112 * pulse);
  // Rising flame tongues around the silhouette
  ctx.fillStyle = col;
  const count = enraged ? 22 : 14;
  for (let i = 0; i < count; i++) {
    const speed = 0.8 + rnd(i) * 0.9;
    const t = ((frame * speed + i * 37) % 70) / 70;
    const x = fastSin(i * 2.3 + frame / 18) * (26 - t * 10) * pulse;
    const y = -4 - t * 96 * pulse;
    const s = (1 - t) * 3 + 1;
    ctx.globalAlpha = (1 - t) * 0.75;
    ctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), Math.ceil(s), Math.ceil(s));
  }
  // Orbiting crown sparks
  ctx.fillStyle = P.gold;
  for (let i = 0; i < 3; i++) {
    const a = frame / 22 + i * 2.094;
    ctx.globalAlpha = 0.5 + fastSin(a) * 0.4;
    ctx.fillRect(Math.round(fastCos(a) * 22), Math.round(-80 + fastSin(a) * 5), 2, 2);
  }
  ctx.restore();
}
function drawCharacter(ctx: CanvasRenderingContext2D, b: BossState, frame: number, scale = 1, floor?: number) {
  const P = colors();
  const bx = Math.round(b.x / 256), by = Math.round(b.y / 256 + 64);
  // Shadow stays on the floor and shrinks while airborne
  const height = floor === undefined ? 0 : Math.max(0, floor - by);
  const shadowScale = Math.max(0.35, 1 - height / 120);
  ctx.save(); ctx.fillStyle = P.ink; ctx.globalAlpha = 0.45 * shadowScale;
  ctx.beginPath(); ctx.ellipse(bx, (floor ?? by) + 1, 26 * scale * shadowScale, 3 * scale, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  const shake = b.phase === "windup" || b.phase === "barrage" ? Math.round(fastSin(frame * 2.7) * (b.stage === 2 ? 1.8 : 1)) : 0;
  ctx.save(); ctx.translate(bx + shake, by);
  ctx.scale(scale, scale);
  drawAura(ctx, b, frame);
  ctx.scale(b.facing, 1);
  // Squash & stretch
  if (b.phase === "slam") ctx.scale(1 + b.timer / 60, 1 - b.timer / 80);
  if (b.phase === "leap") { ctx.rotate(fastSin(frame / 7) * 0.12); ctx.scale(0.94, 1.06); }
  if (b.phase === "windup" || b.phase === "barrage") { const s = 1 + fastSin(frame / 3) * (b.stage === 2 ? 0.04 : 0.02); ctx.scale(s, 2 - s); }
  // Golden/crimson afterimages while rushing or leaping
  if (b.phase === "rush" || b.phase === "leap") {
    const ghost = sprite(b, frame, b.stage === 2 ? P.rage : P.aura);
    for (let i = 3; i >= 1; i--) { ctx.globalAlpha = 0.28 / i; ctx.drawImage(ghost, -33 - i * (b.phase === "rush" ? 15 : 6), -91 + (b.phase === "leap" ? i * 8 : 0)); }
    ctx.globalAlpha = 1;
  }
  const flashing = b.hitFlash > 0 && b.hitFlash % 4 < 2;
  ctx.drawImage(sprite(b, frame, flashing ? P.cloth : undefined), -33, -91);
  ctx.restore();
}
function drawFx(ctx: CanvasRenderingContext2D, arena: BossArena, b: BossState, frame: number) {
  const P = colors(); const x = b.x / 256, y = b.y / 256; const f = b.facing;
  const nose = { x: x + f * 28, y: y + 7 };
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  if (b.phase === "windup") {
    // Energy converging into the nose plus a closing ring
    const col = b.stage === 2 ? P.rage : P.gold;
    ctx.fillStyle = col;
    for (let i = 0; i < 12; i++) {
      const t = ((frame * 1.5 + i * 11) % 30) / 30;
      const a = i * 0.52 + frame / 30; const r = (1 - t) * 46;
      ctx.globalAlpha = t; ctx.fillRect(Math.round(nose.x + fastCos(a) * r), Math.round(nose.y + fastSin(a) * r), 2, 2);
    }
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.arc(nose.x, nose.y, 4 + (b.timer % 14) * 2.2, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.6 + fastSin(frame) * 0.3; ctx.beginPath(); ctx.arc(nose.x, nose.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  if (b.phase === "rush") {
    // Speed streaks and kicked dust
    ctx.strokeStyle = P.gold; ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const yy = y + 4 + i * 10 + fastSin(frame + i) * 2; const len = 30 + rnd(i + frame) * 40;
      ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(x - f * 22, yy); ctx.lineTo(x - f * (22 + len), yy); ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = P.clothShade;
    for (let i = 0; i < 6; i++) { const t = ((frame + i * 5) % 18) / 18; ctx.globalAlpha = (1 - t) * 0.6; ctx.beginPath(); ctx.arc(x - f * (10 + t * 34), arena.floor - 3 - t * 9, 2 + t * 5, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalCompositeOperation = "lighter";
    // Glowing nose spearhead
    ctx.fillStyle = P.aura; ctx.globalAlpha = 0.5 + fastSin(frame / 2) * 0.2;
    ctx.beginPath(); ctx.moveTo(nose.x + f * 14, nose.y); ctx.lineTo(nose.x - f * 6, nose.y - 8); ctx.lineTo(nose.x - f * 6, nose.y + 8); ctx.fill();
  }
  if (b.phase === "leap") {
    ctx.strokeStyle = P.aura; ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) { const t = ((frame + i * 6) % 18) / 18; ctx.globalAlpha = 1 - t; ctx.beginPath(); ctx.ellipse(x, y + 64 + t * 14, 10 + t * 18, 3 + t * 3, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = P.redLight; ctx.globalAlpha = 0.5 + fastSin(frame / 3) * 0.3;
    ctx.beginPath(); ctx.ellipse(b.targetX / 256, arena.floor - 1, 22, 4, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (b.phase === "slam") {
    // Shockwave ring, ground cracks and debris
    const t = (12 - b.timer) / 12;
    ctx.strokeStyle = P.gold; ctx.lineWidth = 3 * (1 - t) + 1; ctx.globalAlpha = 1 - t;
    ctx.beginPath(); ctx.ellipse(x, arena.floor - 2, 18 + t * 110, 4 + t * 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = (1 - t) * 0.35; ctx.fillStyle = P.aura; ctx.fillRect(arena.left, arena.floor - 6, arena.right - arena.left, 6);
    ctx.globalCompositeOperation = "source-over"; ctx.strokeStyle = P.ink; ctx.lineWidth = 1; ctx.globalAlpha = 1 - t;
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x, arena.floor - 1); ctx.lineTo(x + d * 14, arena.floor - 4); ctx.lineTo(x + d * 26, arena.floor - 1); ctx.lineTo(x + d * 40, arena.floor - 3); ctx.stroke(); }
    ctx.fillStyle = P.stone;
    for (let i = 0; i < 10; i++) { const vx = (rnd(i) - 0.5) * 9, vy = -3 - rnd(i + 7) * 4; const k = t * 12; ctx.fillRect(Math.round(x + vx * k), Math.round(arena.floor - 3 + vy * k + 0.35 * k * k), 3, 3); }
  }
  if (b.phase === "sneeze") {
    const burst = b.timer >= 28 || (b.stage === 2 && b.timer <= 17 && b.timer >= 10);
    if (burst) {
      const t = b.timer >= 28 ? (36 - b.timer) / 8 : (17 - b.timer) / 7;
      ctx.fillStyle = b.stage === 2 ? "#7cf266" : P.glow; ctx.globalAlpha = (1 - t) * 0.7;
      ctx.beginPath(); ctx.moveTo(nose.x, nose.y); ctx.lineTo(nose.x + f * (20 + t * 70), nose.y - 20 - t * 30); ctx.lineTo(nose.x + f * (20 + t * 70), nose.y + 20 + t * 30); ctx.fill();
      ctx.globalAlpha = 1 - t; ctx.beginPath(); ctx.arc(nose.x, nose.y, 6 + t * 10, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = b.stage === 2 ? "#c9ff78" : P.glow;
      for (let i = 0; i < 5; i++) { const t = ((frame + i * 7) % 20) / 20; ctx.globalAlpha = (1 - t) * 0.6; ctx.beginPath(); ctx.arc(nose.x + f * t * 10, nose.y - t * 14, 1.5 + t * 2, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  if (b.phase === "barrage") {
    // Rapid nostril flare and upward mucus spray
    const pulse = (52 - b.timer) % 8;
    ctx.fillStyle = "#c9ff78";
    ctx.globalAlpha = pulse < 4 ? 0.85 : 0.35;
    ctx.beginPath(); ctx.arc(nose.x, nose.y - 6, 4 + pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#7cf266";
    for (let i = 0; i < 6; i++) {
      const t = ((frame * 1.4 + i * 9) % 24) / 24;
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.fillRect(Math.round(nose.x + f * t * 22), Math.round(nose.y - 6 - t * 24 + t * t * 12), 3, 3);
    }
  }
  // Enraged Phase 2 steam puffs & dripping mucus droplets from his nose
  if (b.stage === 2 && b.phase !== "defeated" && b.phase !== "dormant") {
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < 3; i++) {
      const age = (frame + i * 11) % 26;
      const t = age / 26;
      ctx.fillStyle = i === 0 ? "#c9ff78" : "#7cf266";
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.fillRect(Math.round(nose.x + f * (2 + t * 6) - (b.phase === "rush" ? f * t * 18 : 0)), Math.round(nose.y + 4 + t * t * 18), 2, 3);
    }
    if (b.phase === "recover" || b.phase === "windup") {
      for (const side of [-1, 1]) {
        const age = (frame + (side > 0 ? 7 : 0)) % 18;
        const t = age / 18;
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = (1 - t) * 0.45;
        ctx.beginPath();
        ctx.arc(nose.x - f * 4 + side * t * 12, nose.y - 4 - t * 14, 2 + t * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (b.hitFlash > 0) {
    // Impact star burst
    const t = (18 - b.hitFlash) / 18; ctx.strokeStyle = P.cloth; ctx.lineWidth = 2; ctx.globalAlpha = 1 - t;
    for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.3; ctx.beginPath(); ctx.moveTo(x + fastCos(a) * (6 + t * 20), y + 30 + fastSin(a) * (6 + t * 20)); ctx.lineTo(x + fastCos(a) * (12 + t * 34), y + 30 + fastSin(a) * (12 + t * 34)); ctx.stroke(); }
  }
  if (b.phase === "defeated") {
    ctx.fillStyle = P.gold;
    for (let i = 0; i < 3; i++) { const a = frame / 12 + i * 2.094; const sx = x + fastCos(a) * 14, sy = y + 10 + fastSin(a) * 4; ctx.globalAlpha = 0.9; ctx.fillRect(Math.round(sx) - 1, Math.round(sy) - 3, 2, 6); ctx.fillRect(Math.round(sx) - 3, Math.round(sy) - 1, 6, 2); }
  }
  ctx.restore();
}
export function drawBossArena(ctx: CanvasRenderingContext2D, arena: BossArena, b: BossState, frame: number, reduced = false) {
  const P = colors();
  ctx.save();
  drawBossScenery(ctx, arena, b, frame, reduced);
  ctx.fillStyle = P.gold; ctx.globalAlpha = .25; ctx.fillRect(arena.left, arena.floor - 1, arena.right - arena.left, 1); ctx.globalAlpha = 1;
  if (b.phase !== "dormant" && b.phase !== "defeated") {
    // The visible exit seal matches the simulation's arena clamp.
    for (const x of [arena.left + 4, arena.right - 6]) { ctx.fillStyle = P.redLight; ctx.globalAlpha = .6; ctx.fillRect(x, 0, 2, arena.floor); }
    ctx.globalAlpha = 1;
  }
  const warning = bossNose(b, true);
  if (b.phase === "windup") {
    ctx.strokeStyle = b.stage === 2 ? P.rage : P.gold; ctx.setLineDash([3, 3]);
    if (b.attack === 0 && warning) { ctx.strokeRect(arena.left + 5, warning.y, arena.right - arena.left - 10, warning.h); }
    if (b.attack === 1) { ctx.fillStyle = P.redLight; ctx.globalAlpha = .22; ctx.fillRect(b.targetX / 256 - 20, 0, 40, arena.floor); ctx.globalAlpha = 1; ctx.strokeRect(b.targetX / 256 - 20, arena.floor - 5, 40, 4); }
    if (b.attack === 2) { for (const dy of [-50, 0, 50]) { ctx.beginPath(); ctx.moveTo(b.x / 256, b.y / 256 + 26); ctx.lineTo(b.x / 256 + b.facing * 160, b.y / 256 + 26 + dy); ctx.stroke(); } }
    if (b.attack === 3) {
      ctx.strokeStyle = "#7cf266";
      for (const arcX of [60, 120, 180]) {
        ctx.beginPath();
        ctx.moveTo(b.x / 256 + b.facing * 40, b.y / 256 + 18);
        ctx.quadraticCurveTo(b.x / 256 + b.facing * (40 + arcX * 0.5), b.y / 256 - 50, b.x / 256 + b.facing * (40 + arcX), arena.floor - 4);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.fillStyle = b.stage === 2 ? P.redLight : P.gold; ctx.font = "bold 10px Cairo"; ctx.textAlign = "center";
    const labels = b.stage === 2
      ? ["الاندفاع المزدوج!", "الزلزال المخاطي!", "العطسة البركانية!", "عاصفة المخاط!"]
      : ["اندفاع الخشم", "دقّة الهيبة", "العطسة الملكية"];
    ctx.fillText(labels[b.attack] ?? "", b.x / 256, b.y / 256 - 22);
  }
  for (const shot of b.projectiles) {
    const x = shot.x / 256; const y = shot.y / 256; const dir = Math.sign(shot.vx) || 1;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    if (shot.kind === "wave") {
      // Golden crescent shock wave with trailing embers
      const waveGlow = radialGlowCanvas([[0, P.aura], [1, "rgba(0,0,0,0)"]], 32);
      ctx.globalAlpha = 0.7; ctx.drawImage(waveGlow, x - 16, y - 16, 32, 32);
      ctx.globalAlpha = 1; ctx.fillStyle = P.gold;
      const h = 9 + fastSin(frame / 2) * 2;
      ctx.beginPath(); ctx.moveTo(x + dir * 6, y + 5); ctx.quadraticCurveTo(x + dir * 2, y - h * 1.6, x - dir * 6, y + 5); ctx.quadraticCurveTo(x, y - h * 0.4, x + dir * 6, y + 5); ctx.fill();
      for (let i = 1; i <= 4; i++) { ctx.globalAlpha = 0.5 / i; ctx.fillRect(x - dir * i * 7, y + 2 - ((frame + i) % 3) * 2, 2, 2); }
    } else if (shot.kind === "mucus") {
      // Glossy green-lime snot/mucus glob with trailing droplets (slash-parryable)
      ctx.globalCompositeOperation = "source-over";
      const slimeGlow = radialGlowCanvas([[0, "rgba(124,242,102,0.55)"], [1, "rgba(0,0,0,0)"]], 24);
      ctx.drawImage(slimeGlow, x - 12, y - 12, 24, 24);
      for (let i = 1; i <= 3; i++) {
        ctx.globalAlpha = 0.55 / i; ctx.fillStyle = "#7cf266";
        ctx.fillRect(Math.round(x - shot.vx / 256 * i * 1.3) - 2, Math.round(y - shot.vy / 256 * i * 1.3) - 2, 4 - i, 4 - i);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#1d4d25"; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#7cf266"; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#d9ff9e"; ctx.fillRect(Math.round(x - 2), Math.round(y - 3), 3, 2);
    } else {
      // Spinning glow orb with a comet tail
      for (let i = 1; i <= 5; i++) { ctx.globalAlpha = 0.35 / i; ctx.fillStyle = P.glow; ctx.beginPath(); ctx.arc(x - shot.vx / 256 * i * 1.6, y - shot.vy / 256 * i * 1.6, 5 - i * 0.6, 0, Math.PI * 2); ctx.fill(); }
      const orbGlow = radialGlowCanvas([[0, P.cloth], [0.4, P.glow], [1, "rgba(0,0,0,0)"]], 20);
      ctx.globalAlpha = 1; ctx.drawImage(orbGlow, x - 9, y - 9, 18, 18);
      ctx.strokeStyle = P.cloth; ctx.lineWidth = 1; const a = frame / 4;
      ctx.beginPath(); ctx.moveTo(x + fastCos(a) * 6, y + fastSin(a) * 6); ctx.lineTo(x - fastCos(a) * 6, y - fastSin(a) * 6); ctx.stroke();
    }
    ctx.restore();
  }
  drawFx(ctx, arena, b, frame);
  drawCharacter(ctx, b, frame, 1, arena.floor);
  ctx.restore();
}
export function drawBossHud(ctx: CanvasRenderingContext2D, b: BossState) {
  if (b.phase === "dormant" || b.phase === "defeated") return;
  const P = colors(); ctx.save();
  ctx.fillStyle = P.ink; ctx.globalAlpha = .85; ctx.fillRect(114, 8, 252, 36); ctx.globalAlpha = 1;
  ctx.textAlign = "center"; ctx.font = "bold 11px Cairo"; ctx.fillStyle = b.stage === 2 ? P.redLight : P.cloth;
  ctx.fillText(b.stage === 2 ? "خشمريتا • الغضب المخاطي (الطور ٢)" : "خشمريتا • سيّد الشمّ (الطور ١)", 240, 22);
  ctx.fillStyle = P.stone; ctx.fillRect(124, 29, 232, 5);
  ctx.fillStyle = b.stage === 2 ? P.redLight : P.gold; ctx.fillRect(124, 29, Math.ceil(232 * b.hp / BOSS_RULES.health), 5);
  ctx.fillStyle = P.cloth; ctx.fillRect(124 + Math.round(232 * BOSS_RULES.phase2Hp / BOSS_RULES.health), 27, 1, 9);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < b.playerHp ? P.glow : P.stone;
    ctx.beginPath(); ctx.moveTo(25 + i * 14, 42); ctx.lineTo(30 + i * 14, 47); ctx.lineTo(25 + i * 14, 54); ctx.lineTo(20 + i * 14, 47); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function wrap(ctx: CanvasRenderingContext2D, text: string): string[] {
  const lines: string[] = []; let line = "";
  for (const word of text.split(" ")) { const next = line ? `${line} ${word}` : word; if (ctx.measureText(next).width > 418 && line) { lines.push(line); line = word; } else line = next; }
  if (line) lines.push(line); return lines;
}
export function drawBossCinematic(ctx: CanvasRenderingContext2D, scene: BossCinematic, b: BossState, skinId: SkinId, original: HTMLCanvasElement, reduced = false, width = 480, height = 270) {
  const P = colors(); const time = scene.elapsed / 1000; const line = cinematicLine(scene);
  ctx.save(); ctx.fillStyle = P.ink; ctx.globalAlpha = .72; ctx.fillRect(0, 0, width, height); ctx.globalAlpha = 1;
  ctx.translate((width - 480) / 2, (height - 270) / 2);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 34, 480, 155); ctx.clip();
  drawBossScenery(ctx, { left: 0, right: 480, floor: 189 }, b, Math.floor(time * 60), reduced);
  if (scene.kind === "phase2") {
    ctx.fillStyle = P.rage;
    ctx.globalAlpha = 0.14 + (reduced ? 0 : Math.abs(fastSin(time * 4)) * 0.12);
    ctx.fillRect(0, 34, 480, 155);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  ctx.strokeStyle = scene.kind === "phase2" ? P.redLight : P.gold; ctx.lineWidth = 1; ctx.strokeRect(20, 43, 440, 138);
  // Animated character close-up: lunge entrance, angry phase-2 rage, or embarrassed defeat.
  const entrance = scene.kind === "defeat" || scene.kind === "phase2" ? 1 : Math.min(1, scene.elapsed / 1300);
  const motion = reduced ? 0 : fastSin(time * (scene.kind === "phase2" ? 6 : 3)) * 2;
  const cinematicBoss: BossState = {
    ...b,
    stage: scene.kind === "phase2" ? 2 : b.stage,
    phase: scene.kind === "defeat" ? "defeated" : scene.kind === "phase2" ? "barrage" : "recover",
    x: (342 + (1 - entrance) * 180) * 256,
    y: (91 + motion) * 256,
    facing: -1,
    hitFlash: 0,
  };
  drawCharacter(ctx, cinematicBoss, Math.floor(time * 60), 1.55);
  const player = getSkinCanvas(skinById(skinId), { st: scene.kind === "intro" && scene.lineIndex < 2 ? "idle" : "brake", ph: Math.floor(time * 6) % 8 }) ?? original;
  ctx.drawImage(player, 78, 114 + motion / 2, 48, 48);
  ctx.textAlign = "center"; ctx.fillStyle = scene.kind === "phase2" ? P.redLight : P.gold; ctx.font = "bold 16px Cairo";
  ctx.fillText(scene.kind === "intro" ? "خشمريتا" : scene.kind === "phase2" ? "خشمريتا • الطور الثاني!" : "سقط سيّد الشمّ", 240, 26);
  ctx.font = "bold 9px Cairo"; ctx.fillStyle = P.clothShade; ctx.fillText(scene.kind === "intro" ? "الثأر… وله ريحة" : scene.kind === "phase2" ? "انفجر الزكام… وبدأ الغضب الحقيقي!" : "انهزم الخشم… والكرامة بعد", 240, 182);
  ctx.fillStyle = P.ink; ctx.fillRect(0, 190, 480, 80);
  ctx.direction = "rtl"; ctx.textAlign = "right"; ctx.font = "bold 10px Cairo"; ctx.fillStyle = P.gold; ctx.fillText(line.speaker, 451, 207);
  ctx.fillStyle = P.cloth; ctx.font = "bold 11px Cairo";
  wrap(ctx, line.text).forEach((text, i) => ctx.fillText(text, 451, 226 + i * 17));
  ctx.fillStyle = scene.kind === "phase2" ? P.redLight : P.gold; ctx.globalAlpha = .6; ctx.fillRect(28, 263, 424 * (scene.lineIndex + 1) / cinematicLineCount("khashmrita", scene.kind), 1);
  ctx.restore();
}
