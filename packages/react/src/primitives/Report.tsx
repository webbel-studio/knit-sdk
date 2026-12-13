"use client";

import type { ReportReason } from "@webbel/knit-core";
import {
  type ButtonHTMLAttributes,
  type FormEvent,
  type FormHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
  createContext,
  useContext,
  useId,
} from "react";
import {
  type UseKnitReportOptions,
  type UseKnitReportResult,
  useKnitReport,
} from "../hooks/useKnitReport";

export interface ReportContextValue extends UseKnitReportResult {
  radioGroupName: string;
}

const ReportContext = createContext<ReportContextValue | null>(null);

export function useReportContext(): ReportContextValue {
  const ctx = useContext(ReportContext);
  if (!ctx) {
    throw new Error("Report.* components must be used within <Report.Root>.");
  }
  return ctx;
}

export interface ReportRootProps extends UseKnitReportOptions {
  children: ReactNode;
}

function ReportRoot({ commentId, onReported, children }: ReportRootProps) {
  const state = useKnitReport({ commentId, onReported });
  const radioGroupName = useId();
  return (
    <ReportContext.Provider value={{ ...state, radioGroupName }}>{children}</ReportContext.Provider>
  );
}

function ReportForm({
  children,
  ...rest
}: Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit"> & { children: ReactNode }) {
  const { submitted, submit } = useReportContext();
  if (submitted) return null;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await submit();
  };

  return (
    <form {...rest} onSubmit={(e) => void handleSubmit(e)}>
      {children}
    </form>
  );
}

function ReportSuccess({ children }: { children: ReactNode }) {
  const { submitted } = useReportContext();
  if (!submitted) return null;
  return <>{children}</>;
}

export interface ReportReasonRadioProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "checked" | "onChange"> {
  value: ReportReason;
}

function ReportReasonRadio({ value, disabled, name, ...rest }: ReportReasonRadioProps) {
  const { reason, setReason, isSubmitting, radioGroupName } = useReportContext();
  return (
    <input
      {...rest}
      type="radio"
      name={name ?? radioGroupName}
      value={value}
      checked={reason === value}
      onChange={() => setReason(value)}
      disabled={disabled ?? isSubmitting}
    />
  );
}

export type ReportDetailInputProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange"
>;

function ReportDetailInput({ disabled, maxLength = 1000, ...rest }: ReportDetailInputProps) {
  const { detail, setDetail, isSubmitting } = useReportContext();
  return (
    <textarea
      {...rest}
      maxLength={maxLength}
      value={detail}
      onChange={(e) => setDetail(e.target.value)}
      disabled={disabled ?? isSubmitting}
    />
  );
}

export interface ReportSubmitProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  children: ReactNode | ((state: { isSubmitting: boolean }) => ReactNode);
}

function ReportSubmit({ disabled, children, ...rest }: ReportSubmitProps) {
  const { isSubmitting } = useReportContext();
  const content = typeof children === "function" ? children({ isSubmitting }) : children;
  return (
    <button type="submit" {...rest} disabled={disabled ?? isSubmitting}>
      {content}
    </button>
  );
}

function ReportError({
  className,
  children,
}: {
  className?: string;
  children?: (error: string) => ReactNode;
}) {
  const { error } = useReportContext();
  if (!error) return null;
  if (children) return <>{children(error)}</>;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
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
