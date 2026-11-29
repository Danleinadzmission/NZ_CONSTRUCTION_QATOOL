// Who can see and do what on QA sheets, enforced by the database.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addTestMember, checkDatabase, deleteTestUsers, ids, serviceClient, signInAs } from "./helpers";

let sub: SupabaseClient;
let site: SupabaseClient; // site manager on Ponsonby
let hs: SupabaseClient; // H&S manager on Ponsonby
let viewer: SupabaseClient; // viewer on Ponsonby
let manager: SupabaseClient; // construction manager on Ponsonby
const createdUsers: string[] = [];
let sheetId = ""; // a fresh Ponsonby sheet copied from the slab template, so the seed stays untouched
let itemId = "";

beforeAll(async () => {
  await checkDatabase();
  const hsUser = await addTestMember(ids.ponsonby, "hs_manager", "hs");
  const viewerUser = await addTestMember(ids.ponsonby, "viewer", "viewer");
  createdUsers.push(hsUser.id, viewerUser.id);
  [sub, site, hs, viewer, manager] = await Promise.all([
    signInAs("sub@kauri.test"),
    signInAs("site@kauri.test"),
    signInAs(hsUser.email),
    signInAs(viewerUser.email),
    signInAs("manager@kauri.test"),
  ]);

  const { data, error } = await manager.rpc("create_sheet", {
    target_project_id: ids.ponsonby,
    source_template_id: ids.slabTemplate,
    sheet_name: "RLS test sheet",
    sheet_level_zone: "Level 9",
    sheet_trade_id: null,
    sheet_assigned_to: null,
  });
  if (error) throw new Error(error.message);
  sheetId = data;
  const { data: items } = await manager.from("qa_items").select("id").eq("sheet_id", sheetId).order("position").limit(1);
  itemId = items![0].id;
});

afterAll(async () => {
  const service = serviceClient();
  await service.from("qa_sheets").delete().eq("id", sheetId);
  // Put the seed items the sub touches back how they were.
  await service.from("qa_items").update({ status: "not_started" }).eq("id", ids.drainBedding);
  await service.from("qa_comments").delete().like("body", "RLS test%");
  await deleteTestUsers(createdUsers);
});

// Seed sheet and item IDs look like 90000000-0000-0000-0000-000000000001.
const isSeedId = (id: string) => /^9\d000000-0000-0000-0000-/.test(id);

describe("subcontractor", () => {
  it("sees their trade's sheet and items assigned to their trade, nothing else", async () => {
    // Only the seed rows: other test files make their own sheets at the same time.
    const seed = (rows: { id: string }[] | null) => (rows ?? []).map((r) => r.id).filter(isSeedId).sort();
    const { data: sheets } = await sub.from("qa_sheets").select("id");
    expect(seed(sheets)).toEqual([ids.drainageSheet, ids.roofSheet].sort());

    const { data: items } = await sub.from("qa_items").select("id");
    expect(seed(items)).toEqual(
      [ids.drainGrades, ids.drainBedding, ids.drainPressureTest, ids.roofFlashings].sort(),
    );
  });

  it("can't see Ponsonby sheets or other trades' items", async () => {
    const { data } = await sub.from("qa_sheets").select("id").eq("id", ids.groundFloorSlab);
    expect(data).toEqual([]);
    const { data: purlins } = await sub.from("qa_items").select("id").eq("id", ids.roofPurlins);
    expect(purlins).toEqual([]);
    const { data: comments } = await sub.from("qa_comments").select("id").eq("item_id", ids.meshLaps);
    expect(comments).toEqual([]);
  });

  it("can comment and set In progress", async () => {
    const { data: auth } = await sub.auth.getUser();
    const { error: commentError } = await sub
      .from("qa_comments")
      .insert({ item_id: ids.drainBedding, body: "RLS test: bedding done", author_id: auth.user?.id });
    expect(commentError).toBeNull();

    const { data, error } = await sub.from("qa_items").update({ status: "in_progress" }).eq("id", ids.drainBedding).select("status");
    expect(error).toBeNull();
    expect(data).toEqual([{ status: "in_progress" }]);
  });

  it("can't set Pass, Fail or N/A, or move a checked item", async () => {
    for (const status of ["pass", "fail", "na"]) {
      const { error } = await sub.from("qa_items").update({ status }).eq("id", ids.drainBedding);
      expect(error?.message).toMatch(/Only managers and site staff can set Pass, Fail or N\/A/);
    }
    const { error } = await sub.from("qa_items").update({ status: "in_progress" }).eq("id", ids.drainGrades);
    expect(error?.message).toMatch(/change a checked item/);
  });

  it("can't edit items, assign them or set reminders", async () => {
    const { error: edit } = await sub.from("qa_items").update({ title: "Changed" }).eq("id", ids.drainBedding);
    expect(edit?.message).toMatch(/Only admins and construction managers/);
    const { error: assign } = await sub.from("qa_items").update({ assigned_user_id: ids.sub }).eq("id", ids.drainBedding);
    expect(assign?.message).toMatch(/assign items or set their trade/);
    const { error: remind } = await sub.rpc("set_item_reminder", {
      target_item_id: ids.drainBedding,
      reminder_due_at: "2027-01-10T18:00:00Z",
      reminder_send_to: "me",
      reminder_channel: "email",
    });
    expect(remind?.message).toBe("Only managers and site staff can set reminders.");
  });

  it("can't touch items they can't see", async () => {
    const { data } = await sub.from("qa_items").update({ status: "in_progress" }).eq("id", ids.roofPurlins).select("id");
    expect(data ?? []).toEqual([]);
  });
});

