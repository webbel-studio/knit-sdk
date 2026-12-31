import type { KnitSiteBootstrapResponse } from "@webbel/knit-core";
import {
  MOCK_API_URL,
  MOCK_PUBLISHABLE_KEY,
  type MockFetchHandler,
  type MockKnitApiOptions,
  activateMockHandler,
  createBootstrap,
  createStatefulMockHandler,
} from "@webbel/knit-ui-shared/testing";
import { type ReactNode, useEffect, useState } from "react";
import { KnitProvider, type KnitProviderProps } from "../context/KnitProvider";

// Fixtures and the mock API live in ui-shared so the React and Solid packages share them
export * from "@webbel/knit-ui-shared/testing";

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

  // Activate during render so children's first fetches (in effects) are already routed to the mock
  activateMockHandler(handler);

  useEffect(() => {
    const deactivate = activateMockHandler(handler);
    return deactivate;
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
