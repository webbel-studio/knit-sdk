import {
  KNIT_REPLY_POLICIES,
  type KnitPostFields,
  type KnitPostTypeField,
  type KnitPostTypeKey,
  type KnitReplyPolicy,
  type KnitRootPostStatus,
  type KnitSpaceKey,
} from "@webbel/knit-core";
import {
  For,
  type JSX,
  Match,
  Show,
  Switch,
  createComputed,
  createMemo,
  createSignal,
  mergeProps,
  on,
  splitProps,
} from "solid-js";
import { useKnitMessages } from "../context/KnitProvider";
import {
  type UseKnitComposerOptions,
  normalizeFieldVisibilityOptions,
  useKnitComposer,
} from "../hooks/useKnitComposer";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import { ComposerContext, type ComposerContextValue, useComposerContext } from "./ComposerContext";
import { ComposerEditor } from "./ComposerEditor";
import { ErrorPart, callEventHandler, mergeClass, renderChild } from "./internal";

export type { ComposerContextValue } from "./ComposerContext";
export { useComposerContext } from "./ComposerContext";
export type { ComposerEditorProps } from "./ComposerEditor";

interface ClassProps {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

export type ComposerRootProps = UseKnitComposerOptions &
  Omit<JSX.FormHTMLAttributes<HTMLFormElement>, "onSubmit" | "children"> &
  ClassProps & {
    onCancel?: () => void;
    /** Status sent by the default submit (default: "published") */
    defaultStatus?: KnitRootPostStatus;
    /** When true, no <form> wrapper is rendered and only Context is provided */
    asFragment?: boolean;
    children: JSX.Element;
  };

const COMPOSER_OPTION_KEYS = [
  "typeKey",
  "space",
  "parentId",
  "initialPost",
  "initialBody",
  "initialAttachments",
  "defaultCollection",
  "lockedCollection",
  "collectionPrefix",
  "availableCollections",
  "availableTags",
  "resolveAutoTags",
  "defaultValues",
  "persistDraft",
  "draftScope",
  "onSubmit",
  "onSaved",
] as const;

function ComposerRoot(props: ComposerRootProps) {
  const [options, visibility, local, formProps] = splitProps(
    props,
    COMPOSER_OPTION_KEYS,
    ["visibleFields", "hiddenFields"],
    ["onCancel", "defaultStatus", "asFragment", "children", "class", "className"],
  );
  // Root props are not narrowed per type (any space or type is accepted)
  const composer = useKnitComposer<
    KnitSpaceKey | undefined,
    string | null | undefined,
    KnitPostTypeKey
  >(() => ({
    ...options,
    ...normalizeFieldVisibilityOptions(visibility.visibleFields, visibility.hiddenFields),
  }));

  const defaultStatus = (): KnitRootPostStatus => local.defaultStatus ?? "published";

  const handleFormSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (e) => {
    e.preventDefault();
    void composer.submit(defaultStatus());
  };

  const value = mergeProps(composer, {
    get onCancel() {
      return local.onCancel;
    },
    get asFragment() {
      return local.asFragment ?? false;
    },
    get defaultStatus() {
      return defaultStatus();
    },
  }) as ComposerContextValue;

  return (
    <ComposerContext.Provider value={value}>
      <Show when={!local.asFragment} fallback={local.children}>
        <form {...formProps} class={mergeClass(local)} onSubmit={handleFormSubmit}>
          {local.children}
        </form>
      </Show>
    </ComposerContext.Provider>
  );
}

type TextInputOmitted = "value" | "onChange" | "onInput";

export type ComposerTitleInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  TextInputOmitted
> &
  ClassProps;

function ComposerTitleInput(props: ComposerTitleInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "class", "className"]);
  const composer = useComposerContext();
  const update = (e: { currentTarget: HTMLInputElement }) =>
    composer.setTitle(e.currentTarget.value);
  return (
    // Do not show the input for types that do not use a title
    <Show when={composer.postType?.builtinFields.title !== "none"}>
      <input
        type="text"
        {...rest}
        class={mergeClass(local)}
        value={composer.title}
        onInput={update}
        onChange={update}
        disabled={local.disabled ?? composer.isSubmitting}
      />
    </Show>
  );
}

