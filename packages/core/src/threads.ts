import type { KnitPost } from "./types";

export interface BuildPostTreeOptions {
  /** Root post ID of the thread. Nodes with parentId === rootId are top level (depth 0) */
  rootId?: string | null;
  /** Maximum nesting depth. 0 = flat, 1 = top level plus one reply level (default: 1) */
  maxDepth?: number;
}

/**
 * Builds a tree from the flat Post array returned by the API. Pure function.
 * - Does not mutate the input array or its elements
 * - Nodes with parentId === rootId (or null / missing parent) are top level (depth 0)
 * - Replies deeper than maxDepth hang flat under the ancestor at depth maxDepth - 1
 * - Cyclic and self-referencing nodes are kept and fall back to top level
 */
export function buildPostTree(
  flatPosts: readonly KnitPost[],
  options: BuildPostTreeOptions = {},
): KnitPost[] {
  const maxDepth = Math.max(0, options.maxDepth ?? 1);
  const rootId = options.rootId ?? null;

  const nodeMap = new Map<string, KnitPost & { replies: KnitPost[] }>();
  const orderedIds: string[] = [];

  for (const item of flatPosts) {
    if (nodeMap.has(item.id)) continue;
    nodeMap.set(item.id, {
      ...item,
      replies: [],
    });
    orderedIds.push(item.id);
  }

  const isTopLevelParent = (node: KnitPost): boolean => {
    if (!node.parentId) return true;
    if (rootId && node.parentId === rootId) return true;
    if (node.parentId === node.id) return true;
    return !nodeMap.has(node.parentId);
  };

  // Detect cycles and find the nodes in them
  const cyclicIds = new Set<string>();
  const depthMap = new Map<string, number>();

  const computeDepth = (id: string, stack = new Set<string>()): number => {
    const cached = depthMap.get(id);
    if (cached !== undefined) return cached;
    const node = nodeMap.get(id);
    if (!node || isTopLevelParent(node)) {
      depthMap.set(id, 0);
      return 0;
    }
    if (stack.has(id)) {
      // Cycle found: mark the nodes on the stack and fall back to top level
      for (const member of stack) {
        cyclicIds.add(member);
      }
      depthMap.set(id, 0);
      return 0;
    }
    stack.add(id);
    const parentId = node.parentId as string;
    const parentDepth = computeDepth(parentId, stack);
    stack.delete(id);
    if (cyclicIds.has(id)) {
      depthMap.set(id, 0);
      return 0;
    }
    const depth = parentDepth + 1;
    depthMap.set(id, depth);
    return depth;
  };

  for (const id of orderedIds) {
    computeDepth(id);
  }

  const roots: Array<KnitPost & { replies: KnitPost[] }> = [];

  for (const id of orderedIds) {
    const node = nodeMap.get(id);
    if (!node) continue;

    if (maxDepth === 0 || isTopLevelParent(node) || cyclicIds.has(id)) {
      roots.push(node);
      continue;
    }

    // Past maxDepth, attach to the ancestor at depth maxDepth - 1
    let targetParentId = node.parentId as string;
    const visited = new Set<string>([node.id]);
    while (true) {
      const parentDepth = depthMap.get(targetParentId) ?? 0;
      if (parentDepth < maxDepth) break;
      const parentNode = nodeMap.get(targetParentId);
      if (
        !parentNode ||
        isTopLevelParent(parentNode) ||
        !parentNode.parentId ||
        visited.has(parentNode.parentId)
      ) {
        break;
      }
      visited.add(targetParentId);
      targetParentId = parentNode.parentId;
    }

    const targetParent = nodeMap.get(targetParentId);
    if (targetParent && targetParent.id !== node.id) {
      targetParent.replies.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

// --- Draft reply storage for signed-out users ---

const REPLY_DRAFT_KEY_PREFIX = "knit_comment_draft:";
const REPLY_DRAFT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface KnitReplyDraft {
  body: string;
  /** Unsaved user-defined fields (only what was entered) */
  fields?: Record<string, unknown>;
  /**
   * Type key of the unsaved post (only when it was written with one). `fields` belong to this type,
   * so `loadReplyDraft` drops `fields` when loading for another type (so same-named keys do not mix)
   */
  typeKey?: string | null;
  parentId?: string | null;
  updatedAt: number;
}

export interface KnitDraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultSessionStorage(): KnitDraftStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function buildDraftKey(postId: string, parentId?: string | null): string {
  const normalizedParentId = parentId && parentId !== postId ? parentId : null;
  return normalizedParentId
    ? `${REPLY_DRAFT_KEY_PREFIX}${postId}:reply:${normalizedParentId}`
    : `${REPLY_DRAFT_KEY_PREFIX}${postId}`;
}

export function saveReplyDraft(
  postId: string,
  draft: {
    body: string;
    parentId?: string | null;
    fields?: Record<string, unknown>;
    typeKey?: string | null;
  },
  storage?: KnitDraftStorage | null,
): void {
  const target = storage === undefined ? getDefaultSessionStorage() : storage;
  if (!target || !postId) return;
  const key = buildDraftKey(postId, draft.parentId);
  try {
    const hasFields = Boolean(draft.fields && Object.keys(draft.fields).length > 0);
    if (!draft.body.trim() && !hasFields) {
      target.removeItem(key);
      return;
    }
    const payload: KnitReplyDraft = {
      body: draft.body,
      ...(hasFields ? { fields: draft.fields, typeKey: draft.typeKey ?? null } : {}),
      parentId: draft.parentId ?? null,
      updatedAt: Date.now(),
    };
    target.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore Private browsing / quota exceeded
  }
}

export function loadReplyDraft(
  postId: string,
  options?: {
    parentId?: string | null;
    storage?: KnitDraftStorage | null;
    /** Type key on the loading side. If given, `fields` of a draft saved with a different type are dropped (the body stays) */
    typeKey?: string | null;
  },
): KnitReplyDraft | null {
  const target = options?.storage === undefined ? getDefaultSessionStorage() : options.storage;
  if (!target || !postId) return null;
  const key = buildDraftKey(postId, options?.parentId);
  try {
    const raw = target.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<KnitReplyDraft>;
    if (typeof parsed.body !== "string" || typeof parsed.updatedAt !== "number") {
      target.removeItem(key);
      return null;
    }
    if (Date.now() - parsed.updatedAt > REPLY_DRAFT_TTL_MS) {
      target.removeItem(key);
      return null;
    }
    const draftTypeKey = typeof parsed.typeKey === "string" ? parsed.typeKey : null;
    const sameType =
      options === undefined ||
      !("typeKey" in options) ||
      (options.typeKey ?? null) === draftTypeKey;
    const fields =
      sameType &&
      parsed.fields &&
      typeof parsed.fields === "object" &&
      !Array.isArray(parsed.fields)
        ? parsed.fields
        : undefined;
    return {
      body: parsed.body,
      ...(fields ? { fields, typeKey: draftTypeKey } : {}),
      parentId: typeof parsed.parentId === "string" ? parsed.parentId : null,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

export function clearReplyDraft(
  postId: string,
  options?: { parentId?: string | null; storage?: KnitDraftStorage | null },
): void {
  const target = options?.storage === undefined ? getDefaultSessionStorage() : options.storage;
  if (!target || !postId) return;
  try {
    target.removeItem(buildDraftKey(postId, options?.parentId));
  } catch {
    // ignore
  }
}
