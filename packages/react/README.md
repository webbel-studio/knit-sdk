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
- `@webbel/knit-react/styles.css`: Static stylesheet (optional; `@webbel/knit-react/ui` injects styles automatically by default)

## Documentation

- Quickstart: https://knit.webbel.net/docs/quickstart
- Next.js guide: https://knit.webbel.net/docs/nextjs
- Client API: https://knit.webbel.net/docs/client
- LLMs index: https://knit.webbel.net/llms.txt
