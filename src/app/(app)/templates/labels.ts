import type { TemplateStatus } from "@/lib/types";

// "approved" is shown as "Published" while authors publish directly (no moderator step yet).
export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Published",
  rejected: "Sent back",
};
