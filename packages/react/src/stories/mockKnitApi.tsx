import {
  DEFAULT_KNIT_COLLECTION,
  type KnitActivePost,
  type KnitAttachment,
  type KnitBlockedUser,
  type KnitCollectionSummary,
  type KnitNotification,
  type KnitNotificationPreferencesResponse,
  type KnitPendingReply,
  type KnitPost,
  type KnitPostTypeField,
  type KnitReplyPolicy,
  type KnitReport,
  type KnitSessionUser,
  type KnitSiteBootstrapResponse,
  type KnitSiteConfig,
  type KnitTagSummary,
  type KnitUserProfile,
  normalizeCollection,
} from "@webbel/knit-core";
import { type ReactNode, useEffect, useState } from "react";
import { KnitProvider, type KnitProviderProps } from "../context/KnitProvider";
import { spaceTypes } from "../testing/postTypes";

export const MOCK_API_URL = "https://mock.knit.local";
export const MOCK_PUBLISHABLE_KEY = "pk_storybook_demo";

/** SVG data URI that always renders, even offline or in headless browsers */
export const SAMPLE_IMAGE_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1d4ed8"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
      </defs>
      <rect width="800" height="450" fill="url(#bg)"/>
      <circle cx="640" cy="120" r="80" fill="#60a5fa" fill-opacity="0.25"/>
      <text x="400" y="215" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="36" font-weight="700">Knit Preview Image</text>
      <text x="400" y="260" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="20">800 × 450 · Storybook Fixture</text>
    </svg>`,
)}`;

export const SAMPLE_IMAGE_URL_2 = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
      <defs>
        <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#047857"/>
          <stop offset="100%" stop-color="#064e3b"/>
        </linearGradient>
      </defs>
      <rect width="800" height="450" fill="url(#bg2)"/>
      <text x="400" y="230" text-anchor="middle" fill="#ecfdf5" font-family="sans-serif" font-size="34" font-weight="700">Architecture Diagram</text>
    </svg>`,
)}`;

export const OWNER_USER: KnitSessionUser = {
  id: "u_owner",
  name: "Knit Owner",
  email: "owner@knit.example",
  handle: "knit_owner",
  image: null,
  bio: "Knit developer. Writing notes on OSS and indie development.",
  websiteUrl: "https://knit.example",
  isDeleted: false,
  role: "owner",
  canManageSite: true,
  capabilities: [
    "content",
    "content-others",
    "moderate",
    "audience",
    "space-settings",
    "schema",
    "site-security",
  ],
  isBlocked: false,
  termsAcceptedAt: "2026-01-01T00:00:00.000Z",
};

export const MEMBER_USER: KnitSessionUser = {
  id: "u_member",
  name: "Taro Yamada",
  email: "taro@example.com",
  handle: "taro_dev",
  image: null,
  bio: "Frontend engineer. Enjoys React and TypeScript.",
  websiteUrl: "https://example.com/taro",
  isDeleted: false,
  role: "member",
  canManageSite: false,
  capabilities: [],
  isBlocked: false,
  termsAcceptedAt: "2026-02-01T00:00:00.000Z",
};

export const BLOCKED_USER: KnitSessionUser = {
  id: "u_blocked",
  name: "Blocked User",
  email: "blocked@example.com",
  handle: "blocked_user",
  image: null,
  bio: "Restricted user account.",
  websiteUrl: null,
  isDeleted: false,
  role: "member",
  canManageSite: false,
  capabilities: [],
  isBlocked: true,
  termsAcceptedAt: "2026-02-10T00:00:00.000Z",
};

export const OTHER_USER_PROFILE: KnitUserProfile = {
  id: "u_other",
  name: "Hanako Sato",
  handle: "hanako_design",
  image: null,
  bio: "Working on design systems and accessibility.",
  websiteUrl: "https://example.com/hanako",
  isDeleted: false,
};

export const DELETED_USER_PROFILE: KnitUserProfile = {
  id: "u_deleted",
  name: "Deleted user",
  handle: null,
  image: null,
  bio: "",
  websiteUrl: null,
  isDeleted: true,
};

export const DEFAULT_SITE_CONFIG: KnitSiteConfig = {
  id: "site_storybook",
  name: "Knit DevLog",
  iconUrl: null,
  ngWords: ["spamlink", "bannedword"],
};

