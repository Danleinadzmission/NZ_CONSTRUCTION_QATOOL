// Every change to a check item is logged: who, what, when. Fails stay in the record.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rollUp } from "@/lib/qa/progress";
import { checkDatabase, ids, serviceClient, signInAs } from "./helpers";

let manager: SupabaseClient;
let site: SupabaseClient;
let sheetId = "";
let itemId = "";

async function events() {
  const { data } = await manager
    .from("qa_events")
    .select("kind, old_value, new_value, actor_id")
    .eq("item_id", itemId)
    .order("created_at");
  return data ?? [];
}

beforeAll(async () => {
  await checkDatabase();
  manager = await signInAs("manager@kauri.test");
  site = await signInAs("site@kauri.test");
  const { data, error } = await manager.rpc("create_sheet", {
    target_project_id: ids.ponsonby,
    source_template_id: ids.slabTemplate,
    sheet_name: "History test sheet",
    sheet_level_zone: "",
    sheet_trade_id: null,
    sheet_assigned_to: null,
  });
  if (error) throw new Error(error.message);
  sheetId = data;
  const { data: items } = await manager.from("qa_items").select("id").eq("sheet_id", sheetId).order("position").limit(1);
  itemId = items![0].id;
});

afterAll(async () => {
  await serviceClient().from("qa_sheets").delete().eq("id", sheetId);
});

describe("history", () => {
  it("logs the sheet being created, but not every copied item", async () => {
    const { data } = await manager.from("qa_events").select("kind, item_id, actor_id").eq("sheet_id", sheetId);
    expect(data).toEqual([{ kind: "created", item_id: null, actor_id: ids.manager }]);
  });

  it("logs each status, assignee and reminder change with who made it", async () => {
    await manager.from("qa_items").update({ status: "fail" }).eq("id", itemId);
    await manager.from("qa_items").update({ assigned_user_id: ids.site }).eq("id", itemId);
    await site.rpc("set_item_reminder", {
      target_item_id: itemId,
      reminder_due_at: "2027-01-10T18:00:00Z",
      reminder_send_to: "both",
      reminder_channel: "email",
    });
    await site.from("qa_items").update({ status: "pass" }).eq("id", itemId);

    expect(await events()).toEqual([
      { kind: "status", old_value: "not_started", new_value: "fail", actor_id: ids.manager },
      { kind: "assigned", old_value: null, new_value: "Sina Site", actor_id: ids.manager },
      { kind: "reminder", old_value: null, new_value: "2027-01-10T18:00:00Z|both|email", actor_id: ids.site },
      { kind: "status", old_value: "fail", new_value: "pass", actor_id: ids.site },
    ]);
  });

  it("keeps the fail on the item after it passes", async () => {
    const { data } = await manager
      .from("qa_items")
      .select("status, first_failed_at, last_failed_at, status_changed_by")
      .eq("id", itemId)
      .single();
    expect(data?.status).toBe("pass");
    expect(data?.first_failed_at).not.toBeNull();
    expect(data?.status_changed_by).toBe(ids.site);
  });

  it("the fail record can't be wiped by hand", async () => {
    await manager.from("qa_items").update({ first_failed_at: null, last_failed_at: null }).eq("id", itemId);
    const { data } = await manager.from("qa_items").select("first_failed_at").eq("id", itemId).single();
    expect(data?.first_failed_at).not.toBeNull();
  });

  it("the history can't be written or changed directly", async () => {
    const { error } = await manager
      .from("qa_events")
      .insert({ sheet_id: sheetId, item_id: itemId, kind: "status", new_value: "pass" });
    expect(error).not.toBeNull();
    const { data } = await manager.from("qa_events").delete().eq("item_id", itemId).select("id");
    expect(data ?? []).toEqual([]);
    expect((await events()).length).toBe(4);
  });

  it("removing an item is logged and drops it from progress", async () => {
    const before = await manager.from("qa_items").select("status").eq("sheet_id", sheetId).is("removed_at", null);
    const { error } = await manager.from("qa_items").update({ removed_at: new Date().toISOString() }).eq("id", itemId);
    expect(error).toBeNull();
    const after = await manager.from("qa_items").select("status").eq("sheet_id", sheetId).is("removed_at", null);
    expect(rollUp(after.data ?? []).total).toBe(rollUp(before.data ?? []).total - 1);
    expect((await events()).at(-1)).toMatchObject({ kind: "removed", actor_id: ids.manager });
  });

  it("the seed's cover-to-mesh item shows a fail that was later resolved", async () => {
    const { data } = await manager
      .from("qa_events")
      .select("kind, new_value")
      .eq("item_id", ids.coverToMesh)
      .eq("kind", "status")
      .order("created_at");
    expect((data ?? []).map((e) => e.new_value)).toEqual(["fail", "pass"]);
  });
});
