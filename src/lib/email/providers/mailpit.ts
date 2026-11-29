import "server-only";
import type { EmailProvider } from "../index";

// Mailpit's send API: https://mailpit.axllent.org/docs/api-v1/
export const sendWithMailpit: EmailProvider = async (email, from) => {
  const mailpitUrl = process.env.MAILPIT_URL;
  if (!mailpitUrl) {
    throw new Error("No email service set up. Set MAILPIT_URL (local) or RESEND_API_KEY (production).");
  }
  const { name, address } = splitAddress(from);
  const res = await fetch(`${mailpitUrl}/api/v1/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      From: { Email: address, Name: name },
      To: [{ Email: email.to }],
      Subject: email.subject,
      HTML: email.html,
      Text: email.text,
      Attachments: (email.attachments ?? []).map((a) => ({
        Content: a.content.toString("base64"),
        Filename: a.filename,
        ContentType: a.contentType,
        ...(a.contentId ? { ContentID: a.contentId } : {}),
      })),
    }),
  });
  if (!res.ok) throw new Error(`Email failed to send (Mailpit ${res.status}).`);
};

// "Site QA <noreply@x.nz>" -> { name: "Site QA", address: "noreply@x.nz" }
function splitAddress(value: string): { name: string; address: string } {
  const match = /^(.*)<([^>]+)>\s*$/.exec(value);
  if (!match) return { name: "", address: value.trim() };
  return { name: match[1].trim(), address: match[2].trim() };
}
