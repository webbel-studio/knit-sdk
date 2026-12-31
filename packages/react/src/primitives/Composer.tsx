"use client";

import {
  KNIT_MEDIA_ALLOWED_TYPES,
  KNIT_REPLY_POLICIES,
  type KnitPostFields,
  type KnitPostTypeField,
  type KnitPostTypeKey,
  type KnitReplyPolicy,
  type KnitRootPostStatus,
  type KnitSpaceKey,
} from "@webbel/knit-core";
import {
  type KnitEditorMessages,
  KnitMarkdownEditor,
  type KnitMarkdownEditorProps,
  mergeEditorMessages,
} from "@webbel/knit-editor";
import {
  type ButtonHTMLAttributes,
  type FormEvent,
  type FormHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { KnitMarkdown } from "../components/KnitMarkdown";
import {
  useKnitCustomization,
  useKnitMessages,
  useKnitSession,
  useOptionalKnitStyleConfig,
} from "../context/KnitProvider";
import {
  type UseKnitComposerOptions,
  type UseKnitComposerResult,
  normalizeFieldVisibilityOptions,
  useKnitComposer,
} from "../hooks/useKnitComposer";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";

export interface ComposerContextValue extends UseKnitComposerResult {
  onCancel?: () => void;
  asFragment: boolean;
  defaultStatus: KnitRootPostStatus;
}

const ComposerContext = createContext<ComposerContextValue | null>(null);

export function useComposerContext(): ComposerContextValue {
  const ctx = useContext(ComposerContext);
  if (!ctx) {
    throw new Error("Composer.* components must be used within <Composer.Root>.");
  }
  return ctx;
}

/**
 * Props of `Composer.Root`: the `useKnitComposer` options (including the exclusive
 * `visibleFields` / `hiddenFields`) plus form attributes
 */
export type ComposerRootProps = UseKnitComposerOptions &
  Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit"> & {
    onCancel?: () => void;
    /** Status sent by the default submit (default: "published") */
    defaultStatus?: KnitRootPostStatus;
    /** When true, no <form> wrapper is rendered and only Context is provided */
    asFragment?: boolean;
    children: ReactNode;
  };

/**
 * The inputs are filled from `initialPost` on the first render only, so start over when
 * - another post is given (including when it arrives after the first render),
 * - the inputs were filled from a headline-only (`locked`) post and it becomes readable, or
 * - while editing, the signed-in user changes or signs out (what one user typed is not left for the next).
 * A form filled from a readable post is kept if the post turns `locked` for a while (saving is refused meanwhile)
 */
function ComposerRoot(props: ComposerRootProps) {
  const id = props.initialPost?.id ?? "new";
  const locked = props.initialPost?.locked === true;
  const userId = useKnitSession().user?.id ?? null;
  const [form, setForm] = useState({ id, filledLocked: locked, userId, generation: 0 });
  const userChanged = form.userId !== userId;
  const refill =
    form.id !== id ||
    (form.filledLocked && !locked) ||
    // Signing in from the form (no previous user) keeps it, as does anything in a new post's draft
    (userChanged && form.userId !== null && id !== "new");
  if (refill || userChanged) {
    setForm({
      id,
      filledLocked: refill ? locked : form.filledLocked,
      userId,
      generation: form.generation + (refill ? 1 : 0),
    });
  }
  return <ComposerForm key={form.generation} {...props} />;
}

function ComposerForm({
  typeKey,
  space,
  parentId,
  initialPost,
  initialBody,
  initialAttachments,
  defaultCollection,
  lockedCollection,
  collectionPrefix,
  availableCollections,
  availableTags,
  resolveAutoTags,
  visibleFields,
  hiddenFields,
  defaultValues,
  persistDraft,
  draftScope,
  onSubmit,
  onSaved,
  onCancel,
  defaultStatus = "published",
  asFragment = false,
  children,
  ...formProps
}: ComposerRootProps) {
  // Root props are not narrowed per type (any space or type is accepted)
  const composer = useKnitComposer<
    KnitSpaceKey | undefined,
    string | null | undefined,
    KnitPostTypeKey
  >({
    typeKey,
    space,
    parentId,
    initialPost,
    initialBody,
    initialAttachments,
    defaultCollection,
    lockedCollection,
    collectionPrefix,
    availableCollections,
    availableTags,
    resolveAutoTags,
    ...normalizeFieldVisibilityOptions(visibleFields, hiddenFields),
    defaultValues,
    persistDraft,
    draftScope,
    onSubmit,
    onSaved,
  });

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void composer.submit(defaultStatus);
  };

  const contextValue: ComposerContextValue = {
    ...composer,
    onCancel,
    asFragment,
    defaultStatus,
  };

  return (
    <ComposerContext.Provider value={contextValue}>
      {asFragment ? (
        children
      ) : (
        <form {...formProps} onSubmit={handleFormSubmit}>
          {children}
        </form>
      )}
    </ComposerContext.Provider>
  );
}

