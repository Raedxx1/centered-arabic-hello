# Project memory

## Product intent & audience

- Vite + React (TanStack-flavored config) web app deployed via Bolt's build pipeline.
- Currently in debugging/deployment phase; user actively fixing build failures.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Not yet inferred.

## Decisions, constraints & rationale

- `vite.config.ts` imports `defineConfig` from `@lovable.dev/vite-tanstack-config`.
- Build environment skips dev-only dependencies: any package imported by `vite.config.ts` must live in regular `dependencies` (not `devDependencies`) or deployment installs fail with `ERR_MODULE_NOT_FOUND`.
- Node's WASI experimental warnings appear in deployment logs; harmless noise, not an error.

## Open questions & assumptions

- No `.bolt/prompt` exists yet.
- Product purpose, audience, and design direction still unknown.
- Assumption: deployment pipeline uses production-only installs; verify if similar missing-package errors recur.