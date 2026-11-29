// Guest isolation: a subcontractor guest sees only their own project, their own
// trade entry, and the site staff on that project.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkDatabase, createTestUser, deleteTestUsers, ids, serviceClient, signInAs, testEmail } from "./helpers";

let sub: SupabaseClient;
const createdUsers: string[] = [];
let otherGuestId = "";
let staffId = "";

beforeAll(async () => {
  await checkDatabase();
  sub = await signInAs("sub@kauri.test");

  // Put a site manager and a second subcontractor guest on Hamilton (sub's project).
  const service = serviceClient();
  staffId = await createTestUser(testEmail("staff"), "Site Staff");
  otherGuestId = await createTestUser(testEmail("guest"), "Other Guest");
  createdUsers.push(staffId, otherGuestId);
  await service.from("company_members").insert({ company_id: ids.kauri, user_id: staffId, role: "member" });
  await service.from("project_members").insert([
    { project_id: ids.hamilton, user_id: staffId, role: "site_manager" },
    { project_id: ids.hamilton, user_id: otherGuestId, role: "subcontractor" },
  ]);
});

afterAll(async () => {
  await deleteTestUsers(createdUsers);
});

describe("a subcontractor guest", () => {
  it("sees only their own trade entry", async () => {
    const { data } = await sub.from("project_trades").select("id");
    expect((data ?? []).map((t) => t.id)).toEqual([ids.hamiltonKiwi]);
  });

  it("sees only their own company in the trade directory", async () => {
    const { data } = await sub.from("trade_companies").select("id");
    expect((data ?? []).map((t) => t.id)).toEqual([ids.kiwiPlumbing]);
  });

  it("can't see company members or invites", async () => {
    const { data: members } = await sub.from("company_members").select("id");
    expect(members).toEqual([]);
    const { data: invites } = await sub.from("invites").select("id");
    expect(invites).toEqual([]);
  });

  it("sees themselves and site staff on the project, but not other guests", async () => {
    const { data } = await sub.from("project_members").select("user_id").eq("project_id", ids.hamilton);
    const visible = (data ?? []).map((m) => m.user_id).sort();
    expect(visible).toEqual([ids.sub, staffId].sort());

    const { data: profile } = await sub.from("profiles").select("id").eq("id", otherGuestId);
    expect(profile).toEqual([]);
    const { data: staffProfile } = await sub.from("profiles").select("id").eq("id", staffId);
    expect(staffProfile).toHaveLength(1);
  });

  it("can't see other projects", async () => {
    const { data } = await sub.from("projects").select("id");
    expect((data ?? []).map((p) => p.id)).toEqual([ids.hamilton]);
  });

  it("can't change the trade list, the team, or their own role", async () => {
    const { error: tradeError } = await sub
      .from("project_trades")
      .insert({ project_id: ids.hamilton, trade_company_id: ids.kiwiPlumbing });
    expect(tradeError?.code).toBe("42501");

    const { data: promoted } = await sub
      .from("project_members")
      .update({ role: "construction_manager" })
      .eq("user_id", ids.sub)
      .select("id");
    expect(promoted ?? []).toEqual([]);
  });
});