export function createBootstrap(
  mode: "owner" | "member" | "blocked" | "guest",
): KnitSiteBootstrapResponse {
  if (mode === "owner") {
    return {
      site: { ...DEFAULT_SITE_CONFIG },
      session: { user: { ...OWNER_USER }, role: "owner" },
    };
  }
  if (mode === "member") {
    return {
      site: { ...DEFAULT_SITE_CONFIG },
      session: { user: { ...MEMBER_USER }, role: "member" },
    };
  }
  if (mode === "blocked") {
    return {
      site: { ...DEFAULT_SITE_CONFIG },
      session: { user: { ...BLOCKED_USER }, role: "member" },
    };
  }
  return {
    site: { ...DEFAULT_SITE_CONFIG },
    session: { user: null, role: "guest" },
  };
}

export const SAMPLE_ATTACHMENT: KnitAttachment = {
  id: "att_1",
  key: "media/att_1.svg",
  url: SAMPLE_IMAGE_URL,
  contentType: "image/png",
  size: 12000,
  alt: "Knit preview image",
};

export const SAMPLE_ATTACHMENT_2: KnitAttachment = {
  id: "att_2",
  key: "media/att_2.svg",
  url: SAMPLE_IMAGE_URL_2,
  contentType: "image/png",
  size: 14000,
  alt: "Architecture diagram",
};

export const SAMPLE_POST_PRIMARY: KnitActivePost = {
  id: "post_1",
  siteId: "site_storybook",
  space: "default",
  typeKey: "post",
  fields: {},
  authorId: OWNER_USER.id,
  rootId: null,
  parentId: null,
  collection: "news/release",
  slug: "knit-v0-1-release",
  title: "Released Knit v0.1",
  body: [
    "We have released **Knit v0.1** with zero-dependency default UI and Headless Hooks.",
    "",
    "- 3-layer UI architecture (Headless / Default UI / shadcn Registry)",
    "- XSS protection via `rehype-sanitize`",
    "- Check the documentation on the [official site](https://knit.example)",
  ].join("\n"),
  tags: ["release", "oss", "react"],
  attachments: [SAMPLE_ATTACHMENT],
  status: "published",
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-11-20T09:00:00.000Z",
  createdAt: "2026-11-20T09:00:00.000Z",
  updatedAt: "2026-11-20T09:00:00.000Z",
  author: OWNER_USER,
  replyCount: 3,
};

export const SAMPLE_POST_DRAFT: KnitActivePost = {
  id: "post_3",
  siteId: "site_storybook",
  space: "default",
  typeKey: "post",
  fields: {},
  authorId: OWNER_USER.id,
  rootId: null,
  parentId: null,
  collection: "news/drafts",
  slug: "upcoming-roadmap-draft",
  title: "Upcoming Roadmap (Draft)",
  body: "Planning notes for publishing the shadcn Registry and automating Storybook tests.",
  tags: ["roadmap"],
  attachments: [],
  status: "draft",
  replyPolicy: "closed",
  isDeleted: false,
  deletedBy: null,
  publishedAt: null,
  createdAt: "2026-11-25T15:00:00.000Z",
  updatedAt: "2026-11-25T15:00:00.000Z",
  author: OWNER_USER,
  replyCount: 0,
};

export const SAMPLE_POSTS: KnitActivePost[] = [
  SAMPLE_POST_PRIMARY,
  {
    id: "post_2",
    siteId: "site_storybook",
    space: "default",
    typeKey: "post",
    fields: {},
    authorId: OWNER_USER.id,
    rootId: null,
    parentId: null,
    collection: "devlog/architecture",
    slug: "headless-hooks-design",
    title: "Headless Hooks design notes",
    body: "Notes on consolidating all business logic into Layer 1 while keeping Layers 2 and 3 as thin presentation layers.",
    tags: ["architecture", "typescript"],
    attachments: [],
    status: "published",
    replyPolicy: "open",
    isDeleted: false,
    deletedBy: null,
    publishedAt: "2026-11-18T12:30:00.000Z",
    createdAt: "2026-11-18T12:30:00.000Z",
    updatedAt: "2026-11-19T08:00:00.000Z",
    author: OWNER_USER,
    replyCount: 1,
  },
  SAMPLE_POST_DRAFT,
];

export const SAMPLE_COLLECTIONS: KnitCollectionSummary[] = [
  { collection: "news/release", count: 4 },
  { collection: "news/drafts", count: 1 },
  { collection: "devlog/architecture", count: 3 },
  { collection: "devlog/ui", count: 2 },
];

