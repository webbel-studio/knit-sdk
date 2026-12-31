# @webbel/knit-react

React and Next.js SDK, headless primitives, and default UI components for Knit.

## Install

```bash
npm install @webbel/knit-react
```

## Entry points

- `@webbel/knit-react`: `KnitProvider`, headless hooks, `KnitMarkdown`, and re-exports from `@webbel/knit-core`
- `@webbel/knit-react/primitives`: Unstyled compound components (`PostList.*`, `Composer.*`, `PostThread.*`, etc.)
- `@webbel/knit-react/ui`: Zero-config default UI components (`PostList`, `PostDetail`, `ThreadSection`, `UIProvider`, etc.)
- `@webbel/knit-react/next`: Next.js App Router helpers (`createKnitHandler`, `createKnitServerClient`, `generateKnitPostMetadata`)
- `@webbel/knit-react/locales/ja`: Japanese language pack for the whole UI (`KNIT_MESSAGES_JA`), passed to `KnitProvider`'s `messages`
- `@webbel/knit-react/locales/hu`: Hungarian language pack for the whole UI (`KNIT_MESSAGES_HU`), passed to `KnitProvider`'s `messages`
- `@webbel/knit-react/styles.css`: Static stylesheet (optional; `@webbel/knit-react/ui` injects styles automatically by default)

## Cached pages (Next.js)

```ts
// app/api/knit/[...knit]/route.ts
import { createKnitHandler } from "@webbel/knit-react/next";
import { revalidateTag } from "next/cache";

export const { GET, POST, PUT, PATCH, DELETE } = createKnitHandler({ revalidateTag });
```

```ts
// lib/knit-server.ts
import { createKnitServerClient } from "@webbel/knit-react/next";

export const knitServer = createKnitServerClient({ cache: { revalidate: 43200 } });
```

Set `KNIT_SECRET_KEY` and save `https://your-site.example/api/knit/revalidate` under **Cache updates** in the Console; Knit then purges the cache when published content changes. Reads with a `sessionToken` are never cached. See the Next.js guide for failure behaviour, self-hosting and key rotation.

## Documentation

- Quickstart: https://knit.webbel.net/docs/quickstart
- Next.js guide: https://knit.webbel.net/docs/nextjs
- Client API: https://knit.webbel.net/docs/client
- Upgrading to 0.2.0 (breaking changes): https://knit.webbel.net/docs/components
- LLMs index: https://knit.webbel.net/llms.txt
