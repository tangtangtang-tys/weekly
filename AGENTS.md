# Weekly repository guide

## Scope

- Current stage is `V1.0_DESKTOP`.
- Read `docs/周简_Codex开发执行提示词_V1.0.md` before development. It is the repository's development constraint.
- Do not expose login, cloud sync, admin, Web/PWA, mobile, team, approval, or billing features in V1.0.

## Architecture

- `apps/desktop`: Tauri 2 + Vue 3 desktop client.
- `packages/domain`: environment-independent business entities and rules.
- `packages/repository-contracts`: stable persistence contracts and shared contract tests.
- `packages/local-sqlite`: SQLite schema, migrations, backup/restore, and adapters.
- `packages/ai`, `packages/sync`, `packages/editor`, `packages/secure-credential`: external capability boundaries.
- UI and domain code must not execute SQL or import a concrete database driver.

## Commands

- Install: `pnpm install`
- Browser development: `pnpm dev`
- Desktop development: `pnpm tauri:dev`
- Format check: `pnpm format:check`
- Type check: `pnpm typecheck`
- Tests: `pnpm test`
- Frontend build: `pnpm build`
- Desktop build: `pnpm tauri:build`

## Completion

- Preserve local-first behavior and sync-ready entity fields.
- Add tests for domain rules and adapter contracts.
- Run type checking, tests, and relevant builds before handoff.
- Never commit, push, publish, or deploy unless explicitly requested.
