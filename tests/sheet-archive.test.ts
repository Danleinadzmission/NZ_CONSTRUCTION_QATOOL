// Deleting and archiving QA sheets: only the creator or a company admin, delete
// only with no progress, archive keeps everything and makes the sheet read-only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addTestMember, checkDatabase, deleteTestUsers, ids, serviceClient, signInAs } from "./helpers";

let manager: SupabaseClient;
let admin: SupabaseClient;
let site: SupabaseClient;
let otherManager: SupabaseClient;
const service = serviceClient();
const createdUsers: string[] = [];
const createdSheets: string[] = [];

// A sheet from the slab template, made by Mike Manager.
async function newSheet(name: string): Promise<{ id: string; items: string[] }> {
  const { data, error } = await manager.rpc("create_sheet", {
    target_project_id: ids.ponsonby,
    source_template_id: ids.slabTemplate,
    sheet_name: name,
    sheet_level_zone: "Level 9",
    sheet_trade_id: ids.ponsonbyIronclad,
    sheet_assigned_to: null,
  });
  if (error) throw new Error(error.message);
  createdSheets.push(data);
  const { data: rows } = await manager.from("qa_items").select("id").eq("sheet_id", data).order("position");
  return { id: data, items: rows!.map((r) => r.id) };
}

const remove = (client: SupabaseClient, id: string) => client.rpc("delete_qa_sheet", { target_sheet_id: id });
const archive = (client: SupabaseClient, id: string) => client.rpc("archive_qa_sheet", { target_sheet_id: id });
const restore = (client: SupabaseClient, id: string) => client.rpc("restore_qa_sheet", { target_sheet_id: id });

beforeAll(async () => {
  await checkDatabase();
  [manager, admin, site] = await Promise.all([
    signInAs("manager@kauri.test"),
    signInAs("admin@kauri.test"),
    signInAs("site@kauri.test"),
  ]);
  const other = await addTestMember(ids.ponsonby, "construction_manager", "sheet-other-cm");
  createdUsers.push(other.id);
  otherManager = await signInAs(other.email);
});

afterAll(async () => {
  await service.from("qa_sheet_deletions").delete().in("sheet_id", createdSheets);
  await service.from("qa_sheets").delete().in("id", createdSheets);
  await service.from("profiles").update({ qa_sheets_mine_only: false }).in("id", [ids.manager, ids.site]);
  await deleteTestUsers(createdUsers);
});

describe("deleting a sheet", () => {
  it("the creator can delete a sheet where every item is still Not started, and it's logged", async () => {
    const sheet = await newSheet("Delete me");
    const { error } = await remove(manager, sheet.id);
    expect(error).toBeNull();
    expect((await service.from("qa_sheets").select("id").eq("id", sheet.id)).data).toEqual([]);
    const { data: log } = await manager.from("qa_sheet_deletions").select("name, level_zone, item_count, deleted_by, created_by").eq("sheet_id", sheet.id).single();
    expect(log).toEqual({ name: "Delete me", level_zone: "Level 9", item_count: sheet.items.length, deleted_by: ids.manager, created_by: ids.manager });
  });

  it("a company admin can delete it too", async () => {
    const sheet = await newSheet("Admin deletes");
    expect((await remove(admin, sheet.id)).error).toBeNull();
  });

  it("another manager and site staff can't", async () => {
    const sheet = await newSheet("Not yours");
    expect((await remove(otherManager, sheet.id)).error?.message).toMatch(/created this sheet, or a company admin/);
    expect((await remove(site, sheet.id)).error?.message).toMatch(/created this sheet, or a company admin/);
    // And not by deleting the row directly.
    await manager.from("qa_sheets").delete().eq("id", sheet.id);
    expect((await service.from("qa_sheets").select("id").eq("id", sheet.id)).data).toHaveLength(1);
  });

  it.each([
    ["an item marked Pass", async (s: { items: string[] }) => manager.from("qa_items").update({ status: "pass" }).eq("id", s.items[0])],
    ["an item marked In progress", async (s: { items: string[] }) => manager.from("qa_items").update({ status: "in_progress" }).eq("id", s.items[0])],
    ["an item marked In progress, then set back to Not started", async (s: { items: string[] }) => {
      await manager.from("qa_items").update({ status: "in_progress" }).eq("id", s.items[0]);
      return manager.from("qa_items").update({ status: "not_started" }).eq("id", s.items[0]);
    }],
    ["an item marked N/A", async (s: { items: string[] }) => manager.from("qa_items").update({ status: "na" }).eq("id", s.items[0])],
    ["an item that failed, then went back", async (s: { items: string[] }) => {
      await manager.from("qa_items").update({ status: "fail" }).eq("id", s.items[0]);
      return manager.from("qa_items").update({ status: "not_started" }).eq("id", s.items[0]);
    }],
    ["a comment", async (s: { items: string[] }) => manager.from("qa_comments").insert({ item_id: s.items[0], body: "Checked", author_id: ids.manager })],
    ["a defect made from an item", async (s: { items: string[] }) =>
      admin.from("defects").insert({ project_id: ids.ponsonby, description: "From sheet", project_trade_id: ids.ponsonbyIronclad, qa_item_id: s.items[0] })],
  ])("can't delete a sheet with %s, only archive it", async (_label, makeProgress) => {
    const sheet = await newSheet("Has progress");
    const made = await makeProgress(sheet);
    expect(made.error).toBeNull();
    expect((await remove(manager, sheet.id)).error?.message).toMatch(/only be archived/);
    expect((await archive(manager, sheet.id)).error).toBeNull();
    await service.from("defects").delete().eq("description", "From sheet");
  });
});

