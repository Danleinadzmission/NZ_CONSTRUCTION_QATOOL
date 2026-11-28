// Row-level security tests. These talk to the local Supabase database, signed in
// as the seed users, to prove the database itself blocks what it should.
//
// Needs the local stack running with seed data:  npm run db:start  (and db:reset if needed)

import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const PASSWORD = "password123";

// Seed IDs (see supabase/seed.sql)
const KAURI = "c0000000-0000-0000-0000-000000000001";
const OTHER_COMPANY = "c0000000-0000-0000-0000-000000000002";
const PONSONBY = "b0000000-0000-0000-0000-000000000001";
const HAMILTON = "b0000000-0000-0000-0000-000000000002";
const RICCARTON = "b0000000-0000-0000-0000-000000000003";
const SEED_PROJECTS = [PONSONBY, HAMILTON, RICCARTON];
const MANAGER_ID = "a0000000-0000-0000-0000-000000000002";
const SUB_ID = "a0000000-0000-0000-0000-000000000003";

async function signInAs(email: string): Promise<SupabaseClient> {
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`Could not sign in as ${email}: ${error.message}. Have you run npm run db:reset?`);
  return client;
}

// IDs of the seed projects this client can see.
async function visibleSeedProjects(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client.from("projects").select("id").in("id", SEED_PROJECTS);
  expect(error).toBeNull();
  return (data ?? []).map((row) => row.id).sort();
}

let admin: SupabaseClient;
let manager: SupabaseClient;
let sub: SupabaseClient;
let other: SupabaseClient;
const createdProjectIds: string[] = [];

beforeAll(async () => {
  if (!url || !anonKey) {
    throw new Error("Missing Supabase settings. Copy .env.example to .env.local and fill it in.");
  }
  try {
    await fetch(`${url}/auth/v1/health`);
  } catch {
    throw new Error(`Can't reach Supabase at ${url}. Start it with: npm run db:start`);
  }
  [admin, manager, sub, other] = await Promise.all([
    signInAs("admin@kauri.test"),
    signInAs("manager@kauri.test"),
    signInAs("sub@kauri.test"),
    signInAs("other@other.test"),
  ]);
});

// Remove projects the tests created. Uses the local secret key from `supabase status`,
// which skips RLS, so it's never stored in a file.
afterAll(async () => {
  if (createdProjectIds.length === 0) return;
  const status = execSync("npx supabase status -o env", { encoding: "utf8" });
  const secret = /^(?:SECRET_KEY|SERVICE_ROLE_KEY)="?([^"\n]+)"?/m.exec(status)?.[1];
  if (!secret) return;
  const service = createClient(url, secret, { auth: { persistSession: false } });
  await service.from("projects").delete().in("id", createdProjectIds);
});

describe("seeing projects", () => {
  it("shows each seed user only the projects they should see", async () => {
    expect(await visibleSeedProjects(admin)).toEqual([PONSONBY, HAMILTON].sort());
    expect(await visibleSeedProjects(manager)).toEqual([PONSONBY]);
    expect(await visibleSeedProjects(sub)).toEqual([HAMILTON]);
    expect(await visibleSeedProjects(other)).toEqual([RICCARTON]);
  });

  it("stops a user reading another company's projects", async () => {
    const { data } = await admin.from("projects").select("id").eq("company_id", OTHER_COMPANY);
    expect(data).toEqual([]);

    const { data: single } = await manager.from("projects").select("id").eq("id", RICCARTON).maybeSingle();
    expect(single).toBeNull();
  });

  it("stops a non-member reading a project in their own company", async () => {
    const { data } = await manager.from("projects").select("id").eq("id", HAMILTON).maybeSingle();
    expect(data).toBeNull();

    const { data: forSub } = await sub.from("projects").select("id").eq("id", PONSONBY).maybeSingle();
    expect(forSub).toBeNull();
  });

  it("logged-out visitors see nothing", async () => {
    const anon = createClient(url, anonKey, { auth: { persistSession: false } });
    const { data } = await anon.from("projects").select("id");
    expect(data ?? []).toEqual([]);
  });
});

describe("companies and members", () => {
  it("only shows companies the user belongs to", async () => {
    const { data } = await manager.from("companies").select("id");
    expect((data ?? []).map((c) => c.id)).toEqual([KAURI]);

    const { data: forOther } = await other.from("companies").select("id");
    expect((forOther ?? []).map((c) => c.id)).toEqual([OTHER_COMPANY]);
  });

  it("guests can see the company name but not its member list", async () => {
    const { data: companies } = await sub.from("companies").select("id");
    expect((companies ?? []).map((c) => c.id)).toEqual([KAURI]);

    const { data: members } = await sub.from("company_members").select("id");
    expect(members).toEqual([]);
  });
});

describe("creating projects and managing members", () => {
  const newProject = (name: string) => ({ company_id: KAURI, name });

  it("stops a non-admin creating a project", async () => {
    const { data: auth } = await manager.auth.getUser();
    const { data, error } = await manager
      .from("projects")
      .insert({ ...newProject("Should not exist"), created_by: auth.user?.id })
      .select("id");
    expect(data).toBeNull();
    expect(error?.code).toBe("42501"); // Postgres: row-level security violation
  });

  it("stops a guest creating a project", async () => {
    const { error } = await sub.from("projects").insert({ ...newProject("Should not exist"), created_by: SUB_ID });
    expect(error?.code).toBe("42501");
  });

  it("stops an admin creating a project in another company", async () => {
    const { data: auth } = await admin.auth.getUser();
    const { error } = await admin
      .from("projects")
      .insert({ company_id: OTHER_COMPANY, name: "Should not exist", created_by: auth.user?.id });
    expect(error?.code).toBe("42501");
  });

  it("lets a company admin create a project", async () => {
    const { data: auth } = await admin.auth.getUser();
    const { data, error } = await admin
      .from("projects")
      .insert({ ...newProject(`RLS test project ${Date.now()}`), created_by: auth.user?.id })
      .select("id")
      .single();
    expect(error).toBeNull();
    expect(data?.id).toBeTruthy();
    if (data) createdProjectIds.push(data.id);
  });

  it("stops a non-admin adding people to a project or company", async () => {
    const { error: projectError } = await manager
      .from("project_members")
      .insert({ project_id: HAMILTON, user_id: MANAGER_ID, role: "construction_manager" });
    expect(projectError?.code).toBe("42501");

    const { error: companyError } = await sub
      .from("company_members")
      .insert({ company_id: KAURI, user_id: SUB_ID, role: "admin" });
    expect(companyError?.code).toBe("42501");
  });

  it("stops a non-admin making themselves an admin", async () => {
    const { data } = await manager
      .from("company_members")
      .update({ role: "admin" })
      .eq("user_id", MANAGER_ID)
      .select("id");
    expect(data ?? []).toEqual([]);
  });
});
