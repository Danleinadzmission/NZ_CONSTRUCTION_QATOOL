import { createClient } from "@supabase/supabase-js";
import { type Page, expect, test } from "@playwright/test";
import path from "node:path";

// "Under-slab DPM laps taped" on Ground floor slab (seed). Starts with no photos and no trade.
const PONSONBY = "b0000000-0000-0000-0000-000000000001";
const SHEET = "90000000-0000-0000-0000-000000000001";
const ITEM = "92000000-0000-0000-0000-000000000011";
const FIXTURE = path.join(__dirname, "fixtures", "site-photo.jpg");
const AUCKLAND = { latitude: -36.8485, longitude: 174.7633 };

function service() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
}

// Removes photos the test added and clears the item's trade (test set-up only).
async function resetItem() {
  const db = service();
  const { data: photos } = await db.from("qa_photos").select("id, stamped_path, original_path, thumb_path").eq("item_id", ITEM);
  await db.storage.from("qa-photos").remove((photos ?? []).flatMap((p) => [p.stamped_path, p.original_path, p.thumb_path]));
  await db.from("qa_photos").delete().eq("item_id", ITEM);
  await db.from("qa_items").update({ trade_id: null }).eq("id", ITEM);
  await db.from("qa_events").delete().eq("item_id", ITEM);
}

async function logIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/projects/);
}

test.beforeEach(resetItem);
test.afterAll(resetItem);
test.use({ geolocation: AUCKLAND, permissions: ["geolocation"] });

test("take a photo on an item, tag a trade, and see it stamped", async ({ page }) => {
  await logIn(page, "manager@kauri.test");
  await page.goto(`/projects/${PONSONBY}/sheets/${SHEET}?item=${ITEM}`);
  const item = page.locator(`#item-${ITEM}`);
  const photos = item.getByRole("region", { name: "Photos" });
  await expect(photos).toBeVisible();

  // "Take photo" (the camera input) with a test image.
  await photos.getByTestId("photo-camera-input").setInputFiles(FIXTURE);

  // Tag a trade straight away, and set the item's trade too.
  const tagBar = item.getByRole("group", { name: "Tag a trade" });
  await expect(tagBar).toBeVisible();
  await expect(tagBar.getByLabel("Also set this item's trade")).toBeChecked();
  await tagBar.getByRole("button", { name: /^Reo \/ Steelfix/ }).click();

  // The saved, stamped thumbnail loads with its trade label.
  const thumb = item.getByTestId("photo-thumb");
  await expect(thumb).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(item.getByTestId("photo-trade-label")).toHaveText("Reo / Steelfix");
  await expect(item.getByTestId("item-photo-count")).toHaveText("📷 1");
  await expect(item.getByLabel("Trade")).toHaveValue(/.+/);

  // Full screen shows the stamp: NZ time, GPS, project and who took it.
  await thumb.click();
  const viewer = page.getByRole("dialog", { name: "Photo" });
  await expect(viewer.getByTestId("photo-stamp")).toContainText("-36.84850, 174.76330");
  await expect(viewer.getByTestId("photo-stamp")).toContainText(/NZ[DS]T/);
  await expect(viewer.getByText("Ponsonby Office Fit-out · Mike Manager")).toBeVisible();
  await viewer.getByRole("button", { name: "Close" }).click();

  // The same details are saved on the photo record.
  const { data } = await service()
    .from("qa_photos")
    .select("stamp_text, location_status, latitude, project_trade_id, uploaded_by")
    .eq("item_id", ITEM)
    .single();
  expect(data?.location_status).toBe("ok");
  expect(data?.latitude).toBeCloseTo(AUCKLAND.latitude, 4);
  expect(data?.stamp_text).toContain("-36.84850, 174.76330");
  expect(data?.stamp_text.split("\n")[1]).toBe("Ponsonby Office Fit-out · Mike Manager");
  expect(data?.project_trade_id).toBe("e0000000-0000-0000-0000-000000000003");
});

test("a failed upload retries and the photo isn't lost", async ({ page }) => {
  await logIn(page, "manager@kauri.test");
  // The first two uploads fail as if the signal dropped; the third gets through.
  let calls = 0;
  await page.route("**/api/photos", (route) => (++calls <= 2 ? route.abort("internetdisconnected") : route.continue()));

  await page.goto(`/projects/${PONSONBY}/sheets/${SHEET}?item=${ITEM}`);
  const item = page.locator(`#item-${ITEM}`);
  await item.getByRole("region", { name: "Photos" }).getByTestId("photo-camera-input").setInputFiles(FIXTURE);
  await item.getByRole("group", { name: "Tag a trade" }).getByRole("button", { name: "Skip" }).click();

  await expect(item.getByText("Retrying…")).toBeVisible();
  await expect(item.getByTestId("photo-thumb")).toBeVisible({ timeout: 30_000 });
  expect(calls).toBe(3);
});