describe("archiving a sheet", () => {
  let sheet: { id: string; items: string[] };

  beforeAll(async () => {
    sheet = await newSheet("Archive me");
    await manager.from("qa_items").update({ status: "fail" }).eq("id", sheet.items[0]);
    await manager.from("qa_comments").insert({ item_id: sheet.items[0], body: "Bars short", author_id: ids.manager });
  });

  it("only the creator or an admin can archive", async () => {
    expect((await archive(site, sheet.id)).error?.message).toMatch(/created this sheet/);
    expect((await archive(otherManager, sheet.id)).error?.message).toMatch(/created this sheet/);
    // archived_at can't be set directly.
    expect((await manager.from("qa_sheets").update({ archived_at: new Date().toISOString() }).eq("id", sheet.id)).error).not.toBeNull();
  });

  it("keeps every item, comment and history entry, and logs who archived it", async () => {
    const before = await service.from("qa_events").select("id").eq("sheet_id", sheet.id);
    expect((await archive(manager, sheet.id)).error).toBeNull();
    const { data: row } = await manager.from("qa_sheets").select("archived_at, archived_by").eq("id", sheet.id).single();
    expect(row!.archived_by).toBe(ids.manager);
    expect(row!.archived_at).not.toBeNull();
    expect((await manager.from("qa_items").select("id").eq("sheet_id", sheet.id)).data).toHaveLength(sheet.items.length);
    expect((await manager.from("qa_comments").select("id").eq("item_id", sheet.items[0])).data).toHaveLength(1);
    const { data: after } = await manager.from("qa_events").select("id, kind, actor_id").eq("sheet_id", sheet.id);
    expect(after!.length).toBe(before.data!.length + 1);
    expect(after!.find((e) => e.kind === "archived")?.actor_id).toBe(ids.manager);
  });

  it("is read-only while archived", async () => {
    const status = await site.from("qa_items").update({ status: "pass" }).eq("id", sheet.items[0]);
    expect(status.error?.message).toMatch(/archived/);
    const comment = await site.from("qa_comments").insert({ item_id: sheet.items[0], body: "Late", author_id: ids.site });
    expect(comment.error?.message).toMatch(/archived/);
    const details = await manager.from("qa_sheets").update({ name: "Renamed" }).eq("id", sheet.id);
    expect(details.error?.message).toMatch(/archived/);
    const reminder = await manager.rpc("set_item_reminder", {
      target_item_id: sheet.items[0],
      reminder_due_at: new Date(Date.now() + 86400_000).toISOString(),
      reminder_send_to: "me",
      reminder_channel: "email",
    });
    expect(reminder.error).not.toBeNull();
  });

  it("restoring makes it editable again, and is logged", async () => {
    expect((await restore(site, sheet.id)).error).not.toBeNull();
    expect((await restore(admin, sheet.id)).error).toBeNull();
    expect((await site.from("qa_items").update({ status: "pass" }).eq("id", sheet.items[0])).error).toBeNull();
    const { data } = await manager.from("qa_events").select("kind, actor_id").eq("sheet_id", sheet.id).eq("kind", "restored");
    expect(data).toEqual([{ kind: "restored", actor_id: ids.admin }]);
  });

  it("a reminder that comes due on an archived sheet is skipped, not sent", async () => {
    const other = await newSheet("Archived reminder");
    const { data: reminderId } = await manager.rpc("set_item_reminder", {
      target_item_id: other.items[1],
      reminder_due_at: new Date(Date.now() + 3600_000).toISOString(),
      reminder_send_to: "me",
      reminder_channel: "email",
    });
    expect((await archive(manager, other.id)).error).toBeNull();
    await service.from("qa_reminders").update({ due_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", reminderId);
    await service.rpc("process_due_reminders");
    const { data } = await service.from("qa_reminders").select("status, note").eq("id", reminderId).single();
    expect(data).toEqual({ status: "skipped", note: "Sheet is archived" });
    expect((await service.from("email_deliveries").select("id").like("dedupe_key", `reminder:${reminderId}:%`)).data).toEqual([]);
  });
});

describe("remembering My sheets", () => {
  it("people save their own choice, not someone else's", async () => {
    expect((await manager.from("profiles").update({ qa_sheets_mine_only: true }).eq("id", ids.manager)).error).toBeNull();
    expect((await manager.from("profiles").select("qa_sheets_mine_only").eq("id", ids.manager).single()).data).toEqual({ qa_sheets_mine_only: true });
    await manager.from("profiles").update({ qa_sheets_mine_only: true }).eq("id", ids.site);
    expect((await service.from("profiles").select("qa_sheets_mine_only").eq("id", ids.site).single()).data).toEqual({ qa_sheets_mine_only: false });
  });
});