export interface ComposerEditorProps
  extends Omit<KnitMarkdownEditorProps, "value" | "onChange" | "onUploadImages" | "renderPreview"> {
  /** Whether to allow image uploads while signed out (default: false) */
  allowUnauthenticatedUpload?: boolean;
  /** Set to override the preview renderer */
  renderPreview?: (markdown: string) => ReactNode;
}

function ComposerEditor({
  allowUnauthenticatedUpload = false,
  renderPreview,
  onImageClick,
  disabled,
  accept,
  injectStyles,
  styleNonce,
  ...rest
}: ComposerEditorProps) {
  const { body, setBody, isSubmitting, isAuthenticated, uploadInlineImages } = useComposerContext();
  const { markdownEditor, markdownComponents } = useKnitCustomization();
  const { editor: editorMessages } = useKnitMessages();
  const mergedEditorMessages = useMemo(() => {
    // Local messages (one override or layers) go over KnitProvider's messages.editor
    const layers = Array.isArray(rest.messages) ? rest.messages : [rest.messages];
    return layers.reduce<KnitEditorMessages>(
      (acc, layer) => (layer ? mergeEditorMessages(layer, acc) : acc),
      editorMessages,
    );
  }, [rest.messages, editorMessages]);
  const styleConfig = useOptionalKnitStyleConfig();
  const MarkdownEditorComponent = markdownEditor ?? KnitMarkdownEditor;

  const handleUploadImages = useCallback(
    async (files: File[]) => {
      const uploaded = await uploadInlineImages(files);
      return uploaded.map((att) => ({
        url: att.url,
        alt: att.alt ?? "image",
      }));
    },
    [uploadInlineImages],
  );

  const canUpload = allowUnauthenticatedUpload || isAuthenticated;

  return (
    <MarkdownEditorComponent
      {...rest}
      messages={mergedEditorMessages}
      value={body}
      onChange={setBody}
      disabled={disabled ?? isSubmitting}
      accept={accept ?? KNIT_MEDIA_ALLOWED_TYPES.join(",")}
      injectStyles={injectStyles ?? styleConfig.injectStyles}
      styleNonce={styleNonce ?? styleConfig.styleNonce}
      onUploadImages={canUpload ? handleUploadImages : undefined}
      onImageClick={onImageClick}
      renderPreview={
        renderPreview ??
        ((markdown) => (
          <KnitMarkdown
            content={markdown}
            components={markdownComponents}
            onImageClick={onImageClick}
          />
        ))
      }
    />
  );
}

export type ComposerTitleInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>;

function ComposerTitleInput({ disabled, ...rest }: ComposerTitleInputProps) {
  const { title, setTitle, isSubmitting, fieldVisibility } = useComposerContext();
  // Do not show the input for types that do not use a title, or when the field is hidden
  if (!fieldVisibility.title) return null;
  return (
    <input
      type="text"
      {...rest}
      value={title}
      onChange={(e) => setTitle(e.target.value)}
      disabled={disabled ?? isSubmitting}
    />
  );
}

export type ComposerExcerptInputProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange"
>;

/** Excerpt for headline-only posts (root posts by site admins only. Renders nothing otherwise) */
function ComposerExcerptInput({ disabled, ...rest }: ComposerExcerptInputProps) {
  const { canEditExcerpt, excerpt, setExcerpt, isSubmitting, fieldVisibility } =
    useComposerContext();
  if (!canEditExcerpt) return null;
  // Do not show the input for types that do not use an excerpt, or when the field is hidden
  if (!fieldVisibility.excerpt) return null;
  return (
    <textarea
      rows={2}
      maxLength={300}
      {...rest}
      value={excerpt}
      onChange={(e) => setExcerpt(e.target.value)}
      disabled={disabled ?? isSubmitting}
    />
  );
}

