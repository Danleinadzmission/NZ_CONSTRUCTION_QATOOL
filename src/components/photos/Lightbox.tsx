"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { photoUrl } from "@/lib/photos/paths";
import type { FormState } from "@/lib/types";

type Option = { value: string; label: string };

// What the viewer needs from a photo. QA photos load from /api/photos; others
// (defect photos) pass their own address in src.
export type LightboxPhoto = {
  id: string;
  stamp_text: string;
  project_trade_id?: string | null;
  src?: string;
  caption?: string; // e.g. "Fix photo"
};

// Full-screen photo viewer: swipe, arrow keys or buttons to move between photos.
export function Lightbox<T extends LightboxPhoto>({
  photos,
  startId,
  trades,
  canChangeTrade,
  canRemove,
  onTrade,
  onRemove,
  onClose,
}: {
  photos: T[];
  startId: string;
  trades: Option[];
  canChangeTrade: (photo: T) => boolean;
  canRemove: boolean;
  onTrade?: (photoId: string, tradeId: string | null) => Promise<FormState>;
  onRemove: (photoId: string, reason: string) => Promise<FormState>;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((p) => p.id === startId)));
  const [result, setResult] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const touchStart = useRef<number | null>(null);
  const photo = photos[Math.min(index, photos.length - 1)];

  const go = (step: number) => setIndex((i) => Math.min(photos.length - 1, Math.max(0, i + step)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!photo) return null;
  const [when, where] = photo.stamp_text.split("\n");

  return (
    <div role="dialog" aria-modal="true" aria-label="Photo" className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="flex items-center justify-between gap-3 p-3">
        <span className="text-sm text-slate-300">
          {index + 1} of {photos.length}
        </span>
        <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm font-semibold ring-1 ring-white/40">
          Close
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center"
        onTouchStart={(e) => (touchStart.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchStart.current === null) return;
          const dx = e.changedTouches[0].clientX - touchStart.current;
          if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          touchStart.current = null;
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API */}
        <img src={photo.src ?? photoUrl(photo.id, "stamped")} alt={`Photo: ${when}`} className="max-h-full max-w-full object-contain" />
        {index > 0 && (
          <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute left-2 rounded-full bg-black/60 px-4 py-3 text-xl">
            ‹
          </button>
        )}
        {index < photos.length - 1 && (
          <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute right-2 rounded-full bg-black/60 px-4 py-3 text-xl">
            ›
          </button>
        )}
      </div>

      <div className="space-y-2 p-4 text-sm">
        {photo.caption && <p className="font-semibold">{photo.caption}</p>}
        <p data-testid="photo-stamp">{when}</p>
        <p className="text-slate-300">{where}</p>
        {result.error && <p role="alert" className="text-red-300">{result.error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          {canChangeTrade(photo) && onTrade ? (
            <label className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
              <span className="shrink-0 text-slate-300">Trade</span>
              <select
                value={photo.project_trade_id ?? ""}
                disabled={pending}
                onChange={(e) => startTransition(async () => setResult(await onTrade(photo.id, e.target.value || null)))}
                className="min-w-0 flex-1 rounded-lg bg-white px-2 py-2 text-slate-900 sm:max-w-md"
              >
                <option value="">No trade</option>
                {trades.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </label>
          ) : (
            photo.project_trade_id && (
              <span className="text-slate-300">Trade: {trades.find((t) => t.value === photo.project_trade_id)?.label}</span>
            )
          )}
          {canRemove && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                const reason = window.prompt("Why are you removing this photo? It stays in the record.");
                if (reason?.trim()) {
                  startTransition(async () => {
                    const res = await onRemove(photo.id, reason);
                    setResult(res);
                    if (!res.error) onClose();
                  });
                }
              }}
              className="rounded-lg px-3 py-2 text-red-300 ring-1 ring-red-300/50"
            >
              Remove photo
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
