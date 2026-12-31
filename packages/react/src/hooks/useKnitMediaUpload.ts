"use client";

import {
  KNIT_MEDIA_MAX_ATTACHMENTS,
  type KnitAttachment,
  type KnitPostImageTarget,
  KnitRequestError,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useRef, useState } from "react";
import { useKnitClient, useKnitMessages } from "../context/KnitProvider";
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
  setAttachments: React.Dispatch<React.SetStateAction<KnitAttachment[]>>;
  isUploading: boolean;
  error: string | null;
  clearError: () => void;
  uploadFiles: (fileList: FileList | File[] | null) => Promise<KnitAttachment[]>;
  /** Upload for inline insertion in the body (not added to the attachments array) */
  uploadInlineImages: (fileList: FileList | File[] | null) => Promise<KnitAttachment[]>;
  removeAttachment: (id: string) => void;
  reset: (items?: KnitAttachment[]) => void;
}

export function useKnitMediaUpload({
  maxCount = KNIT_MEDIA_MAX_ATTACHMENTS,
  initialAttachments = [],
  target,
}: UseKnitMediaUploadOptions = {}): UseKnitMediaUploadResult {
  const client = useKnitClient();
  const messages = useKnitMessages();
  const { errors } = messages;
  const [attachments, setAttachments] = useState<KnitAttachment[]>(initialAttachments);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isUploadingRef = useRef(false);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;

  const clearError = useCallback(() => setError(null), []);

  // Primitive values so that callers can pass a fresh object every render
  const targetSpace = target?.space;
  const targetParentId = target?.parentId;
  const targetPostId = target?.postId;
  const uploadPostImage = useCallback(
    (file: File): Promise<KnitAttachment> => {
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
        parentId: targetParentId,
        postId: targetPostId,
      });
    },
    [client, targetSpace, targetParentId, targetPostId],
  );

  const uploadFiles = useCallback(
    async (fileList: FileList | File[] | null): Promise<KnitAttachment[]> => {
      if (!fileList || fileList.length === 0 || isUploadingRef.current) return [];
      setError(null);

      const files = Array.from(fileList);
      if (attachmentsRef.current.length + files.length > maxCount) {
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

      isUploadingRef.current = true;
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
        isUploadingRef.current = false;
        setIsUploading(false);
      }
    },
    [uploadPostImage, errors, messages, maxCount],
  );

  const uploadInlineImages = useCallback(
    async (fileList: FileList | File[] | null): Promise<KnitAttachment[]> => {
      if (!fileList || fileList.length === 0 || isUploadingRef.current) return [];
      setError(null);

      const files = Array.from(fileList);
      for (const file of files) {
        const validationError = validateMediaFile(file, { errors });
        if (validationError) {
          throw new Error(validationError);
        }
      }

      isUploadingRef.current = true;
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
        isUploadingRef.current = false;
        setIsUploading(false);
      }
    },
    [uploadPostImage, errors, messages],
  );

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const reset = useCallback((items: KnitAttachment[] = []) => {
    setAttachments(items);
    setError(null);
  }, []);

  return {
    attachments,
    setAttachments,
    isUploading,
    error,
    clearError,
    uploadFiles,
    uploadInlineImages,
    removeAttachment,
    reset,
  };
}