describe("viewer", () => {
  it("can read the project's sheets", async () => {
    const { data } = await viewer.from("qa_items").select("id").eq("sheet_id", ids.groundFloorSlab);
    expect(data?.length).toBe(14);
  });

  it("can't comment or change anything", async () => {
    const { data: auth } = await viewer.auth.getUser();
    const { error } = await viewer
      .from("qa_comments")
      .insert({ item_id: itemId, body: "RLS test: viewer", author_id: auth.user?.id });
    expect(error?.code).toBe("42501");
    const { data } = await viewer.from("qa_items").update({ status: "in_progress" }).eq("id", itemId).select("id");
    expect(data ?? []).toEqual([]);
  });
});

describe("site and H&S managers", () => {
  it("can set any status and assign", async () => {
    const { error: pass } = await site.from("qa_items").update({ status: "pass" }).eq("id", itemId);
    expect(pass).toBeNull();
    const { error: fail } = await hs.from("qa_items").update({ status: "fail", assigned_user_id: ids.site }).eq("id", itemId);
    expect(fail).toBeNull();
  });

  it("can't add, edit or remove items", async () => {
    const { data: section } = await site.from("qa_sections").select("id").eq("sheet_id", sheetId).limit(1).single();
    const { error: add } = await site
      .from("qa_items")
      .insert({ section_id: section?.id, sheet_id: sheetId, project_id: ids.ponsonby, title: "New" });
    expect(add?.code).toBe("42501");
    const { error: edit } = await site.from("qa_items").update({ title: "Changed" }).eq("id", itemId);
    expect(edit?.message).toMatch(/Only admins and construction managers/);
    const { error: remove } = await hs.from("qa_items").update({ removed_at: new Date().toISOString() }).eq("id", itemId);
    expect(remove?.message).toMatch(/Only admins and construction managers/);
    const { error: sheet } = await site.rpc("create_sheet", {
      target_project_id: ids.ponsonby,
      source_template_id: null,
      sheet_name: "Not allowed",
      sheet_level_zone: "",
      sheet_trade_id: null,
      sheet_assigned_to: null,
    });
    expect(sheet?.code).toBe("42501");
  });
});

describe("construction manager", () => {
  it("can add and edit items on a live sheet", async () => {
    const { data: section } = await manager.from("qa_sections").select("id").eq("sheet_id", sheetId).limit(1).single();
    const { data, error } = await manager
      .from("qa_items")
      .insert({ section_id: section?.id, sheet_id: sheetId, project_id: ids.ponsonby, title: "Extra check", position: 99 })
      .select("id")
      .single();
    expect(error).toBeNull();
    const { error: edit } = await manager.from("qa_items").update({ requirement: "Per engineer" }).eq("id", data?.id);
    expect(edit).toBeNull();
  });

  it("can only assign people who are on the project", async () => {
    const { error } = await manager.from("qa_items").update({ assigned_user_id: ids.other }).eq("id", itemId);
    expect(error?.message).toMatch(/only assign people on this project/);
  });
});
