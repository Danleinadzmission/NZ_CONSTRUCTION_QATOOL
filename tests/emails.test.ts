import { describe, expect, it } from "vitest";
import { addedToProjectEmail, inviteEmail } from "@/lib/email/templates";
import { inviteDisplayStatus, normaliseEmail } from "@/lib/invite-status";
import { matchesTradeSearch, parseEmailList } from "@/lib/trades";

describe("invite email", () => {
  it("includes who invited them, the project, role, trade and expiry", () => {
    const email = inviteEmail({
      inviterName: "Mike Manager",
      companyName: "Kauri Construction Ltd",
      projectName: "Ponsonby Office Fit-out",
      companyRole: null,
      projectRole: "subcontractor",
      trade: "Electrician – Volt Electrical Services (Levels 4–6)",
      link: "http://localhost:3000/invite/abc",
      expiresAt: "2026-12-06T09:00:00Z",
    });
    expect(email.subject).toBe("You're invited to Ponsonby Office Fit-out");
    expect(email.text).toContain("Mike Manager has invited you to join the Ponsonby Office Fit-out project");
    expect(email.text).toContain("Role: Subcontractor");
    expect(email.text).toContain("Trade: Electrician – Volt Electrical Services (Levels 4–6)");
    expect(email.text).toContain("6 Dec 2026");
    expect(email.html).toContain('href="http://localhost:3000/invite/abc"');
  });

  it("escapes names in the HTML", () => {
    const email = inviteEmail({
      inviterName: "<script>",
      companyName: "A & B Ltd",
      projectName: null,
      companyRole: "member",
      projectRole: null,
      trade: null,
      link: "http://x",
      expiresAt: "2026-12-06",
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("A &amp; B Ltd");
  });

  it("added-to-project email names the project and role", () => {
    const email = addedToProjectEmail({
      adderName: "Aroha Admin",
      projectName: "Hamilton Warehouse",
      companyName: "Kauri Construction Ltd",
      projectRole: "site_manager",
      link: "http://localhost:3000/projects/123",
    });
    expect(email.subject).toBe("You've been added to Hamilton Warehouse");
    expect(email.text).toContain("Role: Site manager");
  });
});

describe("invite status", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  it("shows pending invites as invited or expired", () => {
    expect(inviteDisplayStatus({ status: "pending", expires_at: "2026-12-05T00:00:00Z" }, now)).toBe("invited");
    expect(inviteDisplayStatus({ status: "pending", expires_at: "2026-11-30T00:00:00Z" }, now)).toBe("expired");
    expect(inviteDisplayStatus({ status: "accepted", expires_at: "2026-11-30T00:00:00Z" }, now)).toBe("accepted");
  });

  it("normalises emails", () => {
    expect(normaliseEmail("  Tama@Sparkline.TEST ")).toBe("tama@sparkline.test");
    expect(normaliseEmail("not an email")).toBe("");
  });
});

describe("trade helpers", () => {
  it("reads a list of extra emails", () => {
    expect(parseEmailList("a@b.nz, C@D.nz\ne@f.nz, a@b.nz, oops")).toEqual({
      emails: ["a@b.nz", "c@d.nz", "e@f.nz"],
      invalid: ["oops"],
    });
  });

  it("searches trade, company and contact", () => {
    const entry = { trade: "Reo / Steelfix", company_name: "Ironclad Reo", contact_name: "Jack Wilson" };
    expect(matchesTradeSearch(entry, "steel")).toBe(true);
    expect(matchesTradeSearch(entry, "jack")).toBe(true);
    expect(matchesTradeSearch(entry, "plumb")).toBe(false);
    expect(matchesTradeSearch(entry, "")).toBe(true);
  });
});
