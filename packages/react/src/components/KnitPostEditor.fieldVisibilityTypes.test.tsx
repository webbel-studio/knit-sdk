import type { KnitActivePost } from "@webbel/knit-core";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import type { UseKnitComposerOptions } from "../hooks/useKnitComposer";
import { Composer, type ComposerRootProps } from "../primitives/Composer";
import { KnitPostDetail } from "./KnitPostDetail";
import { KnitPostEditor, type KnitPostEditorProps } from "./KnitPostEditor";
import { KnitPostList } from "./KnitPostList";
import type { KnitPostEditorFieldProps, KnitUIComponents } from "./customization";

/**
 * Type-level checks for the exclusive `visibleFields` / `hiddenFields` options, at every entry
 * point. This file is part of the package typecheck (`src/**`), so a regression that lets both
 * lists through turns an `@ts-expect-error` below into an unused-directive error
 */
// Elements are only created, never rendered, so a stand-in post is enough
const post = {} as KnitActivePost;
const onSaved = () => {};

// useKnitComposer options (layer 1)
const hookVisible: UseKnitComposerOptions = { space: "club", visibleFields: ["title"] };
const hookHidden: UseKnitComposerOptions = { space: "club", hiddenFields: ["tags"] };
const hookNeither: UseKnitComposerOptions = { space: "club" };
const hookEmptyVisible: UseKnitComposerOptions = { space: "club", visibleFields: [] };
// @ts-expect-error visibleFields and hiddenFields cannot be set together
const hookBoth: UseKnitComposerOptions = { visibleFields: ["title"], hiddenFields: ["tags"] };

// Composer.Root props
const rootVisible: ComposerRootProps = { visibleFields: ["title"], children: null };
const rootHidden: ComposerRootProps = { hiddenFields: ["tags"], children: null };
const rootNeither: ComposerRootProps = { children: null };
// @ts-expect-error visibleFields and hiddenFields cannot be set together
const rootBoth: ComposerRootProps = {
  visibleFields: ["title"],
  hiddenFields: ["tags"],
  children: null,
};
const rootJsxVisible = <Composer.Root visibleFields={["title"]}>body</Composer.Root>;
const rootJsxHidden = <Composer.Root hiddenFields={["tags"]}>body</Composer.Root>;
const rootJsxNeither = <Composer.Root>body</Composer.Root>;
const rootJsxBoth = (
  // @ts-expect-error visibleFields and hiddenFields cannot be set together
  <Composer.Root visibleFields={["title"]} hiddenFields={["tags"]}>
    body
  </Composer.Root>
);

// PostEditor props
const editorVisible = <KnitPostEditor space="club" visibleFields={["title"]} onSaved={onSaved} />;
const editorHidden = <KnitPostEditor space="club" hiddenFields={["tags"]} onSaved={onSaved} />;
const editorNeither = <KnitPostEditor space="club" onSaved={onSaved} />;
const editorEmptyVisible = <KnitPostEditor space="club" visibleFields={[]} onSaved={onSaved} />;
const editorBoth = (
  // @ts-expect-error visibleFields and hiddenFields cannot be set together
  <KnitPostEditor
    space="club"
    visibleFields={["title"]}
    hiddenFields={["tags"]}
    onSaved={onSaved}
  />
);

// A custom PostEditor replacement keeps the same constraint
const editorAsComponentType: ComponentType<KnitPostEditorProps> = KnitPostEditor;
const CustomEditor: NonNullable<KnitUIComponents["PostEditor"]> = KnitPostEditor;
const customVisible = <CustomEditor space="club" visibleFields={["title"]} onSaved={onSaved} />;
const customHidden = <CustomEditor space="club" hiddenFields={["tags"]} onSaved={onSaved} />;
const customBoth = (
  // @ts-expect-error visibleFields and hiddenFields cannot be set together
  <CustomEditor space="club" visibleFields={["title"]} hiddenFields={["tags"]} onSaved={onSaved} />
);

// postEditorProps (PostList / PostDetail forwarding)
const fieldVisible: KnitPostEditorFieldProps = { visibleFields: ["title"], showDraftButton: false };
const fieldHidden: KnitPostEditorFieldProps = { hiddenFields: ["tags"] };
const fieldNeither: KnitPostEditorFieldProps = { defaultValues: { replyPolicy: "closed" } };
// @ts-expect-error visibleFields and hiddenFields cannot be set together
const fieldBoth: KnitPostEditorFieldProps = { visibleFields: ["title"], hiddenFields: ["tags"] };
const listVisible = <KnitPostList space="club" postEditorProps={{ visibleFields: ["title"] }} />;
const listHidden = <KnitPostList space="club" postEditorProps={{ hiddenFields: ["tags"] }} />;
const listNeither = <KnitPostList space="club" />;
const listBoth = (
  <KnitPostList
    space="club"
    // @ts-expect-error visibleFields and hiddenFields cannot be set together in postEditorProps
    postEditorProps={{ visibleFields: ["title"], hiddenFields: ["tags"] }}
  />
);
const detailVisible = (
  <KnitPostDetail initialPost={post} postEditorProps={{ visibleFields: ["title"] }} />
);
const detailHidden = (
  <KnitPostDetail initialPost={post} postEditorProps={{ hiddenFields: ["tags"] }} />
);
const detailNeither = <KnitPostDetail initialPost={post} />;
const detailBoth = (
  <KnitPostDetail
    initialPost={post}
    // @ts-expect-error visibleFields and hiddenFields cannot be set together in postEditorProps
    postEditorProps={{ visibleFields: ["title"], hiddenFields: ["tags"] }}
  />
);

describe("field visibility option types", () => {
  it("accepts one list or neither at every entry point (checked by the typecheck)", () => {
    const checks = [
      hookVisible,
      hookHidden,
      hookNeither,
      hookEmptyVisible,
      hookBoth,
      rootVisible,
      rootHidden,
      rootNeither,
      rootBoth,
      rootJsxVisible,
      rootJsxHidden,
      rootJsxNeither,
      rootJsxBoth,
      editorVisible,
      editorHidden,
      editorNeither,
      editorEmptyVisible,
      editorBoth,
      editorAsComponentType,
      customVisible,
      customHidden,
      customBoth,
      fieldVisible,
      fieldHidden,
      fieldNeither,
      fieldBoth,
      listVisible,
      listHidden,
      listNeither,
      listBoth,
      detailVisible,
      detailHidden,
      detailNeither,
      detailBoth,
    ];
    expect(checks).toHaveLength(34);
  });
});