export type ComposerAdminLabelsInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>;

/** Admin labels (comma separated, hidden from readers. Root posts by site admins only) */
function ComposerAdminLabelsInput({ disabled, ...rest }: ComposerAdminLabelsInputProps) {
  const { canEditAdminFields, adminLabels, setAdminLabels, isSubmitting, fieldVisibility } =
    useComposerContext();
  if (!canEditAdminFields) return null;
  if (!fieldVisibility.adminLabels) return null;
  return (
    <input
      type="text"
      {...rest}
      value={adminLabels}
      onChange={(e) => setAdminLabels(e.target.value)}
      disabled={disabled ?? isSubmitting}
    />
  );
}

export type ComposerSlugInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>;

function ComposerSlugInput({ disabled, ...rest }: ComposerSlugInputProps) {
  const { slug, setSlug, isSubmitting, fieldVisibility } = useComposerContext();
  // Do not show the input for types that do not use a slug (referenced by ID), or when the field is hidden
  if (!fieldVisibility.slug) return null;
  return (
    <input
      type="text"
      {...rest}
      value={slug}
      onChange={(e) => setSlug(e.target.value)}
      disabled={disabled ?? isSubmitting}
    />
  );
}

export type ComposerTagInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
>;

function ComposerTagInput({ disabled, onKeyDown, ...rest }: ComposerTagInputProps) {
  const { tagInput, setTagInput, addManualTag, isSubmitting, fieldVisibility } =
    useComposerContext();
  // Do not show the input for types that do not use tags, or when the field is hidden
  if (!fieldVisibility.tags) return null;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (tagInput.trim()) {
        addManualTag(tagInput);
      }
    }
  };

  return (
    <input
      type="text"
      {...rest}
      value={tagInput}
      onChange={(e) => setTagInput(e.target.value)}
      onKeyDown={handleKeyDown}
      disabled={disabled ?? isSubmitting}
    />
  );
}

export type ComposerReplyPolicySelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "value" | "onChange" | "children"
>;

/** Choose how the root post accepts replies (none, publish immediately, publish after approval) */
function ComposerReplyPolicySelect({ disabled, ...rest }: ComposerReplyPolicySelectProps) {
  const { replyPolicy, setReplyPolicy, isSubmitting, fieldVisibility } = useComposerContext();
  const { approvalReplyPolicy } = useKnitPlanFeatures();
  const m = useKnitMessages();
  if (!fieldVisibility.replyPolicy) return null;
  return (
    <select
      {...rest}
      value={replyPolicy}
      onChange={(e) => setReplyPolicy(e.target.value as KnitReplyPolicy)}
      disabled={disabled ?? isSubmitting}
    >
      {KNIT_REPLY_POLICIES.map((policy) => {
        const locked = !approvalReplyPolicy && policy === "approval" && policy !== replyPolicy;
        return (
          <option key={policy} value={policy} disabled={locked}>
            {locked
              ? m.upgrade.lockedOption(m.postEditor.replyPolicies[policy])
              : m.postEditor.replyPolicies[policy]}
          </option>
        );
      })}
    </select>
  );
}

export interface ComposerFieldRenderState {
  /** Definition of the type's field (label, kind, required, options) */
  field: KnitPostTypeField;
  /** Current value (undefined if empty) */
  value: unknown;
  /** Set the value. `undefined` clears it */
  setValue: (value: unknown) => void;
  disabled: boolean;
}

/**
 * Keys allowed for `Composer.Field`'s `name`. `string` when no type key `K` is given,
 * with one (and `KnitTypeRegistry` filled), the field keys of that type
 */
export type ComposerFieldName<K extends string = string> = string extends K
  ? string
  : Extract<keyof KnitPostFields<K>, string>;

export interface ComposerFieldProps<K extends string = string>
  extends Omit<
    InputHTMLAttributes<HTMLElement>,
    "name" | "value" | "onChange" | "type" | "children" | "checked"
  > {
  /**
   * Key of a user-defined field (the type's `fields[].key`). With `<Composer.Field<"typeKey"> name="..." />`,
   * passing the type key allows only that type's field keys
   */
  name: ComposerFieldName<K>;
  /** Label for no choice (optional `select`). Empty by default */
  emptyOptionLabel?: string;
  /** When drawing the input yourself. If omitted, an input suited to the field kind is drawn */
  children?: (state: ComposerFieldRenderState) => ReactNode;
}

