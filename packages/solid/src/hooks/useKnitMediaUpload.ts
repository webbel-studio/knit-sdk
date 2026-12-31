import {
  KNIT_MEDIA_MAX_ATTACHMENTS,
  type KnitAttachment,
  type KnitPostImageTarget,
  KnitRequestError,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { type Setter, createSignal, untrack } from "solid-js";
import { useKnitClient, useKnitMessages } from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import { validateMediaFile } from "./media";

export interface UseKnitMediaUploadOptions {
  maxCount?: number;
  initialAttachments?: KnitAttachment[];
  /**
   * Where the images will be used (the space, and the thread or post being edited). The server checks it like it checks
   * saving the post, so images cannot be uploaded where the user could not post. Without `space`, uploads fail
   */
  target?: Partial<KnitPostImageTarget>;
}

export interface UseKnitMediaUploadResult {
  attachments: KnitAttachment[];
  setAttachments: Setter<KnitAttachment[]>;
  isUploading: boolean;
  error: string | null;
  clearError: () => void;
  uploadFiles: (fileList: FileList | File[] | null) => Promise<KnitAttachment[]>;
  /** Upload for inline insertion in the body (not added to the attachments array) */
  uploadInlineImages: (fileList: FileList | File[] | null) => Promise<KnitAttachment[]>;
  removeAttachment: (id: string) => void;
  reset: (items?: KnitAttachment[]) => void;
}

/**
 * Image upload state. Returns a getter object: read the fields inside JSX, effects or memos,
 * and do not destructure it. `options` may be an accessor; `initialAttachments` is read once.
 */
export function useKnitMediaUpload(
  options: MaybeAccessor<UseKnitMediaUploadOptions> = {},
): UseKnitMediaUploadResult {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const messages = useKnitMessages();
  const [attachments, setAttachments] = createSignal<KnitAttachment[]>(
    untrack(() => o().initialAttachments ?? []),
  );
  const [isUploading, setIsUploading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  // Synchronous guard (a signal would let two calls in the same tick both pass)
  let uploading = false;

  const clearError = () => setError(null);

  const uploadPostImage = (file: File): Promise<KnitAttachment> => {
    // Read primitive values so that callers can pass a fresh object every time
    const target = o().target;
    const targetSpace = target?.space;
    if (!targetSpace) {
      return Promise.reject(
        new KnitRequestError(400, {
          code: "VALIDATION_ERROR",
          message: "The space is required to upload a post image.",
        }),
      );
    }
    return client.uploadImage(file, "post", {
      space: targetSpace,
      parentId: target?.parentId,
      postId: target?.postId,
    });
  };

  const uploadFiles = async (fileList: FileList | File[] | null): Promise<KnitAttachment[]> => {
    if (!fileList || fileList.length === 0 || uploading) return [];
    setError(null);

    const errors = messages.errors;
    const maxCount = o().maxCount ?? KNIT_MEDIA_MAX_ATTACHMENTS;
    const files = Array.from(fileList);
    if (attachments().length + files.length > maxCount) {
      setError(errors.maxImagesExceeded(maxCount));
      return [];
    }

    for (const file of files) {
      const validationError = validateMediaFile(file, { errors });
      if (validationError) {
        setError(validationError);
        return [];
      }
    }

    uploading = true;
    setIsUploading(true);
    try {
      const uploaded: KnitAttachment[] = [];
      for (const file of files) {
        uploaded.push(await uploadPostImage(file));
      }
      setAttachments((prev) => [...prev, ...uploaded]);
      return uploaded;
    } catch (err) {
      setError(resolveKnitErrorMessage(err, messages, { fallback: errors.imageUploadFailed }));
      return [];
    } finally {
      uploading = false;
      setIsUploading(false);
    }
  };

  const uploadInlineImages = async (
    fileList: FileList | File[] | null,
  ): Promise<KnitAttachment[]> => {
    if (!fileList || fileList.length === 0 || uploading) return [];
    setError(null);

    const errors = messages.errors;
    const files = Array.from(fileList);
    for (const file of files) {
      const validationError = validateMediaFile(file, { errors });
      if (validationError) {
        throw new Error(validationError);
      }
    }

    uploading = true;
    setIsUploading(true);
    try {
      const uploaded: KnitAttachment[] = [];
      for (const file of files) {
        uploaded.push(await uploadPostImage(file));
      }
      return uploaded;
    } catch (err) {
      const message = resolveKnitErrorMessage(err, messages, {
        fallback: errors.imageUploadFailed,
      });
      throw new Error(message);
    } finally {
      uploading = false;
      setIsUploading(false);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const reset = (items: KnitAttachment[] = []) => {
    setAttachments(() => items);
    setError(null);
  };

  return {
    get attachments() {
      return attachments();
    },
    setAttachments,
    get isUploading() {
      return isUploading();
    },
    get error() {
      return error();
    },
    clearError,
    uploadFiles,
    uploadInlineImages,
    removeAttachment,
    reset,
  };
}
