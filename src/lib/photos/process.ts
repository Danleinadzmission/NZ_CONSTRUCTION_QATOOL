// Runs in the browser: turns a picked or captured photo into the three files we
// upload (stamped, unstamped original, thumbnail), all resized and compressed.
import { type PhotoLocation, resolveTakenAt, stampLines } from "./stamp";

const LONG_EDGE = 2000;
const THUMB_EDGE = 400;

export type ProcessedPhoto = {
  stamped: Blob;
  original: Blob;
  thumb: Blob;
  width: number;
  height: number;
  takenAt: Date;
  takenAtSource: "exif" | "upload";
  location: PhotoLocation;
};

// Asks for the phone's location (the browser asks permission the first time).
// Never throws: a refusal or timeout just means "Location unavailable".
export function getLocation(timeoutMs = 8000): Promise<PhotoLocation> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve({ status: "unavailable" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          status: "ok",
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
        }),
      (err) => resolve({ status: err.code === err.PERMISSION_DENIED ? "denied" : "unavailable" }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}

type Exif = { takenAt: Date | null; location: PhotoLocation | null };

async function readExif(file: File): Promise<Exif> {
  try {
    const exifr = (await import("exifr")).default;
    const data = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate"], gps: true });
    const takenAt: Date | null = data?.DateTimeOriginal ?? data?.CreateDate ?? null;
    const location: PhotoLocation | null =
      typeof data?.latitude === "number" && typeof data?.longitude === "number"
        ? { status: "ok", latitude: data.latitude, longitude: data.longitude, accuracy: null }
        : null;
    return { takenAt: takenAt instanceof Date ? takenAt : null, location };
  } catch {
    return { takenAt: null, location: null };
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't compress the photo."))), "image/jpeg", quality),
  );
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't process photos.");
  return { canvas, ctx };
}

// Draws the stamp as a dark strip along the bottom, shrinking the text to fit.
function drawStamp(ctx: CanvasRenderingContext2D, width: number, height: number, lines: string[]) {
  let fontSize = Math.max(14, Math.round(Math.min(width, height) * 0.028));
  const font = (size: number) => `600 ${size}px system-ui, -apple-system, "Segoe UI", Arial, sans-serif`;
  const padding = () => Math.round(fontSize * 0.6);
  ctx.font = font(fontSize);
  while (fontSize > 10 && Math.max(...lines.map((l) => ctx.measureText(l).width)) > width - padding() * 2) {
    fontSize -= 1;
    ctx.font = font(fontSize);
  }
  const lineHeight = Math.round(fontSize * 1.35);
  const stripHeight = lineHeight * lines.length + padding() * 2;
  ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
  ctx.fillRect(0, height - stripHeight, width, stripHeight);
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";
  lines.forEach((line, i) => ctx.fillText(line, padding(), height - stripHeight + padding() + i * lineHeight));
}

// source "camera": GPS from the phone now. "gallery": GPS from the photo's own data, if any.
export async function processPhoto(
  file: File,
  options: { source: "camera" | "gallery"; deviceLocation: PhotoLocation | null; projectName: string; personName: string },
): Promise<ProcessedPhoto> {
  const exif = await readExif(file);
  const { takenAt, source: takenAtSource } = resolveTakenAt(exif.takenAt, new Date());
  const location: PhotoLocation =
    options.source === "camera"
      ? (options.deviceLocation ?? { status: "unavailable" })
      : (exif.location ?? { status: "unavailable" });

  // "from-image" applies the phone's rotation so portrait photos stay upright.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const { canvas, ctx } = canvasOf(width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const original = await toJpeg(canvas, 0.85);

  drawStamp(ctx, width, height, stampLines({ takenAt, location, projectName: options.projectName, personName: options.personName }));
  const stamped = await toJpeg(canvas, 0.85);

  const thumbScale = THUMB_EDGE / Math.max(width, height);
  const thumbCanvas = canvasOf(Math.round(width * thumbScale), Math.round(height * thumbScale));
  thumbCanvas.ctx.drawImage(canvas, 0, 0, thumbCanvas.canvas.width, thumbCanvas.canvas.height);
  const thumb = await toJpeg(thumbCanvas.canvas, 0.75);

  return { stamped, original, thumb, width, height, takenAt, takenAtSource, location };
}
