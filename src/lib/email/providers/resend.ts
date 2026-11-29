import "server-only";
import type { EmailProvider } from "../index";

// https://resend.com/docs/api-reference/emails/send-email
export const sendWithResend: EmailProvider = async (email, from) => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    "Content-Type": "application/json",
  };
  if (email.idempotencyKey) headers["Idempotency-Key"] = email.idempotencyKey;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers,
    body: JSON.stringify({ from, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
  });
  if (!res.ok) throw new Error(`Email failed to send (Resend ${res.status}).`);
};
