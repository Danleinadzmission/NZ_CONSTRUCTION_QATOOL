import { createClient } from "@supabase/supabase-js";
import { type APIRequestContext, type Locator, type Page, expect, test } from "@playwright/test";
import path from "node:path";

// Defects, end to end: log one photo first (with markup and a trade), send the
// trade its list, open the email in Mailpit and the secure link logged out, mark
// it fixed as the subcontractor with a photo, and close it as the manager.

const HAMILTON = "b0000000-0000-0000-0000-000000000002";
const DEFECTS = `/projects/${HAMILTON}/defects`;
const PHOTO = path.join(__dirname, "fixtures", "site-photo.jpg");
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54424";
const TAG = "E2E defect";

const service = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

// Takes out what these tests made (the secret key skips RLS; test set-up only).
async function cleanUp() {
  const db = service();
  const { data: mine } = await db.from("defects").select("id").like("description", `${TAG}%`);
  const ids = (mine ?? []).map((d) => d.id);
  // Sends made by the tests: every send except the seed's earlier one.
  const { data: sends } = await db.from("defect_list_sends").select("id").gt("sent_at", new Date(Date.now() - 36 * 3600_000).toISOString());
  const sendIds = (sends ?? []).map((s) => s.id);
  if (sendIds.length) {
    await db.from("defect_events").delete().in("send_id", sendIds);
    for (const id of sendIds) await db.from("email_deliveries").delete().like("dedupe_key", `defects:${id}:%`);
    await db.from("defect_list_sends").delete().in("id", sendIds);
  }
  if (ids.length) {
    const { data: photos } = await db.from("defect_photos").select("stamped_path, original_path, thumb_path, marked_path").in("defect_id", ids);
    const files = (photos ?? []).flatMap((p) => [p.stamped_path, p.original_path, p.thumb_path, p.marked_path]).filter(Boolean);
    if (files.length) await db.storage.from("defect-photos").remove(files as string[]);
    await db.from("defects").delete().in("id", ids);
  }
}

async function logIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/projects/);
}

// Draws a line across the middle of the markup canvas.
async function drag(page: Page, canvas: Locator) {
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.7);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.6, { steps: 4 });
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.45, { steps: 4 });
  await page.mouse.up();
}

type MailpitMessage = { ID: string; Subject: string; Created: string };

