// Invites: who can send them, and what accepting one does.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  anonClient,
  checkDatabase,
  createTestUser,
  deleteTestUsers,
  ids,
  serviceClient,
  signInAs,
  testEmail,
} from "./helpers";

let admin: SupabaseClient;
let manager: SupabaseClient;
const createdUsers: string[] = [];
const createdInvites: string[] = [];

// Creates an invite as `client` and returns its id and token.
async function invite(client: SupabaseClient, fields: Record<string, unknown>) {
  const { data: auth } = await client.auth.getUser();
  const { data, error } = await client
    .from("invites")
    .insert({ company_id: ids.kauri, invited_by: auth.user?.id, ...fields })
    .select("id, token")
    .single();
  if (error) throw new Error(error.message);
  createdInvites.push(data.id);
  return data as { id: string; token: string };
}

// Creates an account for the email and signs in as it.
async function newPerson(email: string) {
  createdUsers.push(await createTestUser(email));
  return signInAs(email);
}

beforeAll(async () => {
  await checkDatabase();
  admin = await signInAs("admin@kauri.test");
  manager = await signInAs("manager@kauri.test");
});

afterAll(async () => {
  const service = serviceClient();
  await service.from("invites").delete().in("id", createdInvites);
  await service.from("project_trades").update({ app_access: "email_only" }).eq("id", ids.ponsonbySparkline);
  await deleteTestUsers(createdUsers);
});

describe("accepting invites", () => {
  it("a company invite makes them a company member with the invited role", async () => {
    const email = testEmail("member");
    const { id, token } = await invite(admin, { email, company_role: "moderator", can_author: true });

    const person = await newPerson(email);
    const { error } = await person.rpc("accept_invite", { invite_token: token });
    expect(error).toBeNull();

    const { data: auth } = await person.auth.getUser();
    const { data: membership } = await serviceClient()
      .from("company_members")
      .select("company_id, role, can_author")
      .eq("user_id", auth.user?.id);
    expect(membership).toEqual([{ company_id: ids.kauri, role: "moderator", can_author: true }]);

    const { data: inv } = await serviceClient().from("invites").select("status").eq("id", id).single();
    expect(inv?.status).toBe("accepted");
  });

  it("a project invite makes them a guest on that project, linked to their trade", async () => {
    const email = testEmail("sparky");
    const { token } = await invite(manager, {
      email,
      project_id: ids.ponsonby,
      project_role: "subcontractor",
      project_trade_id: ids.ponsonbySparkline,
    });

    const person = await newPerson(email);
    const { data, error } = await person.rpc("accept_invite", { invite_token: token });
    expect(error).toBeNull();
    expect(data).toEqual([{ company_id: ids.kauri, project_id: ids.ponsonby }]);

    const { data: projects } = await person.from("projects").select("id");
    expect(projects).toEqual([{ id: ids.ponsonby }]);
    const { data: trades } = await person.from("project_trades").select("id, app_access");
    expect(trades).toEqual([{ id: ids.ponsonbySparkline, app_access: "app" }]);
    const { data: companyMembers } = await person.from("company_members").select("id");
    expect(companyMembers).toEqual([]);
  });

  it("an invite can only be used once", async () => {
    const email = testEmail("twice");
    const { token } = await invite(admin, { email, company_role: "member" });
    const person = await newPerson(email);
    await person.rpc("accept_invite", { invite_token: token });
    const { error } = await person.rpc("accept_invite", { invite_token: token });
    expect(error?.message).toMatch(/already been used/);
  });

  it("only the invited email can accept", async () => {
    const { token } = await invite(admin, { email: testEmail("intended"), company_role: "member" });
    const someoneElse = await newPerson(testEmail("someone-else"));
    const { error } = await someoneElse.rpc("accept_invite", { invite_token: token });
    expect(error?.message).toMatch(/different email/);
  });

  it("expired invites can't be used", async () => {
    const email = testEmail("late");
    const { id, token } = await invite(admin, { email, company_role: "member" });
    await serviceClient()
      .from("invites")
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", id);

    const person = await newPerson(email);
    const { error } = await person.rpc("accept_invite", { invite_token: token });
    expect(error?.message).toMatch(/expired/);
    const { data } = await person.from("company_members").select("id");
    expect(data).toEqual([]);
  });

  it("cancelled invites can't be used", async () => {
    const email = testEmail("cancelled");
    const { id, token } = await invite(admin, { email, company_role: "member" });
    const { error: cancelError } = await admin.from("invites").update({ status: "cancelled" }).eq("id", id);
    expect(cancelError).toBeNull();

    const person = await newPerson(email);
    const { error } = await person.rpc("accept_invite", { invite_token: token });
    expect(error?.message).toMatch(/cancelled/);
  });

  it("the accept page details work without logging in", async () => {
    const email = testEmail("details");
    const { token } = await invite(manager, {
      email,
      project_id: ids.ponsonby,
      project_role: "subcontractor",
      project_trade_id: ids.ponsonbyVolt,
    });
    const { data } = await anonClient().rpc("get_invite_details", { invite_token: token }).single();
    expect(data).toMatchObject({
      email,
      status: "pending",
      is_expired: false,
      project_name: "Ponsonby Office Fit-out",
      project_role: "subcontractor",
      trade: "Electrician",
      trade_company_name: "Volt Electrical Services",
      scope_note: "Levels 4–6",
      invited_by_name: "Mike Manager",
      account_exists: false,
    });

    const { data: none } = await anonClient().rpc("get_invite_details", { invite_token: "not-a-real-token" });
    expect(none).toEqual([]);
  });
});

describe("sending invites", () => {
  it("non-admins can't invite people to the company", async () => {
    const { data: auth } = await manager.auth.getUser();
    const { error } = await manager
      .from("invites")
      .insert({ email: testEmail("nope"), company_id: ids.kauri, company_role: "member", invited_by: auth.user?.id });
    expect(error?.code).toBe("42501");
  });

  it("only managers of the project can invite to it", async () => {
    const { data: auth } = await manager.auth.getUser();
    const { error } = await manager.from("invites").insert({
      email: testEmail("nope"),
      company_id: ids.kauri,
      project_id: ids.hamilton,
      project_role: "viewer",
      invited_by: auth.user?.id,
    });
    expect(error?.code).toBe("42501");
  });

  it("invites can be resent or cancelled, but not marked accepted by hand", async () => {
    const { id } = await invite(admin, { email: testEmail("tamper"), company_role: "member" });
    const { error } = await admin.from("invites").update({ status: "accepted" }).eq("id", id);
    expect(error?.message).toMatch(/resent or cancelled/);

    const later = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { error: resendError } = await admin.from("invites").update({ expires_at: later }).eq("id", id);
    expect(resendError).toBeNull();
  });

  it("there's only one open invite per email", async () => {
    const email = testEmail("dupe");
    await invite(admin, { email, company_role: "member" });
    await expect(invite(admin, { email, company_role: "member" })).rejects.toThrow(/duplicate/);
  });
});
