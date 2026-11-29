// Wording for reminder and notification emails. The database queues each email
// with a payload (see email_deliveries in the stage 5 migration); this turns the
// payload into the email. No secrets in here.

import { QA_STATUS_LABELS } from "../qa/status";
import { formatReminderTime, nzToUtc } from "../time/nz";
import type { QaStatus } from "../types";
import { type DefectListPayload, defectListEmail } from "./defects";
import { button, escapeHtml, layout } from "./templates";

export type NotificationKind =
  | "assigned"
  | "trade_fail"
  | "comment"
  | "reminder"
  | "daily_summary"
  | "defect_list"
  | "defect_overdue";

export type ItemPayload = {
  item_id: string;
  sheet_id: string;
  project_id: string;
  item_title: string;
  requirement: string | null;
  source: string | null;
  status: QaStatus;
  sheet_name: string;
  level_zone: string | null;
  project_name: string;
  company_name: string;
  assignee: string | null;
  due_at: string | null;
  actor_name: string;
  // Sent to an email-only trade's contact, who has no login.
  to_trade?: boolean;
};

export type SummaryItem = {
  item_id: string;
  sheet_id: string;
  project_id: string;
  item_title: string;
  status: QaStatus;
  due_at: string;
  sheet_name: string;
  project_name: string;
  overdue: boolean;
};

export type SummaryPayload = { date: string; items: SummaryItem[] };

export type RenderedEmail = { subject: string; html: string; text: string };

// The sheet with the item open.
export function itemLink(siteUrl: string, item: { project_id: string; sheet_id: string; item_id: string }): string {
  return `${siteUrl.replace(/\/$/, "")}/projects/${item.project_id}/sheets/${item.sheet_id}?item=${item.item_id}`;
}

function details(p: ItemPayload): [string, string][] {
  const rows: [string, string | null][] = [
    ["Item", p.item_title],
    ["Requirement", p.requirement],
    ["Source", p.source],
    ["Sheet", [p.sheet_name, p.level_zone].filter(Boolean).join(" · ")],
    ["Project", p.project_name],
    ["Status", QA_STATUS_LABELS[p.status] ?? p.status],
    ["Assigned to", p.assignee],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]));
}

function detailsHtml(rows: [string, string][]) {
  return `<table style="border-collapse:collapse;margin:12px 0;font-size:14px">${rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#64748b;vertical-align:top">${escapeHtml(label)}</td><td style="padding:4px 0">${escapeHtml(value)}</td></tr>`,
    )
    .join("")}</table>`;
}

function itemEmail(
  p: ItemPayload,
  siteUrl: string,
  subject: string,
  intro: string,
): RenderedEmail {
  const rows = details(p);
  const link = itemLink(siteUrl, p);
  const account = `${siteUrl.replace(/\/$/, "")}/account`;
  const footer = p.to_trade
    ? `You're getting this because ${p.company_name} has you on the trade list for ${p.project_name}.`
    : `Change which emails you get in My profile: ${account}`;
  const text = [
    p.company_name,
    "",
    intro,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    p.to_trade ? "" : `Open the item: ${link}`,
    "",
    footer,
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  const html = layout(
    `<p>${escapeHtml(intro)}</p>${detailsHtml(rows)}${p.to_trade ? "" : button(link, "Open item")}`,
    { companyName: p.company_name, footer },
  );
  return { subject, html, text: `${text.trim()}\n` };
}

export function reminderEmail(p: ItemPayload, siteUrl: string): RenderedEmail {
  const when = p.due_at ? ` for ${formatReminderTime(p.due_at)}` : "";
  const intro = p.to_trade
    ? `${p.actor_name} at ${p.company_name} set a reminder${when} to recheck this item on ${p.project_name}.`
    : `This is your reminder${when} to recheck this item.`;
  return itemEmail(p, siteUrl, `Reminder: recheck ${p.item_title}`, intro);
}

