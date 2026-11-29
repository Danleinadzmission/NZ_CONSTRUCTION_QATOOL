// Wording for the per-trade defect list email (sent by a person, or the overdue
// reminder). The database queues each email with a payload (queue_defect_list in
// the defects migration); this turns it into the email. Thumbnails go in as
// inline images (cid:), so they show even where web images are blocked.

import { formatNzDate } from "../format";
import { button, escapeHtml, layout } from "./templates";

export type DefectListItem = {
  id: string;
  number: number;
  description: string;
  level: string | null;
  zone: string | null;
  priority: "low" | "normal" | "high";
  due_date: string | null;
  status: "open" | "fixed" | "closed";
  overdue: boolean;
  thumb: { bucket: string; path: string; id: string } | null;
};

export type DefectListPayload = {
  send_id: string;
  company_name: string;
  project_id: string;
  project_name: string;
  trade_id: string;
  trade: string;
  trade_company: string;
  open_only: boolean;
  sent_by_name: string | null;
  date: string; // NZ day it was queued
  defects: DefectListItem[];
  link: "app" | "shared";
  token?: string; // the secure link, for recipients without a login
};

export const MAX_EMAIL_THUMBNAILS = 40;

// The content id of a defect's thumbnail in the email.
export const thumbCid = (defectId: string) => `defect-${defectId}@siteqa`;

export function defectListLink(siteUrl: string, p: DefectListPayload): string {
  const base = siteUrl.replace(/\/$/, "");
  return p.link === "shared" && p.token
    ? `${base}/shared/defects/${p.token}`
    : `${base}/projects/${p.project_id}/defects?view=all&trade=${p.trade_id}`;
}

// 30 days from the day it was sent.
function expiryDate(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + 30));
  return formatNzDate(end.toISOString().slice(0, 10));
}

const PRIORITY = { low: "Low", normal: "Normal", high: "High" };

function where(d: DefectListItem) {
  return [d.level, d.zone].filter(Boolean).join(" · ") || "Location not given";
}

// thumbs: the defect ids whose thumbnail is attached to the email.
export function defectListEmail(
  p: DefectListPayload,
  siteUrl: string,
  reminder: boolean,
  thumbs: Set<string> = new Set(),
): { subject: string; html: string; text: string } {
  const open = p.defects.filter((d) => d.status === "open").length;
  const fixed = p.defects.filter((d) => d.status === "fixed").length;
  const link = defectListLink(siteUrl, p);
  const n = p.defects.length;
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

  const subject = reminder
    ? `Overdue defects for ${p.trade_company} – ${p.project_name} (${n})`
    : `Defects for ${p.trade_company} – ${p.project_name} (${open} open)`;
  const intro = reminder
    ? `${plural(n, "defect")} on ${p.project_name} ${n === 1 ? "is" : "are"} past ${n === 1 ? "its" : "their"} due date. Please fix ${n === 1 ? "it" : "them"} as soon as you can.`
    : `${p.company_name} has ${plural(open, "open defect")} on ${p.project_name} for ${p.trade_company} (${p.trade}).` +
      (fixed ? ` ${plural(fixed, "defect")} you've fixed ${fixed === 1 ? "is" : "are"} waiting for us to check.` : "");
  const linkNote =
    p.link === "shared"
      ? `This link shows only your list, works without logging in, and expires on ${expiryDate(p.date)}.`
      : "Log in to mark them fixed with a photo.";
  const footer = `Sent by ${p.company_name}${p.sent_by_name ? ` (${p.sent_by_name})` : ""} using Site QA. You're getting this because you're on the trade list for ${p.project_name}.`;

  const status = (d: DefectListItem) => (d.status === "fixed" ? "Fixed, awaiting check" : "Open");
  const due = (d: DefectListItem) => (d.due_date ? `${d.overdue ? "Overdue, was due" : "Due"} ${formatNzDate(d.due_date)}` : "No due date");

  const text = [
    p.company_name,
    "",
    intro,
    "",
    ...p.defects.map(
      (d) => `#${d.number} ${d.description}\n  ${where(d)} · ${PRIORITY[d.priority]} priority · ${due(d)} · ${status(d)}`,
    ),
    "",
    `${p.link === "shared" ? "View your list" : "Open in Site QA"}: ${link}`,
    linkNote,
    "",
    footer,
  ].join("\n");

  const rows = p.defects
    .map((d) => {
      const img = thumbs.has(d.id)
        ? `<img src="cid:${thumbCid(d.id)}" width="72" height="72" alt="" style="display:block;width:72px;height:72px;object-fit:cover;border-radius:6px">`
        : `<div style="width:72px;height:72px;background:#f1f5f9;border-radius:6px"></div>`;
      const dueStyle = d.overdue ? "color:#b91c1c;font-weight:bold" : "color:#475569";
      return `<tr>
<td style="padding:8px 12px 8px 0;vertical-align:top;width:72px">${img}</td>
<td style="padding:8px 0;vertical-align:top;font-size:14px">
<p style="margin:0;font-weight:bold">#${d.number} ${escapeHtml(d.description)}</p>
<p style="margin:2px 0 0;color:#475569">${escapeHtml(where(d))} · ${PRIORITY[d.priority]} priority${d.priority === "high" ? " ⚠" : ""}</p>
<p style="margin:2px 0 0;${dueStyle}">${escapeHtml(due(d))}${d.status === "fixed" ? ` · <span style="color:#92400e">${status(d)}</span>` : ""}</p>
</td></tr>`;
    })
    .join("");

  const html = layout(
    `<p>${escapeHtml(intro)}</p>
<table style="border-collapse:collapse;margin:12px 0;width:100%">${rows}</table>
${button(link, p.link === "shared" ? "View your list" : "Open in Site QA")}
<p style="color:#475569;font-size:13px">${escapeHtml(linkNote)}</p>`,
    { companyName: p.company_name, footer },
  );
  // Stage 7 adds the PDF copy of the list as an attachment (see loadAttachments in src/lib/jobs/run.ts).
  return { subject, html, text: `${text}\n` };
}
