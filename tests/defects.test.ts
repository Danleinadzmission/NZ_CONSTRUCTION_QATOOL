// Defects: who sees and changes them, the status rules (fix, close, reopen),
// sending each trade only their own list, the secure link, and overdue reminders.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, nzDate, nzToUtc } from "@/lib/time/nz";
import { addTestMember, anonClient, checkDatabase, deleteTestUsers, ids, serviceClient, signInAs } from "./helpers";

const HAMILTON = ids.hamilton;
const KIWI = ids.hamiltonKiwi; // Sam's trade (app access)
const ROOFING = ids.hamiltonRoofing;
const PAINTERS = "e0000000-0000-0000-0000-000000000010";
const SEED_PLUMBING_DEFECT = "96000000-0000-0000-0000-000000000001";
const SEED_ROOF_DEFECT = "96000000-0000-0000-0000-000000000014";

let admin: SupabaseClient;
let sub: SupabaseClient;
let manager: SupabaseClient;
let viewer: SupabaseClient;
let otherSub: SupabaseClient;
const service = serviceClient();
const createdUsers: string[] = [];
const createdDefects: string[] = [];
const createdSends: string[] = [];
let quietTradeCompany = "";
let quietTrade = "";
let reminderTradeCompany = "";
let reminderTrade = "";

async function logDefect(client: SupabaseClient, fields: Record<string, unknown>) {
  const id = crypto.randomUUID();
  const { error } = await client.from("defects").insert({
    id,
    project_id: HAMILTON,
    description: "Test defect",
    project_trade_id: KIWI,
    level: "L3",
    zone: "Test zone",
    ...fields,
  });
  if (!error) createdDefects.push(id);
  return { id, error };
}

async function fixPhoto(client: SupabaseClient, defectId: string, userId: string, purpose = "fix") {
  const id = crypto.randomUUID();
  const base = `${ids.kauri}/${HAMILTON}/${defectId}/${id}`;
  const insert = await client.from("defect_photos").insert({
    id,
    defect_id: defectId,
    project_id: HAMILTON,
    company_id: ids.kauri,
    purpose,
    taken_at: new Date().toISOString(),
    taken_at_source: "upload",
    uploaded_by: userId,
    location_status: "unavailable",
    stamp_text: "Test stamp",
    stamped_path: `${base}/stamped.jpg`,
    original_path: `${base}/original.jpg`,
    thumb_path: `${base}/thumb.jpg`,
  });
  if (insert.error) return { id, error: insert.error };
  const ready = await client.from("defect_photos").update({ status: "ready" }).eq("id", id);
  return { id, error: ready.error };
}

const setStatus = (client: SupabaseClient, defectId: string, status: string, note: string | null = null, photo: string | null = null) =>
  client.rpc("set_defect_status", { target_defect_id: defectId, new_status: status, status_note: note, fix_photo_id: photo });

const send = async (client: SupabaseClient, trades: string[] | null, openOnly = false) => {
  const result = await client.rpc("send_defect_lists", {
    target_project_id: HAMILTON,
    target_trade_ids: trades,
    only_open: openOnly,
  });
  for (const r of (result.data ?? []) as { send_id?: string }[]) if (r.send_id) createdSends.push(r.send_id);
  return result;
};

type Payload = { link: string; token?: string; trade_company: string; defects: { id: string; number: number; status: string }[] };
const deliveriesFor = async (sendId: string) =>
  ((await service.from("email_deliveries").select("to_email, kind, payload").like("dedupe_key", `defects:${sendId}:%`)).data ??
    []) as { to_email: string; kind: string; payload: Payload }[];

