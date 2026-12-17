# Contributing to Knit SDK

Thank you for your interest in contributing to Knit SDK!

## Repository Structure

This repository contains the open-source client SDK packages for Knit:

- `packages/core` (`@webbel/knit-core`): Framework-agnostic API client, types, and store.
- `packages/editor` (`@webbel/knit-editor`): Independent Markdown editor (must not depend on `@webbel/knit-core` or `@webbel/knit-react`).
- `packages/react` (`@webbel/knit-react`): React hooks, headless primitives (`@webbel/knit-react/primitives`), default UI (`@webbel/knit-react/ui`), and Next.js helpers (`@webbel/knit-react/next`).
- `packages/cli` (`@webbel/knit-cli`): Command-line tool (`knit`) for people and AI agents. Depends only on `@webbel/knit-core`, `yaml`, and Node.js built-ins (enforced by `packages/cli/src/boundary.test.ts`).

### Architectural Boundaries

The layers and design rules are explained in [ARCHITECTURE.md](./ARCHITECTURE.md).

- Dependency direction is strictly unidirectional: `@webbel/knit-core` <- `@webbel/knit-react` / `@webbel/knit-cli`.
- `@webbel/knit-editor` has zero dependencies on `@webbel/knit-core` or `@webbel/knit-react`.
- Layer 1 (`@webbel/knit-react`, `@webbel/knit-react/primitives`, `@webbel/knit-react/next`) must never import from Layer 2 (`@webbel/knit-react/ui`), including `import type` / `export type`. This is enforced automatically by `packages/react/src/boundary.test.ts`.
- The default UI (`@webbel/knit-react/ui`) is a shortcut built from `@webbel/knit-react/primitives`. A site must be able to rebuild any default component from the primitives.
- Reader-facing text is resolved with the priority "prop -> `messages` -> default" (see `packages/react/src/utils/labels.ts`). Do not hard-code text in components.
- UI that appears only after an action (editors, the owner panel, modals) is loaded lazily with `import()` so that read-only sites do not download it on first load. `packages/react/src/components/KnitLazyLoading.test.ts` guards this.
- Error messages thrown by `@webbel/knit-core` are developer-facing English. User-facing text in `@webbel/knit-react` is always resolved from error codes via `messages.errorCodes`.

## Branching & Pull Requests

- `main` is the default, protected branch. Do not push directly to `main`.
- Create a topic branch from `main` using a descriptive prefix:
  - `feat/<short-description>`
  - `fix/<short-description>`
  - `docs/<short-description>`
  - `refactor/<short-description>`
  - `chore/<short-description>`
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages and PR titles (e.g. `fix(react): preserve cursor position on draft restore`).
- Pull requests are merged via **Squash and merge** after all CI checks pass.

## Local Setup & Quality Checks

```bash
npm install
npm run check
```

If you modify `packages/editor`, also run the real browser and Storybook tests:

```bash
npm run test:browser
npm run test:sb
```

If you modify UI components in `packages/react`, run:

```bash
npm run test:sb
```

## Releases

Releases follow [Semantic Versioning](https://semver.org/) and are published to npm automatically via GitHub Actions with npm provenance (`--provenance`) when a new version reaches `main`. The `vX.Y.Z` tag and the GitHub Release are created by the workflow.
