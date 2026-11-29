// Item reminders: setting them, who can, sending once only, skipping passed items,
// email-only trades, and the daily summary.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { nzDate, nzToUtc } from "@/lib/time/nz";
import { addTestMember, checkDatabase, deleteTestUsers, ids, serviceClient, signInAs } from "./helpers";

let manager: SupabaseClient;
let site: SupabaseClient;
let sub: SupabaseClient;
let other: SupabaseClient;
const service = serviceClient();
const createdUsers: string[] = [];
let sheetId = "";
let items: string[] = [];

const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

async function setReminder(client: SupabaseClient, itemId: string, dueAt: string, sendTo = "both", channel = "email") {
  return client.rpc("set_item_reminder", {
    target_item_id: itemId,
    reminder_due_at: dueAt,
    reminder_send_to: sendTo,
    reminder_channel: channel,
  });
}

// Sets a reminder, then moves it into the past so the job picks it up now.
async function dueReminder(itemId: string, sendTo = "both"): Promise<string> {
  const { data, error } = await setReminder(manager, itemId, inHours(1), sendTo);
  if (error) throw new Error(error.message);
  // In real use the time just passes; here both copies of it are moved back.
  const past = new Date(Date.now() - 60_000).toISOString();
  await service.from("qa_reminders").update({ due_at: past }).eq("id", data);
  await service.from("qa_items").update({ reminder_due_at: past }).eq("id", itemId);
  return data as string;
}

const runJob = async () => {
  const { data, error } = await service.rpc("process_due_reminders");
  if (error) throw new Error(error.message);
  return data as number;
};

const deliveriesFor = async (reminderId: string) =>
  (await service.from("email_deliveries").select("to_email, kind, payload").like("dedupe_key", `reminder:${reminderId}:%`)).data ?? [];

beforeAll(async () => {
  await checkDatabase();
  [manager, site, sub, other] = await Promise.all([
    signInAs("manager@kauri.test"),
    signInAs("site@kauri.test"),
    signInAs("sub@kauri.test"),
    signInAs("other@other.test"),
  ]);
  const { data, error } = await manager.rpc("create_sheet", {
    target_project_id: ids.ponsonby,
    source_template_id: ids.slabTemplate,
    sheet_name: "Reminder test sheet",
    sheet_level_zone: "",
    sheet_trade_id: null,
    sheet_assigned_to: null,
  });
  if (error) throw new Error(error.message);
  sheetId = data;
  const { data: rows } = await manager.from("qa_items").select("id").eq("sheet_id", sheetId).order("position");
  items = rows!.map((r) => r.id);
});

afterAll(async () => {
  await service.from("qa_sheets").delete().eq("id", sheetId);
  await service.from("notification_preferences").delete().in("user_id", [ids.site, ids.manager]);
  await deleteTestUsers(createdUsers);
});