beforeAll(async () => {
  await checkDatabase();
  [admin, sub, manager] = await Promise.all([
    signInAs("admin@kauri.test"),
    signInAs("sub@kauri.test"),
    signInAs("manager@kauri.test"),
  ]);
  const v = await addTestMember(HAMILTON, "viewer", "defect-viewer");
  const o = await addTestMember(HAMILTON, "subcontractor", "defect-roofer");
  createdUsers.push(v.id, o.id);
  await service.from("project_members").update({ project_trade_id: ROOFING }).eq("user_id", o.id);
  [viewer, otherSub] = await Promise.all([signInAs(v.email), signInAs(o.email)]);

  // A trade with no email address, and one just for the reminder tests.
  const quiet = await service
    .from("trade_companies")
    .insert({ company_id: ids.kauri, trade: "Glazier", company_name: "Test No Email Glass" })
    .select("id")
    .single();
  quietTradeCompany = quiet.data!.id;
  quietTrade = (
    await service.from("project_trades").insert({ project_id: HAMILTON, trade_company_id: quietTradeCompany }).select("id").single()
  ).data!.id;
  const reminderCo = await service
    .from("trade_companies")
    .insert({
      company_id: ids.kauri,
      trade: "Tiler",
      company_name: "Test Reminder Tiling",
      email: "tiles@reminder.test",
      extra_emails: ["office@reminder.test"],
    })
    .select("id")
    .single();
  reminderTradeCompany = reminderCo.data!.id;
  reminderTrade = (
    await service.from("project_trades").insert({ project_id: HAMILTON, trade_company_id: reminderTradeCompany }).select("id").single()
  ).data!.id;
});

afterAll(async () => {
  await service.from("email_deliveries").delete().like("dedupe_key", "defects:%");
  if (createdSends.length) await service.from("defect_list_sends").delete().in("id", createdSends);
  await service.from("defect_list_sends").delete().in("project_trade_id", [quietTrade, reminderTrade]);
  await service.from("defect_events").delete().eq("kind", "sent").in("defect_id", createdDefects);
  if (createdDefects.length) await service.from("defects").delete().in("id", createdDefects);
  await service.from("project_trades").delete().in("id", [quietTrade, reminderTrade]);
  await service.from("trade_companies").delete().in("id", [quietTradeCompany, reminderTradeCompany]);
  // Sends (and reminders) these tests made put "sent" events on seed defects too.
  const { data: reminders } = await service.from("defect_list_sends").select("id").eq("kind", "reminder");
  const reminderIds = (reminders ?? []).map((r) => r.id);
  await service.from("defect_events").delete().eq("kind", "sent").in("send_id", [...createdSends, ...reminderIds]);
  if (reminderIds.length) await service.from("defect_list_sends").delete().in("id", reminderIds);
  // Put the seed's overdue defects back to "reminded yesterday".
  await service
    .from("defects")
    .update({ overdue_reminded_on: addDays(nzDate(new Date()), -1) })
    .not("overdue_reminded_on", "is", null);
  await deleteTestUsers(createdUsers);
});

describe("who sees defects", () => {
  it("staff and viewers see every defect on the project", async () => {
    const all = await admin.from("defects").select("id").eq("project_id", HAMILTON);
    const seen = await viewer.from("defects").select("id").eq("project_id", HAMILTON);
    const seedIds = (all.data ?? []).map((d) => d.id).filter((id) => id.startsWith("96000000-"));
    expect(seedIds.length).toBeGreaterThanOrEqual(15);
    expect((seen.data ?? []).map((d) => d.id)).toEqual(expect.arrayContaining(seedIds));
  });

  it("a subcontractor sees only their own trade's defects, photos, comments and history", async () => {
    const { data } = await sub.from("defects").select("id, project_trade_id");
    expect(data!.length).toBeGreaterThan(0);
    expect(data!.every((d) => d.project_trade_id === KIWI)).toBe(true);
    const roof = await sub.from("defects").select("id").eq("id", SEED_ROOF_DEFECT);
    expect(roof.data).toEqual([]);
    const photos = await sub.from("defect_photos").select("defect_id");
    const mine = new Set(data!.map((d) => d.id));
    expect(photos.data!.every((p) => mine.has(p.defect_id))).toBe(true);
    const events = await sub.from("defect_events").select("defect_id").eq("defect_id", SEED_ROOF_DEFECT);
    expect(events.data).toEqual([]);
  });

  it("people on other projects, and logged-out visitors, see nothing", async () => {
    expect((await manager.from("defects").select("id").eq("project_id", HAMILTON)).data).toEqual([]);
    const anon = anonClient();
    for (const table of ["defects", "defect_photos", "defect_events", "defect_comments", "defect_list_sends", "defect_walks"]) {
      const { data } = await anon.from(table).select("*").limit(1);
      expect(data ?? []).toEqual([]);
    }
  });

  it("nobody can read a send's token hash", async () => {
    const { error } = await admin.from("defect_list_sends").select("token_hash").limit(1);
    expect(error).not.toBeNull();
  });
});

