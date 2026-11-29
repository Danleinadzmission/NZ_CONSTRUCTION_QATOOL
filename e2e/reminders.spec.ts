import { createClient } from "@supabase/supabase-js";
import { type APIRequestContext, type Page, expect, test } from "@playwright/test";

// Reminders and notifications, end to end: set a reminder, run the scheduled job,
// get the email in Mailpit, and follow its link and the in-app notification.

const PONSONBY = "b0000000-0000-0000-0000-000000000001";
const SHEET = "90000000-0000-0000-0000-000000000001"; // Ground floor slab
const ITEM = "92000000-0000-0000-0000-000000000011"; // "Under-slab DPM laps taped"
const TITLE = "Under-slab DPM laps taped";
const STARTER_BARS = "92000000-0000-0000-0000-000000000007"; // Sina's, due later today in the seed
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54424";

// 11:59pm today, NZ time, as a timestamp.
function endOfNzDay(): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland", dateStyle: "short" }).format(new Date());
  for (const offset of ["+13:00", "+12:00"]) {
    const end = Date.parse(`${parts}T23:59:00${offset}`);
    const check = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland", dateStyle: "short" }).format(new Date(end));
    if (check === parts) return end;
  }
  return Date.now();
}

const service = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

// Puts the item back how the seed had it (the secret key skips RLS; test set-up only).
async function resetItem() {
  const db = service();
  await db.from("qa_reminders").delete().eq("item_id", ITEM);
  await db.from("notifications").delete().eq("item_id", ITEM);
  await db.from("qa_comments").delete().eq("item_id", ITEM);
  await db.from("qa_items").update({ status: "not_started", assigned_user_id: null, assigned_trade_id: null, reminder_due_at: null }).eq("id", ITEM);
  await db.from("qa_items").update({ first_failed_at: null, last_failed_at: null, status_changed_at: null }).eq("id", ITEM);
  await db.from("qa_events").delete().eq("item_id", ITEM);
}

async function logIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/projects/);
}

async function openItem(page: Page) {
  await page.goto(`/projects/${PONSONBY}/sheets/${SHEET}?item=${ITEM}`);
  const item = page.locator(`#item-${ITEM}`);
  await expect(item.getByRole("heading", { name: "Comments and history" })).toBeVisible();
  return item;
}

type MailpitMessage = { ID: string; Subject: string; Created: string; To: { Address: string }[] };

// Waits for an email to arrive in Mailpit after `since`, and returns its text.
async function waitForEmail(request: APIRequestContext, to: string, subject: string, since: Date): Promise<string> {
  let found: MailpitMessage | undefined;
  await expect
    .poll(
      async () => {
        const res = await request.get(`${MAILPIT}/api/v1/search`, {
          params: { query: `to:${to} subject:"${subject}"`, limit: "20" },
        });
        const body = (await res.json()) as { messages: MailpitMessage[] };
        found = body.messages.find((m) => m.Subject === subject && new Date(m.Created) >= since);
        return Boolean(found);
      },
      { timeout: 20_000, message: `waiting for "${subject}" to ${to}` },
    )
    .toBe(true);
  const message = await request.get(`${MAILPIT}/api/v1/message/${found!.ID}`);
  return ((await message.json()) as { Text: string }).Text;
}

// The bell that's on screen (the sidebar one on laptop, the top bar one on phone).
const bell = (page: Page) => page.getByRole("link", { name: /^Notifications/ }).filter({ visible: true });

test.beforeEach(resetItem);
test.afterAll(resetItem);

