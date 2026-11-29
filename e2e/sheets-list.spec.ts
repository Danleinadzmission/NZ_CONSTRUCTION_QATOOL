import { createClient } from "@supabase/supabase-js";
import { type Page, expect, test } from "@playwright/test";

// The QA sheets list: filters that apply straight away (person, search, My
// sheets), required fields on a new sheet, deleting an empty sheet and
// archiving and restoring one with progress.

const PONSONBY = "b0000000-0000-0000-0000-000000000001";
const LIST = `/projects/${PONSONBY}/sheets`;
const SINA = "a0000000-0000-0000-0000-000000000005";
const MIKE = "a0000000-0000-0000-0000-000000000002";
const SPARKLINE = "e0000000-0000-0000-0000-000000000001";
const IRONCLAD = "e0000000-0000-0000-0000-000000000003";
const TEMPLATE = "f0000000-0000-0000-0000-000000000001";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const service = () => createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

async function asManager() {
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: "manager@kauri.test", password: "password123" });
  return client;
}

// Makes a sheet from the slab template as Mike Manager.
async function makeSheet(name: string, tradeId: string, assignedTo: string | null) {
  const { data, error } = await (await asManager()).rpc("create_sheet", {
    target_project_id: PONSONBY,
    source_template_id: TEMPLATE,
    sheet_name: name,
    sheet_level_zone: "Level 7",
    sheet_trade_id: tradeId,
    sheet_assigned_to: assignedTo,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

async function cleanUp() {
  const db = service();
  const { data } = await db.from("qa_sheets").select("id").like("name", "E2E%");
  const ids = (data ?? []).map((s) => s.id);
  if (ids.length) await db.from("qa_sheets").delete().in("id", ids);
  await db.from("qa_sheet_deletions").delete().like("name", "E2E%");
  await db.from("profiles").update({ qa_sheets_mine_only: false }).eq("id", MIKE);
}

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("manager@kauri.test");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/projects/);
}

const card = (page: Page, name: string) => page.getByRole("listitem", { name });

test.beforeEach(cleanUp);
test.afterAll(cleanUp);

test("filter by person and search, straight away, with the filters in the URL", async ({ page }) => {
  await makeSheet("E2E Level 7 electrical", SPARKLINE, SINA);
  await makeSheet("E2E Level 7 reo", IRONCLAD, null);
  await logIn(page);
  await page.goto(LIST);
  await expect(page.getByRole("button", { name: "Filter" })).toHaveCount(0);
  await expect(card(page, "E2E Level 7 reo")).toContainText("Created by Mike M. · Not assigned · 0 in progress");

  await page.getByLabel("Assigned to").selectOption({ label: "Sina Site" });
  await expect(page).toHaveURL(new RegExp(`person=${SINA}`));
  await expect(card(page, "E2E Level 7 electrical")).toBeVisible();
  await expect(card(page, "E2E Level 7 reo")).toHaveCount(0);

  // Free text: a subcontractor company, then a sheet name.
  await page.getByLabel("Assigned to").selectOption({ label: "Any person" });
  await page.getByLabel("Search sheets").fill("sparkline");
  await expect(page).toHaveURL(/q=sparkline/);
  await expect(card(page, "E2E Level 7 electrical")).toBeVisible();
  await expect(card(page, "E2E Level 7 reo")).toHaveCount(0);
  await page.getByLabel("Search sheets").fill("level 7 reo");
  await expect(card(page, "E2E Level 7 reo")).toBeVisible();
  await expect(card(page, "E2E Level 7 electrical")).toHaveCount(0);

  // The URL is the view: reloading (or sharing it) shows the same.
  await page.reload();
  await expect(page.getByLabel("Search sheets")).toHaveValue("level 7 reo");
  await expect(card(page, "E2E Level 7 reo")).toBeVisible();
  await expect(card(page, "E2E Level 7 electrical")).toHaveCount(0);

  // My sheets is remembered: off it goes with the plain list link, it stays on.
  await page.goto(LIST);
  await page.getByRole("switch", { name: "My sheets" }).check();
  await expect(page).toHaveURL(/mine=1/);
  await expect.poll(async () => (await service().from("profiles").select("qa_sheets_mine_only").eq("id", MIKE).single()).data?.qa_sheets_mine_only).toBe(true);
  await page.goto(LIST);
  await expect(page.getByRole("switch", { name: "My sheets" })).toBeChecked();
  await expect(card(page, "E2E Level 7 reo")).toBeVisible(); // created by Mike
});

test("a new sheet needs a level and trade; an empty sheet can be deleted from its card", async ({ page }) => {
  await logIn(page);
  await page.goto(`${LIST}/new`);
  await page.getByLabel("Sheet name").fill("E2E Delete me");
  await page.getByRole("button", { name: "Create sheet" }).click();
  await expect(page.getByText("Add a level or zone, e.g. Level 3.")).toBeVisible();
  await expect(page.getByText("Pick the trade this sheet is for.")).toBeVisible();
  await expect(page.getByLabel("Sheet name")).toHaveValue("E2E Delete me"); // what was typed is kept
  await expect(page.getByLabel("Level or zone")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Level or zone").fill("Level 8");
  await page.getByLabel("Trade").selectOption({ label: "Reo / Steelfix – Ironclad Reo (Basement and ground floor slab)" });
  await page.getByRole("button", { name: "Create sheet" }).click();
  await page.waitForURL(/\/sheets\/[0-9a-f-]{36}$/);

  await page.goto(LIST);
  const target = card(page, "E2E Delete me");
  await target.getByRole("button", { name: "More for E2E Delete me" }).click();
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toMatch(/^Delete 'E2E Delete me'\? This sheet has \d+ items\. This can't be undone\.$/);
    await dialog.accept();
  });
  await target.getByRole("menuitem", { name: "Delete sheet" }).click();
  await expect(target).toHaveCount(0);
  const { data: log } = await service().from("qa_sheet_deletions").select("deleted_by").eq("name", "E2E Delete me").single();
  expect(log?.deleted_by).toBe(MIKE);
});

test("a sheet with progress can only be archived; it's found under Archived and restored", async ({ page }) => {
  const id = await makeSheet("E2E Archive me", IRONCLAD, null);
  const manager = await asManager();
  const { data: item } = await manager.from("qa_items").select("id").eq("sheet_id", id).limit(1).single();
  await manager.from("qa_items").update({ status: "pass" }).eq("id", item!.id);

  await logIn(page);
  await page.goto(LIST);
  const target = card(page, "E2E Archive me");
  await target.getByRole("button", { name: "More for E2E Archive me" }).click();
  await expect(target.getByRole("menuitem", { name: "Delete sheet" })).toHaveCount(0);
  page.once("dialog", (dialog) => dialog.accept());
  await target.getByRole("menuitem", { name: "Archive sheet" }).click();
  await expect(target).toHaveCount(0);

  await page.getByLabel("Status").selectOption({ label: "Archived" });
  await expect(page).toHaveURL(/status=archived/);
  await expect(target).toContainText(/Archived \d+ \w+ \d{4} by Mike Manager/);
  await target.getByRole("link").click();
  await expect(page.getByRole("status").filter({ hasText: "Archived" })).toContainText("read-only");
  await expect(page.getByText("Read only")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit sheet" })).toHaveCount(0);

  // History is kept, and restoring brings it back to Active.
  const { data: events } = await service().from("qa_events").select("kind").eq("sheet_id", id);
  expect(events!.map((e) => e.kind)).toEqual(expect.arrayContaining(["created", "status", "archived"]));
  await page.getByRole("button", { name: "More for E2E Archive me" }).click();
  await page.getByRole("menuitem", { name: "Restore sheet" }).click();
  await expect(page.getByRole("button", { name: "Edit sheet" })).toBeVisible();
  await page.goto(LIST);
  await expect(card(page, "E2E Archive me")).toBeVisible();
});
