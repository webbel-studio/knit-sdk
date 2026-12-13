# @webbel/knit-cli

`knit` manages [Knit](https://knit.webbel.net) sites from a terminal: sites and their allowed origins, spaces, post types, posts and replies, moderation and members. It is built to be handed to an AI agent: output is JSON when stdout is not a terminal, every error says how to fix it, and a token can only do what a person allowed when signing in.

```bash
npm install -g @webbel/knit-cli
knit login            # a person opens the URL, enters the code and chooses the scopes
knit sites list
knit link <siteId>    # writes knit.json in this directory
knit types pull       # knit/post-types.json and knit/post-types.d.ts
knit posts create --file post.md   # a draft unless --publish
```

- `knit --help`, `knit <group> --help` and `knit <command> --help` list commands, options, examples and the output shape.
- `knit guide` prints a Markdown guide for AI agents, ready to paste into `AGENTS.md`; it stays Markdown when redirected (`knit guide >> AGENTS.md`). Agents should sign in with `knit login --no-wait`.
- Exit codes: 0 ok, 1 other failure, 2 usage or input, 3 sign-in or permission, 4 confirmation needed or version conflict, 5 rate or plan limit.
- Environment variables: `KNIT_TOKEN` (a token to use instead of the saved one), `KNIT_API_URL` (another API server), `KNIT_SITE_ID`.

Tokens are saved per API URL in `~/.config/knit` (or `$XDG_CONFIG_HOME/knit`), readable only by you, and are sent only to the URL that issued them.

Full documentation: https://knit.webbel.net/docs/cli

## License

MIT
