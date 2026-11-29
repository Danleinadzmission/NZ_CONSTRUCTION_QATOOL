// The per-trade defect list email: only that trade's defects (the database picks
// them; see tests/defects.test.ts), the secure link or the app link, thumbnails.
import { describe, expect, it } from "vitest";
import { type DefectListPayload, defectListLink, thumbCid } from "@/lib/email/defects";
import { renderDelivery } from "@/lib/email/notifications";

const SITE = "https://siteqa.test";
const payload: DefectListPayload = {
  send_id: "s1",
  company_name: "Kauri Construction Ltd",
  project_id: "p1",
  project_name: "Hamilton Warehouse",
  trade_id: "t1",
  trade: "Plumber",
  trade_company: "Kiwi Plumbing Ltd",
  open_only: false,
  sent_by_name: "Aroha Admin",
  date: "2026-12-02",
  link: "shared",
  token: "abc123",
  defects: [
    { id: "d1", number: 1, description: "Leak at basin waste", level: "L3", zone: "Apartment 301", priority: "high", due_date: "2026-11-30", status: "open", overdue: true, thumb: { bucket: "defect-photos", path: "x/thumb.jpg", id: "ph1" } },
    { id: "d2", number: 2, description: "Pipe <not> lagged", level: "L3", zone: "Corridor", priority: "normal", due_date: null, status: "fixed", overdue: false, thumb: null },
  ],
};

describe("defect list email", () => {
  it("lists each defect with its location, priority, due date and status", () => {
    const email = renderDelivery("defect_list", payload, SITE, new Set(["d1"]));
    expect(email.subject).toBe("Defects for Kiwi Plumbing Ltd – Hamilton Warehouse (1 open)");
    expect(email.text).toContain("Kauri Construction Ltd has 1 open defect on Hamilton Warehouse for Kiwi Plumbing Ltd (Plumber).");
    expect(email.text).toContain("1 defect you've fixed is waiting for us to check.");
    expect(email.text).toContain("#1 Leak at basin waste\n  L3 · Apartment 301 · High priority · Overdue, was due 30 Nov 2026 · Open");
    expect(email.text).toContain("#2 Pipe <not> lagged\n  L3 · Corridor · Normal priority · No due date · Fixed, awaiting check");
    expect(email.html).toContain("Pipe &lt;not&gt; lagged");
  });

  it("someone without a login gets the secure link, with when it expires", () => {
    const email = renderDelivery("defect_list", payload, SITE);
    expect(email.text).toContain(`View your list: ${SITE}/shared/defects/abc123`);
    expect(email.text).toContain("works without logging in, and expires on 1 Jan 2027");
  });

  it("an app user gets the normal link to their trade's defects instead", () => {
    const app = { ...payload, link: "app" as const, token: undefined };
    expect(defectListLink(SITE, app)).toBe(`${SITE}/projects/p1/defects?view=all&trade=t1`);
    const email = renderDelivery("defect_list", app, SITE);
    expect(email.text).toContain("Open in Site QA:");
    expect(email.text).not.toContain("/shared/");
  });

  it("thumbnails are inline images, only for the ones attached", () => {
    const email = renderDelivery("defect_list", payload, SITE, new Set(["d1"]));
    expect(email.html).toContain(`src="cid:${thumbCid("d1")}"`);
    expect(email.html).not.toContain(`cid:${thumbCid("d2")}`);
  });

  it("the overdue reminder says so in the subject", () => {
    const overdue = { ...payload, defects: [payload.defects[0]] };
    const email = renderDelivery("defect_overdue", overdue, SITE);
    expect(email.subject).toBe("Overdue defects for Kiwi Plumbing Ltd – Hamilton Warehouse (1)");
    expect(email.text).toContain("1 defect on Hamilton Warehouse is past its due date.");
  });
});