export type ComposerExcerptInputProps = Omit<
  JSX.TextareaHTMLAttributes<HTMLTextAreaElement>,
  TextInputOmitted
> &
  ClassProps;

/** Excerpt for headline-only posts (root posts by site admins only. Renders nothing otherwise) */
function ComposerExcerptInput(props: ComposerExcerptInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "class", "className"]);
  const composer = useComposerContext();
  const update = (e: { currentTarget: HTMLTextAreaElement }) =>
    composer.setExcerpt(e.currentTarget.value);
  return (
    // Do not show the input for types that do not use an excerpt
    <Show when={composer.canEditExcerpt && composer.postType?.builtinFields.excerpt !== "none"}>
      <textarea
        rows={2}
        maxLength={300}
        {...rest}
        class={mergeClass(local)}
        value={composer.excerpt}
        onInput={update}
        onChange={update}
        disabled={local.disabled ?? composer.isSubmitting}
      />
    </Show>
  );
}

export type ComposerAdminLabelsInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  TextInputOmitted
> &
  ClassProps;

/** Admin labels (comma separated, hidden from readers. Root posts by site admins only) */
function ComposerAdminLabelsInput(props: ComposerAdminLabelsInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "class", "className"]);
  const composer = useComposerContext();
  const update = (e: { currentTarget: HTMLInputElement }) =>
    composer.setAdminLabels(e.currentTarget.value);
  return (
    <Show when={composer.canEditAdminFields}>
      <input
        type="text"
        {...rest}
        class={mergeClass(local)}
        value={composer.adminLabels}
        onInput={update}
        onChange={update}
        disabled={local.disabled ?? composer.isSubmitting}
      />
    </Show>
  );
}

export type ComposerSlugInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  TextInputOmitted
> &
  ClassProps;

function ComposerSlugInput(props: ComposerSlugInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "class", "className"]);
  const composer = useComposerContext();
  const update = (e: { currentTarget: HTMLInputElement }) =>
    composer.setSlug(e.currentTarget.value);
  return (
    // Do not show the input for types that do not use a slug (referenced by ID)
    <Show when={composer.postType?.builtinFields.slug !== "none"}>
      <input
        type="text"
        {...rest}
        class={mergeClass(local)}
        value={composer.slug}
        onInput={update}
        onChange={update}
        disabled={local.disabled ?? composer.isSubmitting}
      />
    </Show>
  );
}

export type ComposerTagInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  TextInputOmitted
> &
  ClassProps;

function ComposerTagInput(props: ComposerTagInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "onKeyDown", "class", "className"]);
  const composer = useComposerContext();
  const update = (e: { currentTarget: HTMLInputElement }) =>
    composer.setTagInput(e.currentTarget.value);

  const handleKeyDown: JSX.EventHandler<HTMLInputElement, KeyboardEvent> = (e) => {
    callEventHandler(local.onKeyDown, e);
    if (e.defaultPrevented || e.isComposing) return;
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (composer.tagInput.trim()) {
        composer.addManualTag(composer.tagInput);
      }
    }
  };

  return (
    // Do not show the input for types that do not use tags
    <Show when={composer.postType?.builtinFields.tags !== "none"}>
      <input
        type="text"
        {...rest}
        class={mergeClass(local)}
        value={composer.tagInput}
        onInput={update}
        onChange={update}
        onKeyDown={handleKeyDown}
        disabled={local.disabled ?? composer.isSubmitting}
      />
    </Show>
  );
}

export type ComposerReplyPolicySelectProps = Omit<
  JSX.SelectHTMLAttributes<HTMLSelectElement>,
  "value" | "onChange" | "onInput" | "children"
