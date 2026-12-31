import type { KnitRootPostStatus } from "@webbel/knit-core";
import { createContext, useContext } from "solid-js";
import type { UseKnitComposerResult } from "../hooks/useKnitComposer";

export interface ComposerContextValue extends UseKnitComposerResult {
  onCancel?: () => void;
  asFragment: boolean;
  defaultStatus: KnitRootPostStatus;
}

export const ComposerContext = createContext<ComposerContextValue | null>(null);

/** The composer state. A getter object: do not destructure it. */
export function useComposerContext(): ComposerContextValue {
  const ctx = useContext(ComposerContext);
  if (!ctx) {
    throw new Error("Composer.* components must be used within <Composer.Root>.");
  }
  return ctx;
}
