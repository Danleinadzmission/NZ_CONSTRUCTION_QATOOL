import "server-only";
import { sendWithMailpit } from "./providers/mailpit";
import { sendWithResend } from "./providers/resend";

// The app's one way to send email. Everything that emails goes through sendEmail,
// so swapping provider means changing this file and adding one in providers/.

export type EmailAttachment = {
  filename: string;
  content: Buffer;
  contentType: string;
  // Set for images shown in the email body (<img src="cid:...">).
  contentId?: string;
};

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
  // Sending again with the same key won't send a second copy (Resend keeps it 24 hours).
  idempotencyKey?: string;
};

export type EmailProvider = (email: Email, from: string) => Promise<void>;

// Resend when RESEND_API_KEY is set (production); otherwise Mailpit, the local
// test inbox at http://127.0.0.1:54424.
export async function sendEmail(email: Email): Promise<void> {
  const from = process.env.EMAIL_FROM || "Site QA <noreply@siteqa.test>";
  const provider: EmailProvider = process.env.RESEND_API_KEY ? sendWithResend : sendWithMailpit;
  await provider(email, from);
}
