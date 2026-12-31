/**
 * How to fix each error code, for people and AI agents.
 * API messages stay as the API wrote them; the CLI adds `hint`, `next` and `retryable` from this table.
 * The API has a test that every code the CLI can receive from `/manage` and the CLI paths of `/v1` is listed here.
 */
export interface HintEntry {
  hint: string;
  /** Commands that can be run as they are (nothing only a person can do) */
  next?: string[];
  /** false when running the same command again cannot succeed */
  retryable?: boolean;
}

const RELOGIN_FOR_SCOPE =
  "The token does not have this scope. Run `knit login --no-wait --restart` and ask a person to approve it in the browser with the missing scope. Retrying will not help.";
const NOT_VIA_CLI =
  "This operation is not available to CLI tokens. A person has to do it in the Knit console or on the site.";

export const HINTS: Record<string, HintEntry> = {
  // Authentication and scopes
  CLI_NOT_LOGGED_IN: {
    hint: "No token for this API URL. Run `knit login --no-wait` and ask a person to approve it in the browser. Do not ask the person to create a token by hand.",
    next: ["knit login --no-wait"],
    retryable: false,
  },
  CLI_TOKEN_REQUIRED: {
    hint: "No token was sent. Run `knit login --no-wait` and ask a person to approve it in the browser. Do not ask the person to create a token by hand.",
    next: ["knit login --no-wait"],
    retryable: false,
  },
  CLI_TOKEN_INVALID: {
    hint: "The token is unknown, revoked or expired. Run `knit login --no-wait` again. If the token was created a moment ago and passed with KNIT_TOKEN, wait a few seconds and retry once.",
    next: ["knit login --no-wait"],
    retryable: false,
  },
  CLI_SCOPE_REQUIRED: { hint: RELOGIN_FOR_SCOPE, next: ["knit whoami"], retryable: false },
  CLI_SCOPE_INSUFFICIENT: {
    hint: `${RELOGIN_FOR_SCOPE} details.missingScopes lists the scopes that would allow it.`,
    next: ["knit whoami"],
    retryable: false,
  },
  CLI_NOT_ALLOWED: { hint: NOT_VIA_CLI, retryable: false },
  CLI_BROWSER_NOT_ALLOWED: {
    hint: "CLI tokens cannot be used from a browser (the request had an Origin header). Call the API from a terminal or a server.",
    retryable: false,
  },
  CLI_SITE_NOT_ALLOWED: {
    hint: "The token is limited to another site. Use `knit whoami` to see which site, or run `knit login --no-wait --restart` and ask a person to approve it for this site.",
    next: ["knit whoami"],
    retryable: false,
  },
  CLI_NOT_A_MEMBER: {
    hint: "The signed-in account is not a member of this site. Check the site ID with `knit sites list`, or ask the site owner to invite the account.",
    next: ["knit sites list"],
    retryable: false,
  },
  CLI_SITE_SCOPED_TOKEN: {
    hint: "A token limited to one site cannot create sites. Run `knit login --no-wait --restart` and ask a person to approve it for all sites.",
    retryable: false,
  },
  UNAUTHORIZED: {
    hint: "The request was not authenticated. Run `knit login --no-wait` again.",
    next: ["knit login --no-wait"],
    retryable: false,
  },
  FORBIDDEN: {
    hint: "Your role on this site, or the site's plan, does not allow this (see details.requiredCapability or details.requiredRole). A person with a higher role has to do it, or the role or plan has to change in the console. A new token will not help.",
    retryable: false,
  },
  USER_BLOCKED: {
    hint: "The account is blocked on this site. Retrying will not help.",
    retryable: false,
  },
  PLAN_MEMBER_DISABLED: {
    hint: "The site's plan does not allow members other than the owner. The owner has to change the plan.",
    retryable: false,
  },

  // Device login
  CLI_DEVICE_AUTHORIZATION_PENDING: {
    hint: "The request has not been approved yet. Ask a person to open the URL, enter the code and approve, then run `knit login --no-wait` again.",
    next: ["knit login --no-wait"],
    retryable: true,
  },
  CLI_DEVICE_SLOW_DOWN: {
    hint: "Polling too fast. Wait a few seconds and run `knit login --no-wait` again.",
    next: ["knit login --no-wait"],
    retryable: true,
  },
  CLI_DEVICE_ACCESS_DENIED: {
    hint: "The request was denied in the browser. Start again with `knit login --no-wait` only if the person wants to.",
    retryable: false,
  },
  CLI_DEVICE_CODE_EXPIRED: {
    hint: "The code expired (10 minutes). Start again.",
    next: ["knit login --no-wait"],
  },
  CLI_DEVICE_CODE_INVALID: {
    hint: "The pending login is unknown or already used. Start again.",
    next: ["knit login --no-wait"],
  },

  // Site resolution
  CLI_NO_SITE: {
    hint: "No site is selected. Pass --site <id>, or run `knit link <id>` in the project directory.",
    next: ["knit sites list"],
    retryable: false,
  },
  NOT_FOUND: {
    hint: "Not found, or not visible to this token. Check the ID with the matching list command.",
    retryable: false,
  },
  UNAUTHORIZED_SITE: {
    hint: "The site was not found from its publishable key. Check the site with `knit sites list`.",
    next: ["knit sites list"],
    retryable: false,
  },
  INVALID_SITE_CREDENTIALS: { hint: NOT_VIA_CLI, retryable: false },
  ORIGIN_NOT_ALLOWED: { hint: NOT_VIA_CLI, retryable: false },
  SITE_SUSPENDED: {
    hint: "The site is suspended. The owner has to resolve it in the console.",
    retryable: false,
  },
  SITE_PAUSED: {
    hint: "The site is paused. The owner has to resume it in the console.",
    retryable: false,
  },

  // Cache revalidation (knit sites revalidate)
  REVALIDATE_NOT_CONFIGURED: {
    hint: "No revalidation URL is saved for this site. A person (the owner) has to save it in the Knit console (the cache refresh card in the site settings).",
    retryable: false,
  },
  REVALIDATE_SECRET_KEY_REQUIRED: {
    hint: "The site has no secret key to sign notifications. The owner has to issue one in the Knit console and set it on the site.",
    retryable: false,
  },
  REVALIDATE_ORIGIN_NOT_ALLOWED: {
    hint: "The origin of the saved revalidation URL is no longer in the site's allowed origins. Add it (`knit sites origins add --origin <url>`), or the owner saves a new URL in the console.",
    retryable: false,
  },
  REVALIDATE_URL_INVALID: {
    hint: "The saved revalidation URL can't be used (details.error). The owner has to save a new URL in the console.",
    retryable: false,
  },
  REVALIDATE_REDIRECTED: {
    hint: "The site answered with a redirect, which is not followed. The owner has to save the final URL in the console.",
    retryable: false,
  },
  REVALIDATE_TEST_FAILED: {
    hint: "The site did not accept the test notification (details.error). Check that the revalidation route is deployed and reachable, and that KNIT_SECRET_KEY on the site is the current secret key.",
  },

  // Input
  CLI_USAGE: { hint: "Check the command with --help.", retryable: false },
  CLI_UNKNOWN_COMMAND: {
    hint: "Unknown command. See details.suggestions, or run `knit --help`.",
    next: ["knit --help"],
    retryable: false,
  },
  CLI_INPUT_INVALID: {
    hint: "Fix every listed violation (details.violations) and run the command again.",
    retryable: false,
  },
  CLI_FILE_NOT_FOUND: { hint: "Check the path.", retryable: false },
  CLI_PROJECT_MISSING: {
    hint: "Run `knit link <siteId>` first, or pass --site.",
    next: ["knit sites list"],
    retryable: false,
  },
  CLI_TYPES_FILE_MISSING: {
    hint: "The post types file does not exist yet. Pull it first.",
    next: ["knit types pull"],
    retryable: false,
  },
  CLI_SPACE_REQUIRED: {
    hint: "Pass --space <key>. details.spaces lists the spaces you can use.",
    retryable: false,
  },
  CLI_SPACE_UNKNOWN: {
    hint: "No such space. details.suggestions lists close names; `knit spaces list` lists all.",
    next: ["knit spaces list"],
    retryable: false,
  },
  VALIDATION_ERROR: { hint: "Fix the input as the message says.", retryable: false },
  INVALID_INPUT: {
    hint: "Fix the input at the path in the message, then run the command again.",
    retryable: false,
  },
  INVALID_ORIGIN: {
    hint: "Give the origin as https://host (no path). http is accepted only for localhost.",
    retryable: false,
  },
  INVALID_REDIRECT_URI: {
    hint: "Give a full https URL (http only for localhost).",
    retryable: false,
  },
  INVALID_ICON_URL: { hint: "Give a full https URL for the icon.", retryable: false },
  INVALID_SPACE_ACCESS: {
    hint: "This combination of readable/writable settings is not allowed. See the message.",
    retryable: false,
  },

  // Confirmation and versions (exit code 4)
  CLI_CONFIRM_REQUIRED: {
    hint: "This would lose data. Check details, then run again with the flag in details.flag.",
    retryable: false,
  },
  SPACE_NOT_EMPTY: {
    hint: "The space has posts and deleting it deletes them (details.postCount). If that is intended, run again with --confirm.",
    retryable: false,
  },
  SPACE_WIDEN_UNCONFIRMED: {
    hint: "This makes existing posts readable by more people (counts in details). If that is intended, run again with --confirm-widen.",
    retryable: false,
  },
  SPACE_SETTINGS_CHANGED: {
    hint: "Someone changed the space settings in the meantime. Read them again and retry.",
    next: ["knit spaces list"],
  },
  SITE_SETTINGS_CHANGED: {
    hint: "Someone changed the site settings in the meantime. Retry the command.",
  },
  POST_TYPE_IMPORT_CONFLICT: {
    hint: "Someone changed the post types after your last pull. Keep a copy of knit/post-types.json, run `knit types pull --force`, reapply your edits, then push.",
    next: ["knit types pull --force", "knit types diff"],
  },
  POST_TYPE_IN_USE: {
    hint: "A type you remove started being used. Pull again and check the diff.",
    next: ["knit types pull", "knit types diff"],
  },
  POST_TYPE_IMPORT_INVALID: {
    hint: "Fix every violation (details.violations, with the path in the file), then run `knit types diff`.",
    next: ["knit types diff"],
    retryable: false,
  },
  POST_TYPE_IMPORT_TOO_LARGE: {
    hint: "The definition is larger than 256 KB. Remove unused types or fields.",
    retryable: false,
  },
  POST_TYPE_FIELD_NOT_RETIRED: {
    hint: "Only values under keys the type does not use can be purged.",
    retryable: false,
  },
  POST_TYPE_POSTS_CHANGED: {
    hint: "Posts were created or edited while the change was being applied. Nothing was written. Run the command again.",
    retryable: true,
  },
  POST_TYPE_HIDDEN_VALUES_CHANGED: {
    hint: "The post types or the number of posts with a value under this key changed since they were confirmed. A person can check the count in the console and delete again.",
    retryable: false,
  },
  POST_TYPE_MIGRATION_UNCONFIRMED: {
    hint: "Some existing posts will look different: they move to a new type, or an added field shows values already stored (details.migrations, details.revealedValues). If that is intended, run `knit types diff` (or `spaces update --dry-run`) and pass its confirmationToken as --confirm-migration <token>. details.reason `changed` means the impact differs from what was confirmed.",
    retryable: false,
  },
  POST_TYPE_REQUIRED_DEFAULT_MISSING: {
    hint: 'Existing posts move to this type, so every required field needs a default. Add "default" to the field in knit/post-types.json (or make it optional) and push it first.',
    next: ["knit types pull", "knit types diff"],
    retryable: false,
  },
  POST_TYPE_FIELD_KEY_RETIRED: {
    hint: "The key belonged to a removed field. Use another key, or have a person purge the old values in the console first.",
    retryable: false,
  },
  POST_TYPE_UNKNOWN_TYPE: {
    hint: "No such post type. Check knit/post-types.json, or push the type first.",
    next: ["knit types pull"],
    retryable: false,
  },
  POST_TYPE_KIND_MISMATCH: {
    hint: "Use a root type for rootType and reply types for replyTypes.",
    retryable: false,
  },
  POST_TYPE_DEFAULT_REPLY_NOT_LISTED: {
    hint: "defaultReplyType must be one of replyTypes.",
    retryable: false,
  },
  SPACE_KEY_CONFLICT: {
    hint: "A space with this key exists. Choose another key.",
    next: ["knit spaces list"],
    retryable: false,
  },
  SPACE_NOT_FOUND: {
    hint: "No such space.",
    next: ["knit spaces list"],
    retryable: false,
  },

  // /v1 (posts, replies, moderation, audience)
  POST_NOT_FOUND: {
    hint: "No such post, or it is not visible to this token (drafts are visible only to their author). Check the ID with `knit posts list`. To look a post up by its ID, use `knit posts get <id> --id --space <key>`.",
    retryable: false,
  },
  SLUG_CONFLICT: {
    hint: "Another post already uses this slug (drafts and deleted posts count). Choose another --slug.",
    retryable: false,
  },
  POST_TYPE_NOT_ALLOWED: {
    hint: "The space does not allow this post type. Omit --type-key to use the space's type, or check `knit spaces list`.",
    next: ["knit spaces list"],
    retryable: false,
  },
  NG_WORD_DETECTED: {
    hint: "The text contains a word the site blocks. Rewrite it; the list itself cannot be read or changed with a token.",
    retryable: false,
  },
  INVALID_ATTACHMENT: {
    hint: "Attachments must be images uploaded to this site. The CLI cannot upload media; remove the attachment.",
    retryable: false,
  },
  COMMENT_NOT_FOUND: { hint: "No such reply.", retryable: false },
  TARGET_COMMENT_MISSING: {
    hint: "The reported reply no longer exists. Dismiss the report instead.",
    retryable: false,
  },
  REPORT_NOT_FOUND: {
    hint: "No such report.",
    next: ["knit moderation reports"],
    retryable: false,
  },
  REPORT_ALREADY_PROCESSED: {
    hint: "Someone already handled this report. List the open reports again.",
    next: ["knit moderation reports"],
    retryable: false,
  },
  REPLY_CHANGED: {
    hint: "The reply changed after you read it. List pending replies again, check the body, then approve or reject with the new updatedAt.",
    next: ["knit moderation pending"],
    retryable: false,
  },
  PARENT_REPLY_PENDING: {
    hint: "The parent reply (details.parentId) is still pending approval. List pending replies and approve the parent reply first.",
    next: ["knit moderation pending"],
    retryable: false,
  },
  REPLY_NOT_APPROVABLE: {
    hint: "This reply cannot be approved in its current state (details.reason). Use `knit moderation reject` to remove it from the pending queue.",
    next: ["knit moderation pending"],
    retryable: false,
  },
  ALREADY_REPORTED: { hint: "Already reported.", retryable: false },
  CANNOT_REPORT_OWN_COMMENT: { hint: "You cannot report your own reply.", retryable: false },
  CANNOT_BLOCK_SELF: { hint: "You cannot block yourself.", retryable: false },
  CANNOT_BLOCK_OWNER: { hint: "The site owner cannot be blocked.", retryable: false },
  CANNOT_BLOCK_DELETED_USER: {
    hint: "The account was deleted; there is nothing to block.",
    retryable: false,
  },
  USER_ALREADY_SUSPENDED: { hint: "The user is already blocked.", retryable: false },
  USER_NOT_FOUND: { hint: "No such user.", retryable: false },
  AUDIENCE_NOT_FOUND: {
    hint: "The user is not a member.",
    next: ["knit audience list"],
    retryable: false,
  },
  AUDIENCE_ALREADY_MEMBER: {
    hint: "The user is already a member. Use `knit audience update` to change the expiry.",
    retryable: false,
  },
  AUDIENCE_USER_NOT_FOUND: {
    hint: "Only readers who have signed in to this site can be added. Find them with `knit audience candidates`.",
    next: ["knit audience candidates"],
    retryable: false,
  },
  AUDIENCE_LIMIT_REACHED: {
    hint: "The plan's member limit is reached. Remove a member, or the owner can change the plan.",
    retryable: false,
  },
  CLI_INTERNAL_ERROR: {
    hint: "Unexpected error in the CLI. Check whether the change was applied before retrying (for example with a list command).",
  },
  REQUEST_FAILED: { hint: "The API returned an error without a code. Retry later." },

  // Limits (exit code 5)
  RATE_LIMIT_EXCEEDED: { hint: "Too many requests. Wait for retryAfterSeconds, then retry." },
  SITE_REQUEST_LIMIT_EXCEEDED: {
    hint: "The site reached its monthly request limit. It resets next month (retryAfterSeconds); the owner can change the plan. Do not retry now.",
    retryable: false,
  },
  SITE_WRITE_LIMIT_EXCEEDED: {
    hint: "The site reached its monthly write limit. It resets next month (retryAfterSeconds); the owner can change the plan. Do not retry now.",
    retryable: false,
  },
  PLAN_LIMIT_SPACES: {
    hint: "The plan's space limit is reached. Delete a space, or the owner can change the plan.",
    retryable: false,
  },
  PLAN_LIMIT_APPROVAL: {
    hint: "Approval-based reply moderation requires a paid plan. The owner can upgrade the plan or use open/closed instead.",
    retryable: false,
  },
  PLAN_LIMIT_SITES: {
    hint: "The account's site limit is reached. A person has to delete a site or change the plan.",
    retryable: false,
  },
  SITE_CREATION_UNAVAILABLE: {
    hint: "Sites cannot be created right now. Try again later.",
  },
  INTERNAL_SERVER_ERROR: { hint: "Server error. Retry later." },

  // Network
  CLI_API_URL_INVALID: {
    hint: "KNIT_API_URL must be an https URL (http is accepted only for localhost).",
    retryable: false,
  },
  CLI_NETWORK_ERROR: { hint: "Could not reach the API. Check the network and KNIT_API_URL." },
  CLI_REDIRECT_REFUSED: {
    hint: "The API answered with a redirect. The CLI does not follow redirects so that tokens are not sent elsewhere. Check KNIT_API_URL.",
    retryable: false,
  },
};

export function hintFor(code: string): HintEntry | undefined {
  return HINTS[code];
}
