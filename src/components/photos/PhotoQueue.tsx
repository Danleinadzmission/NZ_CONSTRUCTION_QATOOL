"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { setPhotoTrade } from "@/app/(app)/projects/[projectId]/sheets/photo-actions";
import { type PendingPhoto, deletePending, loadPending, savePending, updatePendingTrade } from "@/lib/photos/pending-store";
import { type ProcessedPhoto, getLocation, processPhoto } from "@/lib/photos/process";
import { isRetryable, retryDelay } from "@/lib/photos/retry";
import { sendPhoto } from "@/lib/photos/send";
import type { PhotoLocation } from "@/lib/photos/stamp";

// Uploads photos for a whole page in the background: closing an item doesn't stop
// them, failures retry on their own, and waiting photos survive a page refresh.
// Used by QA sheets (photos of items) and the Defects page (photos of defects).

export type QueuedPhoto = {
  id: string;
  ownerId: string; // the item or defect it's a photo of
  commentId: string | null;
  tradeId: string | null;
  state: "processing" | "uploading" | "waiting-to-retry" | "failed" | "done";
  progress: number; // 0–100
  error: string | null;
  previewUrl: string | null;
};

type AddOptions = { ownerId: string; commentId?: string | null; source: "camera" | "gallery" };

// A defect photo that was already stamped (and maybe marked up) before the defect was saved.
export type ReadyPhoto = { id: string; processed: ProcessedPhoto; marked: Blob | null; markedThumb: Blob | null; markup: unknown };

type QueueApi = {
  photos: QueuedPhoto[];
  addFiles: (files: File[], options: AddOptions) => string[];
  addProcessed: (photos: ReadyPhoto[], options: { ownerId: string; purpose?: "logged" | "fix" }) => void;
  setTrade: (ids: string[], tradeId: string | null) => void;
  retry: (id: string) => void;
};

const QueueContext = createContext<QueueApi | null>(null);

export function usePhotoQueue(): QueueApi {
  const queue = useContext(QueueContext);
  if (!queue) throw new Error("usePhotoQueue must be inside PhotoQueueProvider");
  return queue;
}

const ENDPOINTS = { item: "/api/photos", defect: "/api/defect-photos" };

