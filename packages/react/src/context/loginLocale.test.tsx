// @vitest-environment happy-dom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "./KnitProvider";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const bootstrap = {
  site: { id: "site_test", name: "Test Site", iconUrl: null, ngWords: [] },
  session: { user: null, role: "guest" as const },
};

let login: ReturnType<typeof useKnitAuth>["login"] | null = null;
function LoginProbe() {
  login = useKnitAuth().login;
  return null;
}

/** Returns the ui_locales query param from the URL passed to popup.location.replace (closes the mock popup immediately to end login with LOGIN_CANCELLED) */
async function popupUiLocales(
  locale: string | undefined,
  options?: Parameters<ReturnType<typeof useKnitAuth>["login"]>[0],
) {
  const urls: URL[] = [];
  vi.spyOn(window, "open").mockImplementation(() => {
    const popup = {
      closed: false,
      close: vi.fn(),
      location: {
        replace: vi.fn((href: string) => {
          urls.push(new URL(href));
          popup.closed = true;
        }),
      },
    };
    return popup as unknown as Window;
  });
  render(
    <KnitProvider
      publishableKey="pk_test"
      apiUrl="https://api.example.com"
      tokenStorage={null}
      initialData={bootstrap}
      locale={locale}
    >
      <LoginProbe />
    </KnitProvider>,
  );
  await act(async () => {
    await expect(login?.(options)).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
  });
  return urls[0]?.searchParams.get("ui_locales");
}

describe("useKnitAuth().login popup language", () => {
  it("passes the locale given to KnitProvider as ui_locales", async () => {
    expect(await popupUiLocales("ja-JP")).toBe("ja-JP");
  });

  it("leaves ui_locales out when KnitProvider has no explicit locale (the browser language decides)", async () => {
    expect(await popupUiLocales(undefined)).toBeNull();
  });

  it("lets the caller's options.locale override the provider locale", async () => {
    expect(await popupUiLocales("ja-JP", { locale: "en-US" })).toBe("en-US");
  });
});
