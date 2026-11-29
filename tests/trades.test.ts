// Company trade directory and project trade lists.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkDatabase, ids, serviceClient, signInAs } from "./helpers";

let admin: SupabaseClient;
let manager: SupabaseClient;
const createdTrades: string[] = [];
const createdDirectory: string[] = [];

beforeAll(async () => {
  await checkDatabase();
  admin = await signInAs("admin@kauri.test");
  manager = await signInAs("manager@kauri.test");
});

afterAll(async () => {
  const service = serviceClient();
  await service.from("project_trades").delete().in("id", createdTrades);
  await service.from("trade_companies").delete().in("id", createdDirectory);
});

describe("trade directory", () => {
  it("company members can read it", async () => {
    const { data } = await manager.from("trade_companies").select("id").eq("company_id", ids.kauri);
    // Count the seed's 8 (other test files add their own while they run).
    expect(data?.filter((t) => t.id.startsWith("d0000000-")).length).toBe(8);
  });

  it("only admins can add, edit or archive", async () => {
    const { error } = await manager
      .from("trade_companies")
      .insert({ company_id: ids.kauri, trade: "Tiler", company_name: "Not Allowed Tiling" });
    expect(error?.code).toBe("42501");

    const { data: edited } = await manager
      .from("trade_companies")
      .update({ notes: "changed" })
      .eq("id", ids.sparkline)
      .select("id");
    expect(edited ?? []).toEqual([]);

    const { data, error: adminError } = await admin
      .from("trade_companies")
      .insert({ company_id: ids.kauri, trade: "Tiler", company_name: "Test Tiling Ltd", extra_emails: ["a@b.test"] })
      .select("id")
      .single();
    expect(adminError).toBeNull();
    if (data) createdDirectory.push(data.id);

    const { data: archived } = await admin
      .from("trade_companies")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", data?.id)
      .select("id");
    expect(archived).toHaveLength(1);
  });

  it("another company can't see it", async () => {
    const other = await signInAs("other@other.test");
    const { data } = await other.from("trade_companies").select("id").eq("company_id", ids.kauri);
    expect(data).toEqual([]);
  });
});

describe("project trade list", () => {
  it("a construction manager can add two companies under the same trade, each with its own scope", async () => {
    const { data, error } = await manager
      .from("project_trades")
      .insert([
        { project_id: ids.ponsonby, trade_company_id: ids.sparkline, scope_note: "Level 7 fit-out" },
        { project_id: ids.ponsonby, trade_company_id: ids.volt, scope_note: "Car park" },
      ])
      .select("id, trade_companies(trade)");
    expect(error).toBeNull();
    for (const row of data ?? []) createdTrades.push(row.id);

    const { data: electricians } = await manager
      .from("project_trades")
      .select("id, scope_note, trade_companies!inner(trade)")
      .eq("project_id", ids.ponsonby)
      .eq("trade_companies.trade", "Electrician");
    // Two from the seed (Levels 1–3, 4–6) plus the two just added.
    expect(electricians?.length).toBe(4);
  });

  it("a manager can't add trades to a project they don't manage", async () => {
    const { error } = await manager
      .from("project_trades")
      .insert({ project_id: ids.hamilton, trade_company_id: ids.sparkline });
    expect(error?.code).toBe("42501");
  });

  it("a project can't use another company's directory entry", async () => {
    const other = await signInAs("other@other.test");
    const { data: otherEntry } = await other
      .from("trade_companies")
      .insert({ company_id: ids.otherCompany, trade: "Plumber", company_name: "Canterbury Plumbing" })
      .select("id")
      .single();
    if (otherEntry) createdDirectory.push(otherEntry.id);

    const { error } = await admin
      .from("project_trades")
      .insert({ project_id: ids.ponsonby, trade_company_id: otherEntry?.id });
    expect(error?.message).toMatch(/isn't in this project's trade directory/);
  });
});
