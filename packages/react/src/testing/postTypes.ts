/**
 * For test and Storybook mocks: the space's types (rootType, replyTypes, defaultReplyType of `KnitSpace`).
 * Not part of the package's public API (not exported from index)
 */
import type {
  KnitBuiltinFieldMode,
  KnitPostType,
  KnitPostTypeField,
  KnitSpace,
} from "@webbel/knit-core";

export function rootPostType(
  key = "post",
  shape: {
    title?: KnitBuiltinFieldMode;
    slug?: KnitBuiltinFieldMode;
    excerpt?: KnitBuiltinFieldMode;
    tags?: KnitBuiltinFieldMode;
    fields?: KnitPostTypeField[];
  } = {},
): KnitPostType {
  return {
    key,
    name: key,
    kind: "root",
    builtinFields: {
      title: shape.title ?? "optional",
      slug: shape.slug ?? "optional",
      excerpt: shape.excerpt ?? "optional",
      tags: shape.tags ?? "optional",
      attachments: "optional",
    },
    fields: shape.fields ?? [],
  };
}

export const REPLY_POST_TYPE: KnitPostType = {
  key: "reply",
  name: "reply",
  kind: "reply",
  builtinFields: {
    title: "none",
    slug: "none",
    excerpt: "none",
    tags: "none",
    attachments: "optional",
  },
  fields: [],
};

/** The type part of a space. `shape` sets the root type's title, slug, excerpt, tags and user-defined fields (default: both optional, no fields) */
export function spaceTypes(
  shape: {
    title?: KnitBuiltinFieldMode;
    slug?: KnitBuiltinFieldMode;
    excerpt?: KnitBuiltinFieldMode;
    tags?: KnitBuiltinFieldMode;
    key?: string;
    fields?: KnitPostTypeField[];
  } = {},
): Pick<KnitSpace, "rootType" | "replyTypes" | "defaultReplyType"> {
  return {
    rootType: rootPostType(shape.key ?? "post", shape),
    replyTypes: [REPLY_POST_TYPE],
    defaultReplyType: REPLY_POST_TYPE,
  };
}
