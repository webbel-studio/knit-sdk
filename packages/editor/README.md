# @webbel/knit-editor

Markdown editor components and headless primitives for Knit.

## Install

```bash
npm install @webbel/knit-editor
```

## Entry points

- `@webbel/knit-editor`: Default Markdown editor component (`KnitMarkdownEditor`) and headless hooks
- `@webbel/knit-editor/headless`: Headless editor hooks and primitives
- `@webbel/knit-editor/core`: Framework-free Markdown editing utilities, editor messages (`DEFAULT_KNIT_EDITOR_MESSAGES`, `mergeEditorMessages`, `resolveEditorMessages`) and toolbar tool definitions (`KNIT_EDITOR_TOOLS`, `resolveEditorTools`). It never imports React.
- `@webbel/knit-editor/locales/ja`: Japanese language pack for the editor (`KNIT_EDITOR_MESSAGES_JA`), passed to `messages`
- `@webbel/knit-editor/locales/hu`: Hungarian language pack for the editor (`KNIT_EDITOR_MESSAGES_HU`), passed to `messages`
- `@webbel/knit-editor/styles.css`: Static stylesheet (for strict CSP environments)

## Peer dependencies

`react` and `react-dom` are optional peers. They are only needed for the root entry (`KnitMarkdownEditor`) and `./headless`. Code that imports only `@webbel/knit-editor/core` runs without React installed.

## Documentation

- Docs: https://knit.webbel.net/docs
