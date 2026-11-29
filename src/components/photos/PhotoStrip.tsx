"use client";

import { photoUrl } from "@/lib/photos/paths";
import type { SheetPhoto } from "@/lib/types";
import type { QueuedPhoto } from "./PhotoQueue";

type Option = { value: string; label: string };

// Thumbnails for saved photos plus any still uploading, with trade labels.
export function PhotoStrip({
  saved,
  queued,
  trades,
  onOpen,
  onRetry,
}: {
  saved: SheetPhoto[];
  queued: QueuedPhoto[];
  trades: Option[];
  onOpen: (photoId: string) => void;
  onRetry: (photoId: string) => void;
}) {
  const savedIds = new Set(saved.map((p) => p.id));
  const uploading = queued.filter((q) => !savedIds.has(q.id));
  const tradeName = (id: string | null) => {
    const label = trades.find((t) => t.value === id)?.label;
    return label ? label.split(" – ")[0] : null; // just the trade, e.g. "Reo / Steelfix"
  };
  if (saved.length === 0 && uploading.length === 0) return null;

  return (
    <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Photos">
      {saved.map((photo) => (
        <li key={photo.id} className="relative shrink-0">
          <button type="button" onClick={() => onOpen(photo.id)} aria-label="Open photo" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API */}
            <img
              src={photoUrl(photo.id, "thumb")}
              alt={`Photo: ${photo.stamp_text.split("\n")[0]}`}
              className="h-24 w-24 rounded-lg object-cover ring-1 ring-slate-200"
              data-testid="photo-thumb"
            />
          </button>
          {tradeName(photo.project_trade_id) && (
            <span className="pointer-events-none absolute left-1 top-1 max-w-[88px] truncate rounded bg-teal-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-white" data-testid="photo-trade-label">
              {tradeName(photo.project_trade_id)}
            </span>
          )}
        </li>
      ))}
      {uploading.map((photo) => (
        <li key={photo.id} className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-slate-200 ring-1 ring-slate-200">
          {photo.previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview of a photo being uploaded
            <img src={photo.previewUrl} alt="Photo uploading" className="h-full w-full object-cover opacity-70" />
          )}
          {tradeName(photo.tradeId) && (
            <span className="absolute left-1 top-1 max-w-[88px] truncate rounded bg-teal-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {tradeName(photo.tradeId)}
            </span>
          )}
          {photo.state === "failed" ? (
            <button
              type="button"
              onClick={() => onRetry(photo.id)}
              className="absolute inset-0 flex items-center justify-center bg-red-900/70 p-1 text-center text-xs font-semibold text-white"
              title={photo.error ?? undefined}
            >
              Tap to retry
            </button>
          ) : photo.state === "done" ? (
            <span className="absolute inset-x-0 bottom-0 bg-teal-700 py-0.5 text-center text-[10px] text-white">Saved</span>
          ) : (
            <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 py-0.5 text-center text-[10px] text-white" role="status">
              {photo.state === "processing"
                ? "Stamping…"
                : photo.state === "waiting-to-retry"
                  ? "Retrying…"
                  : `Uploading ${photo.progress}%`}
              <span className="absolute bottom-0 left-0 h-0.5 bg-teal-400" style={{ width: `${photo.progress}%` }} />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
