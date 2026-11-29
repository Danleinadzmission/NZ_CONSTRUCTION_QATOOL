"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { setPhotoTrade } from "@/app/(app)/projects/[projectId]/sheets/photo-actions";
import { type PendingPhoto, deletePending, loadPending, savePending, updatePendingTrade } from "@/lib/photos/pending-store";
import { getLocation, processPhoto } from "@/lib/photos/process";
import { isRetryable, retryDelay } from "@/lib/photos/retry";
import type { PhotoLocation } from "@/lib/photos/stamp";

// Uploads photos for a whole sheet in the background: closing an item doesn't stop
// them, failures retry on their own, and waiting photos survive a page refresh.

export type QueuedPhoto = {
  id: string;
  itemId: string;
  commentId: string | null;
  tradeId: string | null;
  state: "processing" | "uploading" | "waiting-to-retry" | "failed" | "done";
  progress: number; // 0–100
  error: string | null;
  previewUrl: string | null;
};

type AddOptions = { itemId: string; commentId?: string | null; source: "camera" | "gallery" };

type QueueApi = {
  photos: QueuedPhoto[];
  addFiles: (files: File[], options: AddOptions) => string[];
  setTrade: (ids: string[], tradeId: string | null) => void;
  retry: (id: string) => void;
};

const QueueContext = createContext<QueueApi | null>(null);

export function usePhotoQueue(): QueueApi {
  const queue = useContext(QueueContext);
  if (!queue) throw new Error("usePhotoQueue must be inside PhotoQueueProvider");
  return queue;
}

export function PhotoQueueProvider({
  projectId,
  sheetId,
  projectName,
  personName,
  children,
}: {
  projectId: string;
  sheetId: string;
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
    function upload(id: string) {
      const pending = files.current.get(id);
      if (!pending) return;
      patch(id, { state: "uploading", progress: 0, error: null });

      const form = new FormData();
      form.append(
        "meta",
        JSON.stringify({
          id: pending.id,
          itemId: pending.itemId,
          commentId: pending.commentId,
          tradeId: pending.tradeId,
          takenAt: pending.takenAt,
          takenAtSource: pending.takenAtSource,
          location: pending.location,
          width: pending.width,
          height: pending.height,
        }),
      );
      form.append("stamped", pending.stamped, "stamped.jpg");
      form.append("original", pending.original, "original.jpg");
      form.append("thumb", pending.thumb, "thumb.jpg");
      sentTrade.current.set(id, pending.tradeId);

      // XMLHttpRequest (not fetch) so we can show upload progress.
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/photos");
      xhr.timeout = 120_000;
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) patch(id, { progress: Math.round((e.loaded / e.total) * 100) });
      };
      const finished = (status: number, message: string | null) => {
        if (status >= 200 && status < 300) {
          files.current.delete(id);
          deletePending(id);
          patch(id, { state: "done", progress: 100 });
          // A trade picked while it was uploading still needs saving.
          const latest = pending.tradeId;
          if (latest !== sentTrade.current.get(id)) setPhotoTrade(projectId, [id], latest);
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
      };
      xhr.onload = () => {
        let message: string | null = null;
        try {
          message = JSON.parse(xhr.responseText).error ?? null;
        } catch {
          /* not JSON */
        }
        finished(xhr.status, message);
      };
      xhr.onerror = () => finished(0, null);
      xhr.ontimeout = () => finished(0, null);
      xhr.send(form);
    },
    [patch, projectId, router],
  );

  // Resume photos that were waiting when the page was last closed.
  useEffect(() => {
    let cancelled = false;
    loadPending(sheetId).then((waiting) => {
      if (cancelled || waiting.length === 0) return;
      for (const p of waiting) files.current.set(p.id, p);
      setPhotos((list) => [
        ...list,
        ...waiting
          .filter((p) => !list.some((q) => q.id === p.id))
          .map((p) => ({
            id: p.id,
            itemId: p.itemId,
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
  }, [sheetId, upload]);

  // Warn before leaving the page while photos are still uploading.
  const busy = photos.some((p) => p.state !== "done");
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const addFiles = useCallback(
    (picked: File[], options: AddOptions) => {
      const ids = picked.map(() => crypto.randomUUID());
      setPhotos((list) => [
        ...list,
        ...ids.map((id) => ({
          id,
          itemId: options.itemId,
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
          const pending: PendingPhoto = {
            id,
            sheetId,
            itemId: options.itemId,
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
          };
          files.current.set(id, pending);
          // Saved before uploading, so it survives a refresh or a closed tab.
          await savePending(pending);
          patch(id, { previewUrl: URL.createObjectURL(processed.thumb) });
          upload(id);
        } catch (error) {
          patch(id, { state: "failed", error: error instanceof Error ? error.message : "Couldn't read that photo." });
        }
      });
      return ids;
    },
    [patch, personName, projectName, sheetId, upload],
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

  return <QueueContext value={{ photos, addFiles, setTrade, retry }}>{children}</QueueContext>;
}
