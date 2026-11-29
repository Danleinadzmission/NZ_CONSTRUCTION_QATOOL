import { NextResponse } from "next/server";
import { runScheduledJobs } from "@/lib/jobs/run";

// Called every 5 minutes by Supabase pg_cron in production (see README), and by
// `npm run reminders:run` locally. Needs "Authorization: Bearer <CRON_SECRET>".
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  try {
    const result = await runScheduledJobs();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Job failed." }, { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;
export const dynamic = "force-dynamic";
