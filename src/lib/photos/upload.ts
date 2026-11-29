import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type PhotoLocation, resolveTakenAt, stampText } from "./stamp";

// Shared by the QA photo and defect photo upload routes, so the stamp and evidence
// rules live in one place. Who took a photo and which project it's on always come
// from the login and the database, never from what the browser sends.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export type CommonMeta = {
  id: string;
  takenAt: string;
  takenAtSource: "exif" | "upload"; // where the browser got the time from
  location: PhotoLocation;
  width: number;
  height: number;
};

export function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// Parses the "meta" field and checks the parts every photo has.
export function readMeta<T extends CommonMeta>(raw: FormDataEntryValue | null): T | null {
  if (typeof raw !== "string") return null;
  try {
    const m = JSON.parse(raw) as T;
    if (!isUuid(m.id)) return null;
    if (Number.isNaN(new Date(m.takenAt).getTime())) return null;
    const loc = m.location;
    if (loc.status === "ok") {
      if (Math.abs(loc.latitude) > 90 || Math.abs(loc.longitude) > 180) return null;
    } else if (loc.status !== "denied" && loc.status !== "unavailable") {
      return null;
    }
    return m;
  } catch {
    return null;
  }
}

// The named files, or null if any required one is missing or too big.
export function readFiles(form: FormData, required: string[], optional: string[] = []): Record<string, Blob> | null {
  const files: Record<string, Blob> = {};
  for (const name of [...required, ...optional]) {
    const file = form.get(name);
    if (file === null && optional.includes(name)) continue;
    if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_FILE_BYTES) return null;
    files[name] = file;
  }
  return files;
}

export async function personName(supabase: SupabaseClient, userId: string): Promise<string> {
  const { data } = await supabase.from("profiles").select("full_name, email").eq("id", userId).single();
  return data?.full_name || data?.email || "Unknown";
}

// The evidence columns for a new photo row. The stamp text is rebuilt here with
// the same function the browser used to draw it.
export function evidence(meta: CommonMeta, details: { projectName: string; personName: string; userId: string }) {
  const resolved = resolveTakenAt(new Date(meta.takenAt), new Date());
  const takenAt = resolved.takenAt;
  // Only call it the photo's own time if the browser read it from the photo and it's believable.
  const source = resolved.source === "exif" && meta.takenAtSource === "exif" ? "exif" : "upload";
  const location = meta.location;
  return {
    taken_at: takenAt.toISOString(),
    taken_at_source: source,
    uploaded_by: details.userId,
    latitude: location.status === "ok" ? location.latitude : null,
    longitude: location.status === "ok" ? location.longitude : null,
    accuracy_m: location.status === "ok" ? location.accuracy : null,
    location_status: location.status,
    stamp_text: stampText({ takenAt, location, projectName: details.projectName, personName: details.personName }),
    width: Math.round(meta.width) || null,
    height: Math.round(meta.height) || null,
  };
}

// Uploads the files as the logged-in person. One that's already there (from an
// earlier try) is fine. Returns an error response, or null when all went up.
export async function uploadFiles(
  supabase: SupabaseClient,
  bucket: string,
  paths: Record<string, string>,
  files: Record<string, Blob>,
): Promise<NextResponse | null> {
  for (const [variant, file] of Object.entries(files)) {
    const { error } = await supabase.storage.from(bucket).upload(paths[variant], file, { contentType: "image/jpeg", upsert: false });
    if (error && !/exists|duplicate/i.test(error.message)) {
      return bad(`Upload failed, will retry: ${error.message}`, 502);
    }
  }
  return null;
}

// Turns a database error on insert into a message for the person.
export function insertError(error: { code?: string; message: string }, what: string) {
  if (error.code === "42501") return bad(`You can't add photos to this ${what}.`, 403);
  if (error.code === "P0001") return bad(error.message);
  if (error.code === "23505") return bad("That photo belongs to someone else.", 409);
  return bad(`Couldn't save the photo: ${error.message}`, 500);
}
