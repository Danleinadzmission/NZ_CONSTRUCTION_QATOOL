// Photos: who can add, tag, see and remove them, and storage access.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addTestMember, checkDatabase, deleteTestUsers, ids, serviceClient, signInAs } from "./helpers";

const BUCKET = "qa-photos";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);

let manager: SupabaseClient;
let site: SupabaseClient;
let sub: SupabaseClient;
let other: SupabaseClient;
let viewer: SupabaseClient;
const createdUsers: string[] = [];
const createdPhotos: { id: string; paths: string[] }[] = [];
let sheetId = "";
let itemId = "";

// Adds a photo as `client` the same way the upload route does: row, files, ready.
async function addPhoto(
  client: SupabaseClient,
  item: { id: string; sheet_id: string; project_id: string },
  options: { tradeId?: string | null; finish?: boolean } = {},
): Promise<{ id: string; error: { code?: string; message: string } | null; paths?: string[] }> {
  const { data: auth } = await client.auth.getUser();
  const id = randomUUID();
  const base = `${ids.kauri}/${item.project_id}/${item.id}/${id}`;
  const paths = [`${base}/stamped.jpg`, `${base}/original.jpg`, `${base}/thumb.jpg`];
  createdPhotos.push({ id, paths });
  const insert = await client.from("qa_photos").insert({
    id,
    item_id: item.id,
    sheet_id: item.sheet_id,
    project_id: item.project_id,
    company_id: ids.kauri,
    project_trade_id: options.tradeId ?? null,
    taken_at: new Date().toISOString(),
    taken_at_source: "exif",
    uploaded_by: auth.user?.id,
    location_status: "unavailable",
    stamp_text: "test stamp",
    stamped_path: paths[0],
    original_path: paths[1],
    thumb_path: paths[2],
  });
  if (insert.error) return { id, error: insert.error };
  for (const path of paths) {
    const { error } = await client.storage.from(BUCKET).upload(path, JPEG, { contentType: "image/jpeg" });
    if (error) return { id, error };
  }
  if (options.finish !== false) {
    const { error } = await client.from("qa_photos").update({ status: "ready" }).eq("id", id);
    if (error) return { id, error };
  }
  return { id, error: null, paths };
}

