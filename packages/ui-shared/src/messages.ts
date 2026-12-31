import type {
  KnitNotificationChannel,
  KnitNotificationKind,
  KnitReplyPolicy,
  KnitSpaceLockedMode,
  KnitSpaceReadableBy,
  KnitSpaceWritableBy,
  KnitTranslatedErrorCode,
  ReportReason,
  ReportResolutionAction,
} from "@webbel/knit-core";
import {
  DEFAULT_KNIT_EDITOR_MESSAGES,
  type KnitEditorMessages,
  type KnitEditorMessagesOverride,
  mergeEditorMessages,
} from "@webbel/knit-editor/core";

export interface KnitMessages {
  common: {
    close: string;
    cancel: string;
    save: string;
    saving: string;
    submit: string;
    submitting: string;
    delete: string;
    edit: string;
    add: string;
    loading: string;
    processing: string;
    edited: string;
    draft: string;
    deleted: string;
    login: string;
    authenticating: string;
    logout: string;
    moderation: string;
    poweredByCta: string;
    /** Shown in place of UI that could not be loaded (e.g. an old tab after a deploy) */
    loadFailed: string;
    /** Button that reloads the page */
    reload: string;
  };
  collectionPicker: {
    label: string;
    lockedBadge: string;
    unsetRoot: string;
    unsetKeywords: readonly string[];
    removeSegmentAriaLabel: (segment: string) => string;
    placeholderEmpty: string;
    placeholderSub: string;
    clearAriaLabel: string;
    clearTitle: string;
    openSuggestionsAriaLabel: string;
    closeSuggestionsAriaLabel: string;
    suggestionsAriaLabel: string;
    noMatches: string;
    itemCount: (count: number) => string;
    createBadge: string;
    createSuffix: string;
  };
  comments: {
    sectionAriaLabel: string;
    title: (count: number) => string;
    closedNotice: string;
    /** Notice shown in the comment section for a post whose replies need approval */
    approvalNotice: string;
    /** Badge on a pending comment (visible only to its author and site admins) */
    pendingBadge: string;
    loading: string;
    empty: string;
    deletedComment: string;
    /** Replacement shown when published replies hang under someone else's pending reply */
    pendingPlaceholder: string;
    deletedUser: string;
    reply: string;
    replyPlaceholder: (authorName: string) => string;
    replyDefaultTarget: string;
    replySubmit: string;
    editSubmit: string;
    submit: string;
    placeholder: string;
    loginToComment: string;
    loginPreservesDraft: string;
    blockedNotice: string;
    restoredDraftNotice: string;
    block: string;
    report: string;
    toastPosted: string;
    toastReplied: string;
    toastUpdated: string;
    toastDeleted: string;
    toastBlocked: (name: string) => string;
    toastReported: string;
    confirmDelete: string;
    confirmBlock: (name: string) => string;
    fallbackUserName: string;
  };
  postList: {
    lockedLabel: string;
    /** Shown for a post that is not members-only (`participants` space, draft) but became unreadable and was hidden */
    unavailableLabel: string;
    defaultTitle: string;
    newPost: string;
    export: string;
    exporting: string;
    toastExported: string;
    filterBarAriaLabel: string;
    allCollections: string;
    prefixAllCollections: (prefix: string) => string;
    prefixDirectCollection: (prefix: string) => string;
    tagFilterLabel: string;
    publish: string;
    unpublish: string;
    viewDetail: string;
    /** aria-label of the "⋯" button that opens the post's owner actions (publish, edit, delete) */
    moreActions: string;
    commentCount: (count: number) => string;
    emptyTitle: string;
    emptyOwnerDesc: string;
    emptyOwnerCta: string;
    emptyVisitorDesc: string;
    loadMore: string;
    toastDraftSaved: string;
    toastPostUpdated: string;
    toastPostPublished: string;
    toastPostDeleted: string;
    toastPostUnpublished: string;
    confirmDeletePost: string;
  };
  postDetail: {
    backToList: string;
  };
  postEditor: {
    newTitle: string;
    editTitle: string;
    titlePlaceholder: string;
    slugPlaceholder: string;
    excerptLabel: string;
    excerptPlaceholder: string;
    adminLabelsLabel: string;
    adminLabelsPlaceholder: string;
    bodyPlaceholder: string;
    tagsLabel: string;
    tagsHint: string;
    autoTagBadge: string;
    excludeAutoTagAriaLabel: (tag: string) => string;
    removeTagAriaLabel: (tag: string) => string;
    tagInputPlaceholder: string;
    excludedAutoTagsLabel: string;
    restoreAutoTag: (tag: string) => string;
    existingTagsLabel: string;
    replyPolicyLabel: string;
    replyPolicies: Record<KnitReplyPolicy, string>;
    saveDraft: string;
    publish: string;
    publishAndUpdate: string;
  };
  profile: {
    dialogAriaLabel: string;
    closeBackdropAriaLabel: string;
    title: string;
    editTitle: string;
    changeAvatar: string;
    uploadingAvatar: string;
    removeAvatar: string;
    displayNameLabel: string;
    handleLabel: string;
    handlePlaceholder: string;
    bioLabel: string;
    bioPlaceholder: string;
    websiteLabel: string;
    saveProfile: string;
    deletedBadge: string;
    emptyBio: string;
    blockedBadge: string;
    blockOnSite: string;
    unblock: string;
    editProfile: string;
    deleteAccountTrigger: string;
    deleteAccountTitle: string;
    deleteAccountWarning: string;
    deleteAccountConfirmCheck: string;
    deleteAccountSubmit: string;
    deletingAccount: string;
    confirmBlock: (name: string) => string;
    toastBlocked: (name: string) => string;
    toastUnblocked: (name: string) => string;
    toastUpdated: string;
  };
  report: {
    dialogAriaLabel: string;
    closeBackdropAriaLabel: string;
    title: string;
    doneTitle: string;
    doneDescription: string;
    targetCommentLabel: string;
    reasonLegend: string;
    detailLabel: string;
    detailPlaceholder: string;
    /** Notice, shown before sending, that a report reaches Knit's operators (not only the site admins) */
    operatorNotice: string;
    submit: string;
    reasons: Record<ReportReason, { label: string; description: string }>;
  };
  moderation: {
    dialogAriaLabel: string;
    closeBackdropAriaLabel: string;
    title: string;
    openBadge: (count: number) => string;
    navAriaLabel: string;
    tabPending: (count: number) => string;
    tabReports: string;
    tabBlocks: string;
    tabNgWords: (count: number) => string;
    loadingPending: string;
    emptyPending: string;
    pendingHint: string;
    approve: string;
    approving: string;
    reject: string;
    confirmReject: string;
    toastApproved: string;
    toastRejected: string;
    filterOpen: string;
    filterResolved: string;
    filterDismissed: string;
    filterAll: string;
    loadingReports: string;
    emptyReports: string;
    postLabel: string;
    emptyCommentBody: string;
    authorLabel: string;
    unknownAuthor: string;
    blockedBadge: string;
    reporterLabel: string;
    guestReporter: string;
    detailLabel: string;
    resolvedLabel: string;
    actionLabels: Record<ReportResolutionAction, string>;
    confirmDeleteComment: string;
    confirmBlockUser: (name: string) => string;
    blockPendingNotice: string;
    parentPendingHint: string;
    parentDeletedHint: string;
    toastDismissed: string;
    toastDeletedComment: string;
    toastBlockedUser: string;
    toastUnblocked: (name: string) => string;
    toastSavedNgWords: string;
    loadingBlocks: string;
    emptyBlocks: string;
    unblock: string;
    unblocking: string;
    ngWordsHint: string;
    ngWordsPlaceholder: string;
    emptyNgWords: string;
    removeNgWordAriaLabel: (word: string) => string;
    saveNgWords: string;
  };
  ownerPanel: {
    triggerAriaLabel: string;
    dialogAriaLabel: string;
    closeBackdropAriaLabel: string;
    title: string;
    navAriaLabel: string;
    tabSettings: string;
    tabModeration: string;
    tabNotifications: string;
    tabExport: string;
    tabMembers: string;
    spacesHeading: string;
    spacesHint: string;
    spacesLoading: string;
    spacesEmpty: string;
    defaultReplyPolicyLabel: string;
    maxReplyDepthLabel: string;
    maxReplyDepthOption: (depth: number) => string;
    toastSpaceSaved: string;
    exportHint: string;
    readableByLabel: string;
    readableBy: Record<KnitSpaceReadableBy, string>;
    writableByLabel: string;
    writableBy: Record<KnitSpaceWritableBy, string>;
    lockedModeLabel: string;
    lockedMode: Record<KnitSpaceLockedMode, string>;
    widenTitle: string;
    /** Confirmation body. Includes the counts and who will gain access */
    widenBody: (counts: { postCount: number; replyCount: number }, who: string) => string;
    /** Change to headline-only (replies are invisible, so only the post count is shown) */
    widenBodyHeadline: (postCount: number, who: string) => string;
    widenWho: Record<"public" | "members" | "headline" | "membersHeadline", string>;
    widenConfirm: string;
    widenCancel: string;
    membersHint: string;
    membersListHeading: string;
    membersLoading: string;
    membersEmpty: string;
    membersAddHeading: string;
    membersSearchLabel: string;
    membersSearchPlaceholder: string;
    membersCandidatesEmpty: string;
    membersAdd: string;
    membersRemove: string;
    membersNoExpiry: string;
    membersExpiresLabel: string;
    membersExpiresInvalid: string;
    membersExpiresOn: (date: string) => string;
    membersExpired: string;
    toastMemberAdded: string;
    toastMemberRemoved: string;
    subscriptionsHeading: string;
    subscriptionsHint: string;
    allowSiteSubscriptionLabel: string;
    allowSpaceSubscriptionLabel: string;
    allowOwnPostSubscriptionLabel: string;
    allowOtherPostSubscriptionLabel: string;
    spaceAllowSubscriptionLabel: string;
    spaceSubscriptionParentDisabledHint: string;
    subscriptionDisableHint: string;
    subscribersHeading: string;
    subscribersCount: (count: number) => string;
    subscribersLoading: string;
    subscribersEmpty: string;
    toastSiteSaved: string;
  };
  /** Lock display and upgrade notice for a site whose plan lacks a feature */
  upgrade: {
    /** Label of the link shown to the owner */
    button: string;
    /** Shown to editors (non-owners): who can upgrade the plan */
    askOwner: string;
    /** Members tab */
    membersTitle: string;
    membersBody: string;
    /** Note on a locked "Who can read" option in space settings (`label` is the original option text) */
    lockedOption: (label: string) => string;
    spaceAccessBody: string;
    /** When writes to a non-public space are paused (a downgraded site) */
    spaceWriteTitle: string;
    spaceWriteBody: string;
    /** Shown to readers and non-admin writers, who cannot change the plan: no mention of plans */
    spacePausedNotice: string;
    /** Notifications tab */
    notificationsBody: string;
    /** Subscriptions section in Settings tab */
    subscriptionsBody: string;
  };
  notifications: {
    bellAriaLabel: string;
    bellAriaLabelUnread: (count: number) => string;
    title: string;
    loading: string;
    empty: string;
    loadMore: string;
    markAllRead: string;
    settings: string;
    backToList: string;
    unavailable: string;
    /** First line of a notification. `name` is the actor's display name */
    kinds: Record<KnitNotificationKind, (name: string) => string>;
    unknownActor: string;
    /** Notification of a kind this SDK does not know */
    unknownKind: string;
    /** Button that removes this site's own settings and returns to the all-sites ones */
    resetSite: string;
    settingsTitle: string;
    settingsHint: string;
    channels: Record<KnitNotificationChannel, string>;
    kindLabels: Record<KnitNotificationKind, string>;
    scopeLabel: string;
    scopeSite: string;
    scopeGlobal: string;
    autoSubscribeOwnPost: string;
    subscriptionDefaultsLabel: string;
    pushChannel: string;
    pushUnregister: string;
  };
  subscriptions: {
    subscribe: string;
    subscribing: string;
    subscribed: string;
    unsubscribe: string;
    unsubscribeConfirm: string;
    emailChannel: string;
    pushChannel: string;
    publicNotice: string;
    disabledByAdmin: string;
    loading: string;
    emptyList: string;
    listTitle: string;
    targetSite: string;
    targetSpace: string;
    targetPost: string;
    untitledPost: string;
    closeBackdropAriaLabel: string;
    dialogTitle: string;
    dialogLead: string;
    triggerSite: string;
    triggerSpace: string;
    triggerPost: string;
    triggerActiveSite: string;
    triggerActiveSpace: string;
    triggerActivePost: string;
    thisDeviceEnabled: string;
    thisDeviceNotRegistered: string;
    enableOnThisDevice: string;
    retryLoad: string;
    thisBrowserUnsupported: string;
  };
  lightbox: {
    dialogAriaLabel: string;
    closeBackdropAriaLabel: string;
  };
  inquiry: {
    nameLabel: string;
    emailLabel: string;
    titleLabel: string;
    bodyLabel: string;
    submitGuest: string;
    submitSignedIn: string;
    sendingAs: (email: string) => string;
    clearDraft: string;
    disclosure: string;
    termsLinkLabel: string;
    privacyLinkLabel: string;
    deleteLinkLabel: string;
    deletionFallback: string;
    doneHeading: string;
    receiptLabel: string;
    replyNotice: (email: string) => string;
    openThread: string;
    sendAnother: string;
    submitFailed: string;
  };
  errors: {
    invalidAvatarImageType: string;
    invalidAttachmentImageType: string;
    avatarImageTooLarge: string;
    attachmentImageTooLarge: string;
    maxImagesExceeded: (maxCount: number) => string;
    imageUploadFailed: string;
    avatarUploadFailed: string;
    loginFailed: string;
    commentBodyRequired: string;
    commentRateLimited: (seconds: number | null) => string;
    commentSubmitFailed: string;
    commentsLoadFailed: string;
    commentDeleteFailed: string;
    userBlockFailed: string;
    reportsLoadFailed: string;
    pendingLoadFailed: string;
    pendingApproveFailed: string;
    spaceSettingsUpdateFailed: string;
    blocksLoadFailed: string;
    reportResolveFailed: string;
    unblockFailed: string;
    ngWordsSaveFailed: string;
    postDeleteFailed: string;
    postStatusChangeFailed: string;
    postBodyRequired: string;
    /** Shown when a required field of the type (title, user-defined fields, etc.) is empty on submit */
    postRequiredFieldsMissing: string;
    postSaveFailed: string;
    postsLoadFailed: string;
    profileLoadFailed: string;
    displayNameRequired: string;
    profileUpdateFailed: string;
    deleteAccountFailed: string;
    blockUpdateFailed: string;
    reportRateLimited: (seconds: number | null) => string;
    reportSubmitFailed: string;
    siteSettingsUpdateFailed: string;
    exportFailed: string;
    audienceLoadFailed: string;
    audienceAddFailed: string;
    audienceUpdateFailed: string;
    audienceRemoveFailed: string;
    notificationsLoadFailed: string;
    notificationUpdateFailed: string;
    subscriptionsLoadFailed: string;
    subscriptionUpdateFailed: string;
    pushSubscribeFailed: string;
    pushPermissionDenied: string;
    pushPermissionDismissed: string;
    /** Rate limit (generic text for operations other than comments and reports) */
    rateLimited: (seconds: number | null) => string;
  };
  /**
   * Text per API / SDK error code. Server messages are developer-facing and not shown, so display from here.
   * Codes not listed here use the per-operation `errors.*Failed`
   */
  errorCodes: Record<KnitTranslatedErrorCode, string>;
  editor: KnitEditorMessages;
}