/**
 * Input for one user-defined field of the post type. The host site builds labels and layout itself.
 * Renders nothing for keys not in the type or while the type is unknown.
 * By kind: `text`→input, `longText`→textarea, `number`→input[type=number], `boolean`→checkbox,
 * `select`→select, `date`→input[type=date]
 */
function ComposerField<K extends string = string>({
  name,
  emptyOptionLabel = "",
  children,
  disabled,
  ...rest
}: ComposerFieldProps<K>) {
  const { postType, fields, setField, isSubmitting } = useComposerContext();
  const field = postType?.fields.find((item) => item.key === name);
  if (!field) return null;
  const value = (fields as Record<string, unknown>)[name];
  const setValue = (next: unknown) =>
    (setField as (key: string, value: unknown) => void)(name, next);
  const isDisabled = disabled ?? isSubmitting;
  if (children) return <>{children({ field, value, setValue, disabled: isDisabled })}</>;

  const common = {
    ...rest,
    name,
    disabled: isDisabled,
    required: rest.required ?? field.required,
    "data-knit-field": field.key,
    "data-knit-field-kind": field.kind,
  };
  const textValue = typeof value === "string" || typeof value === "number" ? String(value) : "";
  const setText = (raw: string) => setValue(raw === "" ? undefined : raw);

  switch (field.kind) {
    case "longText":
      return (
        <textarea
          {...(common as TextareaHTMLAttributes<HTMLTextAreaElement>)}
          value={textValue}
          onChange={(e) => setText(e.target.value)}
        />
      );
    case "number":
      return (
        <ComposerNumberFieldInput
          {...(common as InputHTMLAttributes<HTMLInputElement>)}
          // Show values that are not numbers (NaN, Infinity) as no value (so the field sync does not stall)
          value={typeof value === "number" && Number.isFinite(value) ? value : undefined}
          setValue={setValue}
        />
      );
    case "boolean":
      return (
        <input
          {...(common as InputHTMLAttributes<HTMLInputElement>)}
          // A checkbox's required would mean "must be checked", so do not set it
          required={false}
          type="checkbox"
          checked={value === true}
          onChange={(e) => setValue(e.target.checked)}
        />
      );
    case "select": {
      // A value removed from the options (saved before the type changed) shows as unselected instead of looking like the first option is selected
      const options = field.options ?? [];
      const selected = options.includes(textValue) ? textValue : "";
      return (
        <select
          {...(common as SelectHTMLAttributes<HTMLSelectElement>)}
          value={selected}
          onChange={(e) => setText(e.target.value)}
        >
          {!field.required || selected === "" ? <option value="">{emptyOptionLabel}</option> : null}
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      );
    }
    case "date":
      return (
        <input
          {...(common as InputHTMLAttributes<HTMLInputElement>)}
          type="date"
          value={textValue}
          onChange={(e) => setText(e.target.value)}
        />
      );
    default:
      return (
        <input
          {...(common as InputHTMLAttributes<HTMLInputElement>)}
          type="text"
          value={textValue}
          onChange={(e) => setText(e.target.value)}
        />
      );
  }
}

/**
 * Number field. In-progress text ("-", "1." etc.) stays inside the field, and only values confirmed as numbers go into fields.
 * When the value changes from outside (e.g. reset after submit), the field text follows
 */
function ComposerNumberFieldInput({
  value,
  setValue,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: number | undefined;
  setValue: (value: unknown) => void;
}) {
  const [raw, setRaw] = useState(value === undefined ? "" : String(value));
  const parsedRaw = Number(raw);
  const committed = raw.trim() === "" || !Number.isFinite(parsedRaw) ? undefined : parsedRaw;
  // Compare with === (-0 and 0 are the same. NaN is never passed, so === is enough). With Object.is, when the parent passes -0
  // it would keep disagreeing with the 0 read from the field text "0", and the in-render resync would never stop
  if (committed !== value) {
    // Change from outside (the confirmed value and the field text disagree). Resync during render
    setRaw(value === undefined ? "" : String(value));
  }
  return (
    <input
      {...rest}
      type="number"
      value={raw}
      onChange={(e) => {
        const next = e.target.value;
        setRaw(next);
        const parsed = Number(next);
        setValue(next.trim() === "" || !Number.isFinite(parsed) ? undefined : parsed);
      }}
    />
  );
}

