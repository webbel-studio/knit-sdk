import { KNIT_MEDIA_ALLOWED_TYPES } from "@webbel/knit-core";
import { type KnitEditorMessages, mergeEditorMessages } from "@webbel/knit-editor/core";
import {
  type Component,
  type JSX,
  Suspense,
  createMemo,
  lazy,
  mergeProps,
  splitProps,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { KnitMarkdown } from "../components/KnitMarkdown";
import {
  useKnitCustomization,
  useKnitMessages,
  useOptionalKnitStyleConfig,
} from "../context/KnitProvider";
import type { KnitMarkdownEditorProps } from "../editor/types";
import { useComposerContext } from "./ComposerContext";
import { mergeClass } from "./internal";

// The default editor loads on demand, so a page that never renders the editor never downloads it.
const LazyKnitMarkdownEditor = lazy(() =>
  import("../editor/KnitMarkdownEditor").then((module) => ({ default: module.KnitMarkdownEditor })),
);

/** Prefetches the default editor chunk (for writer-facing pages that will open it). */
export function preloadKnitMarkdownEditor(): void {
  void LazyKnitMarkdownEditor.preload();
}

export interface ComposerEditorProps
  extends Omit<KnitMarkdownEditorProps, "value" | "onChange" | "onUploadImages" | "renderPreview"> {
  /** Whether to allow image uploads while signed out (default: false) */
  allowUnauthenticatedUpload?: boolean;
  /** Set to override the preview renderer */
  renderPreview?: (markdown: string) => JSX.Element;
}

/**
 * The Markdown editor, bound to the composer body. Renders the Provider's `markdownEditor` when
 * set, otherwise the default editor (loaded lazily). Custom editors receive getter props: they must
 * not destructure them.
 */
export function ComposerEditorBase(
  props: ComposerEditorProps & {
    /** The default editor component (lazy or eager, chosen by the wrapper) */
    editorComponent: Component<KnitMarkdownEditorProps>;
  },
) {
  const [local, rest] = splitProps(props, [
    "editorComponent",
    "allowUnauthenticatedUpload",
    "renderPreview",
    "onImageClick",
    "disabled",
    "accept",
    "injectStyles",
    "styleNonce",
    "messages",
    "class",
    "className",
  ]);
  const composer = useComposerContext();
  const customization = useKnitCustomization();
  const messages = useKnitMessages();
  const styleConfig = useOptionalKnitStyleConfig();

  const mergedMessages = createMemo(() => {
    // Local messages (one override or layers) go over KnitProvider's messages.editor
    const layers = Array.isArray(local.messages) ? local.messages : [local.messages];
    return layers.reduce<KnitEditorMessages>(
      (acc, layer) => (layer ? mergeEditorMessages(layer, acc) : acc),
      messages.editor,
    );
  });

  const handleUploadImages = async (files: File[]) => {
    const uploaded = await composer.uploadInlineImages(files);
    return uploaded.map((att) => ({
      url: att.url,
      alt: att.alt ?? "image",
    }));
  };

  const canUpload = () => local.allowUnauthenticatedUpload === true || composer.isAuthenticated;

  const renderPreview = (markdown: string): JSX.Element =>
    local.renderPreview ? (
      local.renderPreview(markdown)
    ) : (
      <KnitMarkdown
        content={markdown}
        components={customization.markdownComponents}
        onImageClick={local.onImageClick}
      />
    );

  const editorProps = mergeProps(rest, {
    get messages() {
      return mergedMessages();
    },
    get value() {
      return composer.body;
    },
    onChange: (value: string) => composer.setBody(value),
    get disabled() {
      return local.disabled ?? composer.isSubmitting;
    },
    get accept() {
      return local.accept ?? KNIT_MEDIA_ALLOWED_TYPES.join(",");
    },
    get injectStyles() {
      return local.injectStyles ?? styleConfig.injectStyles();
    },
    get styleNonce() {
      return local.styleNonce ?? styleConfig.styleNonce();
    },
    get onUploadImages() {
      return canUpload() ? handleUploadImages : undefined;
    },
    get onImageClick() {
      return local.onImageClick;
    },
    get class() {
      return mergeClass(local);
    },
    renderPreview,
  }) as KnitMarkdownEditorProps;

  return (
    <Suspense fallback={<div class="knit-editor-loading" aria-busy="true" />}>
      <Dynamic component={customization.markdownEditor ?? local.editorComponent} {...editorProps} />
    </Suspense>
  );
}

/**
 * The Markdown editor, bound to the composer body, with the default editor
 * loaded lazily. For first-render UI (an open comment section) use
 * `ComposerEditorEager` instead, so SSR emits the real editor.
 */
export function ComposerEditor(props: ComposerEditorProps) {
  return <ComposerEditorBase {...props} editorComponent={LazyKnitMarkdownEditor} />;
}
