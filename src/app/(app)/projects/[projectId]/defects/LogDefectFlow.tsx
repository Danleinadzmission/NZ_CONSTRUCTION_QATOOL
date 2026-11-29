"use client";

import { useEffect, useRef, useState } from "react";
import { PhotoMarkup } from "@/components/photos/PhotoMarkup";
import { usePhotoQueue } from "@/components/photos/PhotoQueue";
import { DEFECT_PRIORITIES, DEFECT_PRIORITY_LABELS, type DefectPriority } from "@/lib/defects/rules";
import { type MarkupShape, renderMarked } from "@/lib/photos/markup";
import { type ProcessedPhoto, getLocation, processPhoto } from "@/lib/photos/process";
import type { PhotoLocation } from "@/lib/photos/stamp";
import { addDays, nzDate } from "@/lib/time/nz";
import { logDefect } from "./actions";

type Option = { value: string; label: string };

// A photo taken for the defect: stamped straight away, uploaded once it's saved.
type Shot = {
  id: string;
  processed: ProcessedPhoto | null; // null while it's being stamped
  error: string | null;
  shapes: MarkupShape[];
  marked: Blob | null;
  markedThumb: Blob | null;
  preview: string | null;
};

export type LogStart = {
  files: File[];
  source: "camera" | "gallery";
};

export type FromItem = {
  id: string;
  title: string;
  tradeId: string | null;
  level: string | null;
  sheetName: string;
  photos: { id: string; thumb: string }[];
};

type Fields = {
  description: string;
  tradeId: string;
  level: string;
  zone: string;
  priority: DefectPriority;
  dueDate: string;
  inWalk: boolean;
  sheetId: string;
};

const inputClass = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base";

