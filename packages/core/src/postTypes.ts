import type { KnitActivePost, KnitPost, KnitPostFields, KnitPostTypeKey } from "./types";

/** Post of type `K`. `fields` takes the type from the `.d.ts` */
export type KnitPostOfType<K extends KnitPostTypeKey, P extends KnitPost = KnitPost> = P & {
  typeKey: K;
  fields: KnitPostFields<K>;
};

/**
 * Checks whether a post is of type `typeKey` and has readable fields, and narrows it so `fields` is typed
 * (for using user-defined fields in the UI).
 * Returns false for deleted nodes (`isDeleted`) and headline-only posts (`locked`), whose `fields` is always {}
 * (narrowing them to "required fields exist" would break reads).
 * `fields` stays `Record<string, unknown>` if `KnitTypeRegistry` is empty
 */
export function isKnitPostOfType<K extends KnitPostTypeKey, P extends KnitPost>(
  post: P,
  typeKey: K,
): post is KnitPostOfType<K, Extract<P, KnitActivePost>> {
  return !post.isDeleted && post.locked !== true && post.typeKey === typeKey;
}