> &
  ClassProps;

/** Choose how the root post accepts replies (none, publish immediately, publish after approval) */
function ComposerReplyPolicySelect(props: ComposerReplyPolicySelectProps) {
  const [local, rest] = splitProps(props, ["disabled", "class", "className"]);
  const composer = useComposerContext();
  const m = useKnitMessages();
  const features = useKnitPlanFeatures();
  return (
    <select
      {...rest}
      class={mergeClass(local)}
      value={composer.replyPolicy}
      onChange={(e) => composer.setReplyPolicy(e.currentTarget.value as KnitReplyPolicy)}
      disabled={local.disabled ?? composer.isSubmitting}
    >
      <For each={KNIT_REPLY_POLICIES}>
        {(policy) => {
          const locked = () =>
            !features.approvalReplyPolicy &&
            policy === "approval" &&
            policy !== composer.replyPolicy;
          return (
            <option value={policy} disabled={locked()} selected={composer.replyPolicy === policy}>
              {locked()
                ? m.upgrade.lockedOption(m.postEditor.replyPolicies[policy])
                : m.postEditor.replyPolicies[policy]}
            </option>
          );
        }}
      </For>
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
      JSX.InputHTMLAttributes<HTMLElement>,
      "name" | "value" | "onChange" | "onInput" | "type" | "children" | "checked"
    >,
    ClassProps {
  /**
   * Key of a user-defined field (the type's `fields[].key`). With `<Composer.Field<"typeKey"> name="..." />`,
   * passing the type key allows only that type's field keys
   */
  name: ComposerFieldName<K>;
  /** Label for no choice (optional `select`). Empty by default */
  emptyOptionLabel?: string;
  /**
   * When drawing the input yourself. If omitted, an input suited to the field kind is drawn.
   * The state is a getter object: do not destructure it
   */
  children?: (state: ComposerFieldRenderState) => JSX.Element;
}

/**
 * Input for one user-defined field of the post type. The host site builds labels and layout itself.
 * Renders nothing for keys not in the type or while the type is unknown.
 * By kind: `text`→input, `longText`→textarea, `number`→input[type=number], `boolean`→checkbox,
 * `select`→select, `date`→input[type=date]
 */
function ComposerField<K extends string = string>(props: ComposerFieldProps<K>) {
  const [local, rest] = splitProps(props, [
    "name",
    "emptyOptionLabel",
    "children",
    "disabled",
    "class",
    "className",
  ]);
  const composer = useComposerContext();
  const field = createMemo(() => composer.postType?.fields.find((item) => item.key === local.name));
  const value = () => (composer.fields as Record<string, unknown>)[local.name];
  const setValue = (next: unknown) =>
    (composer.setField as (key: string, value: unknown) => void)(local.name, next);
  const isDisabled = () => local.disabled ?? composer.isSubmitting;
  const textValue = () => {
    const v = value();
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  };
  const setText = (raw: string) => setValue(raw === "" ? undefined : raw);

  const common = mergeProps(rest, {
    get name() {
      return local.name as string;
    },
    get class() {
      return mergeClass(local);
    },
    get disabled() {
      return isDisabled();
    },
    get required() {
      return rest.required ?? field()?.required;
    },
    get "data-knit-field"() {
      return field()?.key;
    },
    get "data-knit-field-kind"() {
      return field()?.kind;
    },
  });

  return (
    <Show when={field()}>
      {(current) => {
        const state: ComposerFieldRenderState = {
          get field() {
            return current();
          },
          get value() {
            return value();
          },
          setValue,
          get disabled() {
            return isDisabled();
          },
        };
        return (
          <Show
            when={local.children}
            fallback={
              <Switch
                fallback={
                  <input
                    {...(common as JSX.InputHTMLAttributes<HTMLInputElement>)}
                    type="text"
                    value={textValue()}
                    onInput={(e) => setText(e.currentTarget.value)}
                    onChange={(e) => setText(e.currentTarget.value)}
                  />
                }
              >
                <Match when={current().kind === "longText"}>
                  <textarea
                    {...(common as JSX.TextareaHTMLAttributes<HTMLTextAreaElement>)}
                    value={textValue()}
                    onInput={(e) => setText(e.currentTarget.value)}
                    onChange={(e) => setText(e.currentTarget.value)}
                  />
                </Match>
                <Match when={current().kind === "number"}>
                  <ComposerNumberFieldInput
                    {...(common as JSX.InputHTMLAttributes<HTMLInputElement>)}
                    // Show values that are not numbers (NaN, Infinity) as no value (so the field sync does not stall)
                    numberValue={
                      typeof value() === "number" && Number.isFinite(value() as number)
                        ? (value() as number)
                        : undefined
                    }
                    setValue={setValue}
                  />
                </Match>
                <Match when={current().kind === "boolean"}>
                  <input
                    {...(common as JSX.InputHTMLAttributes<HTMLInputElement>)}
                    // A checkbox's required would mean "must be checked", so do not set it
                    required={false}
                    type="checkbox"
                    checked={value() === true}
                    onChange={(e) => setValue(e.currentTarget.checked)}
                  />
                </Match>
                <Match when={current().kind === "select"}>
                  {/* A value removed from the options (saved before the type changed) shows as unselected instead of looking like the first option is selected */}
                  {(() => {
                    const options = () => current().options ?? [];
                    const selected = () => (options().includes(textValue()) ? textValue() : "");
                    return (
                      <select
                        {...(common as JSX.SelectHTMLAttributes<HTMLSelectElement>)}
                        value={selected()}
                        onChange={(e) => setText(e.currentTarget.value)}
                      >
                        <Show when={!current().required || selected() === ""}>
                          <option value="" selected={selected() === ""}>
                            {local.emptyOptionLabel ?? ""}
                          </option>
                        </Show>
                        <For each={options()}>
                          {(option) => (
                            <option value={option} selected={selected() === option}>
                              {option}
                            </option>
                          )}
                        </For>
                      </select>
                    );
                  })()}
                </Match>
                <Match when={current().kind === "date"}>
                  <input
                    {...(common as JSX.InputHTMLAttributes<HTMLInputElement>)}
                    type="date"
                    value={textValue()}
                    onInput={(e) => setText(e.currentTarget.value)}
                    onChange={(e) => setText(e.currentTarget.value)}
                  />
                </Match>
              </Switch>
            }
          >
            {(render) => render()(state)}
          </Show>
        );
      }}
    </Show>
  );
}

/**
 * Number field. In-progress text ("-", "1." etc.) stays inside the field, and only values confirmed as numbers go into fields.
 * When the value changes from outside (e.g. reset after submit), the field text follows
 */
function ComposerNumberFieldInput(
  props: Omit<
    JSX.InputHTMLAttributes<HTMLInputElement>,
    "value" | "onChange" | "onInput" | "type"
  > & {
    numberValue: number | undefined;
    setValue: (value: unknown) => void;
  },
) {
  const [local, rest] = splitProps(props, ["numberValue", "setValue"]);
  const [raw, setRaw] = createSignal(
    local.numberValue === undefined ? "" : String(local.numberValue),
  );
  const committedOf = (text: string): number | undefined => {
    const parsed = Number(text);
    return text.trim() === "" || !Number.isFinite(parsed) ? undefined : parsed;
  };
  // When the value changes from outside (the confirmed value and the field text disagree), the
  // field text follows. Compare with === (-0 and 0 are the same. NaN is never passed, so === is enough)
  createComputed(
    on(
      () => local.numberValue,
      (next) => {
        if (committedOf(raw()) !== next) setRaw(next === undefined ? "" : String(next));
      },
      { defer: true },
    ),
  );
  const update = (e: { currentTarget: HTMLInputElement }) => {
    const next = e.currentTarget.value;
    setRaw(next);
    local.setValue(committedOf(next));
  };
  return <input {...rest} type="number" value={raw()} onInput={update} onChange={update} />;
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
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children">,
    ClassProps {
  /** When set, runs submit(status) with type="button". When omitted, type="submit" (or runs with the given status) */
  status?: KnitRootPostStatus;
  /** Content, or a function receiving the state (a getter object: do not destructure it) */
  children: JSX.Element | ((state: ComposerSubmitRenderState) => JSX.Element);
}

function ComposerSubmit(props: ComposerSubmitProps) {
  const [local, rest] = splitProps(props, [
    "status",
    "disabled",
    "onClick",
    "type",
    "children",
    "class",
    "className",
  ]);
  const composer = useComposerContext();

  const isDisabled = () =>
    local.disabled ??
    (composer.isBlocked ||
      composer.planLocked ||
      (composer.isAuthenticated
        ? composer.isSubmitting || composer.isUploading
        : composer.isAuthenticating));

  const buttonType = () =>
    local.type ?? (composer.asFragment || local.status ? "button" : "submit");

  const state: ComposerSubmitRenderState = {
    get isAuthenticated() {
      return composer.isAuthenticated;
    },
    get isAuthenticating() {
      return composer.isAuthenticating;
    },
    get isSubmitting() {
      return composer.isSubmitting;
    },
    get isUploading() {
      return composer.isUploading;
    },
    get isEditMode() {
      return composer.isEditMode;
    },
    get isReplyMode() {
      return composer.isReplyMode;
    },
  };

  const handleClick: JSX.EventHandler<HTMLButtonElement, MouseEvent> = (e) => {
    callEventHandler(local.onClick, e);
    if (e.defaultPrevented) return;
    if (buttonType() === "button") {
      void composer.submit(local.status ?? composer.defaultStatus);
    }
  };

  return (
    <button
      {...rest}
      class={mergeClass(local)}
      type={buttonType()}
      disabled={isDisabled()}
      onClick={handleClick}
    >
      {renderChild(local.children, state)}
    </button>
  );
}

export type ComposerCancelProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & ClassProps;

function ComposerCancel(props: ComposerCancelProps) {
  const [local, rest] = splitProps(props, ["disabled", "onClick", "class", "className"]);
  const composer = useComposerContext();
  return (
    <Show when={composer.onCancel || local.onClick}>
      <button
        type="button"
        {...rest}
        class={mergeClass(local)}
        disabled={local.disabled ?? composer.isSubmitting}
        onClick={(e) => {
          callEventHandler(local.onClick, e);
          if (!e.defaultPrevented) {
            composer.onCancel?.();
          }
        }}
      />
    </Show>
  );
}

export interface ComposerErrorProps {
  class?: string;
  className?: string;
  children?: (error: string) => JSX.Element;
}

function ComposerError(props: ComposerErrorProps) {
  const composer = useComposerContext();
  return (
    <ErrorPart
      error={composer.error}
      class={props.class}
      className={props.className}
      render={props.children}
    />
  );
}

function ComposerRestoredNotice(props: { children: JSX.Element }) {
  const composer = useComposerContext();
  return <Show when={composer.restoredNotice && composer.isAuthenticated}>{props.children}</Show>;
}

function ComposerBlockedFallback(props: { children: JSX.Element }) {
  const composer = useComposerContext();
  return <Show when={composer.isBlocked}>{props.children}</Show>;
}

/** Renders only while the plan has paused writes to this space (for the upgrade notice) */
function ComposerPlanLocked(props: { children: JSX.Element }) {
  const composer = useComposerContext();
  return <Show when={composer.planLocked}>{props.children}</Show>;
}

function ComposerContent(props: { children: JSX.Element }) {
  const composer = useComposerContext();
  return <Show when={!composer.isBlocked && !composer.planLocked}>{props.children}</Show>;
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