export const SAMPLE_TAGS: KnitTagSummary[] = [
  { tag: "release", count: 4 },
  { tag: "oss", count: 3 },
  { tag: "react", count: 5 },
  { tag: "typescript", count: 4 },
  { tag: "architecture", count: 2 },
];

export const SAMPLE_COMMENT_1: KnitPost = {
  id: "comment_1",
  siteId: "site_storybook",
  space: "default",
  typeKey: "reply",
  fields: {},
  authorId: MEMBER_USER.id,
  rootId: "post_1",
  parentId: "post_1",
  collection: DEFAULT_KNIT_COLLECTION,
  slug: null,
  title: null,
  body: "Congrats on the release! The **Headless Hooks** design is very easy to follow.",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-11-20T10:15:00.000Z",
  createdAt: "2026-11-20T10:15:00.000Z",
  updatedAt: "2026-11-20T10:15:00.000Z",
  author: MEMBER_USER,
};

export const SAMPLE_COMMENT_2: KnitPost = {
  id: "comment_2",
  siteId: "site_storybook",
  space: "default",
  typeKey: "reply",
  fields: {},
  authorId: OWNER_USER.id,
  rootId: "post_1",
  parentId: "comment_1",
  collection: DEFAULT_KNIT_COLLECTION,
  slug: null,
  title: null,
  body: "Thank you! Please try it out and share your feedback.",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-11-20T10:30:00.000Z",
  createdAt: "2026-11-20T10:30:00.000Z",
  updatedAt: "2026-11-20T10:45:00.000Z",
  author: OWNER_USER,
};

export const SAMPLE_COMMENT_3: KnitPost = {
  id: "comment_3",
  siteId: "site_storybook",
  space: "default",
  typeKey: "reply",
  fields: {},
  authorId: OTHER_USER_PROFILE.id,
  rootId: "post_1",
  parentId: "post_1",
  collection: DEFAULT_KNIT_COLLECTION,
  slug: null,
  title: null,
  body: "Comments with image attachments render cleanly too!",
  tags: [],
  attachments: [SAMPLE_ATTACHMENT_2],
  status: "published",
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-11-21T08:00:00.000Z",
  createdAt: "2026-11-21T08:00:00.000Z",
  updatedAt: "2026-11-21T08:00:00.000Z",
  author: OTHER_USER_PROFILE,
};

export const SAMPLE_COMMENTS: KnitPost[] = [SAMPLE_COMMENT_1, SAMPLE_COMMENT_2, SAMPLE_COMMENT_3];

export const SAMPLE_DELETED_COMMENT: KnitPost = {
  id: "comment_deleted",
  siteId: "site_storybook",
  space: "default",
  typeKey: "reply",
  fields: {},
  authorId: null,
  rootId: "post_1",
  parentId: "post_1",
  collection: DEFAULT_KNIT_COLLECTION,
  slug: null,
  title: null,
  body: null,
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  isDeleted: true,
  deletedBy: "author",
  publishedAt: null,
  createdAt: "2026-11-21T09:00:00.000Z",
  updatedAt: "2026-11-21T09:05:00.000Z",
  author: null,
};

export const SAMPLE_REPORTS: KnitReport[] = [
  {
    id: "rep_1",
    siteId: "site_storybook",
    commentId: "comment_3",
    postId: "post_1",
    postSlug: "knit-v0-1-release",
    postTitle: "Released Knit v0.1",
    commentBody: "Unrelated promotional link posted https://spam.example.com",
    commentDeleted: false,
    commentAuthor: OTHER_USER_PROFILE,
    isAuthorBlocked: false,
    reporter: MEMBER_USER,
    reason: "spam",
    detail: "The same URL is being posted repeatedly.",
    status: "open",
    resolutionAction: null,
    resolvedAt: null,
    createdAt: "2026-11-22T09:00:00.000Z",
  },
  {
    id: "rep_2",
    siteId: "site_storybook",
    commentId: "comment_1",
    postId: "post_1",
    postSlug: "knit-v0-1-release",
    postTitle: "Released Knit v0.1",
    commentBody: "Already reviewed comment.",
    commentDeleted: false,
    commentAuthor: MEMBER_USER,
    isAuthorBlocked: false,
    reporter: null,
    reason: "other",
    detail: null,
    status: "dismissed",
    resolutionAction: "dismiss",
    resolvedAt: "2026-11-22T12:00:00.000Z",
    createdAt: "2026-11-21T18:00:00.000Z",
  },
];

