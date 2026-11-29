// Reminder and notification email wording.
import { describe, expect, it } from "vitest";
import { type ItemPayload, dailySummaryEmail, itemLink, renderDelivery } from "@/lib/email/notifications";

const item: ItemPayload = {
  item_id: "i1",
  sheet_id: "s1",
  project_id: "p1",
  item_title: "Mesh laps",
  requirement: "225mm min",
  source: "Spec 3101 cl. 4.5",
  status: "fail",
  sheet_name: "Ground floor slab",
  level_zone: "Ground floor",
  project_name: "Ponsonby Office Fit-out",
  company_name: "Kauri Construction Ltd",
  assignee: "Sina Site",
  due_at: "2026-12-03T18:00:00Z", // Fri 4 Dec, 7:00am NZDT
  actor_name: "Mike Manager",
};
const SITE = "https://siteqa.test";

describe("item emails", () => {
  it("a reminder has the company, a clear subject, the details and a link that opens the item", () => {
    const email = renderDelivery("reminder", item, SITE);
    expect(email.subject).toBe("Reminder: recheck Mesh laps");
    expect(email.html).toContain("Kauri Construction Ltd");
    expect(email.text).toContain("This is your reminder for Fri 4 Dec, 7:00am to recheck this item.");
    expect(email.text).toContain("Requirement: 225mm min");
    expect(email.text).toContain("Sheet: Ground floor slab · Ground floor");
    expect(email.text).toContain("Status: Fail");
    expect(email.text).toContain("Open the item: https://siteqa.test/projects/p1/sheets/s1?item=i1");
    expect(email.html).toContain('href="https://siteqa.test/projects/p1/sheets/s1?item=i1"');
    expect(email.html).toContain("Open item");
  });

  it("a reminder to an email-only trade explains why they got it, with no app link", () => {
    const email = renderDelivery("reminder", { ...item, to_trade: true, assignee: "Ironclad Reo" }, SITE);
    expect(email.text).toContain("Mike Manager at Kauri Construction Ltd set a reminder");
    expect(email.text).toContain("has you on the trade list for Ponsonby Office Fit-out");
    expect(email.text).not.toContain("/projects/");
    expect(email.html).not.toContain("Open item");
  });

  it("assigned and trade fail emails", () => {
    expect(renderDelivery("assigned", item, SITE).subject).toBe("You've been assigned: Mesh laps");
    expect(renderDelivery("assigned", item, SITE).text).toContain("Mike Manager assigned this item to Sina Site");
    expect(renderDelivery("trade_fail", item, SITE).subject).toBe("Failed: Mesh laps (Ponsonby Office Fit-out)");
  });

  it("escapes anything typed into an item", () => {
    const email = renderDelivery("assigned", { ...item, item_title: "<script>x</script>" }, SITE);
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
  });

  it("builds links without a doubled slash", () => {
    expect(itemLink("http://localhost:3000/", { project_id: "p", sheet_id: "s", item_id: "i" })).toBe(
      "http://localhost:3000/projects/p/sheets/s?item=i",
    );
  });
});

describe("daily summary email", () => {
  it("lists overdue then due-today items with links, and counts them in the subject", () => {
    const email = dailySummaryEmail(
      {
        date: "2026-12-04",
        items: [
          { ...item, due_at: "2026-12-02T18:00:00Z", overdue: true },
          { ...item, item_id: "i2", item_title: "Starter bars", status: "in_progress", due_at: "2026-12-04T02:00:00Z", overdue: false },
        ],
      },
      SITE,
    );
    expect(email.subject).toBe("Your QA for Fri 4 Dec: 1 overdue, 1 due today");
    expect(email.text.indexOf("Overdue:")).toBeLessThan(email.text.indexOf("Due today:"));
    expect(email.text).toContain("https://siteqa.test/projects/p1/sheets/s1?item=i2");
    expect(email.html).toContain("Starter bars");
  });
});