describe("logging and editing", () => {
  it("staff log defects; each gets the next number, starts Open and is logged", async () => {
    const a = await logDefect(admin, { description: "Number check one" });
    const b = await logDefect(admin, { description: "Number check two" });
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    const { data } = await admin.from("defects").select("id, number, status, created_by").in("id", [a.id, b.id]).order("number");
    expect(data![1].number).toBe(data![0].number + 1);
    expect(data![0].status).toBe("open");
    expect(data![0].created_by).toBe(ids.admin);
    const { data: events } = await admin.from("defect_events").select("kind").eq("defect_id", a.id);
    expect(events!.map((e) => e.kind)).toContain("created");
  });

  it("saving the same defect again doesn't make a copy", async () => {
    const a = await logDefect(admin, { description: "Retry check" });
    const again = await admin
      .from("defects")
      .insert({ id: a.id, project_id: HAMILTON, description: "Retry check", project_trade_id: KIWI });
    expect(again.error?.code).toBe("23505");
  });

  it("subcontractors and viewers can't log or edit defects", async () => {
    expect((await logDefect(sub, {})).error).not.toBeNull();
    expect((await logDefect(viewer, {})).error).not.toBeNull();
    const edit = await sub.from("defects").update({ description: "Changed" }).eq("id", SEED_PLUMBING_DEFECT).select("id");
    expect(edit.data ?? []).toEqual([]);
  });

  it("the status can't be set directly, only through set_defect_status", async () => {
    const a = await logDefect(admin, {});
    const { error } = await admin.from("defects").update({ status: "closed" }).eq("id", a.id);
    expect(error).not.toBeNull();
  });

  it("the trade must be on this project's trade list", async () => {
    const { error } = await logDefect(admin, { project_trade_id: ids.ponsonbySparkline });
    expect(error?.message).toMatch(/trade list/);
  });

  it("edits are logged with old and new values", async () => {
    const a = await logDefect(admin, { priority: "normal" });
    await admin.from("defects").update({ priority: "high", zone: "Apartment 309" }).eq("id", a.id);
    const { data } = await admin.from("defect_events").select("field, old_value, new_value").eq("defect_id", a.id).eq("kind", "edited");
    expect(data).toEqual(
      expect.arrayContaining([
        { field: "priority", old_value: "normal", new_value: "high" },
        { field: "zone", old_value: "Test zone", new_value: "Apartment 309" },
      ]),
    );
  });

  it("viewers can't comment; the trade and staff can", async () => {
    const a = await logDefect(admin, {});
    expect((await viewer.from("defect_comments").insert({ defect_id: a.id, body: "Viewer" })).error).not.toBeNull();
    expect((await sub.from("defect_comments").insert({ defect_id: a.id, body: "On it" })).error).toBeNull();
    expect((await admin.from("defect_comments").insert({ defect_id: a.id, body: "Thanks" })).error).toBeNull();
    const roof = await logDefect(admin, { project_trade_id: ROOFING });
    expect((await sub.from("defect_comments").insert({ defect_id: roof.id, body: "Not mine" })).error).not.toBeNull();
  });
});

