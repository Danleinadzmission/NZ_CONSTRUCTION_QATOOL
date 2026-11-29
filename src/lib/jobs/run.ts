import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "../email";
import { type NotificationKind, renderDelivery } from "../email/notifications";
import { createAdminClient } from "../supabase/admin";

// The scheduled job: due reminders, daily summaries, then every queued email.
// The database decides who gets what (process_due_reminders, queue_daily_summaries
// and the notification triggers); this sends the emails it queued.
// It's a system job, so it uses the secret key. Only /api/cron/run (which checks
// CRON_SECRET) and sendQueuedEmails after a normal RLS-checked action call it.

export function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
}

type Delivery = { id: string; kind: NotificationKind; to_email: string; payload: unknown };

export type EmailResult = { sent: number; failed: number };

// Sends queued emails until none are left (or after 10 batches, for the next run).
export async function sendQueuedEmails(admin: SupabaseClient = createAdminClient()): Promise<EmailResult> {
  const result: EmailResult = { sent: 0, failed: 0 };
  for (let batch = 0; batch < 10; batch++) {
    const { data, error } = await admin.rpc("claim_email_deliveries", { max_rows: 50 });
    if (error) throw new Error(`Couldn't load queued emails: ${error.message}`);
    const deliveries = (data ?? []) as Delivery[];
    if (deliveries.length === 0) break;

    for (const delivery of deliveries) {
      try {
        const email = renderDelivery(delivery.kind, delivery.payload, siteUrl());
        await sendEmail({ to: delivery.to_email, ...email, idempotencyKey: delivery.id });
        await admin
          .from("email_deliveries")
          .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
          .eq("id", delivery.id);
        result.sent++;
      } catch (err) {
        await admin
          .from("email_deliveries")
          .update({ status: "failed", last_error: err instanceof Error ? err.message : String(err) })
          .eq("id", delivery.id);
        result.failed++;
      }
    }
  }
  return result;
}

export type JobResult = { reminders: number; summaries: number; emails: EmailResult };

export async function runScheduledJobs(): Promise<JobResult> {
  const admin = createAdminClient();
  const { data: reminders, error: reminderError } = await admin.rpc("process_due_reminders");
  if (reminderError) throw new Error(`Reminders failed: ${reminderError.message}`);
  const { data: summaries, error: summaryError } = await admin.rpc("queue_daily_summaries");
  if (summaryError) throw new Error(`Daily summaries failed: ${summaryError.message}`);
  const emails = await sendQueuedEmails(admin);
  return { reminders: (reminders as number) ?? 0, summaries: (summaries as number) ?? 0, emails };
}
