import { createClient } from "@supabase/supabase-js";
import { type Page, expect, test } from "@playwright/test";

// Open items: by default only what needs action, grouped under each sheet, with
// the same instant filters as the QA sheets list, and each item opens on its sheet.

const PONSONBY = "b0000000-0000-0000-0000-000000000001";
const OPEN = `/projects/${PONSONBY}/items`;
const SINA = "a0000000-0000-0000-0000-000000000005";
const MESH_LAPS = "92000000-0000-0000-0000-000000000006";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const service = () => createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

async function cleanUp() {
  await service().from("qa_sheets").delete().like("name", "E2E%");
}

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("manager@kauri.test");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/projects/);
}

// A sheet whose items are all checked (Pass), so nothing on it is open.
async function finishedSheet() {
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: "manager@kauri.test", password: "password123" });
  const { data: id, error } = await client.rpc("create_sheet", {
    target_project_id: PONSONBY,
    source_template_id: "f0000000-0000-0000-0000-000000000001",
    sheet_name: "E2E Finished sheet",
    sheet_level_zone: "Level 5",
    sheet_trade_id: "e0000000-0000-0000-0000-000000000003",
    sheet_assigned_to: null,
  });
  if (error) throw new Error(error.message);
  await client.from("qa_items").update({ status: "pass" }).eq("sheet_id", id);
}

const group = (page: Page, name: string) => page.locator("section").filter({ has: page.getByRole("heading", { name: new RegExp(name) }) });

test.beforeEach(cleanUp);
test.afterAll(cleanUp);

test("by default only items that need action, grouped by sheet; sheets with nothing open are left out", async ({ page }) => {
  await finishedSheet();
  await logIn(page);
  await page.goto(`/projects/${PONSONBY}`);
  await page.getByRole("link", { name: "Open items", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${OPEN}$`));
  await expect(page.getByRole("heading", { name: "Open items" })).toBeVisible();

  const slab = group(page, "Ground floor slab");
  await expect(slab.getByRole("button", { name: /Ground floor slab/ })).toContainText("5 open");
  await expect(slab.getByRole("button", { name: /Ground floor slab/ })).toContainText("1 fail");
  for (const title of ["Mesh laps", "Starter bars at column positions", "Electrical conduits secured", "Engineer's reinforcement inspection"]) {
    await expect(slab.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  }
  // Pass, N/A and plain Not started aren't shown; nor is the finished sheet.
  await expect(slab.getByRole("link", { name: /Concrete cover to mesh/ })).toHaveCount(0);
  await expect(slab.getByRole("link", { name: /Rebates and set-downs/ })).toHaveCount(0);
  await expect(slab.getByRole("link", { name: /Bar chairs/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /E2E Finished sheet/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Apply filters" })).toHaveCount(0);

  // Headers fold away and back.
  await slab.getByRole("button", { name: /Ground floor slab/ }).click();
  await expect(slab.getByRole("link", { name: /Mesh laps/ })).toHaveCount(0);
  await slab.getByRole("button", { name: /Ground floor slab/ }).click();
  await expect(slab.getByRole("link", { name: /Mesh laps/ })).toBeVisible();

  // Pass items appear when the status filter asks for them.
  await page.getByLabel("Status").selectOption({ label: "Pass" });
  await expect(page).toHaveURL(/status=pass/);
  await expect(group(page, "Ground floor slab").getByRole("link", { name: /Concrete cover to mesh/ })).toBeVisible();
  await expect(group(page, "E2E Finished sheet")).toBeVisible();
});

test("filters combine, apply straight away and stay in the URL", async ({ page }) => {
  await logIn(page);
  await page.goto(OPEN);
  await page.getByLabel("Assigned to").selectOption({ label: "Sina Site" });
  await expect(page).toHaveURL(new RegExp(`person=${SINA}`));
  const slab = group(page, "Ground floor slab");
  await expect(slab.getByRole("button", { name: /Ground floor slab/ })).toContainText("2 open");
  await expect(slab.getByRole("link", { name: /Mesh laps/ })).toHaveCount(0);

  await page.getByLabel("Status").selectOption({ label: "In progress" });
  await page.getByLabel("Search items").fill("conduits");
  await expect(page).toHaveURL(/q=conduits/);
  await expect(slab.getByRole("link")).toHaveCount(1);
  await expect(slab.getByRole("link", { name: /Electrical conduits secured/ })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Search items")).toHaveValue("conduits");
  await expect(page.getByLabel("Status")).toHaveValue("in_progress");
  await expect(group(page, "Ground floor slab").getByRole("link")).toHaveCount(1);

  // Nothing left: the filtered empty message.
  await page.getByLabel("Search items").fill("no such thing");
  await expect(page.getByText("No items match these filters.")).toBeVisible();
});

test("tapping an item opens its sheet with the item open", async ({ page }) => {
  await logIn(page);
  await page.goto(OPEN);
  await group(page, "Ground floor slab").getByRole("link", { name: /Mesh laps/ }).click();
  await expect(page).toHaveURL(new RegExp(`/sheets/90000000-0000-0000-0000-000000000001\\?item=${MESH_LAPS}`));
  await expect(page.locator(`#item-${MESH_LAPS}`).getByRole("heading", { name: "Comments and history" })).toBeVisible();
});
