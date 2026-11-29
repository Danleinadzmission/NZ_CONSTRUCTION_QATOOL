import { NextResponse } from "next/server";
import { getUnreadCount } from "@/lib/notifications";

// The bell's unread count, polled while the app is open.
export async function GET() {
  return NextResponse.json({ count: await getUnreadCount() }, { headers: { "Cache-Control": "no-store" } });
}
export const dynamic = "force-dynamic";