describe("status rules", () => {
  it("the trade's subcontractor can mark it fixed only with their own fix photo", async () => {
    const a = await logDefect(admin, {});
    const noPhoto = await setStatus(sub, a.id, "fixed");
    expect(noPhoto.error?.message).toMatch(/photo of the fix/);

    // A photo logged by staff (not a fix photo) doesn't count.
    const staffPhoto = await fixPhoto(admin, a.id, ids.admin, "logged");
    expect(staffPhoto.error).toBeNull();
    expect((await setStatus(sub, a.id, "fixed", null, staffPhoto.id)).error?.message).toMatch(/photo of the fix/);

    const photo = await fixPhoto(sub, a.id, ids.sub);
    expect(photo.error).toBeNull();
    const fixed = await setStatus(sub, a.id, "fixed", "Done", photo.id);
    expect(fixed.error).toBeNull();
    const { data } = await admin.from("defects").select("status, fixed_at, status_changed_by").eq("id", a.id).single();
    expect(data).toMatchObject({ status: "fixed", status_changed_by: ids.sub });
    expect(data!.fixed_at).not.toBeNull();
    const { data: events } = await admin.from("defect_events").select("old_value, new_value, note, photo_id").eq("defect_id", a.id).eq("kind", "status");
    expect(events).toEqual([{ old_value: "open", new_value: "fixed", note: "Done", photo_id: photo.id }]);
  });

  it("subcontractors can't add staff photos, or fix photos on another trade's defect", async () => {
    const a = await logDefect(admin, {});
    expect((await fixPhoto(sub, a.id, ids.sub, "logged")).error).not.toBeNull();
    const roof = await logDefect(admin, { project_trade_id: ROOFING });
    expect((await fixPhoto(sub, roof.id, ids.sub)).error).not.toBeNull();
    expect((await fixPhoto(viewer, a.id, createdUsers[0])).error).not.toBeNull();
  });

  it("subcontractors can't close or reopen; another trade's subcontractor can't fix", async () => {
    const a = await logDefect(admin, {});
    expect((await setStatus(sub, a.id, "closed")).error?.message).toMatch(/Only site staff can close/);
    expect((await setStatus(otherSub, a.id, "fixed")).error).not.toBeNull();
    expect((await setStatus(viewer, a.id, "fixed")).error).not.toBeNull();
    await setStatus(admin, a.id, "fixed");
    expect((await setStatus(sub, a.id, "open", "Not done")).error?.message).toMatch(/Only site staff can reopen/);
  });

  it("staff mark fixed without a photo (email-only trades), close, and reopen with a note", async () => {
    const a = await logDefect(admin, { project_trade_id: PAINTERS });
    expect((await setStatus(admin, a.id, "fixed")).error).toBeNull();
    expect((await setStatus(admin, a.id, "closed")).error).toBeNull();
    expect((await setStatus(admin, a.id, "open")).error?.message).toMatch(/note/);
    expect((await setStatus(admin, a.id, "open", "Still marked")).error).toBeNull();
    expect((await setStatus(admin, a.id, "closed")).error).toBeNull(); // Open -> Closed is fine for staff
    expect((await setStatus(admin, a.id, "closed")).error?.message).toMatch(/already Closed/);
    expect((await setStatus(admin, a.id, "fixed")).error?.message).toMatch(/Reopen it/);
    const { data } = await admin.from("defects").select("status, reopened_count, closed_at").eq("id", a.id).single();
    expect(data).toMatchObject({ status: "closed", reopened_count: 1 });
    const { data: events } = await admin
      .from("defect_events")
      .select("old_value, new_value, note")
      .eq("defect_id", a.id)
      .eq("kind", "status")
      .order("created_at");
    expect(events!.map((e) => `${e.old_value}>${e.new_value}`)).toEqual(["open>fixed", "fixed>closed", "closed>open", "open>closed"]);
    expect(events![2].note).toBe("Still marked");
  });

  it("removing a defect needs a reason, is logged, and hides it from the trade", async () => {
    const a = await logDefect(admin, {});
    expect((await admin.from("defects").update({ removed_at: new Date().toISOString() }).eq("id", a.id)).error).not.toBeNull();
    const removed = await admin
      .from("defects")
      .update({ removed_at: new Date().toISOString(), removed_reason: "Logged twice" })
      .eq("id", a.id);
    expect(removed.error).toBeNull();
    expect((await sub.from("defects").select("id").eq("id", a.id)).data).toEqual([]);
    expect((await setStatus(admin, a.id, "closed")).error).not.toBeNull();
    const { data } = await admin.from("defect_events").select("note").eq("defect_id", a.id).eq("kind", "removed");
    expect(data).toEqual([{ note: "Logged twice" }]);
  });
});

