# Contributing to pinthread

Thanks for helping. Bug reports, small fixes and focused features are welcome.

## Setup

```bash
pnpm install
pnpm check   # lint, typecheck, test, build (the same as CI)
```

Node 20+ (22+ for `examples/server`) and pnpm 10.

## Guidelines

- Open an issue first for anything bigger than a bug fix, so we agree on the shape before you invest time.
- Keep changes small and focused: one concern per pull request, with tests (`vitest` + Testing Library).
- TypeScript strict, no `any`, explicit return types on exported functions. `pnpm format` must pass (Prettier).
- The library renders user text as text only. Do not introduce `dangerouslySetInnerHTML`.
- UI behaviour that depends on a real browser (modals, focus, animation) gets a check in `scripts/e2e-overlay.mjs` or a demo scenario in `examples/demo`.
- Use neutral example data (`example.com`, made-up names) in code, docs, tests and screenshots.

## Pull requests

Describe what changed and why, and link the issue. CI must be green. Maintainers squash-merge.

## Releases

The version in `package.json` follows semver. Notable changes go in [CHANGELOG.md](CHANGELOG.md).
