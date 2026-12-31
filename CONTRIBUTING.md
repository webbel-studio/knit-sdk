# Contributing to Knit SDK

Thank you for your interest in contributing to Knit SDK!

## Repository Structure

This repository contains the open-source client SDK packages for Knit:

- `packages/core` (`@webbel/knit-core`): Framework-agnostic API client, types, and store.
- `packages/editor` (`@webbel/knit-editor`): Independent Markdown editor (must not depend on `@webbel/knit-core`, `@webbel/knit-react` or `@webbel/knit-solid`).
- `packages/ui-shared` (`@webbel/knit-ui-shared`): Framework-free UI text, styles, and Markdown pipeline shared by the React and Solid packages.
- `packages/react` (`@webbel/knit-react`): React hooks, headless primitives (`@webbel/knit-react/primitives`), default UI (`@webbel/knit-react/ui`), and Next.js helpers (`@webbel/knit-react/next`).
- `packages/solid` (`@webbel/knit-solid`): SolidJS provider, hooks, headless primitives (`@webbel/knit-solid/primitives`), default UI (`@webbel/knit-solid/ui`), and server helpers (`@webbel/knit-solid/server`).
- `packages/cli` (`@webbel/knit-cli`): Command-line tool (`knit`) for people and AI agents. Depends only on `@webbel/knit-core`, `yaml`, and Node.js built-ins (enforced by `packages/cli/src/boundary.test.ts`).

### Architectural Boundaries

The layers and design rules are explained in [ARCHITECTURE.md](./ARCHITECTURE.md).

- Dependency direction is strictly unidirectional: `@webbel/knit-core` <- `@webbel/knit-ui-shared` <- `@webbel/knit-react` / `@webbel/knit-solid`; `@webbel/knit-cli` depends on core only. `ui-shared` and `solid` import the editor only through `@webbel/knit-editor/core`.
- `@webbel/knit-editor` has zero dependencies on `@webbel/knit-core`, `@webbel/knit-react` or `@webbel/knit-solid`.
- Layer 1 (package root, `/primitives`, `/next` or `/server`) must never import from Layer 2 (`/ui`) in either framework package, including `import type` / `export type`. This is enforced automatically by the boundary tests.
- The default UI (`/ui`) is a shortcut built from the primitives. A site must be able to rebuild any default component from the primitives.
- Reader-facing text is resolved with the priority "prop -> `messages` -> default" (see `packages/ui-shared/src/labels.ts`; default text lives in `packages/ui-shared/src/messages.ts`). Do not hard-code text in components.
- UI that appears only after an action (editors, the owner panel, modals) is loaded lazily with `import()` so that read-only sites do not download it on first load. The `KnitLazyLoading` tests in both framework packages guard this.
- Error messages thrown by `@webbel/knit-core` are developer-facing English. User-facing text in `@webbel/knit-react` and `@webbel/knit-solid` is always resolved from error codes via `messages.errorCodes`.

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
