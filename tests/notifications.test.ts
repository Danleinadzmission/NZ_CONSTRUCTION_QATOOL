// Automatic notifications: who's told about assignments, trade fails and comments,
// never about their own actions or items they can't see, and preferences.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkDatabase, ids, serviceClient, signInAs } from "./helpers";

let admin: SupabaseClient;
let manager: SupabaseClient;
let site: SupabaseClient;
let sub: SupabaseClient;
let other: SupabaseClient;
const service = serviceClient();
const sheets: string[] = [];
let ponsonbyItems: string[] = [];
let hamiltonItems: string[] = [];

async function makeSheet(client: SupabaseClient, projectId: string, name: string): Promise<string[]> {
  const { data, error } = await client.rpc("create_sheet", {
    target_project_id: projectId,
    source_template_id: ids.slabTemplate,
    sheet_name: name,
    sheet_level_zone: "",
    sheet_trade_id: null,
    sheet_assigned_to: null,
  });
  if (error) throw new Error(error.message);
  sheets.push(data);
  const { data: rows } = await client.from("qa_items").select("id").eq("sheet_id", data).order("position");
  return rows!.map((r) => r.id);
}

// Notifications a person can see about one item.
const notesFor = async (client: SupabaseClient, itemId: string) =>
  (await client.from("notifications").select("kind, title, body, actor_id").eq("item_id", itemId).order("created_at")).data ?? [];

// Emails queued for a person about one item.
const emailsFor = async (email: string, itemId: string) =>
  (await service.from("email_deliveries").select("kind").eq("to_email", email).eq("payload->>item_id", itemId)).data ?? [];

beforeAll(async () => {
  await checkDatabase();
  [admin, manager, site, sub, other] = await Promise.all([
    signInAs("admin@kauri.test"),
    signInAs("manager@kauri.test"),
    signInAs("site@kauri.test"),
    signInAs("sub@kauri.test"),
    signInAs("other@other.test"),
  ]);
  ponsonbyItems = await makeSheet(manager, ids.ponsonby, "Notification test sheet");
  hamiltonItems = await makeSheet(admin, ids.hamilton, "Notification test sheet (Hamilton)");
});

afterAll(async () => {
  await service.from("qa_sheets").delete().in("id", sheets);
  await service.from("notification_preferences").delete().eq("user_id", ids.site);
});

describe("visibility check for other people", () => {
  it("user_can_see_item agrees with what each seed user can actually see", async () => {
    const { data: all } = await service.from("qa_items").select("id").is("removed_at", null);
    const seedItems = (all ?? []).map((i) => i.id as string).filter((id) => /^9\d000000-0000-0000-0000-/.test(id));
    expect(seedItems.length).toBeGreaterThan(10);
    const people: [string, SupabaseClient][] = [
      [ids.admin, admin],
      [ids.manager, manager],
      [ids.site, site],
      [ids.sub, sub],
      [ids.other, other],
    ];
    for (const [userId, client] of people) {
      const { data: visible } = await client.from("qa_items").select("id").in("id", seedItems);
      const canSee = new Set((visible ?? []).map((v) => v.id));
      const checks = await Promise.all(
        seedItems.map((itemId) => service.rpc("user_can_see_item", { target_item_id: itemId, target_user_id: userId })),
      );
      seedItems.forEach((itemId, i) => {
        expect({ userId, itemId, sees: checks[i].data }).toEqual({ userId, itemId, sees: canSee.has(itemId) });
      });
    }
  });
});