// "+ Log defect": photo first, then a trade, then a short form. "Save & log
// another" keeps the level and zone, so walking a floor is quick.
export function LogDefectFlow({
  projectId,
  projectName,
  personName,
  trades,
  sheets,
  levels,
  zones,
  activeWalk,
  start,
  fromItem,
  onClose,
}: {
  projectId: string;
  projectName: string;
  personName: string;
  trades: Option[]; // most used first
  sheets: Option[]; // QA sheets, for an optional link
  levels: string[];
  zones: string[];
  activeWalk: { id: string; name: string } | null;
  start: LogStart | null; // photos picked from the "+ Log defect" button
  fromItem: FromItem | null;
  onClose: () => void;
}) {
  const queue = usePhotoQueue();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [step, setStep] = useState<"photo" | "trade" | "form">(fromItem ? "form" : "photo");
  const [fields, setFields] = useState<Fields>(() => ({
    description: fromItem?.title ?? "",
    tradeId: fromItem?.tradeId ?? "",
    level: fromItem?.level ?? "",
    zone: "",
    priority: "normal",
    dueDate: "",
    inWalk: Boolean(activeWalk),
    sheetId: "",
  }));
  const [marking, setMarking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logged, setLogged] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [today] = useState(() => nzDate(new Date()));
  const description = useRef<HTMLInputElement>(null);

  const set = (changes: Partial<Fields>) => setFields((f) => ({ ...f, ...changes }));

  async function addPhotos(files: File[], source: "camera" | "gallery") {
    const added: Shot[] = files.map(() => ({
      id: crypto.randomUUID(),
      processed: null,
      error: null,
      shapes: [],
      marked: null,
      markedThumb: null,
      preview: null,
    }));
    setShots((list) => [...list, ...added]);
    setStep((s) => (s === "photo" ? (fields.tradeId ? "form" : "trade") : s));
    const location: PhotoLocation | null = source === "camera" ? await getLocation() : null;
    await Promise.all(
      files.map(async (file, i) => {
        const id = added[i].id;
        try {
          const processed = await processPhoto(file, { source, deviceLocation: location, projectName, personName });
          const preview = URL.createObjectURL(processed.thumb);
          setShots((list) => list.map((s) => (s.id === id ? { ...s, processed, preview } : s)));
        } catch (err) {
          setShots((list) => list.map((s) => (s.id === id ? { ...s, error: err instanceof Error ? err.message : "Couldn't read that photo." } : s)));
        }
      }),
    );
  }

  // Photos picked with the "+ Log defect" button come in here.
  const started = useRef(false);
  useEffect(() => {
    if (start && !started.current) {
      started.current = true;
      addPhotos(start.files, start.source);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first time
  }, [start]);

  useEffect(() => {
    if (step === "form" && !fields.description) description.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focus when the form first shows
  }, [step]);

  function picked(input: HTMLInputElement | null, source: "camera" | "gallery") {
    const files = Array.from(input?.files ?? []).filter((f) => f.type.startsWith("image/") || f.type === "");
    if (input) input.value = "";
    if (files.length) addPhotos(files, source);
  }

  async function saveMarkup(id: string, shapes: MarkupShape[]) {
    const shot = shots.find((s) => s.id === id);
    setMarking(null);
    if (!shot?.processed) return;
    if (shapes.length === 0) {
      setShots((list) => list.map((s) => (s.id === id ? { ...s, shapes, marked: null, markedThumb: null, preview: URL.createObjectURL(shot.processed!.thumb) } : s)));
      return;
    }
    const { marked, thumb } = await renderMarked(shot.processed.stamped, shapes);
    setShots((list) => list.map((s) => (s.id === id ? { ...s, shapes, marked, markedThumb: thumb, preview: URL.createObjectURL(thumb) } : s)));
  }

  const stamping = shots.some((s) => !s.processed && !s.error);

  async function save(another: boolean) {
    setError(null);
    if (!fields.tradeId) return setError("Pick the trade it's for.");
    if (!fields.description.trim()) return setError("Add a short description.");
    const id = crypto.randomUUID();
    const ready = shots.filter((s) => s.processed);
    const snapshot = { fields, shots };

    if (another) {
      // Straight on to the next one: keep the level, zone and walk; open the camera.
      setShots([]);
      setFields((f) => ({ ...f, description: "", tradeId: "", priority: "normal", dueDate: "" }));
      setStep("photo");
      camera.current?.click();
    }
    setSaving(true);
    const result = await logDefect(
      projectId,
      id,
      {
        description: fields.description,
        tradeId: fields.tradeId,
        level: fields.level,
        zone: fields.zone,
        priority: fields.priority,
        dueDate: fields.dueDate || null,
        walkId: fields.inWalk && activeWalk ? activeWalk.id : null,
        qaItemId: fromItem?.id ?? null,
        qaSheetId: fields.sheetId || null,
      },
      fromItem?.photos.map((p) => p.id) ?? [],
    );
    setSaving(false);
    if (result.error) {
      // Put it back so nothing is lost.
      setFields(snapshot.fields);
      setShots(snapshot.shots);
      setStep("form");
      setError(result.error);
      return;
    }
    // The photos upload in the background (with retries), linked to the new defect.
    queue.addProcessed(
      ready.map((s) => ({ id: s.id, processed: s.processed!, marked: s.marked, markedThumb: s.markedThumb, markup: s.shapes })),
      { ownerId: id },
    );
    setLogged(result.message ?? "Defect logged.");
    if (!another) onClose();
  }

  const markingShot = shots.find((s) => s.id === marking);

  return (
    <div role="dialog" aria-modal="true" aria-label="Log defect" className="fixed inset-0 z-50 flex flex-col bg-slate-50 sm:items-center sm:justify-center sm:bg-black/40 sm:p-6">
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => picked(e.currentTarget, "camera")} data-testid="log-camera-input" />
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => picked(e.currentTarget, "gallery")} data-testid="log-gallery-input" />

      <div className="flex min-h-0 w-full flex-1 flex-col bg-slate-50 sm:max-w-xl sm:flex-none sm:rounded-2xl sm:shadow-xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:rounded-t-2xl">
          <h2 className="text-lg font-semibold">{fromItem ? "Create defect from item" : "Log defect"}</h2>
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm font-medium ring-1 ring-slate-300">
            {logged ? "Done" : "Cancel"}
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:max-h-[75vh]">
          {logged && (
            <p role="status" className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">
              {logged} {saving ? "" : "Photos upload in the background."}
            </p>
          )}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          {activeWalk && <p className="text-sm text-slate-600">Walk: {activeWalk.name}</p>}

          {step === "photo" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-700">Start with a photo of the defect.</p>
              <button type="button" onClick={() => camera.current?.click()} className="w-full rounded-xl bg-teal-700 px-4 py-4 text-base font-semibold text-white">
                📷 Take photo
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => gallery.current?.click()} className="flex-1 rounded-xl px-4 py-3 text-sm font-medium ring-1 ring-slate-300">
                  🖼 Choose photos
                </button>
                <button type="button" onClick={() => setStep("trade")} className="flex-1 rounded-xl px-4 py-3 text-sm font-medium ring-1 ring-slate-300">
                  No photo
                </button>
              </div>
            </div>
          )}

          {step !== "photo" && (
            <PhotoList
              shots={shots}
              linked={fromItem?.photos ?? []}
              onMarkUp={setMarking}
              onRemove={(id) => setShots((list) => list.filter((s) => s.id !== id))}
              onAdd={() => camera.current?.click()}
              onChoose={() => gallery.current?.click()}
            />
          )}

          {step === "trade" && (
            <div role="group" aria-label="Which trade is it for?" className="space-y-2">
              <p className="text-sm font-medium text-slate-800">Which trade is it for?</p>
              <div className="flex flex-wrap gap-2">
                {trades.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => {
                      set({ tradeId: t.value });
                      setStep("form");
                    }}
                    className="rounded-full border border-teal-700 bg-white px-3 py-2 text-sm font-medium text-teal-900"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {trades.length === 0 && <p className="text-sm text-slate-600">Add trades to the project&apos;s trade list first.</p>}
            </div>
          )}

          {step === "form" && (
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Trade</span>
                <select value={fields.tradeId} onChange={(e) => set({ tradeId: e.target.value })} className={inputClass}>
                  <option value="">Pick a trade</option>
                  {trades.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Description</span>
                <input
                  ref={description}
                  value={fields.description}
                  onChange={(e) => set({ description: e.target.value })}
                  placeholder="e.g. Paint runs on skirting"
                  maxLength={300}
                  className={inputClass}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Level</span>
                  <input value={fields.level} onChange={(e) => set({ level: e.target.value })} list="defect-levels" placeholder="e.g. L3" className={inputClass} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Zone or room</span>
                  <input value={fields.zone} onChange={(e) => set({ zone: e.target.value })} list="defect-zones" placeholder="e.g. Apartment 301" className={inputClass} />
                </label>
                <datalist id="defect-levels">
                  {levels.map((l) => <option key={l} value={l} />)}
                </datalist>
                <datalist id="defect-zones">
                  {zones.map((z) => <option key={z} value={z} />)}
                </datalist>
              </div>
              <fieldset>
                <legend className="mb-1 text-sm font-medium text-slate-700">Priority</legend>
                <div className="flex gap-2" role="radiogroup" aria-label="Priority">
                  {[...DEFECT_PRIORITIES].reverse().map((p) => (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={fields.priority === p}
                      onClick={() => set({ priority: p })}
                      className={`flex-1 rounded-lg px-3 py-2.5 text-sm font-medium ring-1 ${
                        fields.priority === p ? (p === "high" ? "bg-red-600 text-white ring-red-600" : "bg-teal-700 text-white ring-teal-700") : "bg-white ring-slate-300"
                      }`}
                    >
                      {DEFECT_PRIORITY_LABELS[p]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">Due date (optional)</span>
                  <input type="date" value={fields.dueDate} min={today} onChange={(e) => set({ dueDate: e.target.value })} className={inputClass} />
                </label>
                <div className="mt-2 flex gap-2">
                  {[
                    ["In 1 week", 7],
                    ["In 2 weeks", 14],
                  ].map(([label, days]) => (
                    <button key={label} type="button" onClick={() => set({ dueDate: addDays(today, days as number) })} className="rounded-full px-3 py-1.5 text-sm ring-1 ring-slate-300">
                      {label}
                    </button>
                  ))}
                  {fields.dueDate && (
                    <button type="button" onClick={() => set({ dueDate: "" })} className="px-2 text-sm underline">
                      No due date
                    </button>
                  )}
                </div>
              </div>
              {activeWalk && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={fields.inWalk} onChange={(e) => set({ inWalk: e.target.checked })} className="h-4 w-4 accent-teal-700" />
                  Part of {activeWalk.name}
                </label>
              )}
              {fromItem ? (
                <p className="text-sm text-slate-600">Linked to the QA item on {fromItem.sheetName}.</p>
              ) : (
                sheets.length > 0 && (
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium text-slate-700">QA sheet (optional)</span>
                    <select value={fields.sheetId} onChange={(e) => set({ sheetId: e.target.value })} className={inputClass}>
                      <option value="">Not linked</option>
                      {sheets.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </label>
                )
              )}
            </div>
          )}
        </div>

        {step === "form" && (
          <div className="flex gap-2 border-t border-slate-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-b-2xl">
            <button type="button" disabled={saving || stamping} onClick={() => save(false)} className="flex-1 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">
              {stamping ? "Stamping photos…" : "Save"}
            </button>
            {!fromItem && (
              <button type="button" disabled={saving || stamping} onClick={() => save(true)} className="flex-1 rounded-xl px-4 py-3 text-sm font-semibold text-teal-800 ring-1 ring-teal-700 disabled:opacity-50">
                Save &amp; log another
              </button>
            )}
          </div>
        )}
      </div>

      {markingShot?.processed && (
        <PhotoMarkup photo={markingShot.processed.stamped} initial={markingShot.shapes} onSave={(shapes) => saveMarkup(markingShot.id, shapes)} onCancel={() => setMarking(null)} />
      )}
    </div>
  );
}

function PhotoList({
  shots,
  linked,
  onMarkUp,
  onRemove,
  onAdd,
  onChoose,
}: {
  shots: Shot[];
  linked: { id: string; thumb: string }[];
  onMarkUp: (id: string) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
  onChoose: () => void;
}) {
  return (
    <div className="space-y-2">
      <ul className="flex gap-3 overflow-x-auto pb-1" aria-label="Photos">
        {linked.map((p) => (
          <li key={p.id} className="relative shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API */}
            <img src={p.thumb} alt="Photo from the QA item" className="h-24 w-24 rounded-lg object-cover ring-1 ring-slate-200" />
            <span className="absolute inset-x-0 bottom-0 rounded-b-lg bg-black/60 py-0.5 text-center text-[10px] text-white">From QA item</span>
          </li>
        ))}
        {shots.map((shot) => (
          <li key={shot.id} className="shrink-0 space-y-1">
            <div className="relative h-24 w-24 overflow-hidden rounded-lg bg-slate-200 ring-1 ring-slate-200">
              {shot.preview && (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview before upload
                <img src={shot.preview} alt={shot.shapes.length ? "Marked-up photo" : "Photo"} className="h-full w-full object-cover" data-testid="log-photo" />
              )}
              {!shot.processed && !shot.error && <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-[10px] text-white">Stamping…</span>}
              {shot.error && <span className="absolute inset-0 flex items-center justify-center bg-red-900/70 p-1 text-center text-[10px] text-white">{shot.error}</span>}
              {shot.shapes.length > 0 && <span className="absolute left-1 top-1 rounded bg-red-600 px-1 text-[10px] font-semibold text-white">Marked</span>}
            </div>
            <div className="flex justify-between text-xs">
              <button type="button" disabled={!shot.processed} onClick={() => onMarkUp(shot.id)} className="font-medium text-teal-800 underline disabled:opacity-40">
                Mark up
              </button>
              <button type="button" onClick={() => onRemove(shot.id)} aria-label="Remove photo" className="text-slate-500 underline">
                Remove
              </button>
            </div>
          </li>
        ))}
        <li className="flex shrink-0 flex-col gap-1">
          <button type="button" onClick={onAdd} className="flex h-24 w-24 items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-sm text-slate-600">
            + Photo
          </button>
          <button type="button" onClick={onChoose} className="text-xs text-slate-600 underline">
            Choose
          </button>
        </li>
      </ul>
    </div>
  );
}
