# Knit SDK: Instructions for AI Coding Agents

This repository holds the open-source client packages for Knit. Human contributors: see [CONTRIBUTING.md](./CONTRIBUTING.md). The reasons behind these rules are in [ARCHITECTURE.md](./ARCHITECTURE.md). This file gives the same rules in a form that is easy for an agent to follow.

## Packages

| Package | Role |
| :--- | :--- |
| `packages/core` (`@webbel/knit-core`) | Framework-agnostic API client, types, store |
| `packages/editor` (`@webbel/knit-editor`) | Markdown editor. Depends on neither `core` nor `react`; `./core` is framework-free |
| `packages/ui-shared` (`@webbel/knit-ui-shared`) | Framework-free UI text, styles and Markdown pipeline shared by `react` and `solid` |
| `packages/react` (`@webbel/knit-react`) | React hooks, `primitives`, default `ui`, `next` helpers |
| `packages/solid` (`@webbel/knit-solid`) | SolidJS provider, hooks, `primitives`, default `ui`, `server` helpers |
| `packages/cli` (`@webbel/knit-cli`) | The `knit` command. Depends only on `@webbel/knit-core` and `yaml` |

## Rules

- **Dependency direction is one-way:** `core` <- `ui-shared` <- `react` / `solid`; `cli` depends on `core` only. `editor` must not import `core`, `react` or `solid`; `ui-shared` and `solid` may import only `@webbel/knit-editor/core`, never the editor root (React). `ui-shared` must not import any framework. `cli` may import only `@webbel/knit-core`, `yaml` and Node built-ins (`packages/cli/src/boundary.test.ts`).
- **Layer 1 must not reference Layer 2.** `@webbel/knit-react`, `/primitives` and `/next` must never import from `@webbel/knit-react/ui`; the same holds for `@webbel/knit-solid`, `/primitives`, `/server` and `/ui`, including `import type` / `export type` (`packages/react/src/boundary.test.ts`, `packages/solid/src/boundary.test.ts`). Keep replaceable-UI slots (such as `components` props or `UIProvider`) inside `/ui`.
- **The default UI (`/ui`) is a shortcut over the primitives.** Every default component must be reproducible by composing the primitives, so a site can build the same thing from the parts. Do not give a `/ui` component behavior that the primitives cannot express.
- **Reader-facing text is overridable by props.** Resolve it with the priority "prop -> `messages` -> default" (`resolveLabel` / `resolveButtonLabel` in `packages/ui-shared/src/labels.ts`; default text lives in `packages/ui-shared/src/messages.ts`). Do not hard-code text in a component, and add a prop for any label a site may want to change. Text that appears only for a moment (such as a loading placeholder) may render nothing instead of adding a prop.
- **Keep read-only sites small.** In `/ui`, UI that appears only after an action (the editors, the owner panel, profile and report modals) must be loaded with `import()`, never with a static `import` from a component that read-only pages render. Do this only for UI that is not part of the first render. Server rendering and first paint must not change. When you split a component into a new file, point the `/ui` export at the new file and do not re-export it from the old one (a re-export brings the static dependency back). The `KnitLazyLoading` tests in both framework packages check this; add new lazy components to them.
- **No default site paths in UI.** Do not hard-code a host site's route (for example `/posts`) as a default. If a link target is not passed in, render no link, or go back in history.
- **Error messages are developer-facing English.** Messages thrown by `core` and `cli` are not shown to end users. In `react` and `solid`, resolve visible text from the error code through `resolveKnitErrorMessage` and never render `err.message`.
- **Do not store UI-language strings as data.**
- **Everything in `packages/` is in English:** code comments, tests, READMEs and error messages.
- **Do not add secrets, internal URLs, or details of the hosted backend.** This repository contains the client only.
- **A new error code the CLI can receive needs a fix hint** in `packages/cli/src/hints.ts`.
- **Public API changes** (exports, props, CSS variables, error codes) must be called out in the pull request description so the documentation can be updated.

## Before you open a pull request

```bash
npm install
npm run check          # lint, build, typecheck, unit tests
npm run check:pack     # the tarballs contain only dist, README, LICENSE, package.json
```

- Changed `packages/editor`: also run `npm run test:browser` and `npm run test:sb`.
- Changed UI in `packages/react`: also run `npm run test:sb`. `packages/solid` has no Storybook; its unit/component tests run in `npm run check`.
- Do not skip, disable or delete a failing test to make a check pass.
- Do not commit `node_modules`, `dist`, `.env*` or local build output.
- Branch from `main`. Use Conventional Commits for commits and PR titles (`fix(react): ...`). PRs are squash-merged.

## Using Knit in your own project

If you are an agent working in an application that uses Knit, not in this repository, run `knit guide` (from `@webbel/knit-cli`). It prints Markdown ready to paste into that project's `AGENTS.md`. Documentation: https://knit.webbel.net/docs and https://knit.webbel.net/llms.txt
