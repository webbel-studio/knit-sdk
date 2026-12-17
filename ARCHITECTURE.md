# Knit SDK Architecture

This is the source of truth for how the Knit SDK packages are layered and for the design rules the code follows. [AGENTS.md](./AGENTS.md) and [CONTRIBUTING.md](./CONTRIBUTING.md) give the short checklist; this file gives the reasons.

## Packages

| Package | Role |
| :--- | :--- |
| `@webbel/knit-core` | Framework-agnostic API client, authentication, state, types |
| `@webbel/knit-editor` | Markdown editor. Depends on neither `core` nor `react` |
| `@webbel/knit-react` | React hooks, primitives, default UI, Next.js helpers |
| `@webbel/knit-cli` | The `knit` command. Depends only on `core` and `yaml` |

Dependencies are one-way: `core` <- `react` / `cli`. `editor` imports neither. `react` may use `editor` (for the composer) but never the other way around.

## Layers inside `@webbel/knit-react`

The layers describe entry points of `@webbel/knit-react` (with `core` underneath). They are not a split between `core` and `react`.

| | Entry point | What it is |
| :--- | :--- | :--- |
| **Layer 1: foundation** | `@webbel/knit-react` (provider, hooks, `KnitMarkdown`), `/primitives`, `/next` | Behavior that must not break: API calls, authentication, state, permission checks, XSS-safe Markdown. Unstyled, text-free building blocks (`Composer.*`, `PostList.*`, `PostThread.*`, `PostDetail.*`, `Auth.*`, `SiteAdmin.*`, `Profile.*`, `Report.*`, `Moderation.*`). Fixes ship with `npm update`. |
| **Layer 2: default UI** | `/ui` | Ready-made components (`PostList`, `PostDetail`, `ThreadSection`, `PostEditor`, ...) with default text and styles. Customized with `className`, `--knit-*` CSS variables, and `components` props / `UIProvider`. |

Rules for the boundary:

- **Layer 1 never references Layer 2**, including `import type` / `export type`. Replaceable-UI slots (`components` props, `UIProvider`) live inside `/ui` only. Checked by `packages/react/src/boundary.test.ts`.
- **Layer 2 is a shortcut over Layer 1.** Every default component must be reproducible by composing the primitives, so a site can rebuild the same UI from the parts. Do not give a `/ui` component behavior that the primitives cannot express.
- **Logic lives in Layer 1** (hooks and `core`): listing and pagination, create / edit, drafts, replies, uploads, moderation. `/ui` stays a thin presentation layer that calls the same hooks. A bug fix or protocol change then reaches every site through `npm update`.
- **Do not bring Tailwind or shadcn/ui into `@webbel/knit-react`.** Keep its dependencies minimal. If a modal needs accessibility help, prefer a small, style-agnostic headless primitive.

## Text

- Reader-facing text is overridable by props. Resolve it with the priority **prop -> `messages` -> default** (`resolveLabel` / `resolveButtonLabel` in `packages/react/src/utils/labels.ts`). `null` hides text that may be hidden; a button label never ends up empty.
- Do not hard-code text in a component. Add a prop for any label a site may want to change. Text that shows only for a moment (such as a loading placeholder while code loads) may render nothing instead of adding a prop.
- Error messages from `core` and the CLI are developer-facing English. Visible text is chosen from the error code through `resolveKnitErrorMessage`; never render `err.message`.
- Do not store UI-language strings as data.

## Defaults

- **Do not make a host site's structure the default.** A default route such as `/posts` can send readers to a 404. If a link target (`backHref`, `postBasePath`, ...) is not passed, render no link or go back in history.
- **Do not add display items by default.** Items that change how the page looks (such as `showCommentCount` on a list) are off until the site turns them on, so Knit does not put unexpected information on a site's page.

## Styles

- No inline `style={{ ... }}`: it cannot express `:hover` or `@media`, and its specificity blocks the site's own CSS.
- Class names use the `.knit-*` namespace and theming uses `--knit-*` CSS variables, so Knit does not collide with the host styles.
- Zero-config: `/ui` components inject one `<style data-knit-styles>` on first render (`injectStyles={false}` opts out). `@webbel/knit-react` and `/primitives` alone inject nothing.
- For a strict CSP (`style-src` without `'unsafe-inline'`), import `@webbel/knit-react/styles.css` instead.
- `/ui` depends on no CSS or UI framework.

## Bundle size

Read-only sites must not download editing code on first load.

- In `/ui`, UI that appears only after an action (the editors, the owner panel, profile and report modals) is loaded with `import()`, never with a static `import` from a component that read-only pages render.
- Lazy-load only UI that is **not part of the first render** (it appears after a click or after the panel is opened). UI that is part of the first render, such as the comment box of a thread whose comments are open, must **not** be lazy: the server HTML is rendered before the chunk arrives, and the client's first render of the lazy part can differ from it (for example the submit button reads "authenticating" on the server but is already ready on the client), which causes a hydration mismatch.
- Users who can write get the editor prefetched before they click; read-only visitors do not.
- When you split a component into a new file, point the `/ui` export at the new file and do not re-export it from the old one: a re-export brings the static dependency back.
- `packages/react/src/components/KnitLazyLoading.test.ts` checks that lazy components are not statically imported. Add new lazy components to it.
- Public names and types do not change when a component is split.

Open question: `@webbel/knit-react` imports the editor's messages from `@webbel/knit-editor` at the root. It is about 4 kB, so it stays for now.