/**
 * A partial copy of `T` at every depth: any one text can be overridden on its own. Functions (texts
 * that take a count or a name) and lists (such as keywords) are replaced as a whole.
 */
export type KnitMessagesDeepPartial<T> = {
  [K in keyof T]?: T[K] extends (...args: never[]) => unknown
    ? T[K]
    : T[K] extends readonly unknown[]
      ? T[K]
      : T[K] extends object
        ? KnitMessagesDeepPartial<T[K]>
        : T[K];
};

export type KnitMessagesOverride = KnitMessagesDeepPartial<Omit<KnitMessages, "editor">> & {
  editor?: KnitEditorMessagesOverride;
};

export const DEFAULT_KNIT_LOCALE = "en-US";

export const DEFAULT_KNIT_MESSAGES: KnitMessages = {
  common: {
    close: "Close",
    cancel: "Cancel",
    save: "Save",
    saving: "Saving...",
    submit: "Submit",
    submitting: "Submitting...",
    delete: "Delete",
    edit: "Edit",
    add: "Add",
    loading: "Loading...",
    processing: "Processing...",
    edited: "Edited",
    draft: "Draft",
    deleted: "Deleted",
    login: "Sign in",
    authenticating: "Signing in...",
    logout: "Sign out",
    moderation: "Moderation",
    poweredByCta: "Add Knit to your site",
    loadFailed: "This couldn't be loaded. Reload the page and try again.",
    reload: "Reload page",
  },
  collectionPicker: {
    label: "Collection",
    lockedBadge: "Locked",
    unsetRoot: "Unset (Root)",
    unsetKeywords: ["root", "unset", "none"],
    removeSegmentAriaLabel: (segment) => `Remove segment ${segment}`,
    placeholderEmpty: "e.g. blog/january",
    placeholderSub: "Add sub-level...",
    clearAriaLabel: "Clear collection",
    clearTitle: "Clear",
    openSuggestionsAriaLabel: "Open suggestions",
    closeSuggestionsAriaLabel: "Close suggestions",
    suggestionsAriaLabel: "Collection suggestions",
    noMatches: "No matching collections",
    itemCount: (count) => `${count} ${count === 1 ? "post" : "posts"}`,
    createBadge: "New",
    createSuffix: "Create",
  },
  comments: {
    sectionAriaLabel: "Comments",
    title: (count) => `Comments (${count})`,
    closedNotice: "Comments are closed for this post.",
    approvalNotice: "Comments on this post are shown after the site approves them.",
    pendingBadge: "Awaiting approval",
    loading: "Loading comments...",
    empty: "No comments yet.",
    deletedComment: "[Deleted comment]",
    pendingPlaceholder: "[Comment awaiting approval]",
    deletedUser: "Deleted user",
    reply: "Reply",
    replyPlaceholder: (authorName) => `Reply to ${authorName}... (/ for commands)`,
    replyDefaultTarget: "comment",
    replySubmit: "Post reply",
    editSubmit: "Save changes",
    submit: "Post comment",
    placeholder: "Write a comment... (/ for commands)",
    loginToComment: "Sign in to comment",
    loginPreservesDraft: "Your draft will be preserved after signing in",
    blockedNotice: "You are restricted from posting or editing comments on this site.",
    restoredDraftNotice: "Restored your unsaved comment draft.",
    block: "Block",
    report: "Report",
    toastPosted: "Comment posted.",
    toastReplied: "Reply posted.",
    toastUpdated: "Comment updated.",
    toastDeleted: "Comment deleted.",
    toastBlocked: (name) => `Blocked ${name}.`,
    toastReported: "Report submitted.",
    confirmDelete: "Delete this comment?",
    confirmBlock: (name) =>
      `Block ${name} from this site? Blocked users can still read content, but cannot post or edit comments.`,
    fallbackUserName: "this user",
  },
  postList: {
    lockedLabel: "Members only",
    unavailableLabel: "Not available",
    defaultTitle: "Posts",
    newPost: "+ New post",
    export: "Export",
    exporting: "Exporting...",
    toastExported: "Exported all data (Markdown + Frontmatter / JSON).",
    filterBarAriaLabel: "Filter by collection and tag",
    allCollections: "All",
    prefixAllCollections: (prefix) => `All in ${prefix}`,
    prefixDirectCollection: (prefix) => `${prefix} (direct)`,
    tagFilterLabel: "Tag filter:",
    publish: "Publish",
    unpublish: "Unpublish",
    viewDetail: "Read more →",
    moreActions: "More actions",
    commentCount: (count) => `${count} ${count === 1 ? "comment" : "comments"}`,
    emptyTitle: "No posts yet",
    emptyOwnerDesc: "Create your first post to get started.",
    emptyOwnerCta: "Create first post",
    emptyVisitorDesc: "No published posts yet.",
    loadMore: "Load more",
    toastDraftSaved: "Draft saved.",
    toastPostUpdated: "Post updated.",
    toastPostPublished: "Post published.",
    toastPostDeleted: "Post deleted.",
    toastPostUnpublished: "Moved back to draft.",
    confirmDeletePost: "Delete this post? This action cannot be undone.",
  },
  postDetail: {
    backToList: "← Back to list",
  },
  postEditor: {
    newTitle: "New post",
    editTitle: "Edit post",
    titlePlaceholder: "Title (optional)",
    slugPlaceholder: "Slug (optional, auto-generated if empty, e.g. my-first-post)",
    excerptLabel: "Excerpt",
    excerptPlaceholder:
      "Excerpt (optional, admins only). Shown in lists that use excerpts, and instead of the body to people who can't read this space.",
    adminLabelsLabel: "Admin labels",
    adminLabelsPlaceholder:
      "Admin labels (comma-separated, up to 10 of 32 characters each, e.g. open, replied). Readers can't see them.",
    bodyPlaceholder: "Write your post... (/ for commands, #tag for auto-tagging)",
    tagsLabel: "Tags",
    tagsHint:
      "Auto-detected from #tags and external links in the body (can exclude or add manually)",
    autoTagBadge: "Auto",
    excludeAutoTagAriaLabel: (tag) => `Exclude auto tag ${tag}`,
    removeTagAriaLabel: (tag) => `Remove tag ${tag}`,
    tagInputPlaceholder: "Add tag (Enter)",
    excludedAutoTagsLabel: "Excluded auto tags:",
    restoreAutoTag: (tag) => `+ Restore #${tag}`,
    existingTagsLabel: "Existing tags:",
    replyPolicyLabel: "Comments",
    replyPolicies: {
      open: "Open (shown immediately)",
      approval: "Open (approve first)",
      closed: "Closed",
    },
    saveDraft: "Save draft",
    publish: "Publish",
    publishAndUpdate: "Publish & update",
  },
  profile: {
    dialogAriaLabel: "User profile",
    closeBackdropAriaLabel: "Close profile",
    title: "Profile",
    editTitle: "Edit profile",
    changeAvatar: "Change avatar",
    uploadingAvatar: "Uploading...",
    removeAvatar: "Remove avatar",
    displayNameLabel: "Display name *",
    handleLabel: "Handle (@id, optional)",
    handlePlaceholder: "e.g. dev_taro (3–30 lowercase letters, numbers, - or _)",
    bioLabel: "Bio",
    bioPlaceholder: "Write a short bio...",
    websiteLabel: "Website URL",
    saveProfile: "Save profile",
    deletedBadge: "Deleted",
    emptyBio: "No bio set yet.",
    blockedBadge: "Blocked on this site",
    blockOnSite: "Block on this site",
    unblock: "Unblock",
    editProfile: "Edit profile",
    deleteAccountTrigger: "Delete account...",
    deleteAccountTitle: "Delete account",
    deleteAccountWarning:
      "Deleting your account anonymizes your profile and removes all active sessions and linked accounts. This action cannot be undone.",
    deleteAccountConfirmCheck: "I understand this action cannot be undone",
    deleteAccountSubmit: "Delete account",
    deletingAccount: "Deleting account...",
    confirmBlock: (name) => `Block ${name} from this site?`,
    toastBlocked: (name) => `Blocked ${name}.`,
    toastUnblocked: (name) => `Unblocked ${name}.`,
    toastUpdated: "Profile updated.",
  },
  report: {
    dialogAriaLabel: "Report comment",
    closeBackdropAriaLabel: "Close report dialog",
    title: "Report comment",
    doneTitle: "Report submitted.",
    doneDescription:
      "Thank you. The site owner will review this report and take appropriate action.",
    targetCommentLabel: "Reported comment",
    reasonLegend: "Select a reason *",
    detailLabel: "Additional details (optional)",
    detailPlaceholder: "Provide any extra context or details...",
    operatorNotice:
      "When you submit a report, its content is sent to the site owner and to Knit, the service that runs this site's comments, for review.",
    submit: "Submit report",
    reasons: {
      spam: {
        label: "Spam or promotion",
        description: "Unrelated links or repetitive promotional content",
      },
      harassment: {
        label: "Harassment or abuse",
        description: "Attacks or threats directed at a person or group",
      },
      inappropriate: {
        label: "Inappropriate content",
        description: "Offensive, harmful, or unsafe content",
      },
      other: {
        label: "Other",
        description: "Other guideline violations not listed above",
      },
    },
  },
  moderation: {
    dialogAriaLabel: "Moderation panel",
    closeBackdropAriaLabel: "Close moderation panel",
    title: "Moderation",
    openBadge: (count) => `Open ${count}`,
    navAriaLabel: "Moderation menu",
    tabPending: (count) => `Pending (${count})`,
    tabReports: "Reports",
    tabBlocks: "Blocked users",
    tabNgWords: (count) => `Blocked words (${count})`,
    loadingPending: "Loading pending comments...",
    emptyPending: "No comments are waiting for approval.",
    pendingHint:
      "Comments on posts that require approval wait here. Only the author and site admins can see them until approved.",
    approve: "Approve",
    approving: "Approving...",
    reject: "Reject",
    confirmReject: "Reject and delete this comment?",
    toastApproved: "Comment approved.",
    toastRejected: "Comment rejected.",
    filterOpen: "Open",
    filterResolved: "Resolved",
    filterDismissed: "Dismissed",
    filterAll: "All",
    loadingReports: "Loading reports...",
    emptyReports: "No matching reports.",
    postLabel: "Post:",
    emptyCommentBody: "(No comment body)",
    authorLabel: "Author:",
    unknownAuthor: "Unknown / Deleted",
    blockedBadge: "Blocked",
    reporterLabel: "Reporter:",
    guestReporter: "Guest",
    detailLabel: "Details:",
    resolvedLabel: "Action taken:",
    actionLabels: {
      dismiss: "Dismiss",
      delete_comment: "Delete comment",
      block_user: "Block user",
      suspend_user: "Suspend account",
    },
    confirmDeleteComment: "Delete the reported comment and resolve this report?",
    confirmBlockUser: (name) => `Block ${name} from this site and resolve this report?`,
    parentPendingHint: "Approve the comment this replies to first.",
    parentDeletedHint:
      "The comment this replies to was deleted, so this reply cannot be approved. Reject it.",
    blockPendingNotice:
      "Blocking also deletes this user's comments waiting for approval. They do not come back if you unblock.",
    toastDismissed: "Report dismissed.",
    toastDeletedComment: "Comment deleted and report resolved.",
    toastBlockedUser: "User blocked and report resolved.",
    toastUnblocked: (name) => `Unblocked ${name}.`,
    toastSavedNgWords: "Blocked words saved.",
    loadingBlocks: "Loading blocked users...",
    emptyBlocks: "No blocked users.",
    unblock: "Unblock",
    unblocking: "Unblocking...",
    ngWordsHint:
      "Comments containing registered blocked words are automatically rejected on create or edit (case-insensitive).",
    ngWordsPlaceholder: "Enter a blocked word...",
    emptyNgWords: "No blocked words registered yet.",
    removeNgWordAriaLabel: (word) => `Remove ${word}`,
    saveNgWords: "Save blocked words",
  },
  ownerPanel: {
    triggerAriaLabel: "Open site management",
    dialogAriaLabel: "Site management",
    closeBackdropAriaLabel: "Close site management",
    title: "Site management",
    navAriaLabel: "Site management menu",
    tabSettings: "Settings",
    tabModeration: "Moderation",
    tabNotifications: "Notifications",
    tabExport: "Export",
    tabMembers: "Members",
    spacesHeading: "Spaces",
    spacesHint:
      "Settings for each space. Changing the default reply policy affects posts created from now on; existing posts keep theirs.",
    spacesLoading: "Loading spaces...",
    spacesEmpty: "No spaces available.",
    defaultReplyPolicyLabel: "Default reply policy",
    maxReplyDepthLabel: "Reply depth",
    maxReplyDepthOption: (depth) =>
      depth === 0
        ? "Flat (no replies to replies)"
        : `Up to ${depth} level${depth === 1 ? "" : "s"} of replies`,
    toastSpaceSaved: "Space settings saved.",
    exportHint:
      "Download posts (except other people's drafts and deleted posts), comments, and image URLs as JSON (Markdown with frontmatter).",
    readableByLabel: "Who can read",
    readableBy: {
      public: "Everyone",
      members: "Members",
      participants: "Participants only",
    },
    writableByLabel: "Who can write posts",
    writableBy: { admins: "Admins", members: "Members", signedIn: "Any signed-in reader" },
    lockedModeLabel: "What non-members see",
    lockedMode: { hide: "Nothing (not found)", headline: "Titles, excerpts and dates only" },
    widenTitle: "Make existing posts visible to more people?",
    widenBody: ({ postCount, replyCount }, who) =>
      `This space has ${postCount} post${postCount === 1 ? "" : "s"} and ${replyCount} repl${replyCount === 1 ? "y" : "ies"}. They will become visible to ${who}. This takes effect immediately.`,
    widenBodyHeadline: (postCount, who) =>
      `This space has ${postCount} post${postCount === 1 ? "" : "s"}. Their titles, excerpts and dates will become visible to ${who}; replies stay hidden. This takes effect immediately.`,
    widenWho: {
      public: "everyone, including signed-out visitors",
      members: "all members",
      // Used with widenBodyHeadline, which already says "titles, excerpts and dates"
      headline: "everyone, including signed-out visitors",
      membersHeadline:
        "all members, and everyone including signed-out visitors for titles, excerpts and dates only",
    },
    widenConfirm: "Make visible",
    widenCancel: "Cancel",
    membersHint:
      "Members can read the spaces that are for members only. Pick people who have signed in to this site. Available on paid plans.",
    membersListHeading: "Members",
    membersLoading: "Loading members...",
    membersEmpty: "No members yet.",
    membersAddHeading: "Add a member",
    membersSearchLabel: "Search readers who have signed in",
    membersSearchPlaceholder: "Name or handle",
    membersCandidatesEmpty: "No readers to add.",
    membersAdd: "Add",
    membersRemove: "Remove",
    membersNoExpiry: "No expiry",
    membersExpiresLabel: "Expires on (optional)",
    membersExpiresInvalid: "Choose a date in the future.",
    membersExpiresOn: (date) => `Expires ${date}`,
    membersExpired: "Expired",
    toastMemberAdded: "Member added.",
    toastMemberRemoved: "Member removed.",
    subscriptionsHeading: "Subscriptions",
    subscriptionsHint:
      "Choose what readers can subscribe to on this site. Available on paid plans.",
    allowSiteSubscriptionLabel: "Allow subscribing to the whole site",
    allowSpaceSubscriptionLabel: "Allow subscribing to spaces",
    allowOwnPostSubscriptionLabel: "Allow subscribing to own posts",
    allowOtherPostSubscriptionLabel: "Allow subscribing to other people's posts",
    spaceAllowSubscriptionLabel: "Allow subscriptions in this space",
    spaceSubscriptionParentDisabledHint:
      "Disabled because space subscriptions are turned off at the site level.",
    subscriptionDisableHint:
      "Turning this off pauses deliveries to existing subscribers until re-enabled.",
    subscribersHeading: "Site subscribers",
    subscribersCount: (count) => `${count} subscriber${count === 1 ? "" : "s"}`,
    subscribersLoading: "Loading subscribers...",
    subscribersEmpty: "No subscribers yet.",
    toastSiteSaved: "Site settings saved.",
  },
  upgrade: {
    button: "See plans",
    askOwner: "Ask the site owner to upgrade the plan.",
    membersTitle: "Members-only spaces are a paid feature",
    membersBody: "Upgrade to create members-only spaces and add members.",
    lockedOption: (label) => `${label} (paid plans)`,
    spaceAccessBody: "Spaces for members or participants are available on paid plans.",
    spaceWriteTitle: "New posts and replies are paused",
    spaceWriteBody:
      "This space is not public, and the current plan does not allow writing to it. Upgrade to resume. Existing content is kept.",
    spacePausedNotice: "New posts and replies are paused in this space.",
    notificationsBody:
      "Upgrade to get the notification list and notification emails. Report emails stay available.",
    subscriptionsBody:
      "Subscriptions let readers follow your site, spaces, or posts by email and Web Push. Available on paid plans.",
  },
  notifications: {
    bellAriaLabel: "Notifications",
    bellAriaLabelUnread: (count) => `Notifications (${count} unread)`,
    title: "Notifications",
    loading: "Loading notifications...",
    empty: "No notifications yet.",
    loadMore: "Load more",
    markAllRead: "Mark all as read",
    settings: "Settings",
    backToList: "Back",
    unavailable: "This post is no longer available.",
    kinds: {
      reply_to_post: (name) => `${name} replied to your post`,
      reply_to_reply: (name) => `${name} replied to your comment`,
      report_received: () => "A comment was reported",
      reply_pending: (name) => `${name} sent a reply that needs approval`,
      reply_approved: () => "Your reply was approved",
      participant_post: (name) => `${name} sent a message`,
    },
    unknownActor: "Someone",
    unknownKind: "You have a new notification",
    resetSite: "Use the all-sites settings here",
    settingsTitle: "Notification settings",
    settingsHint: "Choose which notifications you receive and where.",
    channels: { inApp: "In this list", email: "Email" },
    kindLabels: {
      reply_to_post: "Replies to your posts",
      reply_to_reply: "Replies to your comments",
      report_received: "Reports (site admins)",
      reply_pending: "Replies waiting for approval (site admins)",
      reply_approved: "Your replies being approved",
      participant_post: "Messages from readers (site admins)",
    },
    scopeLabel: "Apply to",
    scopeSite: "This site",
    scopeGlobal: "All sites",
    autoSubscribeOwnPost: "Automatically subscribe to posts and replies you write",
    subscriptionDefaultsLabel: "Default channels for automatic subscriptions",
    pushChannel: "Browser (Web Push)",
    pushUnregister: "Disable Web Push on this browser",
  },
  subscriptions: {
    subscribe: "Subscribe",
    subscribing: "Subscribing...",
    subscribed: "Subscribed",
    unsubscribe: "Unsubscribe",
    unsubscribeConfirm: "Unsubscribe from this?",
    emailChannel: "Email",
    pushChannel: "Web Push",
    publicNotice: "Your display name and avatar will be visible to the site administrators.",
    disabledByAdmin: "Paused by site administrator",
    loading: "Loading...",
    emptyList: "No subscriptions yet.",
    listTitle: "Subscriptions",
    targetSite: "Site",
    targetSpace: "Space",
    targetPost: "Post",
    untitledPost: "Untitled post",
    closeBackdropAriaLabel: "Close subscription dialog",
    dialogTitle: "Get update notifications",
    dialogLead: "You'll be notified when there are new posts and replies.",
    triggerSite: "Get update notifications",
    triggerSpace: "Get notifications for this space",
    triggerPost: "Get notifications for this post",
    triggerActiveSite: "Getting update notifications",
    triggerActiveSpace: "Getting notifications for this space",
    triggerActivePost: "Getting notifications for this post",
    thisDeviceEnabled: "This device is registered",
    thisDeviceNotRegistered: "Not registered on this device",
    enableOnThisDevice: "Also receive on this device",
    retryLoad: "Try again",
    thisBrowserUnsupported: "This browser can't receive it",
  },
  lightbox: {
    dialogAriaLabel: "Image preview",
    closeBackdropAriaLabel: "Close preview",
  },
  inquiry: {
    nameLabel: "Name",
    emailLabel: "Email",
    titleLabel: "Subject (optional)",
    bodyLabel: "Message",
    submitGuest: "Send",
    submitSignedIn: "Send",
    sendingAs: (email) => `Sending as ${email}`,
    clearDraft: "Clear draft",
    disclosure:
      "When you send, a reader account for this site is created with this email address (if one exists, it is used). The site operator and Knit store the content and use it for replies and records.",
    termsLinkLabel: "Terms",
    privacyLinkLabel: "Privacy policy",
    deleteLinkLabel: "How to delete",
    deletionFallback: "You can delete your account from your profile after signing in.",
    doneHeading: "Your message was sent",
    receiptLabel: "Reference number",
    replyNotice: (email) => `Replies will be sent to ${email}.`,
    openThread: "View the conversation",
    sendAnother: "Send another message",
    submitFailed: "Failed to send your message. Please try again.",
  },
  errors: {
    invalidAvatarImageType: "Only PNG, JPEG, and WebP images are supported for avatars.",
    invalidAttachmentImageType: "Only PNG, JPEG, and WebP images can be attached.",
    avatarImageTooLarge: "Avatar image must be 5MB or smaller.",
    attachmentImageTooLarge: "Each image must be 5MB or smaller.",
    maxImagesExceeded: (maxCount) => `You can attach up to ${maxCount} images.`,
    imageUploadFailed: "Failed to upload image.",
    avatarUploadFailed: "Failed to upload avatar image.",
    loginFailed: "Sign in failed.",
    commentBodyRequired: "Please enter a comment.",
    commentRateLimited: (seconds) =>
      seconds
        ? `You are posting too quickly. Please try again in ${seconds} seconds.`
        : "You are posting too quickly. Please wait a moment and try again.",
    commentSubmitFailed: "Failed to submit comment.",
    commentsLoadFailed: "Failed to load comments.",
    commentDeleteFailed: "Failed to delete comment.",
    userBlockFailed: "Failed to block user.",
    reportsLoadFailed: "Failed to load reports.",
    pendingLoadFailed: "Failed to load pending comments.",
    pendingApproveFailed: "Failed to approve the comment. Check the latest list and try again.",
    spaceSettingsUpdateFailed: "Failed to update space settings.",
    blocksLoadFailed: "Failed to load blocked users.",
    reportResolveFailed: "Failed to resolve report.",
    unblockFailed: "Failed to unblock user.",
    ngWordsSaveFailed: "Failed to save blocked words.",
    postDeleteFailed: "Failed to delete post.",
    postStatusChangeFailed: "Failed to update post status.",
    postBodyRequired: "Please enter post content.",
    postRequiredFieldsMissing: "Please fill in the required fields.",
    postSaveFailed: "Failed to save post.",
    postsLoadFailed: "Failed to load posts.",
    profileLoadFailed: "Failed to load profile.",
    displayNameRequired: "Please enter a display name.",
    profileUpdateFailed: "Failed to update profile.",
    deleteAccountFailed: "Failed to delete account.",
    blockUpdateFailed: "Failed to update block status.",
    reportRateLimited: (seconds) =>
      seconds
        ? `Too many report requests. Please try again in ${seconds} seconds.`
        : "Too many report requests. Please wait a moment and try again.",
    reportSubmitFailed: "Failed to submit report.",
    siteSettingsUpdateFailed: "Failed to update site settings.",
    notificationsLoadFailed: "Failed to load notifications.",
    notificationUpdateFailed: "Failed to update notifications.",
    subscriptionsLoadFailed: "Failed to load subscriptions.",
    subscriptionUpdateFailed: "Failed to update subscription.",
    pushSubscribeFailed: "Failed to update Web Push notifications.",
    pushPermissionDenied:
      "Browser notifications are blocked. Allow notifications in your browser settings to enable Web Push.",
    pushPermissionDismissed: "Notification permission was not granted.",
    exportFailed: "Failed to export data.",
    audienceLoadFailed: "Failed to load members.",
    audienceAddFailed: "Failed to add the member.",
    audienceUpdateFailed: "Failed to update the member.",
    audienceRemoveFailed: "Failed to remove the member.",
    rateLimited: (seconds) =>
      seconds
        ? `Too many requests. Please try again in ${seconds} seconds.`
        : "Too many requests. Please wait a moment and try again.",
  },
  errorCodes: {
    UNAUTHORIZED: "Please sign in to continue.",
    FORBIDDEN: "You do not have permission to do this.",
    USER_BLOCKED: "You are restricted from posting or editing on this site.",
    REPLIES_CLOSED: "Comments are closed for this post.",
    REPLY_CHANGED: "This comment was changed just now. Reload and review it again.",
    PARENT_REPLY_PENDING:
      "The parent comment is still awaiting approval. Approve the parent comment first.",
    REPLY_NOT_APPROVABLE:
      "This comment can no longer be approved in its current state. Reject it to clear it from the queue.",
    SITE_SUSPENDED: "This site is currently suspended.",
    SITE_PAUSED: "This site is currently paused.",
    SITE_WRITE_LIMIT_EXCEEDED:
      "This site has reached its monthly limit, so posting and editing are paused until next month.",
    SITE_REQUEST_LIMIT_EXCEEDED:
      "This site has reached its monthly limit and is unavailable until next month.",
    PLAN_MEMBER_DISABLED: "Member editing is not available on this site's current plan.",
    PLAN_LIMIT_STORAGE:
      "This site has reached its image storage limit. Delete images you no longer need, or ask the site owner to upgrade the plan.",
    PLAN_LIMIT_SPACES:
      "This site's current plan does not allow new posts in non-public spaces, or adding and changing members.",
    PLAN_LIMIT_APPROVAL: "Approval-based reply moderation is available on Personal and Pro plans.",
    PLAN_LIMIT_SUBSCRIPTIONS: "Subscriptions and Web Push are available on Personal and Pro plans.",
    SUBSCRIPTION_CHANNEL_REQUIRED:
      "Keep at least one channel (email or Web Push) enabled, or unsubscribe.",
    SUBSCRIPTION_LIMIT_REACHED: "You have reached the maximum number of subscriptions (500).",
    SUBSCRIPTION_DISABLED: "Subscriptions for this target are disabled by the site administrator.",
    SPACE_WIDEN_UNCONFIRMED: "This change needs to be confirmed first.",
    SPACE_SETTINGS_CHANGED:
      "The space settings were changed by someone else. Reload and try again.",
    INVALID_SPACE_ACCESS: "People who cannot read a space cannot write to it.",
    AUDIENCE_ALREADY_MEMBER: "This person is already a member.",
    AUDIENCE_NOT_FOUND: "This member was not found.",
    AUDIENCE_USER_NOT_FOUND: "This person has not signed in to this site.",
    AUDIENCE_LIMIT_REACHED: "This site has reached its limit of 500 members.",
    NG_WORD_DETECTED: "Your text contains a word that is not allowed on this site.",
    MAX_REPLY_DEPTH_EXCEEDED: "Replies cannot be nested any deeper here.",
    SLUG_CONFLICT: "This slug is already in use. Choose a different one.",
    POST_NOT_FOUND: "This post no longer exists.",
    SPACE_NOT_FOUND: "This content area does not exist.",
    COMMENT_NOT_FOUND: "This comment no longer exists.",
    INVALID_ATTACHMENT: "One of the attached images is invalid. Remove it and try again.",
    POST_TYPE_NOT_ALLOWED: "This kind of post can't be made here.",
    HANDLE_CONFLICT: "This handle is already taken.",
    RESERVED_HANDLE: "This handle is reserved. Choose a different one.",
    INVALID_HANDLE:
      "Handles must be 3-30 characters of lowercase letters, numbers, hyphens, or underscores.",
    INVALID_AVATAR: "The avatar image could not be found. Upload it again.",
    SOLE_OWNER_CANNOT_DELETE:
      "You cannot delete your account while you are the sole owner of a site. Transfer the site to someone else, or delete it, first.",
    ALREADY_REPORTED: "You have already reported this comment.",
    CANNOT_REPORT_OWN_COMMENT: "You cannot report your own comment.",
    REPORT_NOT_FOUND: "This report no longer exists.",
    REPORT_ALREADY_PROCESSED: "This report has already been handled.",
    CANNOT_BLOCK_OWNER: "Site owners cannot be blocked.",
    CANNOT_BLOCK_SELF: "You cannot block yourself.",
    CANNOT_BLOCK_DELETED_USER: "Deleted users cannot be blocked.",
    USER_ALREADY_SUSPENDED: "This user is already suspended.",
    TARGET_COMMENT_MISSING:
      "The reported comment has been deleted, so its author cannot be identified.",
    UNSUPPORTED_FILE_TYPE: "Only PNG, JPEG, and WebP images are supported.",
    FILE_TOO_LARGE: "Each image must be 5MB or smaller.",
    PAYLOAD_TOO_LARGE: "Each image must be 5MB or smaller.",
    INVALID_IMAGE_CONTENT: "The file is not a valid image.",
    UPLOAD_URL_EXPIRED: "The upload took too long. Please try again.",
    UPLOAD_FAILED: "Failed to upload image.",
    AUTH_IN_PROGRESS: "Sign-in is already in progress.",
    POPUP_BLOCKED: "The sign-in popup was blocked. Allow popups for this site and try again.",
    LOGIN_CANCELLED: "Sign-in was cancelled.",
    LOGIN_TIMEOUT: "Sign-in timed out. Please try again.",
    AUTH_STATE_MISMATCH: "Sign-in could not be verified. Please try again.",
    AUTH_POPUP_ERROR: "Sign-in failed. Please try again.",
  },
  editor: DEFAULT_KNIT_EDITOR_MESSAGES,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Lays `overrides` over `base` at every depth. `undefined` keeps the text of `base`. */
function mergeDeep<T>(base: T, overrides: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(overrides)) return base;
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) continue;
    const current = result[key];
    result[key] =
      isPlainObject(current) && isPlainObject(value) ? mergeDeep(current, value) : value;
  }
  return result as T;
}