export interface ComposerSubmitRenderState {
  isAuthenticated: boolean;
  isAuthenticating: boolean;
  isSubmitting: boolean;
  isUploading: boolean;
  isEditMode: boolean;
  isReplyMode: boolean;
}

export interface ComposerSubmitProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** When set, runs submit(status) with type="button". When omitted, type="submit" (or runs with the given status) */
  status?: KnitRootPostStatus;
  children: ReactNode | ((state: ComposerSubmitRenderState) => ReactNode);
}

function ComposerSubmit({
  status,
  disabled,
  onClick,
  type,
  children,
  ...rest
}: ComposerSubmitProps) {
  const {
    isAuthenticated,
    isAuthenticating,
    isSubmitting,
    isUploading,
    isBlocked,
    planLocked,
    isEditMode,
    isReplyMode,
    asFragment,
    defaultStatus,
    submit,
  } = useComposerContext();

  const isDisabled =
    disabled ??
    (isBlocked || planLocked || (isAuthenticated ? isSubmitting || isUploading : isAuthenticating));

  const buttonType = type ?? (asFragment || status ? "button" : "submit");

  const handleClick: ButtonHTMLAttributes<HTMLButtonElement>["onClick"] = (e) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    if (buttonType === "button") {
      void submit(status ?? defaultStatus);
    }
  };

  const content =
    typeof children === "function"
      ? children({
          isAuthenticated,
          isAuthenticating,
          isSubmitting,
          isUploading,
          isEditMode,
          isReplyMode,
        })
      : children;

  return (
    <button {...rest} type={buttonType} disabled={isDisabled} onClick={handleClick}>
      {content}
    </button>
  );
}

export type ComposerCancelProps = ButtonHTMLAttributes<HTMLButtonElement>;

function ComposerCancel({ disabled, onClick, children, ...rest }: ComposerCancelProps) {
  const { isSubmitting, onCancel } = useComposerContext();
  if (!onCancel && !onClick) return null;

  return (
    <button
      type="button"
      {...rest}
      disabled={disabled ?? isSubmitting}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) {
          onCancel?.();
        }
      }}
    >
      {children}
    </button>
  );
}

export interface ComposerErrorProps {
  className?: string;
  children?: (error: string) => ReactNode;
}

function ComposerError({ className, children }: ComposerErrorProps) {
  const { error } = useComposerContext();
  if (!error) return null;
  if (children) return <>{children(error)}</>;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
  );
}

function ComposerRestoredNotice({ children }: { children: ReactNode }) {
  const { restoredNotice, isAuthenticated } = useComposerContext();
  if (!restoredNotice || !isAuthenticated) return null;
  return <>{children}</>;
}

function ComposerBlockedFallback({ children }: { children: ReactNode }) {
  const { isBlocked } = useComposerContext();
  if (!isBlocked) return null;
  return <>{children}</>;
}

/** Renders only while the plan has paused writes to this space (for the upgrade notice) */
function ComposerPlanLocked({ children }: { children: ReactNode }) {
  const { planLocked } = useComposerContext();
  if (!planLocked) return null;
  return <>{children}</>;
}

function ComposerContent({ children }: { children: ReactNode }) {
  const { isBlocked, planLocked } = useComposerContext();
  if (isBlocked || planLocked) return null;
  return <>{children}</>;
}

export const Composer = {
  Root: ComposerRoot,
  Editor: ComposerEditor,
  TitleInput: ComposerTitleInput,
  SlugInput: ComposerSlugInput,
  ExcerptInput: ComposerExcerptInput,
  AdminLabelsInput: ComposerAdminLabelsInput,
  TagInput: ComposerTagInput,
  ReplyPolicySelect: ComposerReplyPolicySelect,
  Field: ComposerField,
  Submit: ComposerSubmit,
  Cancel: ComposerCancel,
  Error: ComposerError,
  RestoredNotice: ComposerRestoredNotice,
  BlockedFallback: ComposerBlockedFallback,
  PlanLocked: ComposerPlanLocked,
  Content: ComposerContent,
};
