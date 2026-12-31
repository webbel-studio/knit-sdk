# @webbel/knit-solid

SolidJS and SolidStart SDK, headless primitives, and default UI components for Knit.
It mirrors `@webbel/knit-react`: the same component and hook names, the same default
texts and styles, and the same three layers (provider/hooks, primitives, default UI).

## Install

```bash
npm install @webbel/knit-solid solid-js
```

Requires `solid-js` `^1.9.0`. Solid 2 is not supported yet: SolidStart and
`vite-plugin-solid` currently target Solid 1.9, and the peer range stops Solid 2
from being installed silently and breaking at runtime.

## Usage

```tsx
import { KnitProvider } from "@webbel/knit-solid";
import { PostList } from "@webbel/knit-solid/ui";

export default function Blog() {
  return (
    <KnitProvider
      publishableKey={import.meta.env.VITE_KNIT_PUBLISHABLE_KEY}
      apiUrl={import.meta.env.VITE_KNIT_API_URL}
    >
      <PostList space="default" />
    </KnitProvider>
  );
}
```

On SolidStart, relay browser requests through your own origin so the session stays
in an HttpOnly cookie, and render posts on the server with the server client:

```ts
// src/routes/api/knit/[...knit].ts
import { createKnitHandler } from "@webbel/knit-solid/server";

const handler = createKnitHandler();

export const GET = handler.handle;
export const POST = handler.handle;
export const PUT = handler.handle;
export const PATCH = handler.handle;
export const DELETE = handler.handle;
```

`handler.handle` takes a SolidStart event (`{ request, params }`), dispatches on the request method,
and can be exported unbound. `handler.GET` / `POST` / ... remain for runtimes that use the
`(request, { params })` shape. Read the secret key from `KNIT_SECRET_KEY` only, never from `VITE_*`.

## Entry points

- `@webbel/knit-solid`: provider, hooks, `KnitMarkdown`, and re-exports from `@webbel/knit-core`
- `@webbel/knit-solid/primitives`: unstyled compound components (`Composer.*`, `PostList.*`, `PostThread.*`, `Auth.*`, `SiteAdmin.*`, ...)
- `@webbel/knit-solid/ui`: zero-config default UI (`PostList`, `PostDetail`, `ThreadSection`, `PostEditor`, `OwnerPanel`, `NotificationBell`, ...), with `UIProvider` for replacing parts
- `@webbel/knit-solid/server`: server helpers for SolidStart API routes and any fetch-based runtime (`createKnitHandler`, `createKnitServerClient`, `generateKnitPostMetadata`)
- `@webbel/knit-solid/locales/ja`: the Japanese language pack (`KNIT_MESSAGES_JA`, editor included); pass it to `messages`, with your own wording after it: `messages={[KNIT_MESSAGES_JA, siteMessages]}`
- `@webbel/knit-solid/locales/hu`: the Hungarian language pack (`KNIT_MESSAGES_HU`, editor included)
- `@webbel/knit-solid/styles.css`: static stylesheet (for strict CSP; otherwise the UI injects its styles)
- `@webbel/knit-solid/knit-sw.js`: the Service Worker for Web Push

## Subscriptions

`SubscriptionButton` and `SubscriptionList` are in `/primitives`, and the default UI shows them where the site's plan and settings allow. For Web Push, serve `knit-sw.js` from your site (copy `node_modules/@webbel/knit-solid/dist/knit-sw.js` to `public/knit-sw.js`) and pass `serviceWorkerPath="/knit-sw.js"` to `KnitProvider`.

Layer 1 (root, `/primitives`, `/server`) never imports Layer 2 (`/ui`), and UI that
only appears after an action (the editor, the owner panel, modals) is loaded lazily,
so read-only pages do not download editing code.

The package ships JSX-preserved sources for the `solid` export condition (used by
`vite-plugin-solid` and SolidStart) and precompiled browser (DOM + hydratable) and
server (SSR + hydratable) builds for everything else, plus TypeScript declarations.

## Differences from the React package

The names and behavior match `@webbel/knit-react`; only the framework idioms differ:

- Hooks return a getter object with the React field names. **Do not destructure it** —
  read fields inside JSX, effects or memos, or reactivity is lost. Scalar hooks
  (`useKnitLocale`, `useKnitSite`, ...) return an accessor instead.
- Hook options accept a plain object or an accessor.
- Primitive render props are function children receiving the same getter object.
- Components take `class`; `className` is also accepted and merged.
- Server helpers are at `/server`, not `/next`.

## Server helpers and environment variables

`createKnitHandler` and `createKnitServerClient` read their configuration from explicit options first, then from environment variables:

| Value | Environment variables (in order) |
| :--- | :--- |
| API URL | `KNIT_API_URL`, `VITE_KNIT_API_URL` |
| Publishable key | `KNIT_PUBLISHABLE_KEY`, `VITE_KNIT_PUBLISHABLE_KEY` |
| Secret key (strict-mode sites only) | `KNIT_SECRET_KEY` |
| Site origin | `KNIT_SITE_ORIGIN` |

Prefer the `KNIT_*` names: they stay on the server. Vite exposes every `VITE_*` variable to browser code, so use that prefix only for values that are public anyway. **Never put the secret key in a `VITE_*` variable**; it is read from `KNIT_SECRET_KEY` only.

## Documentation

- SolidJS guide: https://knit.webbel.net/docs/solid
- Quickstart: https://knit.webbel.net/docs/quickstart
- Client API: https://knit.webbel.net/docs/client
- LLMs index: https://knit.webbel.net/llms.txt

## Known limitations

- **`moduleResolution: "nodenext"` / `"node16"`**: the generated `.d.ts` files use extensionless
  relative imports (`from "./foo"`), which those resolution modes reject in a type-checked
  consumer. This applies to all Knit packages (core, editor, react, solid), not only this one.
  Use `moduleResolution: "bundler"` (what Vite and SolidStart projects use), or set
  `skipLibCheck: true`.
- **Vite dev server**: the `solid` condition ships unbundled source, so dependencies reached only
  through it can trigger a re-optimization reload in dev. See the SolidJS page in the docs
  (`optimizeDeps`).