describe("assigned to you", () => {
  it("notifies the person in the app and by email", async () => {
    await manager.from("qa_items").update({ assigned_user_id: ids.site }).eq("id", ponsonbyItems[0]);
    const notes = await notesFor(site, ponsonbyItems[0]);
    expect(notes).toEqual([
      {
        kind: "assigned",
        title: expect.stringMatching(/^Mike Manager assigned you: .+/),
        body: "Notification test sheet · Ponsonby Office Fit-out",
        actor_id: ids.manager,
      },
    ]);
    expect(await emailsFor("site@kauri.test", ponsonbyItems[0])).toEqual([{ kind: "assigned" }]);
  });

  it("doesn't notify you about your own action", async () => {
    await site.from("qa_items").update({ assigned_user_id: ids.site }).eq("id", ponsonbyItems[1]);
    expect(await notesFor(site, ponsonbyItems[1])).toEqual([]);
    expect(await emailsFor("site@kauri.test", ponsonbyItems[1])).toEqual([]);
  });

  it("assigning a trade notifies its people with app access", async () => {
    await admin.from("qa_items").update({ assigned_trade_id: ids.hamiltonKiwi }).eq("id", hamiltonItems[0]);
    const notes = await notesFor(sub, hamiltonItems[0]);
    expect(notes).toHaveLength(1);
    expect(notes[0].kind).toBe("assigned");
    expect(notes[0].title).toMatch(/ assigned your trade: .+/);
  });
});

describe("failed for your trade", () => {
  it("notifies the trade's app users when an item assigned to their trade fails", async () => {
    await admin.from("qa_items").update({ assigned_trade_id: ids.hamiltonKiwi }).eq("id", hamiltonItems[1]);
    await admin.from("qa_items").update({ status: "fail" }).eq("id", hamiltonItems[1]);
    const notes = await notesFor(sub, hamiltonItems[1]);
    expect(notes.map((n) => n.kind)).toEqual(["assigned", "trade_fail"]);
    expect(notes[1].title).toMatch(/^Failed: .+/);
    expect(await emailsFor("sub@kauri.test", hamiltonItems[1])).toEqual(
      expect.arrayContaining([{ kind: "assigned" }, { kind: "trade_fail" }]),
    );
  });

  it("also counts the item's own trade", async () => {
    await admin.from("qa_items").update({ trade_id: ids.hamiltonKiwi }).eq("id", hamiltonItems[2]);
    await admin.from("qa_items").update({ status: "fail" }).eq("id", hamiltonItems[2]);
    expect((await notesFor(sub, hamiltonItems[2])).map((n) => n.kind)).toEqual(["trade_fail"]);
  });

  it("doesn't tell a trade about another trade's fails, or email-only trades", async () => {
    await admin.from("qa_items").update({ assigned_trade_id: ids.hamiltonRoofing, status: "fail" }).eq("id", hamiltonItems[3]);
    expect(await notesFor(sub, hamiltonItems[3])).toEqual([]);
    expect(await emailsFor("mere@summitroofing.test", hamiltonItems[3])).toEqual([]);
  });
});

describe("comments", () => {
  it("tells the assignee in the app only (no email)", async () => {
    await manager.from("qa_items").update({ assigned_user_id: ids.site }).eq("id", ponsonbyItems[2]);
    await manager.from("qa_comments").insert({ item_id: ponsonbyItems[2], body: "Chairs missing at C3.", author_id: ids.manager });
    const notes = await notesFor(site, ponsonbyItems[2]);
    expect(notes.map((n) => n.kind)).toEqual(["assigned", "comment"]);
    expect(notes[1].title).toMatch(/^Mike Manager commented on .+/);
    expect(notes[1].body).toBe("Chairs missing at C3.");
    expect(await emailsFor("site@kauri.test", ponsonbyItems[2])).toEqual([{ kind: "assigned" }]);
  });

  it("not when you comment on your own item", async () => {
    await site.from("qa_comments").insert({ item_id: ponsonbyItems[1], body: "On it.", author_id: ids.site });
    expect(await notesFor(site, ponsonbyItems[1])).toEqual([]);
  });

  it("tells the assigned trade's people", async () => {
    await admin.from("qa_comments").insert({ item_id: hamiltonItems[0], body: "Check the fall.", author_id: ids.admin });
    expect((await notesFor(sub, hamiltonItems[0])).map((n) => n.kind)).toEqual(["assigned", "comment"]);
  });

  it("nobody is told about a removed item", async () => {
    await manager.from("qa_items").update({ assigned_user_id: ids.site }).eq("id", ponsonbyItems[3]);
    await manager.from("qa_items").update({ removed_at: new Date().toISOString() }).eq("id", ponsonbyItems[3]);
    await manager.from("qa_comments").insert({ item_id: ponsonbyItems[3], body: "Late comment.", author_id: ids.manager });
    const { data } = await service.from("notifications").select("kind").eq("item_id", ponsonbyItems[3]);
    expect(data!.map((n) => n.kind)).toEqual(["assigned"]);
  });
});

