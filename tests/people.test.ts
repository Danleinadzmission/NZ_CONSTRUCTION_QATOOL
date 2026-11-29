// Company roles, project membership and the business rules around them.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkDatabase, createTestUser, deleteTestUsers, ids, serviceClient, signInAs, testEmail } from "./helpers";

let admin: SupabaseClient;
let manager: SupabaseClient; // company member, construction manager on Ponsonby only
let staff: SupabaseClient; // new company member, used as a site manager
let staffId = "";
let staffEmail = "";
const createdUsers: string[] = [];

beforeAll(async () => {
  await checkDatabase();
  admin = await signInAs("admin@kauri.test");
  manager = await signInAs("manager@kauri.test");

  staffEmail = testEmail("staff");
  staffId = await createTestUser(staffEmail, "New Staff");
  createdUsers.push(staffId);
  await serviceClient().from("company_members").insert({ company_id: ids.kauri, user_id: staffId, role: "member" });
  staff = await signInAs(staffEmail);
});

afterAll(async () => {
  // The seed manager must stay a plain member.
  await serviceClient().from("company_members").update({ role: "member", can_author: false }).eq("user_id", ids.manager);
  await deleteTestUsers(createdUsers);
});

describe("company roles and authoring rights", () => {
  it("non-admins can't change roles or authoring rights", async () => {
    const { data: role } = await manager
      .from("company_members")
      .update({ role: "admin" })
      .eq("user_id", ids.manager)
      .select("id");
    expect(role ?? []).toEqual([]);

    const { data: authoring } = await manager
      .from("company_members")
      .update({ can_author: true })
      .eq("user_id", staffId)
      .select("id");
    expect(authoring ?? []).toEqual([]);
  });

  it("admins can change roles and authoring rights", async () => {
    const { data, error } = await admin
      .from("company_members")
      .update({ role: "moderator", can_author: true })
      .eq("user_id", ids.manager)
      .select("role, can_author");
    expect(error).toBeNull();
    expect(data).toEqual([{ role: "moderator", can_author: true }]);
  });

  it("the last admin can't be demoted or removed", async () => {
    const { error: demote } = await admin
      .from("company_members")
      .update({ role: "member" })
      .eq("user_id", ids.admin);
    expect(demote?.message).toMatch(/at least one admin/);

    const { error: remove } = await admin.from("company_members").delete().eq("user_id", ids.admin);
    expect(remove?.message).toMatch(/at least one admin/);
  });
});

describe("adding company members to a project", () => {
  it("a construction manager adds a company member, who can see the project straight away", async () => {
    const { data: before } = await staff.from("projects").select("id").eq("id", ids.ponsonby);
    expect(before).toEqual([]);

    const { error } = await manager
      .from("project_members")
      .insert({ project_id: ids.ponsonby, user_id: staffId, role: "site_manager" });
    expect(error).toBeNull();

    const { data: after } = await staff.from("projects").select("id").eq("id", ids.ponsonby);
    expect(after).toEqual([{ id: ids.ponsonby }]);
  });

  it("a site manager can't add people", async () => {
    const { error } = await staff
      .from("project_members")
      .insert({ project_id: ids.ponsonby, user_id: ids.admin, role: "viewer" });
    expect(error?.code).toBe("42501");
  });

  it("a construction manager can change a project role", async () => {
    const { data } = await manager
      .from("project_members")
      .update({ role: "hs_manager" })
      .eq("project_id", ids.ponsonby)
      .eq("user_id", staffId)
      .select("role");
    expect(data).toEqual([{ role: "hs_manager" }]);
  });

  it("guests can't be added directly, only invited", async () => {
    const { error } = await manager
      .from("project_members")
      .insert({ project_id: ids.ponsonby, user_id: ids.sub, role: "subcontractor" });
    expect(error?.code).toBe("42501");
  });

  it("a construction manager can't add people to a project they don't manage", async () => {
    const { error } = await manager
      .from("project_members")
      .insert({ project_id: ids.hamilton, user_id: staffId, role: "site_manager" });
    expect(error?.code).toBe("42501");
  });

  it("removing someone from the company removes them from its projects", async () => {
    const { error } = await admin.from("company_members").delete().eq("user_id", staffId);
    expect(error).toBeNull();
    const { data } = await serviceClient().from("project_members").select("id").eq("user_id", staffId);
    expect(data).toEqual([]);
    const { data: projects } = await staff.from("projects").select("id");
    expect(projects).toEqual([]);
  });
});
