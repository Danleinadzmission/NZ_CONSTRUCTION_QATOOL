// Runs the scheduled job once, on the local dev server: due reminders, the daily
// summary and any queued emails (they land in Mailpit, http://127.0.0.1:54424).
// Same route pg_cron calls every 5 minutes in production.
// Usage: npm run reminders:run   (the dev server must be running)
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

const site = process.env.REMINDERS_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("Missing CRON_SECRET. Add it to .env.local (see .env.example).");
  process.exit(1);
}

let res;
try {
  res = await fetch(`${site.replace(/\/$/, "")}/api/cron/run`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });
} catch {
  console.error(`Couldn't reach ${site}. Start the dev server first: npm run dev`);
  process.exit(1);
}
const body = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`The job failed (${res.status}):`, body.error ?? body);
  process.exit(1);
}
console.log(
  `Reminders processed: ${body.reminders} · daily summaries queued: ${body.summaries} · overdue defect reminders: ${body.defectReminders} · emails sent: ${body.emails.sent}` +
    (body.emails.failed ? ` · failed: ${body.emails.failed}` : ""),
);
