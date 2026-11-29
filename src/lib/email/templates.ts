import { COMPANY_ROLE_LABELS, PROJECT_ROLE_LABELS, formatNzDate } from "../format";
import type { CompanyRole, ProjectRole } from "../types";

// Email wording lives here so it's easy to read and test. No secrets in here.

export type InviteEmailDetails = {
  inviterName: string;
  companyName: string;
  projectName: string | null; // null for a company invite
  companyRole: CompanyRole | null;
  projectRole: ProjectRole | null;
  trade: string | null; // e.g. "Electrician – Sparkline Electrical (Levels 1–3)"
  link: string;
  expiresAt: string | Date;
};

export function inviteEmail(details: InviteEmailDetails) {
  const role = details.projectRole
    ? PROJECT_ROLE_LABELS[details.projectRole]
    : details.companyRole
      ? COMPANY_ROLE_LABELS[details.companyRole]
      : "";
  const where = details.projectName
    ? `the ${details.projectName} project at ${details.companyName}`
    : details.companyName;

  const lines = [
    `${details.inviterName} has invited you to join ${where} on Site QA.`,
    `Role: ${role}`,
    ...(details.trade ? [`Trade: ${details.trade}`] : []),
    `This invite expires on ${formatNzDate(details.expiresAt)}.`,
  ];

  return {
    subject: details.projectName
      ? `You're invited to ${details.projectName}`
      : `You're invited to join ${details.companyName}`,
    text: `${lines.join("\n")}\n\nAccept the invite: ${details.link}\n`,
    html: layout(
      `${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}${button(details.link, "Accept invite")}`,
    ),
  };
}

export type AddedEmailDetails = {
  adderName: string;
  projectName: string;
  companyName: string;
  projectRole: ProjectRole;
  link: string;
};

export function addedToProjectEmail(details: AddedEmailDetails) {
  const lines = [
    `${details.adderName} has added you to the ${details.projectName} project at ${details.companyName}.`,
    `Role: ${PROJECT_ROLE_LABELS[details.projectRole]}`,
  ];
  return {
    subject: `You've been added to ${details.projectName}`,
    text: `${lines.join("\n")}\n\nOpen the project: ${details.link}\n`,
    html: layout(`${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}${button(details.link, "Open project")}`),
  };
}

// The frame every email uses. companyName shows at the top when the email is
// about a company's project, with "Site QA" underneath.
export function layout(body: string, options: { companyName?: string | null; footer?: string } = {}) {
  const heading = options.companyName
    ? `<p style="margin:0 0 4px;font-size:20px;font-weight:bold;color:#115e59">${escapeHtml(options.companyName)}</p>
<p style="margin:0 0 16px;color:#64748b;font-size:12px">via Site QA</p>`
    : `<p style="font-size:20px;font-weight:bold;color:#115e59">Site QA</p>`;
  const footer = options.footer ?? "If you weren't expecting this email, you can ignore it.";
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a;max-width:520px">
${heading}${body}
<p style="color:#64748b;font-size:12px">${escapeHtml(footer)}</p></div>`;
}

export function button(href: string, label: string) {
  return `<p><a href="${escapeHtml(href)}" style="display:inline-block;background:#0f766e;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${escapeHtml(label)}</a></p>`;
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