describe("preferences", () => {
  it("turning email off still notifies in the app; turning both off sends nothing", async () => {
    await site.from("notification_preferences").upsert({ user_id: ids.site, kind: "assigned", email: false, in_app: true });
    await manager.from("qa_items").update({ assigned_user_id: ids.site }).eq("id", ponsonbyItems[4]);
    expect((await notesFor(site, ponsonbyItems[4])).map((n) => n.kind)).toEqual(["assigned"]);
    expect(await emailsFor("site@kauri.test", ponsonbyItems[4])).toEqual([]);

    await site.from("notification_preferences").upsert({ user_id: ids.site, kind: "assigned", email: false, in_app: false });
    await manager.from("qa_items").update({ assigned_user_id: ids.site }).eq("id", ponsonbyItems[5]);
    expect(await notesFor(site, ponsonbyItems[5])).toEqual([]);
    expect(await emailsFor("site@kauri.test", ponsonbyItems[5])).toEqual([]);
    await site.from("notification_preferences").delete().eq("user_id", ids.site).eq("kind", "assigned");
  });

  it("people can only change their own preferences", async () => {
    const { error } = await site.from("notification_preferences").upsert({ user_id: ids.manager, kind: "assigned", email: false, in_app: false });
    expect(error?.code).toBe("42501");
    expect((await site.from("notification_preferences").select("user_id").eq("user_id", ids.manager)).data).toEqual([]);
  });
});

describe("notification permissions", () => {
  it("people only see their own notifications", async () => {
    const { data: siteNotes } = await site.from("notifications").select("user_id");
    expect(siteNotes!.length).toBeGreaterThan(0);
    expect(new Set(siteNotes!.map((n) => n.user_id))).toEqual(new Set([ids.site]));
    expect((await other.from("notifications").select("id").eq("user_id", ids.site)).data).toEqual([]);
    expect((await manager.from("notifications").select("id").eq("user_id", ids.site)).data).toEqual([]);
  });

  it("people can mark their own read, but can't change anything else or make new ones", async () => {
    const { data: mine } = await site.from("notifications").select("id").limit(1).single();
    const { error: read } = await site.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", mine!.id);
    expect(read).toBeNull();
    const { error: retitle } = await site.from("notifications").update({ title: "Changed" }).eq("id", mine!.id);
    expect(retitle?.code).toBe("42501");
    const { data: others } = await manager.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", ids.site).select("id");
    expect(others).toEqual([]);
    const { error: insert } = await site.from("notifications").insert({ user_id: ids.site, kind: "assigned", title: "Fake" });
    expect(insert?.code).toBe("42501");
  });

  it("a notification about an item you can no longer see is hidden", async () => {
    await admin.from("qa_items").update({ assigned_trade_id: ids.hamiltonKiwi }).eq("id", hamiltonItems[4]);
    expect(await notesFor(sub, hamiltonItems[4])).toHaveLength(1);
    await admin.from("qa_items").update({ assigned_trade_id: null }).eq("id", hamiltonItems[4]);
    expect(await notesFor(sub, hamiltonItems[4])).toEqual([]);
  });

  it("the app can't call the internal notification helpers", async () => {
    const { error } = await manager.rpc("notify_user", {
      target_user_id: ids.site,
      target_kind: "assigned",
      target_item_id: ponsonbyItems[0],
      actor: ids.manager,
      notice_title: "Spam",
      notice_body: null,
      dedupe: null,
      extra: null,
    });
    expect(error).not.toBeNull();
    expect((await manager.rpc("user_can_see_item", { target_item_id: ponsonbyItems[0], target_user_id: ids.site })).error).not.toBeNull();
    expect((await manager.rpc("item_email_payload", { target_item_id: hamiltonItems[0] })).error).not.toBeNull();
  });
});
