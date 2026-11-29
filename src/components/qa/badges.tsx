import type { Progress } from "@/lib/qa/progress";
import { QA_STATUS_LABELS } from "@/lib/qa/status";
import type { QaStatus } from "@/lib/types";

export function HoldPointBadge() {
  return (
    <span className="ml-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 align-middle text-xs font-medium text-amber-900">
      Hold point
    </span>
  );
}

export function FailBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="shrink-0 whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
      {count} {count === 1 ? "fail" : "fails"}
    </span>
  );
}

const STATUS_STYLES: Record<QaStatus, string> = {
  not_started: "bg-slate-100 text-slate-700",
  in_progress: "bg-sky-100 text-sky-900",
  pass: "bg-teal-100 text-teal-900",
  fail: "bg-red-100 text-red-800",
  na: "bg-slate-200 text-slate-700",
};

export function StatusPill({ status }: { status: QaStatus }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>
      {QA_STATUS_LABELS[status]}
    </span>
  );
}

// "8 of 14 done" with a bar. Pass and N/A count as done.
export function ProgressBar({ progress, label = true }: { progress: Progress; label?: boolean }) {
  return (
    <div>
      {label && (
        <p className="mb-1 flex justify-between text-xs text-slate-600">
          <span>
            {progress.done} of {progress.total} done
          </span>
          <span className="font-medium text-slate-900">{progress.percent}%</span>
        </p>
      )}
      <div
        className="h-2 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-valuenow={progress.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${progress.percent}% done`}
      >
        <div className="h-full rounded-full bg-teal-600" style={{ width: `${progress.percent}%` }} />
      </div>
    </div>
  );
}