describe("setting reminders", () => {
  it("a manager sets a reminder: it's saved, shown on the item and logged", async () => {
    const due = inHours(30);
    const { data: id, error } = await setReminder(manager, items[0], due);
    expect(error).toBeNull();
    const { data: item } = await site.from("qa_items").select("reminder_due_at").eq("id", items[0]).single();
    expect(new Date(item!.reminder_due_at).toISOString()).toBe(new Date(due).toISOString());
    const { data: reminder } = await site.from("qa_reminders").select("status, send_to, channel, created_by").eq("id", id).single();
    expect(reminder).toEqual({ status: "scheduled", send_to: "both", channel: "email", created_by: ids.manager });
    const { data: events } = await site.from("qa_events").select("kind, actor_id, old_value, new_value").eq("item_id", items[0]).eq("kind", "reminder");
    expect(events).toEqual([
      { kind: "reminder", actor_id: ids.manager, old_value: null, new_value: `${new Date(due).toISOString().slice(0, 19)}Z|both|email` },
    ]);
  });

  it("setting another replaces it, with one history entry showing the change", async () => {
    const later = inHours(50);
    expect((await setReminder(site, items[0], later, "me")).error).toBeNull();
    const { data: waiting } = await site.from("qa_reminders").select("send_to, created_by").eq("item_id", items[0]).eq("status", "scheduled");
    expect(waiting).toEqual([{ send_to: "me", created_by: ids.site }]);
    const { data: events } = await site
      .from("qa_events")
      .select("old_value, new_value")
      .eq("item_id", items[0])
      .eq("kind", "reminder")
      .order("created_at");
    expect(events).toHaveLength(2);
    expect(events![1].old_value).toContain("|both|email");
    expect(events![1].new_value).toContain("|me|email");
  });

  it("cancelling clears it from the item and logs it", async () => {
    expect((await manager.rpc("cancel_item_reminder", { target_item_id: items[0] })).error).toBeNull();
    const { data: item } = await site.from("qa_items").select("reminder_due_at").eq("id", items[0]).single();
    expect(item!.reminder_due_at).toBeNull();
    const { data: events } = await site.from("qa_events").select("old_value, new_value").eq("item_id", items[0]).eq("kind", "reminder").order("created_at");
    expect(events!.at(-1)).toMatchObject({ new_value: null });
  });

  it("refuses a time in the past and text messages (coming soon)", async () => {
    expect((await setReminder(manager, items[1], inHours(-1))).error?.message).toBe("Choose a time in the future.");
    expect((await setReminder(manager, items[1], inHours(5), "me", "text")).error?.message).toMatch(/coming soon/);
  });

  it("subcontractors, viewers and other companies can't set reminders", async () => {
    const viewer = await addTestMember(ids.ponsonby, "viewer", "reminder-viewer");
    createdUsers.push(viewer.id);
    const viewerClient = await signInAs(viewer.email);
    expect((await setReminder(viewerClient, items[1], inHours(5))).error?.message).toBe(
      "Only managers and site staff can set reminders.",
    );
    expect((await setReminder(sub, ids.drainBedding, inHours(5))).error?.message).toBe(
      "Only managers and site staff can set reminders.",
    );
    expect((await setReminder(other, items[1], inHours(5))).error?.message).toBe("Item not found.");
  });

  it("people can't set the reminder time on an item directly", async () => {
    const { error } = await manager.from("qa_items").update({ reminder_due_at: inHours(2) }).eq("id", items[1]);
    expect(error?.code).toBe("42501");
  });

  it("reminders are only visible with their item", async () => {
    await setReminder(manager, items[1], inHours(10));
    expect((await other.from("qa_reminders").select("id").eq("item_id", items[1])).data).toEqual([]);
    expect((await sub.from("qa_reminders").select("id").eq("item_id", items[1])).data).toEqual([]);
    expect((await site.from("qa_reminders").select("id").eq("item_id", items[1])).data).toHaveLength(1);
    await manager.rpc("cancel_item_reminder", { target_item_id: items[1] });
  });
});