// The newest email to `to` since `since` whose text contains `needle`.
async function waitForDefectEmail(request: APIRequestContext, to: string, needle: string, since: Date) {
  let found: { Text: string; Inline: unknown[]; Subject: string } | undefined;
  await expect
    .poll(
      async () => {
        const res = await request.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:${to} subject:"Defects for"`, limit: "20" } });
        const { messages } = (await res.json()) as { messages: MailpitMessage[] };
        for (const m of messages.filter((m) => new Date(m.Created) >= since)) {
          const full = (await (await request.get(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as typeof found;
          if (full?.Text.includes(needle)) {
            found = full;
            return true;
          }
        }
        return false;
      },
      { timeout: 20_000, message: `waiting for the defect list email to ${to}` },
    )
    .toBe(true);
  return found!;
}

test.beforeEach(cleanUp);
test.afterAll(cleanUp);

test("log a defect, send the trade its list, open the secure link, fix it as the trade and close it", async ({ page, browser, request }) => {
  const since = new Date(Date.now() - 2000);
  const description = `${TAG} leaking tap ${test.info().project.name}`;

  // 1. The admin logs a defect: camera first, a red arrow, the trade, then the form.
  await logIn(page, "admin@kauri.test");
  await page.goto(DEFECTS);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "+ Log defect" }).filter({ visible: true }).click();
  await (await chooser).setFiles(PHOTO);
  const dialog = page.getByRole("dialog", { name: "Log defect" });
  await dialog.getByRole("group", { name: "Which trade is it for?" }).getByRole("button", { name: /Kiwi Plumbing/ }).click();

  await dialog.getByRole("button", { name: "Mark up" }).click();
  const markup = page.getByRole("dialog", { name: "Mark up photo" });
  await expect(markup.getByRole("button", { name: "Arrow" })).toHaveAttribute("aria-pressed", "true");
  await drag(page, markup.getByTestId("markup-canvas"));
  await markup.getByRole("button", { name: "Circle" }).click();
  await drag(page, markup.getByTestId("markup-canvas"));
  await markup.getByRole("button", { name: "Save markup" }).click();
  await expect(dialog.getByAltText("Marked-up photo")).toBeVisible();

  await dialog.getByLabel("Description").fill(description);
  await dialog.getByLabel("Level").fill("L3");
  await dialog.getByLabel("Zone or room").fill("Apartment 305");
  await dialog.getByRole("radio", { name: "High" }).click();
  await dialog.getByRole("button", { name: "In 1 week" }).click();

  // Save & log another: the camera opens again, and the level and zone stay.
  const again = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "Save & log another" }).click();
  await again; // (not taking another photo this time)
  await expect(dialog.getByRole("status")).toContainText(/Defect #\d+ logged/);
  await dialog.getByRole("button", { name: "No photo" }).click();
  await dialog.getByRole("group", { name: "Which trade is it for?" }).getByRole("button", { name: /Summit Roofing/ }).click();
  await expect(dialog.getByLabel("Level")).toHaveValue("L3");
  await expect(dialog.getByLabel("Zone or room")).toHaveValue("Apartment 305");
  await expect(dialog.getByLabel("Description")).toHaveValue("");
  await dialog.getByRole("button", { name: "Done" }).click();

  // The photo uploads in the background, with the marked-up copy beside the stamped one.
  const db = service();
  const { data: saved } = await db.from("defects").select("id, number, priority, level, zone, due_date").eq("description", description).single();
  expect(saved).toMatchObject({ priority: "high", level: "L3", zone: "Apartment 305" });
  expect(saved!.due_date).not.toBeNull();
  await expect
    .poll(async () => (await db.from("defect_photos").select("marked_path, markup, status").eq("defect_id", saved!.id)).data?.[0])
    .toMatchObject({ status: "ready", marked_path: expect.stringContaining("marked.jpg") });

  // 2. By trade: send Kiwi Plumbing its list.
  await page.goto(`${DEFECTS}?view=trade`);
  const kiwi = page.getByRole("listitem", { name: /Kiwi Plumbing/ });
  await expect(kiwi.getByTestId("trade-counts")).toContainText("3 open");
  await kiwi.getByRole("button", { name: "Send to this trade" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Sent to Kiwi Plumbing Ltd" })).toBeVisible();
  await expect(kiwi).toContainText(/Sent .* by Aroha Admin, 4 defects/);

  // 3. The extra recipient (no login) gets only Kiwi's defects, with a thumbnail and the secure link.
  const email = await waitForDefectEmail(request, "office@kiwiplumbing.test", description, since);
  expect(email.Subject).toBe("Defects for Kiwi Plumbing Ltd – Hamilton Warehouse (3 open)");
  expect(email.Text).toContain(`#${saved!.number} ${description}`);
  expect(email.Text).toContain("Leak at basin waste");
  expect(email.Text).not.toContain("Water stain"); // Summit Roofing's
  expect(email.Text).not.toContain("GIB joint"); // Southern Linings'
  expect(email.Inline.length).toBeGreaterThanOrEqual(1);
  const link = /View your list: (\S+)/.exec(email.Text)?.[1];
  expect(link).toMatch(/\/shared\/defects\/[\w-]{40,}$/);

  // Sam (who has app access) gets the normal link instead.
  const samEmail = await waitForDefectEmail(request, "sub@kauri.test", description, since);
  expect(samEmail.Text).toContain(`Open in Site QA: `);
  expect(samEmail.Text).not.toContain("/shared/");

  // 4. The secure link works logged out and shows only that list.
  const visitor = await browser.newContext(test.info().project.use);
  const outside = await visitor.newPage();
  await outside.goto(link!);
  await expect(outside.getByRole("heading", { name: "Defects for Kiwi Plumbing Ltd" })).toBeVisible();
  await expect(outside.getByText(description)).toBeVisible();
  await expect(outside.getByText("Water stain")).toHaveCount(0);
  const thumb = outside.getByAltText(`Photo of defect ${saved!.number}`).first();
  await expect(thumb).toBeVisible();
  expect(await thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await outside.goto(link!.replace(/.{4}$/, "xxxx"));
  await expect(outside.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await visitor.close();

  // 5. Sam marks it fixed with a photo.
  const samContext = await browser.newContext(test.info().project.use);
  const sam = await samContext.newPage();
  await logIn(sam, "sub@kauri.test");
  await sam.goto(`${DEFECTS}?defect=${saved!.id}`);
  const samRow = sam.locator(`#defect-${saved!.id}`);
  await expect(sam.getByText("Water stain")).toHaveCount(0); // only Kiwi's defects
  await samRow.getByRole("group", { name: "Change status" }).getByRole("button", { name: "Mark fixed" }).click();
  await samRow.getByTestId("photo-gallery-input").setInputFiles(PHOTO);
  await expect(samRow.getByAltText("Photo of the fix")).toBeVisible();
  await samRow.getByLabel("Note (optional)").fill("New washer fitted");
  await samRow.getByRole("button", { name: "Mark fixed" }).click();
  await expect(samRow.getByRole("status").filter({ hasText: "Marked fixed." })).toBeVisible({ timeout: 20_000 });
  await expect(samRow.getByText(/Sam Subbie marked it fixed: New washer fitted/)).toBeVisible();
  await samContext.close();

  // 6. The admin sees it as Fixed (awaiting check) and closes it.
  await page.goto(`${DEFECTS}?defect=${saved!.id}`);
  const row = page.locator(`#defect-${saved!.id}`);
  await expect(row.getByText("Fixed (awaiting check)").first()).toBeVisible();
  await expect(row.getByTestId("defect-photo-thumb")).toHaveCount(2); // marked-up photo and the fix photo
  await row.getByRole("group", { name: "Change status" }).getByRole("button", { name: "Close" }).click();
  await expect(row.getByRole("status").filter({ hasText: "Closed." })).toBeVisible();
  await expect(row.getByText(/Aroha Admin closed it/)).toBeVisible();

  // 7. The tiles and By trade counts follow.
  await page.goto(`${DEFECTS}?view=trade`);
  await expect(page.getByRole("listitem", { name: /Kiwi Plumbing/ }).getByTestId("trade-counts")).toContainText("1 closed");
  const { count: closed } = await db.from("defects").select("id", { count: "exact", head: true }).eq("project_id", HAMILTON).eq("status", "closed").is("removed_at", null);
  await expect(page.getByTestId("tile-closed")).toHaveText(String(closed));
});

test("a subcontractor sees only their trade's defects, and can't log, send, close or reopen", async ({ page }) => {
  await logIn(page, "sub@kauri.test");
  await page.goto(DEFECTS);
  await expect(page.getByRole("heading", { name: "Defects" })).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Log defect" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "By trade" })).toHaveCount(0);
  await expect(page.getByText("Leak at basin waste")).toBeVisible();
  await expect(page.getByText("Water stain")).toHaveCount(0);
  // Sam's fixed defect (#2) has no buttons for Sam: only staff close or reopen.
  await page.getByRole("button", { name: /Hot water pipe not lagged/ }).click();
  await expect(page.getByRole("group", { name: "Change status" })).toHaveCount(0);
});
