// Template library permissions, and sheets keeping their own copy of a template.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkDatabase, ids, serviceClient, signInAs } from "./helpers";

let admin: SupabaseClient; // has authoring rights
let manager: SupabaseClient; // no authoring rights
let templateId = "";
let sheetId = "";

const sections = (firstItem: string) => [
  {
    title: "Framing",
    items: [
      { title: firstItem, requirement: "600 crs", source: "NZS 3604", is_hold_point: false },
      { title: "Bracing fixed", requirement: "", source: "Bracing plan", is_hold_point: true },
    ],
  },
];

beforeAll(async () => {
  await checkDatabase();
  admin = await signInAs("admin@kauri.test");
  manager = await signInAs("manager@kauri.test");
});

afterAll(async () => {
  const service = serviceClient();
  if (sheetId) await service.from("qa_sheets").delete().eq("id", sheetId);
  if (templateId) await service.from("templates").delete().eq("id", templateId);
});

describe("template library", () => {
  it("people without authoring rights can't create templates", async () => {
    const { data: auth } = await manager.auth.getUser();
    const { error } = await manager
      .from("templates")
      .insert({ company_id: ids.kauri, name: "Not allowed", created_by: auth.user?.id });
    expect(error?.code).toBe("42501");
  });

  it("authors build a draft that only authors can see", async () => {
    const { data: auth } = await admin.auth.getUser();
    const { data, error } = await admin
      .from("templates")
      .insert({ company_id: ids.kauri, name: "Wall framing test", created_by: auth.user?.id })
      .select("id")
      .single();
    expect(error).toBeNull();
    templateId = data!.id;

    const { error: saveError } = await admin.rpc("save_template", {
      target_template_id: templateId,
      template_name: "Wall framing test",
      template_description: "",
      sections: sections("Stud spacing"),
    });
    expect(saveError).toBeNull();

    const { data: forManager } = await manager.from("templates").select("id").eq("id", templateId);
    expect(forManager).toEqual([]);
  });

  it("non-authors can't edit a template", async () => {
    const { error } = await manager.rpc("save_template", {
      target_template_id: ids.slabTemplate,
      template_name: "Hacked",
      template_description: "",
      sections: [],
    });
    expect(error?.message).toMatch(/authoring rights/);
    const { data } = await manager.from("template_items").select("id").limit(1);
    expect(data?.length).toBe(1); // the slab template is still intact
  });

  it("draft templates can't be used for sheets", async () => {
    const { error } = await manager.rpc("create_sheet", {
      target_project_id: ids.ponsonby,
      source_template_id: templateId,
      sheet_name: "From a draft",
      sheet_level_zone: "",
      sheet_trade_id: null,
      sheet_assigned_to: null,
    });
    expect(error?.message).toMatch(/published template/);
  });

  it("a sheet keeps its own copy when the template changes later", async () => {
    await admin.from("templates").update({ status: "approved" }).eq("id", templateId);
    const { data, error } = await manager.rpc("create_sheet", {
      target_project_id: ids.ponsonby,
      source_template_id: templateId,
      sheet_name: "Copy test",
      sheet_level_zone: "Level 2",
      sheet_trade_id: null,
      sheet_assigned_to: null,
    });
    expect(error).toBeNull();
    sheetId = data;

    // Edit the template: rename an item and drop one entirely.
    await admin.rpc("save_template", {
      target_template_id: templateId,
      template_name: "Wall framing test",
      template_description: "",
      sections: [{ title: "Framing (new)", items: [{ title: "Renamed check", requirement: "", source: "", is_hold_point: false }] }],
    });

    const { data: items } = await manager
      .from("qa_items")
      .select("title, requirement, is_hold_point")
      .eq("sheet_id", sheetId)
      .order("position");
    expect(items).toEqual([
      { title: "Stud spacing", requirement: "600 crs", is_hold_point: false },
      { title: "Bracing fixed", requirement: null, is_hold_point: true },
    ]);
    const { data: section } = await manager.from("qa_sections").select("title").eq("sheet_id", sheetId);
    expect(section).toEqual([{ title: "Framing" }]);
  });
});
