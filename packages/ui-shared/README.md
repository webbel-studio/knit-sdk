# @webbel/knit-ui-shared

Framework-free UI building blocks shared by the Knit SDK framework packages: default texts and their merge helpers, error-message resolution, formatting helpers, the default stylesheet, and the sanitized Markdown pipeline.

Sites normally install [`@webbel/knit-react`](https://www.npmjs.com/package/@webbel/knit-react) or `@webbel/knit-solid` instead. Both re-export what they need from this package, so you rarely import it directly.

## Install

```bash
npm install @webbel/knit-ui-shared
```

## Exports

`@webbel/knit-ui-shared`:

- Messages: `DEFAULT_KNIT_LOCALE`, `DEFAULT_KNIT_MESSAGES`, `mergeKnitMessages`, `KnitMessages`, `KnitMessagesOverride`
- Errors: `resolveKnitErrorMessage`
- Helpers: `cn`, `formatDate`, `getInitials`, `resolvePostHref`
- Labels: `resolveLabel`, `resolveButtonLabel`, `resolveCountLabel`, `isHiddenLabel` (generic over the framework's node type)
- Styles: `KNIT_DEFAULT_STYLES` (the stylesheet text, for injecting a `<style>` tag)
- Markdown: `parseKnitMarkdown` (Markdown to a sanitized hast tree), `isExternalHref`

`@webbel/knit-ui-shared/styles.css`: the default stylesheet as a static file (for strict CSP environments).

`@webbel/knit-ui-shared/locales/ja`: the Japanese language pack (`KNIT_MESSAGES_JA`). `@webbel/knit-react/locales/ja` and `@webbel/knit-solid/locales/ja` re-export it.

### Internal subpaths (unsupported)

`@webbel/knit-ui-shared/internal` (context helpers used by the framework packages) and `@webbel/knit-ui-shared/testing` (mock API and fixtures used by their tests and stories) are **not public API**. They have no semver guarantee and may change or disappear in any release. Do not depend on them from application code.

## Documentation

- Docs: https://knit.webbel.net/docs
