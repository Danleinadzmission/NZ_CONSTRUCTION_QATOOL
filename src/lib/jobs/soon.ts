import "server-only";
import { after } from "next/server";
import { sendQueuedEmails } from "./run";

// Actions that queue emails (assigning, failing, sending defect lists) send them
// once the response has gone, rather than waiting for the 5-minute job.
export function sendEmailsSoon() {
  after(async () => {
    try {
      await sendQueuedEmails();
    } catch (err) {
      console.warn("Queued emails will go with the next scheduled run:", err);
    }
  });
}
