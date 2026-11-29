// Shared helpers for tests that run against the local Supabase database.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const PASSWORD = "password123";

// Seed IDs (see supabase/seed.sql)
export const ids = {
  kauri: "c0000000-0000-0000-0000-000000000001",
  otherCompany: "c0000000-0000-0000-0000-000000000002",
  ponsonby: "b0000000-0000-0000-0000-000000000001",
  hamilton: "b0000000-0000-0000-0000-000000000002",
  riccarton: "b0000000-0000-0000-0000-000000000003",
  admin: "a0000000-0000-0000-0000-000000000001",
  manager: "a0000000-0000-0000-0000-000000000002",
  sub: "a0000000-0000-0000-0000-000000000003",
  other: "a0000000-0000-0000-0000-000000000004",
  kiwiPlumbing: "d0000000-0000-0000-0000-000000000001",
  sparkline: "d0000000-0000-0000-0000-000000000002",
  volt: "d0000000-0000-0000-0000-000000000003",
  ponsonbySparkline: "e0000000-0000-0000-0000-000000000001",
  ponsonbyVolt: "e0000000-0000-0000-0000-000000000002",
  hamiltonKiwi: "e0000000-0000-0000-0000-000000000005",
  hamiltonRoofing: "e0000000-0000-0000-0000-000000000006",
  ponsonbyIronclad: "e0000000-0000-0000-0000-000000000003",
  site: "a0000000-0000-0000-0000-000000000005",
  slabTemplate: "f0000000-0000-0000-0000-000000000001",
  groundFloorSlab: "90000000-0000-0000-0000-000000000001",
  drainageSheet: "90000000-0000-0000-0000-000000000002",
  roofSheet: "90000000-0000-0000-0000-000000000003",
  coverToMesh: "92000000-0000-0000-0000-000000000005", // failed, then passed
  meshLaps: "92000000-0000-0000-0000-000000000006", // open fail
  drainGrades: "94000000-0000-0000-0000-000000000001", // pass
  drainBedding: "94000000-0000-0000-0000-000000000002", // not started
  drainPressureTest: "94000000-0000-0000-0000-000000000003",
  roofPurlins: "94000000-0000-0000-0000-000000000004", // not the sub's
  roofFlashings: "94000000-0000-0000-0000-000000000005", // assigned to Kiwi Plumbing
};

export async function checkDatabase() {
  if (!url || !anonKey) {
    throw new Error("Missing Supabase settings. Copy .env.example to .env.local and fill it in.");
  }
  try {
    await fetch(`${url}/auth/v1/health`);
  } catch {
    throw new Error(`Can't reach Supabase at ${url}. Start it with: npm run db:start`);
  }
}

export function anonClient(): SupabaseClient {
  return createClient(url, anonKey, { auth: { persistSession: false } });
}

export async function signInAs(email: string, password = PASSWORD): Promise<SupabaseClient> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Could not sign in as ${email}: ${error.message}. Have you run npm run db:reset?`);
  return client;
}

// Skips RLS. Only for setting up and cleaning up test data, never for the checks themselves.
export function serviceClient(): SupabaseClient {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Missing SUPABASE_SECRET_KEY in .env.local (see .env.example).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// A unique throwaway email for this test run.
export function testEmail(label: string): string {
  return `${label}-${Date.now()}-${Math.floor(Math.random() * 10000)}@test.test`;
}

// Creates a confirmed user (and their profile, via the sign-up trigger).
export async function createTestUser(email: string, fullName = "Test Person"): Promise<string> {
  const { data, error } = await serviceClient().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !data.user) throw new Error(`Could not create ${email}: ${error?.message}`);
  return data.user.id;
}

export async function deleteTestUsers(userIds: string[]) {
  const service = serviceClient();
  for (const id of userIds) await service.auth.admin.deleteUser(id);
}

// Adds a throwaway user to a project with a role. Returns their user id.
export async function addTestMember(projectId: string, role: string, label: string): Promise<{ id: string; email: string }> {
  const email = testEmail(label);
  const id = await createTestUser(email, label);
  const { error } = await serviceClient().from("project_members").insert({ project_id: projectId, user_id: id, role });
  if (error) throw new Error(error.message);
  return { id, email };
}