export const SAMPLE_BLOCKS: KnitBlockedUser[] = [
  {
    id: "blk_1",
    siteId: "site_storybook",
    userId: BLOCKED_USER.id,
    reason: "Repeated spam postings",
    createdAt: "2026-11-20T14:00:00.000Z",
    user: BLOCKED_USER,
  },
];

export const SAMPLE_PENDING_REPLIES: KnitPendingReply[] = [
  {
    id: "pending_1",
    postId: "post_1",
    postSlug: "hello-knit",
    postTitle: "Hello Knit",
    space: "default",
    parentId: null,
    body: "This comment is pending approval. Please review before publishing.",
    attachments: [],
    author: OTHER_USER_PROFILE,
    isAuthorBlocked: false,
    parentState: "published",
    createdAt: "2026-03-01T10:00:00.000Z",
    updatedAt: "2026-03-01T10:00:00.000Z",
  },
];

export const SAMPLE_NOTIFICATIONS: KnitNotification[] = [
  {
    id: "ntf_1",
    kind: "reply_to_post",
    createdAt: "2026-11-22T10:00:00.000Z",
    readAt: null,
    actor: {
      id: "u_member",
      name: "Taro Yamada",
      handle: "taro_dev",
      image: null,
      isDeleted: false,
    },
    target: {
      postId: "comment_1",
      rootId: "post_1",
      space: "default",
      rootSlug: "knit-v0-1-release",
      rootTitle: "Released Knit v0.1",
      excerpt: "Congrats on the release!",
    },
  },
  {
    id: "ntf_2",
    kind: "reply_to_reply",
    createdAt: "2026-11-21T10:00:00.000Z",
    readAt: "2026-11-21T11:00:00.000Z",
    actor: { id: "u_other", name: "Hanako", handle: null, image: null, isDeleted: false },
    target: {
      postId: "comment_2",
      rootId: "post_1",
      space: "default",
      rootSlug: "knit-v0-1-release",
      rootTitle: "Released Knit v0.1",
      excerpt: "Thank you!",
    },
  },
  {
    id: "ntf_3",
    kind: "reply_to_post",
    createdAt: "2026-11-20T10:00:00.000Z",
    readAt: null,
    actor: null,
    target: null,
  },
];

export const SAMPLE_NOTIFICATION_PREFERENCES: KnitNotificationPreferencesResponse = {
  items: (["reply_to_post", "reply_to_reply"] as const).flatMap((kind) =>
    (["inApp", "email"] as const).map((channel) => {
      const value = channel === "inApp";
      return { kind, channel, default: value, effective: value, global: null, site: null };
    }),
  ),
  muted: { inApp: false, email: false },
};

export interface MockKnitApiOptions {
  notifications?: KnitNotification[];
  notificationPreferences?: KnitNotificationPreferencesResponse;
  bootstrap?: KnitSiteBootstrapResponse;
  posts?: KnitActivePost[];
  comments?: KnitPost[];
  collections?: KnitCollectionSummary[];
  tags?: KnitTagSummary[];
  reports?: KnitReport[];
  blocks?: KnitBlockedUser[];
  pendingReplies?: KnitPendingReply[];
  profiles?: Record<string, KnitUserProfile>;
  reportErrorMode?: "none" | "already_reported" | "rate_limit";
  /** User-defined fields on the space's root post type (none by default) */
  rootTypeFields?: KnitPostTypeField[];
}

type MockFetchHandler = (url: URL, init?: RequestInit) => Response | Promise<Response>;

let originalFetch: typeof globalThis.fetch | null = null;
let activeHandler: MockFetchHandler | null = null;

function ensureFetchProxyInstalled() {
  if (originalFetch) return;
  originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (rawUrl.startsWith(MOCK_API_URL) && activeHandler) {
      return activeHandler(new URL(rawUrl), init);
    }
    return (originalFetch as typeof globalThis.fetch)(input, init);
  };
}

