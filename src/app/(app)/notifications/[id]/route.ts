import { NextResponse } from "next/server";
import { notificationHref } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";

// Opening a notification marks it read, then goes to the item. A plain link, so it
// works without JavaScript too.
export async function GET(request: Request, { params }: RouteContext<"/notifications/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .is("read_at", null)
    .select("project_id, sheet_id, item_id");
  let target = data?.[0];
  if (!target) {
    const { data: existing } = await supabase
      .from("notifications")
      .select("project_id, sheet_id, item_id")
      .eq("id", id)
      .maybeSingle();
    target = existing ?? undefined;
  }
  return NextResponse.redirect(new URL(target ? notificationHref(target) : "/notifications", request.url));
}