/**
 * Lays `overrides` over `base` (the English defaults unless given), at every depth. Keys left
 * out, or set to `undefined`, keep the text of `base`.
 */
export function mergeKnitMessages(
  overrides?: KnitMessagesOverride,
  base: KnitMessages = DEFAULT_KNIT_MESSAGES,
): KnitMessages {
  if (!overrides) return base;
  const { editor, ...rest } = overrides;
  return {
    ...mergeDeep(base, rest),
    editor: mergeEditorMessages(editor, base.editor),
  };
}

/**
 * What `KnitProvider`'s `messages` accepts: one set of overrides, or several laid over each other in
 * order, later ones winning. A language pack such as `KNIT_MESSAGES_JA` is a full set, so it can be
 * the first layer and a site's own wording the next.
 */
export type KnitMessagesInput = KnitMessagesOverride | readonly KnitMessagesLayer[];

/** One layer of `KnitMessagesInput`. `false`, `null` and `undefined` are skipped, so `isJa && KNIT_MESSAGES_JA` works. */
export type KnitMessagesLayer = KnitMessagesOverride | false | null | undefined;

/** Resolves `KnitProvider`'s `messages` to a full set, laying each layer over the English defaults. */
export function resolveKnitMessages(input?: KnitMessagesInput): KnitMessages {
  if (!isMessagesLayers(input)) return mergeKnitMessages(input);
  let result = DEFAULT_KNIT_MESSAGES;
  for (const layer of input) {
    if (layer) result = mergeKnitMessages(layer, result);
  }
  return result;
}

function isMessagesLayers(
  input: KnitMessagesInput | undefined,
): input is readonly KnitMessagesLayer[] {
  return Array.isArray(input);
}