describe("sending each trade their list", () => {
  it("one email per recipient, with only that trade's defects (everything not closed)", async () => {
    const extra = await logDefect(admin, { description: "Send test plumbing" });
    const { data, error } = await send(admin, [KIWI]);
    expect(error).toBeNull();
    const [result] = data as { status: string; count: number; send_id: string }[];
    expect(result.status).toBe("sent");

    const { data: expected } = await service
      .from("defects")
      .select("id")
      .eq("project_trade_id", KIWI)
      .is("removed_at", null)
      .in("status", ["open", "fixed"]);
    expect(result.count).toBe(expected!.length);

    const deliveries = await deliveriesFor(result.send_id);
    expect(deliveries.map((d) => d.to_email).sort()).toEqual(["office@kiwiplumbing.test", "sub@kauri.test"]);
    for (const d of deliveries) {
      expect(d.kind).toBe("defect_list");
      expect(d.payload.trade_company).toBe("Kiwi Plumbing Ltd");
      expect(d.payload.defects.map((x) => x.id).sort()).toEqual(expected!.map((x) => x.id).sort());
      expect(d.payload.defects.map((x) => x.id)).toContain(extra.id);
    }
    // Sam has app access, so gets the normal link; the office address gets the secure link.
    expect(deliveries.find((d) => d.to_email === "sub@kauri.test")!.payload).toMatchObject({ link: "app" });
    expect(deliveries.find((d) => d.to_email === "sub@kauri.test")!.payload.token).toBeUndefined();
    expect(deliveries.find((d) => d.to_email === "office@kiwiplumbing.test")!.payload).toMatchObject({ link: "shared" });

    // Logged: who, which trade, when, how many; and in each defect's history.
    const { data: log } = await admin.from("defect_list_sends").select("sent_by, project_trade_id, defect_count, open_only").eq("id", result.send_id).single();
    expect(log).toEqual({ sent_by: ids.admin, project_trade_id: KIWI, defect_count: expected!.length, open_only: false });
    const { data: events } = await admin.from("defect_events").select("defect_id").eq("send_id", result.send_id);
    expect(events!.length).toBe(expected!.length);
  });

  it("re-send open only leaves out the ones marked fixed", async () => {
    const { data } = await send(admin, [KIWI], true);
    const [result] = data as { send_id: string; count: number }[];
    const [delivery] = await deliveriesFor(result.send_id);
    expect(delivery.payload.defects.length).toBe(result.count);
    expect(delivery.payload.defects.every((d) => d.status === "open")).toBe(true);
    // The seed's defect #2 is fixed by Sam: not in an open-only send.
    expect(delivery.payload.defects.map((d) => d.id)).not.toContain("96000000-0000-0000-0000-000000000002");
  });

  it("sending to every trade includes email-only trades and skips one with no email", async () => {
    await logDefect(admin, { project_trade_id: quietTrade, description: "No email trade" });
    const { data, error } = await send(admin, null);
    expect(error).toBeNull();
    const results = data as { trade_id: string; status: string; reason: string | null }[];
    expect(results.find((r) => r.trade_id === quietTrade)).toMatchObject({ status: "skipped", reason: "no_email" });
    const roof = results.find((r) => r.trade_id === ROOFING)!;
    expect(roof.status).toBe("sent");
    // Ironclad Reo has nothing open on Hamilton, so it isn't in the list at all.
    expect(results.find((r) => r.trade_id === "e0000000-0000-0000-0000-000000000008")).toBeUndefined();
  });

  it("only site staff can send", async () => {
    expect((await send(sub, [KIWI])).error?.message).toMatch(/Only site staff/);
    expect((await send(viewer, [KIWI])).error).not.toBeNull();
  });
});

