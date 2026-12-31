# Knit SDK

Embeddable publishing, comments, members-only spaces, and notifications SDK for websites.

## Packages

| Package | Description |
| :--- | :--- |
| [`@webbel/knit-core`](./packages/core) | Core TypeScript API client, types, and state management |
| [`@webbel/knit-editor`](./packages/editor) | Markdown editor components and headless editor primitives |
| [`@webbel/knit-ui-shared`](./packages/ui-shared) | Framework-free UI text, styles, and Markdown pipeline shared by the framework packages |
| [`@webbel/knit-react`](./packages/react) | React and Next.js SDK, headless primitives, and zero-config default UI |
| [`@webbel/knit-solid`](./packages/solid) | SolidJS and SolidStart SDK, headless primitives, and default UI |
| [`@webbel/knit-cli`](./packages/cli) | Command-line tool (`knit`) for managing sites, spaces, post types, and posts |

## Quickstart

```bash
npm install @webbel/knit-react
# or, for SolidJS:
npm install @webbel/knit-solid solid-js
```

See the full documentation at [https://knit.webbel.net/docs](https://knit.webbel.net/docs) (Japanese: [https://knit.webbel.net/ja/docs](https://knit.webbel.net/ja/docs)).

For AI coding assistants, machine-readable documentation is available at:
- [https://knit.webbel.net/llms.txt](https://knit.webbel.net/llms.txt)
- [https://knit.webbel.net/llms-full.txt](https://knit.webbel.net/llms-full.txt)

## Development

Requires Node.js 20 or later.

```bash
npm install
npm run check
```

## Contributing

AI coding agents: see [AGENTS.md](./AGENTS.md). Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before opening a pull request.

## Security

To report a security vulnerability, please see [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE)