export function assignedEmail(p: ItemPayload, siteUrl: string): RenderedEmail {
  return itemEmail(
    p,
    siteUrl,
    `You've been assigned: ${p.item_title}`,
    `${p.actor_name} assigned this item to ${p.assignee ?? "you"} on ${p.project_name}.`,
  );
}

export function tradeFailEmail(p: ItemPayload, siteUrl: string): RenderedEmail {
  return itemEmail(
    p,
    siteUrl,
    `Failed: ${p.item_title} (${p.project_name})`,
    `${p.actor_name} marked this item as Fail. It needs fixing before it's rechecked.`,
  );
}

// "Your QA for Tue 5 Dec: 2 overdue, 3 due today"
export function dailySummaryEmail(p: SummaryPayload, siteUrl: string): RenderedEmail {
  const overdue = p.items.filter((i) => i.overdue);
  const today = p.items.filter((i) => !i.overdue);
  const dayLabel = formatReminderTime(nzToUtc(p.date, "12:00").at).split(",")[0];
  const counts = [overdue.length ? `${overdue.length} overdue` : null, today.length ? `${today.length} due today` : null]
    .filter(Boolean)
    .join(", ");
  const account = `${siteUrl.replace(/\/$/, "")}/account`;
  const footer = `You get this summary because it's turned on in My profile: ${account}`;

  const groups: [string, SummaryItem[]][] = [
    ["Overdue", overdue],
    ["Due today", today],
  ];
  const line = (i: SummaryItem) =>
    `${i.item_title} – ${i.sheet_name}, ${i.project_name} (${QA_STATUS_LABELS[i.status] ?? i.status}, ${formatReminderTime(i.due_at)})`;

  const text = [
    `Here's what's waiting on you today.`,
    ...groups
      .filter(([, items]) => items.length)
      .flatMap(([title, items]) => ["", `${title}:`, ...items.map((i) => `- ${line(i)}\n  ${itemLink(siteUrl, i)}`)]),
    "",
    footer,
  ].join("\n");

  const html = layout(
    `<p>Here's what's waiting on you today.</p>${groups
      .filter(([, items]) => items.length)
      .map(
        ([title, items]) =>
          `<p style="margin:16px 0 4px;font-weight:bold${title === "Overdue" ? ";color:#b91c1c" : ""}">${escapeHtml(title)}</p><ul style="margin:0;padding-left:18px">${items
            .map(
              (i) =>
                `<li style="margin:6px 0"><a href="${escapeHtml(itemLink(siteUrl, i))}" style="color:#0f766e;font-weight:bold">${escapeHtml(i.item_title)}</a><br><span style="color:#64748b;font-size:13px">${escapeHtml(`${i.sheet_name}, ${i.project_name} · ${QA_STATUS_LABELS[i.status] ?? i.status} · ${formatReminderTime(i.due_at)}`)}</span></li>`,
            )
            .join("")}</ul>`,
      )
      .join("")}`,
    { footer },
  );
  return { subject: `Your QA for ${dayLabel}: ${counts}`, html, text: `${text}\n` };
}

// Turns a queued delivery into its email. thumbs: defect ids whose thumbnail is
// attached (defect lists only).
export function renderDelivery(kind: NotificationKind, payload: unknown, siteUrl: string, thumbs?: Set<string>): RenderedEmail {
  switch (kind) {
    case "defect_list":
      return defectListEmail(payload as DefectListPayload, siteUrl, false, thumbs);
    case "defect_overdue":
      return defectListEmail(payload as DefectListPayload, siteUrl, true, thumbs);
    case "reminder":
      return reminderEmail(payload as ItemPayload, siteUrl);
    case "assigned":
      return assignedEmail(payload as ItemPayload, siteUrl);
    case "trade_fail":
      return tradeFailEmail(payload as ItemPayload, siteUrl);
    case "daily_summary":
      return dailySummaryEmail(payload as SummaryPayload, siteUrl);
    default:
      throw new Error(`No email for ${kind} notifications.`);
  }
}