describe("sending reminders", () => {
  it("sends to me and the assignee once, by email and in the app, and logs who it went to", async () => {
    await manager.from("qa_items").update({ status: "fail", assigned_user_id: ids.site }).eq("id", items[2]);
    const reminderId = await dueReminder(items[2], "both");

    // Two runs at the same moment, then a third: only one ever takes it.
    const counts = await Promise.all([runJob(), runJob()]);
    expect(counts.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1);
    await runJob();

    const { data: reminder } = await service.from("qa_reminders").select("status, note").eq("id", reminderId).single();
    expect(reminder).toEqual({ status: "sent", note: "Mike Manager and Sina Site" });

    const deliveries = await deliveriesFor(reminderId);
    expect(deliveries.map((d) => d.to_email).sort()).toEqual(["manager@kauri.test", "site@kauri.test"]);
    expect(deliveries[0].payload).toMatchObject({ item_id: items[2], project_name: "Ponsonby Office Fit-out", company_name: "Kauri Construction Ltd" });

    const { data: siteNotes } = await site.from("notifications").select("kind, title").eq("item_id", items[2]).eq("kind", "reminder");
    expect(siteNotes).toEqual([{ kind: "reminder", title: expect.stringMatching(/^Reminder: recheck /) }]);

    const { data: events } = await site.from("qa_events").select("kind, old_value, new_value").eq("item_id", items[2]).eq("kind", "reminder_sent");
    expect(events).toEqual([{ kind: "reminder_sent", old_value: "email", new_value: "Mike Manager and Sina Site" }]);

    // The item is still failed after the reminder went, so it's overdue.
    const { data: item } = await site.from("qa_items").select("status, reminder_due_at").eq("id", items[2]).single();
    expect(item!.status).toBe("fail");
    expect(new Date(item!.reminder_due_at).getTime()).toBeLessThan(Date.now());
  });

  it("a run that's already sent a reminder can't queue it again", async () => {
    const reminderId = await dueReminder(items[3], "me");
    await runJob();
    // Pretend it was never marked sent (e.g. an overlapping run read it first).
    await service.from("qa_reminders").update({ status: "scheduled" }).eq("id", reminderId);
    await runJob();
    expect(await deliveriesFor(reminderId)).toHaveLength(1);
    const { data: notes } = await manager.from("notifications").select("id").eq("item_id", items[3]).eq("kind", "reminder");
    expect(notes).toHaveLength(1);
  });

  it("isn't sent if the item has passed (or is N/A) by then, and says so in the history", async () => {
    await manager.from("qa_items").update({ status: "fail" }).eq("id", items[4]);
    const passed = await dueReminder(items[4]);
    await manager.from("qa_items").update({ status: "pass" }).eq("id", items[4]);
    await manager.from("qa_items").update({ status: "na" }).eq("id", items[5]);
    const na = await dueReminder(items[5]);
    await runJob();

    const { data } = await service.from("qa_reminders").select("id, status, note").in("id", [passed, na]);
    expect(data).toEqual(
      expect.arrayContaining([
        { id: passed, status: "skipped", note: "Item already passed" },
        { id: na, status: "skipped", note: "Item already marked N/A" },
      ]),
    );
    expect(await deliveriesFor(passed)).toEqual([]);
    const { data: events } = await site.from("qa_events").select("new_value").eq("item_id", items[4]).eq("kind", "reminder_skipped");
    expect(events).toEqual([{ new_value: "Item already passed" }]);
  });

  it("goes to an email-only trade's contact and extra recipients", async () => {
    await manager.from("qa_items").update({ status: "fail", assigned_trade_id: ids.ponsonbyVolt }).eq("id", items[6]);
    const reminderId = await dueReminder(items[6], "assignee");
    await runJob();
    const deliveries = await deliveriesFor(reminderId);
    expect(deliveries.map((d) => d.to_email).sort()).toEqual(["admin@volt.test", "priya@volt.test"]);
    expect(deliveries[0].payload).toMatchObject({ to_trade: true });
    const { data: reminder } = await service.from("qa_reminders").select("status, note").eq("id", reminderId).single();
    expect(reminder).toEqual({ status: "sent", note: "Volt Electrical Services" });
  });

  it("isn't sent to someone who can no longer see the item", async () => {
    const staff = await addTestMember(ids.ponsonby, "site_manager", "reminder-leaver");
    createdUsers.push(staff.id);
    const staffClient = await signInAs(staff.email);
    await manager.from("qa_items").update({ status: "in_progress" }).eq("id", items[7]);
    const { data: reminderId, error } = await setReminder(staffClient, items[7], inHours(1), "me");
    expect(error).toBeNull();
    await service.from("qa_reminders").update({ due_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", reminderId);
    await service.from("project_members").delete().eq("project_id", ids.ponsonby).eq("user_id", staff.id);
    await runJob();
    const { data: reminder } = await service.from("qa_reminders").select("status, note").eq("id", reminderId).single();
    expect(reminder).toEqual({ status: "skipped", note: "No one to send it to" });
    expect(await deliveriesFor(reminderId)).toEqual([]);
  });

  it("respects the reminder preferences", async () => {
    await site.from("notification_preferences").upsert({ user_id: ids.site, kind: "reminder", email: false, in_app: true });
    await manager.from("qa_items").update({ status: "fail", assigned_user_id: ids.site }).eq("id", items[8]);
    const reminderId = await dueReminder(items[8], "assignee");
    await runJob();
    expect(await deliveriesFor(reminderId)).toEqual([]);
    const { data: notes } = await site.from("notifications").select("id").eq("item_id", items[8]).eq("kind", "reminder");
    expect(notes).toHaveLength(1);
    await site.from("notification_preferences").delete().eq("user_id", ids.site).eq("kind", "reminder");
  });

  it("the app can't run the job or read the email outbox", async () => {
    expect((await manager.rpc("process_due_reminders")).error?.code).toBe("42501");
    expect((await manager.rpc("claim_email_deliveries")).error?.code).toBe("42501");
    expect((await manager.from("email_deliveries").select("id")).error?.code).toBe("42501");
  });
});

describe("email outbox", () => {
  it("a taken email isn't taken again unless it's been stuck for 10 minutes, and gives up after 3 tries", async () => {
    const { data: row } = await service
      .from("email_deliveries")
      .insert({ kind: "assigned", to_email: "outbox-test@test.test", payload: {}, dedupe_key: `outbox-test:${Date.now()}` })
      .select("id")
      .single();
    const claim = async () => {
      const { data } = await service.rpc("claim_email_deliveries", { max_rows: 500 });
      return ((data ?? []) as { id: string; attempts: number }[]).find((d) => d.id === row!.id);
    };
    expect(await claim()).toMatchObject({ attempts: 1 });
    expect(await claim()).toBeUndefined(); // still being sent by the first run
    const stuck = new Date(Date.now() - 11 * 60_000).toISOString();
    await service.from("email_deliveries").update({ claimed_at: stuck }).eq("id", row!.id);
    expect(await claim()).toMatchObject({ attempts: 2 });
    await service.from("email_deliveries").update({ status: "failed" }).eq("id", row!.id);
    expect(await claim()).toMatchObject({ attempts: 3 });
    await service.from("email_deliveries").update({ status: "failed" }).eq("id", row!.id);
    expect(await claim()).toBeUndefined();
    await service.from("email_deliveries").update({ status: "sent" }).eq("id", row!.id);
  });
});

describe("daily summary", () => {
  const today = nzDate(new Date());
  const at = (time: string) => nzToUtc(today, time).at.toISOString();
  const queue = async (time: string) => {
    const { data, error } = await service.rpc("queue_daily_summaries", { run_at: at(time) });
    if (error) throw new Error(error.message);
    return data as number;
  };

  it("is off by default, so nobody gets one", async () => {
    await service.from("daily_summaries").delete().eq("summary_date", today);
    await queue("07:05");
    const { data } = await service.from("daily_summaries").select("user_id").eq("summary_date", today).in("user_id", [ids.site, ids.manager]);
    expect(data).toEqual([]);
  });

  it("goes once, from 7am, listing my overdue items, and skips people with nothing to report", async () => {
    await service.from("daily_summaries").delete().eq("summary_date", today);
    await service.from("email_deliveries").delete().like("dedupe_key", `summary:%:${today}`);
    await site.from("notification_preferences").upsert({ user_id: ids.site, kind: "daily_summary", email: true, in_app: false });
    await manager.from("notification_preferences").upsert({ user_id: ids.manager, kind: "daily_summary", email: true, in_app: false });

    expect(await queue("06:59")).toBe(0); // too early
    await queue("07:30");
    await queue("07:35"); // again: no second summary

    const { data: deliveries } = await service
      .from("email_deliveries")
      .select("to_email, payload")
      .like("dedupe_key", `summary:%:${today}`);
    expect(deliveries).toHaveLength(1);
    expect(deliveries![0].to_email).toBe("site@kauri.test");
    const titles = (deliveries![0].payload as { items: { item_title: string; overdue: boolean }[] }).items.map((i) => i.item_title);
    expect(titles).toContain("Electrical conduits secured"); // overdue in the seed

    // Mike has nothing assigned, so his is recorded as skipped and not sent.
    const { data: mine } = await service.from("daily_summaries").select("status").eq("user_id", ids.manager).eq("summary_date", today);
    expect(mine).toEqual([{ status: "skipped" }]);
  });
});