function jsonResponse(data: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

function createStatefulMockHandler(options: MockKnitApiOptions): MockFetchHandler {
  const site: KnitSiteConfig = { ...(options.bootstrap?.site ?? DEFAULT_SITE_CONFIG) };
  let posts: KnitActivePost[] = (options.posts ?? SAMPLE_POSTS).map((p) => ({ ...p }));
  let comments: KnitPost[] = (options.comments ?? SAMPLE_COMMENTS).map((c) => ({ ...c }));
  const collections: KnitCollectionSummary[] = (options.collections ?? SAMPLE_COLLECTIONS).map(
    (c) => ({ ...c }),
  );
  const tags: KnitTagSummary[] = (options.tags ?? SAMPLE_TAGS).map((t) => ({ ...t }));
  let reports: KnitReport[] = (options.reports ?? SAMPLE_REPORTS).map((r) => ({ ...r }));
  let blocks: KnitBlockedUser[] = (options.blocks ?? SAMPLE_BLOCKS).map((b) => ({ ...b }));
  let spaceSettings = {
    defaultReplyPolicy: "open" as KnitReplyPolicy,
    maxReplyDepth: 1,
  };
  let pendingReplies: KnitPendingReply[] = (options.pendingReplies ?? SAMPLE_PENDING_REPLIES).map(
    (r) => ({ ...r }),
  );

  const profiles = new Map<string, KnitUserProfile>([
    [OWNER_USER.id, { ...OWNER_USER }],
    [MEMBER_USER.id, { ...MEMBER_USER }],
    [BLOCKED_USER.id, { ...BLOCKED_USER }],
    [OTHER_USER_PROFILE.id, { ...OTHER_USER_PROFILE }],
    [DELETED_USER_PROFILE.id, { ...DELETED_USER_PROFILE }],
  ]);
  if (options.profiles) {
    for (const [id, profile] of Object.entries(options.profiles)) {
      profiles.set(id, { ...profile });
    }
  }

  let notifications: KnitNotification[] = (options.notifications ?? SAMPLE_NOTIFICATIONS).map(
    (n) => ({ ...n }),
  );
  let notificationPrefs: KnitNotificationPreferencesResponse = structuredClone(
    options.notificationPreferences ?? SAMPLE_NOTIFICATION_PREFERENCES,
  );
  const unreadOf = () => notifications.filter((n) => !n.readAt).length;

  let seq = 100;

  return async (url: URL, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = url.pathname;
    const rawBody = typeof init?.body === "string" ? init.body : null;
    const body = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};

    if (path === "/v1/site" && method === "GET") {
      return jsonResponse({
        site,
        session: options.bootstrap?.session ?? { user: null, role: "guest" },
      });
    }

    if (path === "/v1/notifications" && method === "GET") {
      return jsonResponse({ items: notifications, nextCursor: null, unreadCount: unreadOf() });
    }
    if (path === "/v1/notifications/unread-count" && method === "GET") {
      return jsonResponse({ unreadCount: unreadOf() });
    }
    if (path === "/v1/notifications/read-all" && method === "POST") {
      const readAt = new Date().toISOString();
      notifications = notifications.map((n) => (n.readAt ? n : { ...n, readAt }));
      return jsonResponse({ ok: true });
    }
    const readMatch = path.match(/^\/v1\/notifications\/([^/]+)\/read$/);
    if (readMatch && method === "POST") {
      const readAt = new Date().toISOString();
      notifications = notifications.map((n) => (n.id === readMatch[1] ? { ...n, readAt } : n));
      return jsonResponse({ ok: true });
    }
    if (path === "/v1/notifications/preferences" && method === "GET") {
      return jsonResponse(notificationPrefs);
    }
    if (path === "/v1/notifications/preferences" && method === "PUT") {
      const input = body as {
        kind: string;
        channel: "inApp" | "email";
        enabled: boolean | null;
        scope: "site" | "global";
      };
      if (input.kind === "all") {
        notificationPrefs = {
          ...notificationPrefs,
          muted: { ...notificationPrefs.muted, [input.channel]: input.enabled === false },
        };
      } else {
        notificationPrefs = {
          ...notificationPrefs,
          items: notificationPrefs.items.map((p) => {
            if (p.kind !== input.kind || p.channel !== input.channel) return p;
            const next = { ...p, [input.scope]: input.enabled };
            return { ...next, effective: next.site ?? next.global ?? next.default };
          }),
        };
      }
      return jsonResponse(notificationPrefs);
    }

    if (path === "/v1/auth/logout" && method === "POST") {
      return jsonResponse({ ok: true });
    }

    if (path === "/v1/spaces" && method === "GET") {
      return jsonResponse({
        spaces: [
          {
            key: "default",
            name: "Default",
            ...spaceTypes({ fields: options.rootTypeFields }),
            ...spaceSettings,
          },
        ],
      });
    }

    const spaceSettingsMatch = path.match(/^\/v1\/spaces\/([^/]+)\/settings$/);
    if (spaceSettingsMatch && method === "PATCH") {
      if (
        body.defaultReplyPolicy === "open" ||
        body.defaultReplyPolicy === "closed" ||
        body.defaultReplyPolicy === "approval"
      ) {
        spaceSettings = { ...spaceSettings, defaultReplyPolicy: body.defaultReplyPolicy };
      }
      if (typeof body.maxReplyDepth === "number") {
        spaceSettings = { ...spaceSettings, maxReplyDepth: body.maxReplyDepth };
      }
      return jsonResponse({
        space: {
          key: "default",
          name: "Default",
          ...spaceTypes(),
          ...spaceSettings,
        },
      });
    }

    if (path === "/v1/collections" && method === "GET") {
      return jsonResponse({ collections, tags });
    }

    if (path === "/v1/posts" && method === "GET") {
      const rootId = url.searchParams.get("rootId");
      if (rootId) {
        const items = comments.filter((c) => c.rootId === rootId);
        return jsonResponse({ items });
      }

      const collectionParam = url.searchParams.get("collection");
      const prefixParam = url.searchParams.get("collectionPrefix");
      const tagParam = url.searchParams.get("tag");
      // The mock cursor is the offset of the next item
      const offset = Number(url.searchParams.get("cursor") ?? "0") || 0;
      const pageSize = Number(url.searchParams.get("pageSize") ?? "10") || 10;

      let filtered = [...posts];
      if (collectionParam) {
        const normalized = normalizeCollection(collectionParam);
        filtered = filtered.filter((p) => normalizeCollection(p.collection) === normalized);
      }
      if (prefixParam) {
        const normalized = normalizeCollection(prefixParam);
        filtered = filtered.filter((p) => {
          const col = normalizeCollection(p.collection);
          return col === normalized || col.startsWith(`${normalized}/`);
        });
      }
      if (tagParam) {
        const lower = tagParam.toLowerCase();
        filtered = filtered.filter((p) => p.tags?.some((t) => t.toLowerCase() === lower));
      }

      const items = filtered.slice(offset, offset + pageSize);
      const hasMore = offset + items.length < filtered.length;
      return jsonResponse({
        items,
        nextCursor: hasMore ? String(offset + items.length) : null,
        hasMore,
      });
    }

    if (path === "/v1/posts" && method === "POST") {
      const now = new Date().toISOString();
      const id = `created_${++seq}`;
      const author = options.bootstrap?.session.user ?? OWNER_USER;
      const parentId = typeof body.parentId === "string" ? body.parentId : null;
      const parentComment = parentId ? comments.find((c) => c.id === parentId) : null;
      const rootId =
        typeof body.rootId === "string"
          ? body.rootId
          : parentComment
            ? (parentComment.rootId ?? parentId)
            : parentId;

      const created: KnitActivePost = {
        id,
        siteId: site.id,
        space: "default",
        typeKey: typeof body.typeKey === "string" ? body.typeKey : parentId ? "reply" : "post",
        fields:
          body.fields && typeof body.fields === "object"
            ? (body.fields as Record<string, unknown>)
            : {},
        authorId: author.id,
        rootId,
        parentId,
        collection:
          typeof body.collection === "string"
            ? normalizeCollection(body.collection)
            : DEFAULT_KNIT_COLLECTION,
        slug: typeof body.slug === "string" && body.slug ? body.slug : rootId ? null : `post-${id}`,
        title: typeof body.title === "string" ? body.title : null,
        body: typeof body.body === "string" ? body.body : "",
        tags: Array.isArray(body.tags) ? (body.tags as string[]) : [],
        attachments: Array.isArray(body.attachments) ? (body.attachments as KnitAttachment[]) : [],
        status: body.status === "draft" ? "draft" : "published",
        replyPolicy:
          body.replyPolicy === "closed" || body.replyPolicy === "approval"
            ? body.replyPolicy
            : "open",
        isDeleted: false,
        deletedBy: null,
        publishedAt: body.status === "draft" ? null : now,
        createdAt: now,
        updatedAt: now,
        author,
        replyCount: 0,
      };

      if (rootId) {
        comments = [...comments, created];
      } else {
        posts = [created, ...posts];
      }

      return jsonResponse({ post: created }, 201);
    }

    const reportMatch = path.match(/^\/v1\/posts\/([^/]+)\/reports$/);
    if (reportMatch && method === "POST") {
      if (options.reportErrorMode === "already_reported") {
        return jsonResponse(
          { code: "ALREADY_REPORTED", message: "You have already reported this comment." },
          409,
        );
      }
      if (options.reportErrorMode === "rate_limit") {
        return jsonResponse({ code: "RATE_LIMIT_EXCEEDED", message: "Too many requests" }, 429, {
          "Retry-After": "30",
        });
      }
      return jsonResponse({ ok: true, reportId: `rep_${++seq}` }, 201);
    }

    const postMatch = path.match(/^\/v1\/posts\/([^/]+)$/);
    if (postMatch && method === "PATCH") {
      const targetId = decodeURIComponent(postMatch[1] ?? "");
      const now = new Date().toISOString();
      const postIdx = posts.findIndex((p) => p.id === targetId);
      if (postIdx >= 0) {
        const current = posts[postIdx] as KnitActivePost;
        const updated: KnitActivePost = {
          ...current,
          title: body.title !== undefined ? (body.title as string | null) : current.title,
          slug: body.slug !== undefined ? (body.slug as string | null) : current.slug,
          body: typeof body.body === "string" ? body.body : current.body,
          collection:
            typeof body.collection === "string"
              ? normalizeCollection(body.collection)
              : current.collection,
          tags: Array.isArray(body.tags) ? (body.tags as string[]) : current.tags,
          fields:
            body.fields && typeof body.fields === "object"
              ? // null clears the value (matching the real API)
                Object.fromEntries(
                  Object.entries({ ...current.fields, ...(body.fields as object) }).filter(
                    ([, value]) => value !== null,
                  ),
                )
              : current.fields,
          status:
            body.status === "draft" || body.status === "published" ? body.status : current.status,
          replyPolicy:
            body.replyPolicy === "open" ||
            body.replyPolicy === "closed" ||
            body.replyPolicy === "approval"
              ? body.replyPolicy
              : current.replyPolicy,
          updatedAt: now,
        };
        posts[postIdx] = updated;
        return jsonResponse({ post: updated });
      }

      const commentIdx = comments.findIndex((c) => c.id === targetId);
      if (commentIdx >= 0) {
        const current = comments[commentIdx] as KnitActivePost;
        const updated: KnitActivePost = {
          ...current,
          body: typeof body.body === "string" ? body.body : current.body,
          updatedAt: now,
        };
        comments[commentIdx] = updated;
        return jsonResponse({ post: updated });
      }
    }

    if (postMatch && method === "DELETE") {
      const targetId = decodeURIComponent(postMatch[1] ?? "");
      posts = posts.filter((p) => p.id !== targetId);
      comments = comments.filter((c) => c.id !== targetId);
      return jsonResponse({ ok: true, deletedId: targetId, mode: "hard" });
    }

    if (path === "/v1/media/presign" && method === "POST") {
      const assetId = `asset_${++seq}`;
      return jsonResponse({
        assetId,
        key: `uploads/${assetId}.png`,
        uploadUrl: `${MOCK_API_URL}/upload/${assetId}`,
        publicUrl: SAMPLE_IMAGE_URL,
        headers: { "Content-Type": "image/png" },
      });
    }

    if (path.startsWith("/upload/") && method === "PUT") {
      return new Response(null, { status: 200 });
    }

    if (path === "/v1/site/settings" && method === "PATCH") {
      if (Array.isArray(body.ngWords)) {
        site.ngWords = body.ngWords as string[];
      }
      return jsonResponse({ site });
    }

    if (path === "/v1/export" && method === "GET") {
      return jsonResponse({
        version: 1,
        exportedAt: new Date().toISOString(),
        site,
        posts,
      });
    }

    const userMatch = path.match(/^\/v1\/users\/([^/]+)$/);
    if (userMatch && method === "GET") {
      const userId = decodeURIComponent(userMatch[1] ?? "");
      const profile = profiles.get(userId) ?? OTHER_USER_PROFILE;
      const isBlocked = blocks.some((b) => b.userId === userId);
      return jsonResponse({ user: profile, isBlocked });
    }

    if (path === "/v1/me/profile" && method === "PATCH") {
      const current = options.bootstrap?.session.user ?? OWNER_USER;
      const updated: KnitSessionUser = {
        ...current,
        name: typeof body.name === "string" ? body.name : current.name,
        handle: body.handle !== undefined ? (body.handle as string | null) : current.handle,
        bio: typeof body.bio === "string" ? body.bio : current.bio,
        websiteUrl:
          body.websiteUrl !== undefined ? (body.websiteUrl as string | null) : current.websiteUrl,
        image: body.image !== undefined ? (body.image as string | null) : current.image,
      };
      profiles.set(updated.id, updated);
      return jsonResponse({ user: updated });
    }

    if (path === "/v1/me" && method === "DELETE") {
      return jsonResponse({ ok: true });
    }

    if (path === "/v1/moderation/reports" && method === "GET") {
      const status = url.searchParams.get("status") ?? "open";
      const filtered = status === "all" ? reports : reports.filter((r) => r.status === status);
      const openCount = reports.filter((r) => r.status === "open").length;
      return jsonResponse({
        items: filtered,
        openCount,
        page: 1,
        pageSize: 50,
        total: filtered.length,
        hasMore: false,
      });
    }

    const resolveMatch = path.match(/^\/v1\/moderation\/reports\/([^/]+)\/resolve$/);
    if (resolveMatch && method === "POST") {
      const reportId = decodeURIComponent(resolveMatch[1] ?? "");
      const action = String(body.action ?? "dismiss") as KnitReport["resolutionAction"];
      const now = new Date().toISOString();
      reports = reports.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status: action === "dismiss" ? "dismissed" : "resolved",
              resolutionAction: action,
              resolvedAt: now,
            }
          : r,
      );
      const updated = reports.find((r) => r.id === reportId);
      return jsonResponse({ ok: true, report: updated });
    }

    if (path === "/v1/moderation/pending" && method === "GET") {
      return jsonResponse({
        items: pendingReplies,
        pendingCount: pendingReplies.length,
        page: 1,
        pageSize: 50,
        total: pendingReplies.length,
        hasMore: false,
      });
    }

    const approveMatch = path.match(/^\/v1\/moderation\/replies\/([^/]+)\/approve$/);
    if (approveMatch && method === "POST") {
      const replyId = decodeURIComponent(approveMatch[1] ?? "");
      pendingReplies = pendingReplies.filter((r) => r.id !== replyId);
      return jsonResponse({ ok: true, id: replyId, status: "published" });
    }

    if (path === "/v1/moderation/blocks" && method === "GET") {
      return jsonResponse({ items: blocks });
    }

    if (path === "/v1/moderation/blocks" && method === "POST") {
      const userId = String(body.userId ?? "");
      const target = profiles.get(userId) ?? OTHER_USER_PROFILE;
      const created: KnitBlockedUser = {
        id: `blk_${++seq}`,
        siteId: site.id,
        userId,
        reason: typeof body.reason === "string" ? body.reason : null,
        createdAt: new Date().toISOString(),
        user: target,
      };
      blocks = [created, ...blocks.filter((b) => b.userId !== userId)];
      return jsonResponse({ block: created }, 201);
    }

    const unblockMatch = path.match(/^\/v1\/moderation\/blocks\/([^/]+)$/);
    if (unblockMatch && method === "DELETE") {
      const userId = decodeURIComponent(unblockMatch[1] ?? "");
      blocks = blocks.filter((b) => b.userId !== userId);
      return jsonResponse({ ok: true, userId });
    }

    return jsonResponse({ code: "NOT_FOUND", message: `Unmocked route: ${method} ${path}` }, 404);
  };
}

