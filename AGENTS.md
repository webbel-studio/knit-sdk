# Knit SDK: Instructions for AI Coding Agents

This repository holds the open-source client packages for Knit. Human contributors: see [CONTRIBUTING.md](./CONTRIBUTING.md). This file gives the same rules in a form that is easy for an agent to follow.

## Packages

| Package | Role |
| :--- | :--- |
| `packages/core` (`@webbel/knit-core`) | Framework-agnostic API client, types, store |
| `packages/editor` (`@webbel/knit-editor`) | Markdown editor. Depends on neither `core` nor `react` |
| `packages/react` (`@webbel/knit-react`) | React hooks, `primitives`, default `ui`, `next` helpers |
| `packages/cli` (`@webbel/knit-cli`) | The `knit` command. Depends only on `@webbel/knit-core` and `yaml` |

## Rules

- **Dependency direction is one-way:** `core` <- `react`. `editor` must not import `core` or `react`. `cli` may import only `@webbel/knit-core`, `yaml` and Node built-ins (`packages/cli/src/boundary.test.ts`).
- **Layer 1 must not reference Layer 2.** `@webbel/knit-react`, `/primitives` and `/next` must never import from `@webbel/knit-react/ui`, including `import type` / `export type` (`packages/react/src/boundary.test.ts`). Keep replaceable-UI slots (such as `components` props or `UIProvider`) inside `/ui`.
- **No default site paths in UI.** Do not hard-code a host site's route (for example `/posts`) as a default. If a link target is not passed in, render no link, or go back in history.
- **Error messages are developer-facing English.** Messages thrown by `core` and `cli` are not shown to end users. In `react`, resolve visible text from the error code through `resolveKnitErrorMessage` and never render `err.message`.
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
- Changed UI in `packages/react`: also run `npm run test:sb`.
- Do not skip, disable or delete a failing test to make a check pass.
- Do not commit `node_modules`, `dist`, `.env*` or local build output.
- Branch from `main`. Use Conventional Commits for commits and PR titles (`fix(react): ...`). PRs are squash-merged.

## Using Knit in your own project

If you are an agent working in an application that uses Knit, not in this repository, run `knit guide` (from `@webbel/knit-cli`). It prints Markdown ready to paste into that project's `AGENTS.md`. Documentation: https://knit.webbel.net/docs and https://knit.webbel.net/llms.txt
