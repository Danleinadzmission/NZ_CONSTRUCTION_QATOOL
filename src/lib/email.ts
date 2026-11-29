import "server-only";

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

// Sends one email. Uses Resend when RESEND_API_KEY is set (production);
// otherwise it goes to Mailpit, the local test inbox at http://127.0.0.1:54424.
export async function sendEmail(email: Email): Promise<void> {
  const from = process.env.EMAIL_FROM || "Site QA <noreply@siteqa.test>";
  const resendKey = process.env.RESEND_API_KEY;

  if (resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
    });
    if (!res.ok) throw new Error(`Email failed to send (Resend ${res.status}).`);
    return;
  }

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
    }),
  });
  if (!res.ok) throw new Error(`Email failed to send (Mailpit ${res.status}).`);
}

// "Site QA <noreply@x.nz>" -> { name: "Site QA", address: "noreply@x.nz" }
function splitAddress(value: string): { name: string; address: string } {
  const match = /^(.*)<([^>]+)>\s*$/.exec(value);
  if (!match) return { name: "", address: value.trim() };
  return { name: match[1].trim(), address: match[2].trim() };
}
