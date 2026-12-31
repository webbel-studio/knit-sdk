# Knit SDK Architecture

This is the source of truth for how the Knit SDK packages are layered and for the design rules the code follows. [AGENTS.md](./AGENTS.md) and [CONTRIBUTING.md](./CONTRIBUTING.md) give the short checklist; this file gives the reasons.

## Packages

| Package | Role |
| :--- | :--- |
| `@webbel/knit-core` | Framework-agnostic API client, authentication, state, types |
| `@webbel/knit-editor` | Markdown editor. Depends on neither `core` nor `react`; `react` / `react-dom` are optional peers (only the root entry and `./headless` need them, `./core` is React-free) |
| `@webbel/knit-ui-shared` | Framework-free UI text (`messages`), error-message resolution, formatting helpers, `knit.css`, and the sanitized Markdown pipeline. Depends on `core`, `editor/core` and `editor/locales/*` |
| `@webbel/knit-react` | React hooks, primitives, default UI, Next.js helpers |
| `@webbel/knit-solid` | SolidJS hooks, primitives, default UI, SolidStart helpers (`/server`) |
| `@webbel/knit-cli` | The `knit` command. Depends only on `core` and `yaml` |

Dependencies are one-way: `core` <- `ui-shared` <- `react` / `solid`, and `core` <- `cli`. `editor` imports neither `core` nor a framework package; `ui-shared` uses only `editor/core` and the language packs under `editor/locales/*`. `react` / `solid` may use `editor` (for the composer) but never the other way around. **Reader-facing text, the stylesheet, and the Markdown-to-hast pipeline live in `ui-shared`** and are edited there, not copied into a framework package; `react` and `solid` re-export them under the same public names. The framework-neutral server helpers (the BFF proxy handler and the SSR client) live in `@webbel/knit-core/server`; `react/next` and `solid/server` are thin wrappers that only add framework-specific env var fallbacks.

## Layers inside the framework packages

The layers describe entry points of `@webbel/knit-react` and `@webbel/knit-solid` (with `core` underneath). They are not a split between `core` and a framework package. The two packages expose the same names and behavior; only the framework idioms differ (see "SolidJS idioms" below).

| | Entry point | What it is |
| :--- | :--- | :--- |
| **Layer 1: foundation** | package root (provider, hooks, `KnitMarkdown`), `/primitives`, `/next` (React) or `/server` (Solid) | Behavior that must not break: API calls, authentication, state, permission checks, XSS-safe Markdown. Unstyled, text-free building blocks (`Composer.*`, `PostList.*`, `PostThread.*`, `PostDetail.*`, `Auth.*`, `SiteAdmin.*`, `Profile.*`, `Report.*`, `Moderation.*`). Fixes ship with `npm update`. |
| **Layer 2: default UI** | `/ui` | Ready-made components (`PostList`, `PostDetail`, `ThreadSection`, `PostEditor`, ...) with default text and styles. Customized with `className`, `--knit-*` CSS variables, and `components` props / `UIProvider`. |

Rules for the boundary:

- **Layer 1 never references Layer 2**, including `import type` / `export type`. Replaceable-UI slots (`components` props, `UIProvider`) live inside `/ui` only. Checked by `packages/react/src/boundary.test.ts` and `packages/solid/src/boundary.test.ts`.
- **Layer 2 is a shortcut over Layer 1.** Every default component must be reproducible by composing the primitives, so a site can rebuild the same UI from the parts. Do not give a `/ui` component behavior that the primitives cannot express.
- **Logic lives in Layer 1** (hooks and `core`): listing and pagination, create / edit, drafts, replies, uploads, moderation. `/ui` stays a thin presentation layer that calls the same hooks. A bug fix or protocol change then reaches every site through `npm update`.
- **Do not bring Tailwind or shadcn/ui into `@webbel/knit-react` or `@webbel/knit-solid`.** Keep its dependencies minimal. If a modal needs accessibility help, prefer a small, style-agnostic headless primitive.

## Text