test("set a reminder, run the job, get the email and the notification, and both open the item", async ({ page, request }) => {
  const since = new Date(Date.now() - 2000);

  // 1. The manager fails the item and sets a reminder for tomorrow 7am, to themselves.
  await logIn(page, "manager@kauri.test");
  let item = await openItem(page);
  await item.getByRole("group", { name: /Status for/ }).getByRole("button", { name: "Fail", exact: true }).click();
  await expect(item.getByText("Marked as Fail.")).toBeVisible();
  await item.getByRole("button", { name: "Tomorrow 7am" }).click();
  await item.getByRole("radio", { name: "Me", exact: true }).check();
  await expect(item.getByRole("radio", { name: /Text message/ })).toBeDisabled();
  await expect(item.getByText(/^Sends .+, 7:00am to you\.$/)).toBeVisible();
  await item.getByRole("button", { name: "Set reminder" }).click();
  await expect(item.getByText(/⏰ .+, 7:00am · to you · by email/)).toBeVisible();
  await expect(item.getByText(/set a reminder for .+ \(to the person who set it, by email\)/)).toBeVisible();

  // 2. Time passes: move the reminder into the past, then run the job as pg_cron would.
  const past = new Date(Date.now() - 60_000).toISOString();
  await service().from("qa_reminders").update({ due_at: past }).eq("item_id", ITEM).eq("status", "scheduled");
  await service().from("qa_items").update({ reminder_due_at: past }).eq("id", ITEM);
  const run = await request.post("/api/cron/run", { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(run.ok()).toBe(true);
  expect((await run.json()).reminders).toBeGreaterThanOrEqual(1);
  // Without the secret, nothing runs.
  expect((await request.post("/api/cron/run")).status()).toBe(401);

  // 3. The email arrives in Mailpit, and its link opens the sheet with the item open.
  const text = await waitForEmail(request, "manager@kauri.test", `Reminder: recheck ${TITLE}`, since);
  expect(text).toContain("Kauri Construction Ltd");
  expect(text).toContain("Project: Ponsonby Office Fit-out");
  const link = /Open the item: (\S+)/.exec(text)?.[1];
  expect(link).toContain(`/projects/${PONSONBY}/sheets/${SHEET}?item=${ITEM}`);
  await page.goto(link!);
  item = page.locator(`#item-${ITEM}`);
  await expect(item.getByText(/Reminder sent to Mike Manager by email, \d+ \w{3} \d+:\d\d[ap]m/)).toBeVisible();
  await expect(item.getByText(/Overdue since/)).toBeVisible();

  // 4. The bell shows it; the Notifications page lists it unread and opens the item.
  await expect(bell(page)).toHaveAccessibleName(/Notifications, \d+ unread/);
  await bell(page).click();
  await expect(page).toHaveURL(/\/notifications$/);
  const notice = page.getByRole("link", { name: new RegExp(`Unread: Reminder: recheck ${TITLE}`) });
  await expect(notice).toBeVisible();
  await notice.click();
  await expect(page).toHaveURL(new RegExp(`\\?item=${ITEM}`));
  await expect(page.locator(`#item-${ITEM}`).getByRole("heading", { name: "Comments and history" })).toBeVisible();

  // Opening it marked it read.
  await page.goto("/notifications");
  await expect(page.getByRole("link", { name: new RegExp(`Reminder: recheck ${TITLE}`) })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(`Unread: Reminder: recheck ${TITLE}`) })).toHaveCount(0);

  // 5. It's overdue in the project overview.
  await page.goto(`/projects/${PONSONBY}`);
  await expect(page.getByRole("link", { name: /^Overdue \d+ Reminder passed/ })).toBeVisible();
});

test("assigning an item notifies the person in the app and by email, and My tasks shows Overdue", async ({ page, browser, request }) => {
  const since = new Date(Date.now() - 2000);
  await logIn(page, "manager@kauri.test");
  const item = await openItem(page);
  await item.getByLabel("Assigned to").selectOption({ label: "Sina Site" });
  await expect(item.getByText(/assigned it to Sina Site/)).toBeVisible();

  // Sina also has the seed's notifications; make those unread again for "Mark all read".
  await service().from("notifications").update({ read_at: null }).eq("user_id", "a0000000-0000-0000-0000-000000000005");

  const context = await browser.newContext(test.info().project.use);
  const sina = await context.newPage();
  await logIn(sina, "site@kauri.test");
  await expect(bell(sina)).toHaveAccessibleName(/Notifications, \d+ unread/);
  await bell(sina).click();
  await sina.getByRole("link", { name: new RegExp(`Mike Manager assigned you: ${TITLE}`) }).click();
  await expect(sina).toHaveURL(new RegExp(`\\?item=${ITEM}`));

  // The email went straight after the change, without waiting for the job.
  const text = await waitForEmail(request, "site@kauri.test", `You've been assigned: ${TITLE}`, since);
  expect(text).toContain(`?item=${ITEM}`);

  // The seed gives Sina an overdue item (Electrical conduits) and one due later today
  // (Starter bars). Move the second to later today in case the seed was a while ago.
  const later = Math.min(Date.now() + 2 * 3600_000, endOfNzDay());
  const dueToday = later > Date.now() + 60_000;
  if (dueToday) {
    await service().from("qa_items").update({ reminder_due_at: new Date(later).toISOString() }).eq("id", STARTER_BARS);
  }
  await sina.goto("/tasks");
  await expect(sina.getByRole("heading", { name: /Overdue/ })).toBeVisible();
  if (dueToday) {
    const today = sina.getByRole("region", { name: /Due today/ });
    await expect(today.getByRole("link", { name: /Starter bars at column positions/ })).toBeVisible();
  }
  const overdue = sina.getByRole("region", { name: /Overdue/ });
  await expect(overdue.getByRole("link", { name: /Electrical conduits secured/ })).toBeVisible();

  // Mark all read clears the bell.
  await sina.goto("/notifications");
  await sina.getByRole("button", { name: "Mark all read" }).click();
  await expect(sina.getByText("You're all caught up.")).toBeVisible();
  await expect(bell(sina)).toHaveAccessibleName("Notifications");
  await context.close();
});
