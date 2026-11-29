import { createClient } from "@supabase/supabase-js";
import { type Page, expect, test } from "@playwright/test";

// Ground floor slab (seed) on Ponsonby, and an item that starts Not started.
const PONSONBY = "b0000000-0000-0000-0000-000000000001";
const ITEM = "92000000-0000-0000-0000-000000000008"; // "Bar chairs and spacers in place"
const COMMENT = "E2E: chairs missing on the east bay";

// Puts the item back how the seed had it (the secret key skips RLS; test set-up only).
async function resetItem() {
  const service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const { data: photos } = await service.from("qa_photos").select("stamped_path, original_path, thumb_path").eq("item_id", ITEM);
  await service.storage.from("qa-photos").remove((photos ?? []).flatMap((p) => [p.stamped_path, p.original_path, p.thumb_path]));
  await service.from("qa_photos").delete().eq("item_id", ITEM);
  await service.from("qa_comments").delete().eq("item_id", ITEM);
  await service.from("qa_events").delete().eq("item_id", ITEM);
  await service
    .from("qa_items")
    .update({ status: "not_started", assigned_user_id: null, assigned_trade_id: null, reminder_date: null, reminder_channel: null })
    .eq("id", ITEM);
  await service.from("qa_events").delete().eq("item_id", ITEM);
  await service.from("qa_items").update({ first_failed_at: null, last_failed_at: null, status_changed_at: null }).eq("id", ITEM);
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

test("fail an item, comment, assign it, and it shows in the assignee's My tasks", async ({ page, browser }) => {
  // 1. The construction manager opens the sheet and a section.
  await logIn(page, "manager@kauri.test");
  await page.goto(`/projects/${PONSONBY}/sheets`);
  await page.getByRole("link", { name: /Ground floor slab/ }).click();
  await page.getByRole("button", { name: /Reinforcement/ }).click();

  // 2. Mark the item Fail: it opens and asks for a comment and an assignee.
  const item = page.locator(`#item-${ITEM}`);
  await item.getByRole("group", { name: /Status for/ }).getByRole("button", { name: "Fail", exact: true }).click();
  await expect(item.getByText("Marked as Fail.")).toBeVisible();
  await expect(item.getByRole("button", { name: "Fail", exact: true })).toHaveAttribute("aria-pressed", "true");

  // 3. Add a comment and assign it to Sina Site.
  await item.getByLabel("Add a comment").fill(COMMENT);
  await item.getByRole("button", { name: "Post comment" }).click();
  await expect(item.getByText(COMMENT)).toBeVisible();
  await item.getByLabel("Assigned to").selectOption({ label: "Sina Site" });
  await expect(item.getByText(/assigned it to Sina Site/)).toBeVisible();
  await expect(item.getByText(/changed the status from Not started to Fail/)).toBeVisible();

  // 4. Sina sees it in My tasks, and the link opens the sheet with the item open.
  const context = await browser.newContext(test.info().project.use);
  const sina = await context.newPage();
  await logIn(sina, "site@kauri.test");
  await sina.goto("/tasks");
  await sina.getByRole("link", { name: /Bar chairs and spacers in place/ }).click();
  await expect(sina).toHaveURL(new RegExp(`\\?item=${ITEM}`));
  const opened = sina.locator(`#item-${ITEM}`);
  await expect(opened.getByText(COMMENT)).toBeVisible();
  await expect(opened.getByRole("button", { name: "Fail", exact: true })).toHaveAttribute("aria-pressed", "true");
  await context.close();
});
