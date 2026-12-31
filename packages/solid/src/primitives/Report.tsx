import type { ReportReason } from "@webbel/knit-core";
import {
  type JSX,
  Show,
  createContext,
  createUniqueId,
  mergeProps,
  splitProps,
  useContext,
} from "solid-js";
import {
  type UseKnitReportOptions,
  type UseKnitReportResult,
  useKnitReport,
} from "../hooks/useKnitReport";
import { ErrorPart, mergeClass, renderChild } from "./internal";

export interface ReportContextValue extends UseKnitReportResult {
  radioGroupName: string;
}

const ReportContext = createContext<ReportContextValue | null>(null);

/** The report form state. A getter object: do not destructure it. */
export function useReportContext(): ReportContextValue {
  const ctx = useContext(ReportContext);
  if (!ctx) {
    throw new Error("Report.* components must be used within <Report.Root>.");
  }
  return ctx;
}

export interface ReportRootProps extends UseKnitReportOptions {
  children: JSX.Element;
}

function ReportRoot(props: ReportRootProps) {
  const state = useKnitReport(() => ({
    commentId: props.commentId,
    onReported: props.onReported,
  }));
  const radioGroupName = createUniqueId();
  const value = mergeProps(state, { radioGroupName }) as ReportContextValue;
  return <ReportContext.Provider value={value}>{props.children}</ReportContext.Provider>;
}

type ReportFormProps = Omit<JSX.FormHTMLAttributes<HTMLFormElement>, "onSubmit"> & {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
};

function ReportForm(props: ReportFormProps) {
  const [local, rest] = splitProps(props, ["children", "class", "className"]);
  const ctx = useReportContext();

  const handleSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (e) => {
    e.preventDefault();
    void ctx.submit();
  };

  return (
    <Show when={!ctx.submitted}>
      <form {...rest} class={mergeClass(local)} onSubmit={handleSubmit}>
        {local.children}
      </form>
    </Show>
  );
}

function ReportSuccess(props: { children: JSX.Element }) {
  const ctx = useReportContext();
  return <Show when={ctx.submitted}>{props.children}</Show>;
}

export interface ReportReasonRadioProps
  extends Omit<
    JSX.InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "checked" | "onChange" | "onInput"
  > {
  value: ReportReason;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

function ReportReasonRadio(props: ReportReasonRadioProps) {
  const [local, rest] = splitProps(props, ["value", "disabled", "name", "class", "className"]);
  const ctx = useReportContext();
  return (
    <input
      {...rest}
      class={mergeClass(local)}
      type="radio"
      name={local.name ?? ctx.radioGroupName}
      value={local.value}
      checked={ctx.reason === local.value}
      onChange={() => ctx.setReason(local.value)}
      disabled={local.disabled ?? ctx.isSubmitting}
    />
  );
}

export type ReportDetailInputProps = Omit<
  JSX.TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange" | "onInput"
> & {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
};

function ReportDetailInput(props: ReportDetailInputProps) {
  const [local, rest] = splitProps(props, ["disabled", "maxLength", "class", "className"]);
  const ctx = useReportContext();
  const update = (e: { currentTarget: HTMLTextAreaElement }) =>
    ctx.setDetail(e.currentTarget.value);
  return (
    <textarea
      {...rest}
      class={mergeClass(local)}
      maxLength={local.maxLength ?? 1000}
      value={ctx.detail}
      onInput={update}
      onChange={update}
      disabled={local.disabled ?? ctx.isSubmitting}
    />
  );
}

export interface ReportSubmitProps
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  children: JSX.Element | ((state: { isSubmitting: boolean }) => JSX.Element);
}

function ReportSubmit(props: ReportSubmitProps) {
  const [local, rest] = splitProps(props, ["disabled", "children", "class", "className"]);
  const ctx = useReportContext();
  const state = {
    get isSubmitting() {
      return ctx.isSubmitting;
    },
  };
  return (
    <button
      type="submit"
      {...rest}
      class={mergeClass(local)}
      disabled={local.disabled ?? ctx.isSubmitting}
    >
      {renderChild(local.children, state)}
    </button>
  );
}

function ReportError(props: {
  class?: string;
  className?: string;
  children?: (error: string) => JSX.Element;
}) {
  const ctx = useReportContext();
  return (
    <ErrorPart
      error={ctx.error}
      class={props.class}
      className={props.className}
      render={props.children}
    />
  );
}

export const Report = {
  Root: ReportRoot,
  Form: ReportForm,
  Success: ReportSuccess,
  ReasonRadio: ReportReasonRadio,
  DetailInput: ReportDetailInput,
  Submit: ReportSubmit,
  Error: ReportError,
};