export interface StoryKnitProviderProps
  extends Omit<KnitProviderProps, "publishableKey" | "apiUrl" | "initialData"> {
  mode?: "owner" | "member" | "blocked" | "guest";
  mockOptions?: MockKnitApiOptions;
  children: ReactNode;
}

/**
 * Stateful KnitProvider wrapper for Storybook only.
 * Intercepts only fetches to `https://mock.knit.local`,
 * and does not affect Storybook's own network traffic at all.
 */
export function StoryKnitProvider({
  mode = "owner",
  mockOptions,
  children,
  ...providerProps
}: StoryKnitProviderProps) {
  const [bootstrap] = useState<KnitSiteBootstrapResponse>(
    () => mockOptions?.bootstrap ?? createBootstrap(mode),
  );
  const [handler] = useState<MockFetchHandler>(() =>
    createStatefulMockHandler({
      ...mockOptions,
      bootstrap,
    }),
  );

  ensureFetchProxyInstalled();
  activeHandler = handler;

  useEffect(() => {
    ensureFetchProxyInstalled();
    activeHandler = handler;
    return () => {
      if (activeHandler === handler) {
        activeHandler = null;
      }
    };
  }, [handler]);

  return (
    <KnitProvider
      publishableKey={MOCK_PUBLISHABLE_KEY}
      apiUrl={MOCK_API_URL}
      tokenStorage={null}
      initialData={bootstrap}
      {...providerProps}
    >
      {children}
    </KnitProvider>
  );
}
