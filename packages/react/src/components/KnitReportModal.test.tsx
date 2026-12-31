import { cleanup, render, screen } from "@testing-library/react";
// @vitest-environment happy-dom
import type { KnitPost } from "@webbel/knit-core";
import { KnitClient } from "@webbel/knit-core";
import { DEFAULT_KNIT_MESSAGES } from "@webbel/knit-ui-shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitReportModal } from "./KnitReportModal";

afterEach(cleanup);

describe("KnitReportModal", () => {
  it("tells the reporter who will see the report (operatorNotice) inside the form", async () => {
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () =>
      json({
        site: { id: "s", name: "S", iconUrl: null },
        session: { user: { id: "u", name: "U", role: "member" }, role: "member" },
      }),
    );
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    render(
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <KnitReportModal comment={{ id: "c1" } as unknown as KnitPost} onClose={() => {}} />
      </KnitProvider>,
    );
    expect(await screen.findByText(DEFAULT_KNIT_MESSAGES.report.operatorNotice)).toBeTruthy();
  });
});