- Reader-facing text is overridable by props. Resolve it with the priority **prop -> `messages` -> default** (the generic `resolveLabel` / `resolveButtonLabel` in `packages/ui-shared/src/labels.ts`, wrapped with the framework's node type, e.g. `packages/react/src/utils/labels.ts`). `null` hides text that may be hidden; a button label never ends up empty.
- Do not hard-code text in a component. Add a prop for any label a site may want to change. Text that shows only for a moment (such as a loading placeholder while code loads) may render nothing instead of adding a prop.
- Error messages from `core` and the CLI are developer-facing English. Visible text is chosen from the error code through `resolveKnitErrorMessage`; never render `err.message`.
- Do not store UI-language strings as data.

## Defaults

- **Do not make a host site's structure the default.** A default route such as `/posts` can send readers to a 404. If a link target (`backHref`, `postBasePath`, ...) is not passed, render no link or go back in history.
- **Do not add display items by default.** Items that change how the page looks (such as `showCommentCount` on a list) are off until the site turns them on, so Knit does not put unexpected information on a site's page.

## Styles

- No inline `style={{ ... }}`: it cannot express `:hover` or `@media`, and its specificity blocks the site's own CSS.
- Class names use the `.knit-*` namespace and theming uses `--knit-*` CSS variables, so Knit does not collide with the host styles.
- Default styles are not placed in a cascade layer, so Knit's class selectors beat unlayered element selectors on the host site (such as `a {}` or `button {}`). Variable defaults are wrapped in `:where()` (zero specificity) so host `:root` and wrapper overrides win regardless of load order.
- The colors of links, buttons and inputs (`color`, `background`, `border-color`, `text-decoration`) use `html body .knit-*` (0,1,2), or `html body .knit-markdown a` (0,1,3) for links without a class of their own. They beat host rules such as `a:link`, `button:hover` and `input[type="text"]` (0,1,1), and still lose to a scoped override such as `.my-area .knit-*` (0,2,0). Give modifier classes that change these colors the same prefix, and do not go higher in the default state.
- Styles injected on the client go first in `<head>`, so the site's own stylesheets win on equal specificity. The order is not guaranteed for server-rendered styles.
- Zero-config: `/ui` components inject one `<style data-knit-styles>` on first render (`injectStyles={false}` opts out). The package roots and `/primitives` alone inject nothing.
- For a strict CSP (`style-src` without `'unsafe-inline'`), import `@webbel/knit-react/styles.css` or `@webbel/knit-solid/styles.css` instead.
- `/ui` depends on no CSS or UI framework.

## Bundle size

Read-only sites must not download editing code on first load.

- In `/ui`, UI that appears only after an action (the editors, the owner panel, profile and report modals) is loaded with `import()`, never with a static `import` from a component that read-only pages render.
- Lazy-load only UI that is **not part of the first render** (it appears after a click or after the panel is opened). UI that is part of the first render, such as the comment box of a thread whose comments are open, must **not** be lazy: the server HTML is rendered before the chunk arrives, and the client's first render of the lazy part can differ from it (for example the submit button reads "authenticating" on the server but is already ready on the client), which causes a hydration mismatch.
- Users who can write get the editor prefetched before they click; read-only visitors do not.
- When you split a component into a new file, point the `/ui` export at the new file and do not re-export it from the old one: a re-export brings the static dependency back.
- `packages/react/src/components/KnitLazyLoading.test.ts` and its Solid counterpart check that lazy components are not statically imported. Add new lazy components to it.
- Public names and types do not change when a component is split.

Open question: `@webbel/knit-ui-shared` imports the editor's messages from `@webbel/knit-editor/core`. It is about 4 kB, so it stays for now.


## SolidJS idioms and build formats

`@webbel/knit-solid` mirrors the React API names (`KnitProvider`, `useKnit*`, `PostList`, ...). The intentional differences are the ones Solid requires:

- Hooks return a getter object with the React field names. Destructuring it loses reactivity, so read fields inside JSX, effects or memos. Scalar hooks (`useKnitLocale`, `useKnitSite`, ...) return an accessor instead.
- Hook options accept a plain object or an accessor, so a changing space or post is followed.
- Primitive render props are function children receiving the same getter object.
- Components take `class` (and also accept `className`, merged, for copy-paste parity).
- Server helpers live at `/server`, not `/next`: they only need fetch `Request`/`Response`, so they work in SolidStart API routes and other fetch-based servers. Public env fallbacks are `VITE_KNIT_*`; the secret key is never read from a `VITE_` name.
- Fetching uses signals and effects, not `createResource`, so pagination, optimistic updates and session-change refetches keep the React state machine's shape.
- Markdown renders the sanitized hast tree directly (no `innerHTML`; raw and comment nodes are dropped), with the same pipeline and schema as React.

Solid JSX compiles differently for DOM, SSR and hydration, so the package ships three forms per file (no bundling, which keeps lazy chunks separate): JSX-preserved source under the `solid` export condition (for `vite-plugin-solid` / SolidStart), precompiled DOM+hydratable under `browser`, and precompiled SSR+hydratable under `node`, plus TypeScript declarations. `/server` contains no JSX and ships plain JS only.

The peer range is `solid-js ^1.9.0`: SolidStart and `vite-plugin-solid` currently target Solid 1.9, so that is where buildable sites are. Solid 2 changes async, Suspense and store idioms; it is a follow-up, and the peer range stops it from being installed silently and breaking at runtime.

There is no Solid Storybook: Storybook has no official Solid framework, so the Solid UI is covered by component tests and by end-to-end tests against the demo instead.
