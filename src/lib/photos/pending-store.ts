// A tiny IndexedDB store for photos waiting to upload, so a refresh or closed tab
// doesn't lose them. Not an offline mode: they upload as soon as the sheet is open.

export type PendingPhoto = {
  id: string;
  sheetId: string;
  itemId: string;
  commentId: string | null;
  tradeId: string | null;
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

export async function loadPending(sheetId: string): Promise<PendingPhoto[]> {
  try {
    const all = await run<PendingPhoto[]>("readonly", (s) => s.getAll());
    return all.filter((p) => p.sheetId === sheetId);
  } catch {
    return [];
  }
}
