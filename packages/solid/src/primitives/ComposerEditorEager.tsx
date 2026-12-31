import { KnitMarkdownEditor } from "../editor/KnitMarkdownEditor";
import { ComposerEditorBase, type ComposerEditorProps } from "./ComposerEditor";

/**
 * `Composer.Editor` with the default editor imported statically, for
 * first-render UI such as an open comment section: SSR emits the real
 * editor instead of a loading fallback. Importing this pulls the editor
 * into the page bundle, so keep using `Composer.Editor` (lazy) for
 * editors that only appear after an action.
 */
export function ComposerEditorEager(props: ComposerEditorProps) {
  return <ComposerEditorBase {...props} editorComponent={KnitMarkdownEditor} />;
}
