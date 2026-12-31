import {
  KNIT_MEDIA_ALLOWED_TYPES,
  KNIT_MEDIA_MAX_SIZE_BYTES,
  type KnitAttachment,
  type KnitClient,
  type KnitPostImageTarget,
  KnitRequestError,
} from "@webbel/knit-core";
import { DEFAULT_KNIT_MESSAGES, type KnitMessages } from "@webbel/knit-ui-shared";

export function validateMediaFile(
  file: File,
  options?: { isAvatar?: boolean; errors?: KnitMessages["errors"] },
): string | null {
  const err = options?.errors ?? DEFAULT_KNIT_MESSAGES.errors;
  if (!KNIT_MEDIA_ALLOWED_TYPES.includes(file.type as (typeof KNIT_MEDIA_ALLOWED_TYPES)[number])) {
    return options?.isAvatar ? err.invalidAvatarImageType : err.invalidAttachmentImageType;
  }
  if (file.size > KNIT_MEDIA_MAX_SIZE_BYTES) {
    return options?.isAvatar ? err.avatarImageTooLarge : err.attachmentImageTooLarge;
  }
  return null;
}

/**
 * Upload a post image (`purpose: "post"`, with `target`) or an avatar (`purpose: "avatar"`) with the file checks
 * and translated error messages. A post image's `target` is where the post is written (see `KnitPostImageTarget`)
 */
export async function uploadMediaFile(
  client: KnitClient,
  file: File,
  purpose: "avatar",
  errors?: KnitMessages["errors"],
): Promise<KnitAttachment>;
export async function uploadMediaFile(
  client: KnitClient,
  file: File,
  purpose: "post",
  errors: KnitMessages["errors"] | undefined,
  target: KnitPostImageTarget,
): Promise<KnitAttachment>;
export async function uploadMediaFile(
  client: KnitClient,
  file: File,
  purpose: "post" | "avatar",
  errors?: KnitMessages["errors"],
  target?: KnitPostImageTarget,
): Promise<KnitAttachment> {
  const validationError = validateMediaFile(file, {
    isAvatar: purpose === "avatar",
    errors,
  });
  if (validationError) {
    throw new Error(validationError);
  }
  if (purpose === "avatar") {
    return client.uploadImage(file, "avatar");
  }
  if (!target) {
    throw new KnitRequestError(400, {
      code: "VALIDATION_ERROR",
      message: "The space is required to upload a post image.",
    });
  }
  return client.uploadImage(file, "post", target);
}
