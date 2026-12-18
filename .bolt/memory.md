# Project memory

## Product intent & audience

- Web game (Vite + React, TanStack-flavored config) with a final boss "Dark / X Dream" featuring wing flap, wind cloth/cape, aura embers, particle FX.
- Audience includes players on mobile and battery-saver devices; bilingual UI (Arabic labels alongside English); user communicates in casual Saudi Arabic for game explanations.
- Has replay/speedrun support: deterministic integer physics, tick-rate simulation, replay logs, verification keys.

## Brand personality & voice

- Casual, friendly Saudi Arabic dialect used when explaining changes to the user; game UI uses Arabic labels (e.g. الرسوم الكاملة، الرسوم الهادئة).

## Visual design & UX direction

- Rich presentation-layer animation: flapping wings (sine-based), flowing wind cloth/cape streamers, aura embers, eye glow, move flourishes, arena ambience — all should be on by default, never gated by OS `prefers-reduced-motion`.
- Graphics quality is a user choice in the Settings modal: "Full" (default, all FX) vs "Calm/Performance" (reduced flourishes, better battery).
- Preference persisted in `localStorage` (key `xdm-graphics-quality`); motion state flows into renderer via `renderer.reducedMotion` fed from the stored setting, not the OS media query.

## Decisions, constraints & rationale

- Decoupled rendering motion from `window.matchMedia("(prefers-reduced-motion: reduce)")` in `src/components/game/GameCanvas.tsx` so system/battery-saver settings no longer freeze boss animations.
- Graphics quality lives in a dedicated preference module; consumed by `GameCanvas.tsx`, `render.ts`, `darkRender.ts`, `darkFx.ts`.
- Strict constraint: all animation changes confined to presentation/render layers; simulation (physics, hitboxes, tick rate, replay logs, speedrun verification) must remain untouched and deterministic.
- Build environment skips dev-only deps: any package imported by `vite.config.ts` must be in regular `dependencies`; `vite.config.ts` imports `defineConfig` from `@lovable.dev/vite-tanstack-config`.
- Node WASI experimental warnings in deployment logs are harmless noise.
- Do not store actual secret values; keep auth requirements/secure-storage references only.

## Open questions & assumptions

- No `.bolt/prompt` exists yet.
- Assumption: defaulting to full animations on all devices is acceptable (per user request); battery-conscious users opt into Calm mode manually.
- Product/design direction beyond the game (branding, broader pages) still not inferred.