describe("the secure link", () => {
  let token = "";
  let sendId = "";

  beforeAll(async () => {
    const { data } = await send(admin, [ROOFING]);
    sendId = (data as { send_id: string }[])[0].send_id;
    const deliveries = await deliveriesFor(sendId);
    token = deliveries.find((d) => d.payload.token)!.payload.token!;
  });

  it("shows only that trade's list, logged out", async () => {
    const { data, error } = await anonClient().rpc("shared_defect_list", { link_token: token });
    expect(error).toBeNull();
    expect(data.trade_company).toBe("Summit Roofing");
    expect(data.project_name).toBe("Hamilton Warehouse");
    const { data: roofDefects } = await service.from("defects").select("id").eq("project_trade_id", ROOFING).neq("status", "closed").is("removed_at", null);
    expect(data.defects.map((d: { id: string }) => d.id).sort()).toEqual(roofDefects!.map((d) => d.id).sort());
    expect(JSON.stringify(data)).not.toMatch(/Kiwi|Sparkline|comment/i);
  });

  it("gives a photo's file only for defects in that list", async () => {
    const anon = anonClient();
    const roofPhoto = await anon.rpc("shared_defect_photo", {
      link_token: token,
      target_photo_id: "98000000-0000-0000-0000-000000000006",
      variant: "thumb",
    });
    expect(roofPhoto.data).toHaveLength(1);
    expect(roofPhoto.data[0].bucket).toBe("defect-photos");
    const plumbingPhoto = await anon.rpc("shared_defect_photo", {
      link_token: token,
      target_photo_id: "98000000-0000-0000-0000-000000000001",
      variant: "thumb",
    });
    expect(plumbingPhoto.data).toEqual([]);
    // Logged out, the files themselves can't be read directly.
    const file = await anon.storage.from("defect-photos").download(roofPhoto.data[0].path);
    expect(file.error).not.toBeNull();
  });

  it("a wrong token, or one past 30 days, shows nothing", async () => {
    const anon = anonClient();
    expect((await anon.rpc("shared_defect_list", { link_token: token.slice(0, -2) + "xx" })).data).toBeNull();
    expect((await anon.rpc("shared_defect_list", { link_token: "" })).data).toBeNull();
    const { data: row } = await service.from("defect_list_sends").select("sent_at, expires_at").eq("id", sendId).single();
    expect(new Date(row!.expires_at).getTime() - new Date(row!.sent_at).getTime()).toBe(30 * 24 * 3600_000);
    await service.from("defect_list_sends").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", sendId);
    expect((await anon.rpc("shared_defect_list", { link_token: token })).data).toBeNull();
    const photo = await anon.rpc("shared_defect_photo", {
      link_token: token,
      target_photo_id: "98000000-0000-0000-0000-000000000006",
      variant: "thumb",
    });
    expect(photo.data).toEqual([]);
  });
});

describe("overdue reminders", () => {
  const today = nzDate(new Date());
  const at = (day: string, time = "08:00") => nzToUtc(day, time).at.toISOString();
  const run = async (runAt: string) => {
    const { data, error } = await service.rpc("queue_defect_reminders", { run_at: runAt });
    if (error) throw new Error(error.message);
    return data as number;
  };
  const reminderSends = async () =>
    (await service.from("defect_list_sends").select("id, kind, defect_ids").eq("project_trade_id", reminderTrade).order("sent_at")).data ?? [];

  let overdue = "";
  let fixed = "";
  let notDue = "";

  beforeAll(async () => {
    overdue = (await logDefect(admin, { project_trade_id: reminderTrade, due_date: addDays(today, -1), description: "Overdue tiles" })).id;
    fixed = (await logDefect(admin, { project_trade_id: reminderTrade, due_date: addDays(today, -2), description: "Fixed tiles" })).id;
    notDue = (await logDefect(admin, { project_trade_id: reminderTrade, due_date: addDays(today, 3), description: "Later tiles" })).id;
    await setStatus(admin, fixed, "fixed");
  });

  it("doesn't send outside 7–10am NZ time", async () => {
    await run(at(today, "06:30"));
    await run(at(today, "10:15"));
    expect(await reminderSends()).toEqual([]);
  });

  it("emails the trade once, the morning after the due date, with only its open overdue defects", async () => {
    expect(await run(at(today))).toBeGreaterThanOrEqual(1);
    await run(at(today, "08:05")); // the job runs every 5 minutes
    const sends = await reminderSends();
    expect(sends).toHaveLength(1);
    expect(sends[0].kind).toBe("reminder");
    expect(sends[0].defect_ids).toEqual([overdue]);
    expect(sends[0].defect_ids).not.toContain(fixed);
    expect(sends[0].defect_ids).not.toContain(notDue);
    const deliveries = await deliveriesFor(sends[0].id);
    expect(deliveries.map((d) => d.to_email).sort()).toEqual(["office@reminder.test", "tiles@reminder.test"]);
    expect(deliveries[0].kind).toBe("defect_overdue");
  });

  it("not again until 7 days later, while it's still overdue", async () => {
    await run(at(addDays(today, 3)));
    expect(await reminderSends()).toHaveLength(1);
    await run(at(addDays(today, 7)));
    const sends = await reminderSends();
    expect(sends).toHaveLength(2);
    // By then the "later" one is overdue too, and both go in the one email.
    expect([...sends[1].defect_ids].sort()).toEqual([overdue, notDue].sort());
  });

  it("closed defects stop the reminders", async () => {
    await setStatus(admin, overdue, "closed");
    await setStatus(admin, notDue, "closed");
    await run(at(addDays(today, 14)));
    expect(await reminderSends()).toHaveLength(2);
  });
});