beforeAll(async () => {
  await checkDatabase();
  const viewerUser = await addTestMember(ids.ponsonby, "viewer", "photo-viewer");
  createdUsers.push(viewerUser.id);
  [manager, site, sub, other, viewer] = await Promise.all([
    signInAs("manager@kauri.test"),
    signInAs("site@kauri.test"),
    signInAs("sub@kauri.test"),
    signInAs("other@other.test"),
    signInAs(viewerUser.email),
  ]);
  const { data, error } = await manager.rpc("create_sheet", {
    target_project_id: ids.ponsonby,
    source_template_id: ids.slabTemplate,
    sheet_name: "Photo test sheet",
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
  const service = serviceClient();
  await service.storage.from(BUCKET).remove(createdPhotos.flatMap((p) => p.paths));
  await service.from("qa_photos").delete().in("id", createdPhotos.map((p) => p.id));
  await service.from("qa_sheets").delete().eq("id", sheetId);
  await deleteTestUsers(createdUsers);
});

const ponsonbyItem = () => ({ id: itemId, sheet_id: sheetId, project_id: ids.ponsonby });

describe("adding photos", () => {
  it("a manager adds a photo, and it's logged in the item history", async () => {
    const { id, error } = await addPhoto(manager, ponsonbyItem(), { tradeId: ids.ponsonbyIronclad });
    expect(error).toBeNull();
    const { data } = await manager.from("qa_events").select("kind, actor_id, new_value").eq("photo_id", id);
    expect(data).toEqual([
      { kind: "photo_added", actor_id: ids.manager, new_value: "Reo / Steelfix – Ironclad Reo (Basement and ground floor slab)" },
    ]);
  });

  it("a subcontractor can add photos to items they can see, but not others", async () => {
    const hamiltonItem = { id: ids.drainBedding, sheet_id: ids.drainageSheet, project_id: ids.hamilton };
    expect((await addPhoto(sub, hamiltonItem)).error).toBeNull();
    const hidden = { id: ids.roofPurlins, sheet_id: ids.roofSheet, project_id: ids.hamilton };
    expect((await addPhoto(sub, hidden)).error?.code).toBe("42501");
  });

  it("a viewer can't add photos", async () => {
    expect((await addPhoto(viewer, ponsonbyItem())).error?.code).toBe("42501");
  });

  it("files can only be uploaded for your own unfinished photo", async () => {
    const { id } = await addPhoto(manager, ponsonbyItem());
    const path = `${ids.kauri}/${ids.ponsonby}/${itemId}/${id}/extra.jpg`;
    const { error: notListed } = await manager.storage.from(BUCKET).upload(path, JPEG, { contentType: "image/jpeg" });
    expect(notListed).not.toBeNull();
    const { data: row } = await manager.from("qa_photos").select("thumb_path").eq("id", id).single();
    const { error: someoneElses } = await site.storage.from(BUCKET).upload(`${row?.thumb_path}x`, JPEG, { contentType: "image/jpeg" });
    expect(someoneElses).not.toBeNull();
  });

  it("other people don't see a photo until it has finished uploading", async () => {
    const { id } = await addPhoto(manager, ponsonbyItem(), { finish: false });
    expect((await site.from("qa_photos").select("id").eq("id", id)).data).toEqual([]);
    expect((await manager.from("qa_photos").select("id").eq("id", id)).data).toEqual([{ id }]);
  });
});

describe("trade tagging", () => {
  it("saves the trade, and the uploader or site staff can change it", async () => {
    const { id } = await addPhoto(manager, ponsonbyItem());
    const { data } = await manager.from("qa_photos").update({ project_trade_id: ids.ponsonbySparkline }).eq("id", id).select("project_trade_id");
    expect(data).toEqual([{ project_trade_id: ids.ponsonbySparkline }]);
    const { error } = await site.from("qa_photos").update({ project_trade_id: ids.ponsonbyVolt }).eq("id", id);
    expect(error).toBeNull();
    const { data: events } = await manager.from("qa_events").select("kind, actor_id").eq("photo_id", id).eq("kind", "photo_trade").order("created_at");
    expect(events).toEqual([
      { kind: "photo_trade", actor_id: ids.manager },
      { kind: "photo_trade", actor_id: ids.site },
    ]);
  });

  it("a viewer can't change a photo's trade", async () => {
    const { id } = await addPhoto(manager, ponsonbyItem());
    const { data } = await viewer.from("qa_photos").update({ project_trade_id: ids.ponsonbyVolt }).eq("id", id).select("id");
    expect(data ?? []).toEqual([]);
  });

  it("the stamp and other evidence can't be edited", async () => {
    const { id } = await addPhoto(manager, ponsonbyItem());
    const { error } = await manager.from("qa_photos").update({ stamp_text: "edited" }).eq("id", id);
    expect(error?.message).toMatch(/can't be changed/);
    const { error: moved } = await manager.from("qa_photos").update({ taken_at: "2020-01-01T00:00:00Z" }).eq("id", id);
    expect(moved?.message).toMatch(/can't be changed/);
  });
});

describe("who can see photos", () => {
  it("someone from another company can't load the photo or its files", async () => {
    const { id, paths } = await addPhoto(manager, ponsonbyItem());
    expect((await other.from("qa_photos").select("id").eq("id", id)).data).toEqual([]);
    const { data, error } = await other.storage.from(BUCKET).download(paths![0]);
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });

  it("someone on another project in the same company can't either", async () => {
    const { paths } = await addPhoto(manager, ponsonbyItem());
    const { error } = await sub.storage.from(BUCKET).download(paths![0]);
    expect(error).not.toBeNull();
  });

  it("people on the project can", async () => {
    const { paths } = await addPhoto(manager, ponsonbyItem());
    const { data, error } = await site.storage.from(BUCKET).download(paths![0]);
    expect(error).toBeNull();
    expect(data?.size).toBe(JPEG.length);
    const viewed = await viewer.storage.from(BUCKET).download(paths![2]);
    expect(viewed.error).toBeNull();
  });
});

describe("removing photos", () => {
  it("only managers can remove, a reason is needed, and it's logged", async () => {
    const { id } = await addPhoto(manager, ponsonbyItem());
    const { error: bySite } = await site.from("qa_photos").update({ removed_at: new Date().toISOString(), removed_reason: "Blurry" }).eq("id", id);
    expect(bySite?.message).toMatch(/Only admins and construction managers can remove photos/);

    const { error: noReason } = await manager.from("qa_photos").update({ removed_at: new Date().toISOString() }).eq("id", id);
    expect(noReason).not.toBeNull();

    const { error } = await manager.from("qa_photos").update({ removed_at: new Date().toISOString(), removed_reason: "Wrong item" }).eq("id", id);
    expect(error).toBeNull();
    const { data: events } = await manager.from("qa_events").select("kind, new_value, actor_id").eq("photo_id", id).eq("kind", "photo_removed");
    expect(events).toEqual([{ kind: "photo_removed", new_value: "Wrong item", actor_id: ids.manager }]);

    // It's out of the counts, but the record and files are still there.
    const { count } = await manager.from("qa_photos").select("id", { count: "exact", head: true }).eq("id", id).is("removed_at", null);
    expect(count).toBe(0);
    const { data: kept } = await manager.from("qa_photos").select("removed_by, removed_reason").eq("id", id).single();
    expect(kept).toEqual({ removed_by: ids.manager, removed_reason: "Wrong item" });
  });

  it("photos can't be deleted", async () => {
    const { id } = await addPhoto(manager, ponsonbyItem());
    const { data } = await manager.from("qa_photos").delete().eq("id", id).select("id");
    expect(data ?? []).toEqual([]);
  });
});
