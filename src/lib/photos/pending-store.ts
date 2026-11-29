// A tiny IndexedDB store for photos waiting to upload, so a refresh or closed tab
// doesn't lose them. Not an offline mode: they upload as soon as the sheet is open.

export type PendingPhoto = {
  id: string;
  // Which page's queue it belongs to: a sheet id, or "defects:<project id>".
  scope: string;
  // What it's a photo of: a QA item, or a defect.
  kind: "item" | "defect";
  ownerId: string;
  commentId: string | null;
  tradeId: string | null;
  // Defect photos only: "logged" or "fix", and the marked-up copy and its shapes.
  purpose?: "logged" | "fix";
  marked?: Blob | null;
  markup?: unknown;
  takenAt: string;
  takenAtSource: "exif" | "upload";
  location: unknown;
  width: number;
  height: number;
  stamped: Blob;
  original: Blob;
  thumb: Blob;
};

const DB_NAME = "site-qa";
const STORE = "pending-photos";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = action(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function savePending(photo: PendingPhoto) {
  try {
    await run("readwrite", (s) => s.put(photo));
  } catch {
    // Private browsing can block IndexedDB. The upload still goes ahead from memory.
  }
}

export async function deletePending(id: string) {
  try {
    await run("readwrite", (s) => s.delete(id));
  } catch {
    /* nothing to clean up */
  }
}

export async function updatePendingTrade(id: string, tradeId: string | null) {
  try {
    const photo = await run<PendingPhoto | undefined>("readonly", (s) => s.get(id));
    if (photo) await savePending({ ...photo, tradeId });
  } catch {
    /* ignore */
  }
}

export async function loadPending(scope: string): Promise<PendingPhoto[]> {
  try {
    const all = await run<(PendingPhoto & { sheetId?: string; itemId?: string })[]>("readonly", (s) => s.getAll());
    // Photos saved before stage 6 have sheetId and itemId instead of scope and owner.
    return all
      .map((p) => (p.scope ? p : { ...p, scope: p.sheetId ?? "", kind: "item" as const, ownerId: p.itemId ?? "" }))
      .filter((p) => p.scope === scope);
  } catch {
    return [];
  }
}