export function PhotoQueueProvider({
  projectId,
  scope,
  kind = "item",
  projectName,
  personName,
  children,
}: {
  projectId: string;
  scope: string; // a sheet id, or "defects:<project id>"
  kind?: "item" | "defect";
  projectName: string;
  personName: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [photos, setPhotos] = useState<QueuedPhoto[]>([]);
  // Files and retry counts live outside React state: they don't affect what's drawn.
  const files = useRef(new Map<string, PendingPhoto>());
  const attempts = useRef(new Map<string, number>());
  const sentTrade = useRef(new Map<string, string | null>());

  // Keep a ref of the latest list for use inside async callbacks.
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  const patch = useCallback((id: string, changes: Partial<QueuedPhoto>) => {
    setPhotos((list) => list.map((p) => (p.id === id ? { ...p, ...changes } : p)));
  }, []);

  const upload = useCallback(
    async function upload(id: string) {
      const pending = files.current.get(id);
      if (!pending) return;
      patch(id, { state: "uploading", progress: 0, error: null });

      const common = {
        id: pending.id,
        takenAt: pending.takenAt,
        takenAtSource: pending.takenAtSource,
        location: pending.location,
        width: pending.width,
        height: pending.height,
      };
      const meta =
        pending.kind === "defect"
          ? { ...common, defectId: pending.ownerId, purpose: pending.purpose ?? "logged", markup: pending.markup ?? null }
          : { ...common, itemId: pending.ownerId, commentId: pending.commentId, tradeId: pending.tradeId };
      const form = new FormData();
      form.append("meta", JSON.stringify(meta));
      form.append("stamped", pending.stamped, "stamped.jpg");
      form.append("original", pending.original, "original.jpg");
      form.append("thumb", pending.thumb, "thumb.jpg");
      if (pending.marked) form.append("marked", pending.marked, "marked.jpg");
      sentTrade.current.set(id, pending.tradeId);

      const { status, message } = await sendPhoto(ENDPOINTS[pending.kind], form, (progress) => patch(id, { progress }));
      if (status >= 200 && status < 300) {
        files.current.delete(id);
        deletePending(id);
        patch(id, { state: "done", progress: 100 });
        // A trade picked while it was uploading still needs saving (QA photos only).
        const latest = pending.tradeId;
        if (pending.kind === "item" && latest !== sentTrade.current.get(id)) setPhotoTrade(projectId, [id], latest);
        router.refresh();
        return;
      }
      if (!isRetryable(status)) {
        patch(id, { state: "failed", error: message ?? "Upload refused." });
        return;
      }
      const tries = (attempts.current.get(id) ?? 0) + 1;
      attempts.current.set(id, tries);
      const delay = retryDelay(tries);
      if (delay === null) {
        patch(id, { state: "failed", error: "Upload failed. Tap to retry." });
      } else {
        patch(id, { state: "waiting-to-retry", error: "Weak signal, retrying…" });
        setTimeout(() => upload(id), delay);
      }
    },
    [patch, projectId, router],
  );

  // Resume photos that were waiting when the page was last closed.
  useEffect(() => {
    let cancelled = false;
    loadPending(scope).then((waiting) => {
      if (cancelled || waiting.length === 0) return;
      for (const p of waiting) files.current.set(p.id, p);
      setPhotos((list) => [
        ...list,
        ...waiting
          .filter((p) => !list.some((q) => q.id === p.id))
          .map((p) => ({
            id: p.id,
            ownerId: p.ownerId,
            commentId: p.commentId,
            tradeId: p.tradeId,
            state: "uploading" as const,
            progress: 0,
            error: null,
            previewUrl: URL.createObjectURL(p.thumb),
          })),
      ]);
      waiting.forEach((p) => upload(p.id));
    });
    return () => {
      cancelled = true;
    };
  }, [scope, upload]);

  // Warn before leaving the page while photos are still uploading.
  const busy = photos.some((p) => p.state !== "done");
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  // Saved before uploading, so it survives a refresh or a closed tab.
  const start = useCallback(
    async (pending: PendingPhoto) => {
      files.current.set(pending.id, pending);
      await savePending(pending);
      upload(pending.id);
    },
    [upload],
  );

  const addFiles = useCallback(
    (picked: File[], options: AddOptions) => {
      const ids = picked.map(() => crypto.randomUUID());
      setPhotos((list) => [
        ...list,
        ...ids.map((id) => ({
          id,
          ownerId: options.ownerId,
          commentId: options.commentId ?? null,
          tradeId: null,
          state: "processing" as const,
          progress: 0,
          error: null,
          previewUrl: null,
        })),
      ]);

      // One location lookup per batch of camera photos.
      const location: Promise<PhotoLocation | null> = options.source === "camera" ? getLocation() : Promise.resolve(null);

      picked.forEach(async (file, i) => {
        const id = ids[i];
        try {
          const processed = await processPhoto(file, {
            source: options.source,
            deviceLocation: await location,
            projectName,
            personName,
          });
          patch(id, { previewUrl: URL.createObjectURL(processed.thumb) });
          await start({
            id,
            scope,
            kind,
            ownerId: options.ownerId,
            commentId: options.commentId ?? null,
            tradeId: photosRef.current.find((p) => p.id === id)?.tradeId ?? null,
            takenAt: processed.takenAt.toISOString(),
            takenAtSource: processed.takenAtSource,
            location: processed.location,
            width: processed.width,
            height: processed.height,
            stamped: processed.stamped,
            original: processed.original,
            thumb: processed.thumb,
          });
        } catch (error) {
          patch(id, { state: "failed", error: error instanceof Error ? error.message : "Couldn't read that photo." });
        }
      });
      return ids;
    },
    [kind, patch, personName, projectName, scope, start],
  );

  const addProcessed = useCallback(
    (ready: ReadyPhoto[], options: { ownerId: string; purpose?: "logged" | "fix" }) => {
      setPhotos((list) => [
        ...list,
        ...ready.map((r) => ({
          id: r.id,
          ownerId: options.ownerId,
          commentId: null,
          tradeId: null,
          state: "uploading" as const,
          progress: 0,
          error: null,
          previewUrl: URL.createObjectURL(r.markedThumb ?? r.processed.thumb),
        })),
      ]);
      for (const r of ready) {
        start({
          id: r.id,
          scope,
          kind: "defect",
          ownerId: options.ownerId,
          commentId: null,
          tradeId: null,
          purpose: options.purpose ?? "logged",
          marked: r.marked,
          markup: r.markup,
          takenAt: r.processed.takenAt.toISOString(),
          takenAtSource: r.processed.takenAtSource,
          location: r.processed.location,
          width: r.processed.width,
          height: r.processed.height,
          stamped: r.processed.stamped,
          original: r.processed.original,
          // With markup, the thumbnail shows it.
          thumb: r.markedThumb ?? r.processed.thumb,
        });
      }
    },
    [scope, start],
  );

  const setTrade = useCallback(
    (ids: string[], tradeId: string | null) => {
      setPhotos((list) => list.map((p) => (ids.includes(p.id) ? { ...p, tradeId } : p)));
      const uploaded: string[] = [];
      for (const id of ids) {
        const pending = files.current.get(id);
        if (pending) {
          // Not uploaded yet: the trade goes with the upload (or is saved after it).
          pending.tradeId = tradeId;
          updatePendingTrade(id, tradeId);
        } else {
          uploaded.push(id);
        }
      }
      if (uploaded.length) setPhotoTrade(projectId, uploaded, tradeId).then(() => router.refresh());
    },
    [projectId, router],
  );

  const retry = useCallback(
    (id: string) => {
      attempts.current.set(id, 0);
      upload(id);
    },
    [upload],
  );

  return <QueueContext value={{ photos, addFiles, addProcessed, setTrade, retry }}>{children}</QueueContext>;
}
