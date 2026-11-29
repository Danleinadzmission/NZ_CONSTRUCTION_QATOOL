// Adds sample photos to the "Ground floor slab" sheet for local development.
// Runs after `supabase db reset` (see `npm run db:reset`). Uses the secret key, so
// it's for local seed data only.
//
// The images are simple drawings, not real photos, but they're stamped and stored
// exactly like photos taken in the app.
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import sharp from "sharp";

config({ path: ".env.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("seed-photos: missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

const COMPANY = "c0000000-0000-0000-0000-000000000001";
const PROJECT = "b0000000-0000-0000-0000-000000000001";
const SHEET = "90000000-0000-0000-0000-000000000001";
const MIKE = "a0000000-0000-0000-0000-000000000002";
const SINA = "a0000000-0000-0000-0000-000000000005";
const IRONCLAD = "e0000000-0000-0000-0000-000000000003";
const SPARKLINE = "e0000000-0000-0000-0000-000000000001";

const day = 24 * 60 * 60 * 1000;
const now = Date.now();
// Same wording as src/lib/photos/stamp.ts.
const nz = (date) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-NZ", {
      timeZone: "Pacific/Auckland",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}${parts.dayPeriod.toLowerCase()} ${parts.timeZoneName}`;
};
const where = (lat, lng, acc) => (lat === null ? "Location unavailable" : `${lat.toFixed(5)}, ${lng.toFixed(5)} (±${acc}m)`);

const photos = [
  { id: "95000000-0000-0000-0000-000000000001", item: "92000000-0000-0000-0000-000000000005", by: MIKE, name: "Mike Manager",
    trade: IRONCLAD, at: now - 2 * day, lat: -36.85612, lng: 174.74705, acc: 8, colour: "#8a8478", label: "Cover 35mm at C3" },
  { id: "95000000-0000-0000-0000-000000000002", item: "92000000-0000-0000-0000-000000000005", by: MIKE, name: "Mike Manager",
    trade: IRONCLAD, at: now - 1 * day, lat: -36.85615, lng: 174.74711, acc: 6, colour: "#7d8a78", label: "Chairs added, 55mm" },
  { id: "95000000-0000-0000-0000-000000000003", item: "92000000-0000-0000-0000-000000000006", by: MIKE, name: "Mike Manager",
    trade: IRONCLAD, at: now - 3 * 60 * 60 * 1000, lat: -36.8561, lng: 174.74698, acc: 11, colour: "#80786c", label: "Lap 150mm, east bay" },
  { id: "95000000-0000-0000-0000-000000000004", item: "92000000-0000-0000-0000-000000000010", by: SINA, name: "Sina Site",
    trade: SPARKLINE, at: now - 90 * 60 * 1000, lat: null, lng: null, acc: null, colour: "#6f7c86", label: "Conduits tied" },
];

async function image(photo, stampLines, width, height) {
  // A concrete-grey background with a reo grid and a caption.
  const grid = Array.from({ length: 12 }, (_, i) =>
    `<line x1="${i * 140}" y1="0" x2="${i * 140 - 300}" y2="${height}" stroke="#3b3b3b" stroke-width="10"/>` +
    `<line x1="0" y1="${i * 110}" x2="${width}" y2="${i * 110 + 200}" stroke="#4a4a4a" stroke-width="8"/>`,
  ).join("");
  const plain = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="${photo.colour}"/>${grid}
    <text x="60" y="120" font-family="DejaVu Sans, sans-serif" font-size="64" font-weight="bold" fill="#ffffff" opacity="0.9">${photo.label}</text>
    <text x="60" y="190" font-family="DejaVu Sans, sans-serif" font-size="34" fill="#ffffff" opacity="0.8">Sample photo (seed data)</text>
  </svg>`;
  const strip = 120;
  const stamp = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="${height - strip}" width="${width}" height="${strip}" fill="rgba(0,0,0,0.72)"/>
    <text x="24" y="${height - strip + 48}" font-family="DejaVu Sans, sans-serif" font-size="34" font-weight="600" fill="#fff">${stampLines[0]}</text>
    <text x="24" y="${height - strip + 96}" font-family="DejaVu Sans, sans-serif" font-size="34" font-weight="600" fill="#fff">${stampLines[1]}</text>
  </svg>`;
  const original = await sharp(Buffer.from(plain)).jpeg({ quality: 82 }).toBuffer();
  const stamped = await sharp(original).composite([{ input: Buffer.from(stamp) }]).jpeg({ quality: 82 }).toBuffer();
  const thumb = await sharp(stamped).resize(400).jpeg({ quality: 75 }).toBuffer();
  return { original, stamped, thumb };
}

for (const photo of photos) {
  const width = 1600;
  const height = 1200;
  const lines = [`${nz(new Date(photo.at))} · ${where(photo.lat, photo.lng, photo.acc)}`, `Ponsonby Office Fit-out · ${photo.name}`];
  const files = await image(photo, lines, width, height);
  const base = `${COMPANY}/${PROJECT}/${photo.item}/${photo.id}`;

  for (const [variant, body] of Object.entries(files)) {
    const { error } = await supabase.storage.from("qa-photos").upload(`${base}/${variant}.jpg`, body, { contentType: "image/jpeg", upsert: true });
    if (error) throw new Error(`seed-photos: upload failed: ${error.message}`);
  }
  const { error } = await supabase.from("qa_photos").upsert({
    id: photo.id,
    item_id: photo.item,
    sheet_id: SHEET,
    project_id: PROJECT,
    company_id: COMPANY,
    project_trade_id: photo.trade,
    taken_at: new Date(photo.at).toISOString(),
    taken_at_source: "exif",
    uploaded_at: new Date(photo.at + 60_000).toISOString(),
    uploaded_by: photo.by,
    latitude: photo.lat,
    longitude: photo.lng,
    accuracy_m: photo.acc,
    location_status: photo.lat === null ? "unavailable" : "ok",
    stamp_text: lines.join("\n"),
    stamped_path: `${base}/stamped.jpg`,
    original_path: `${base}/original.jpg`,
    thumb_path: `${base}/thumb.jpg`,
    width,
    height,
    status: "ready",
  });
  if (error) throw new Error(`seed-photos: ${error.message}`);
}
console.log(`seed-photos: added ${photos.length} sample photos to Ground floor slab`);

// Defect photos (stage 6). Their rows are in supabase/seed.sql; this makes the files.
const { data: defectPhotos, error: defectError } = await supabase
  .from("defect_photos")
  .select("id, stamp_text, stamped_path, original_path, thumb_path, marked_path, markup, purpose, defects(description)")
  .order("id");
if (defectError) throw new Error(`seed-photos: ${defectError.message}`);

// The same shapes the app draws (src/lib/photos/markup.ts), as SVG, in red.
function markupSvg(shapes, width, height) {
  const scale = Math.min(width, height);
  const line = Math.max(4, Math.round(scale * 0.008));
  const parts = (shapes ?? []).map((s) => {
    if (s.type === "circle") {
      return `<circle cx="${s.x * width}" cy="${s.y * height}" r="${s.r * scale}" fill="none" stroke="#ef4444" stroke-width="${line}"/>`;
    }
    if (s.type === "arrow") {
      const [x1, y1, x2, y2] = [s.x1 * width, s.y1 * height, s.x2 * width, s.y2 * height];
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = scale * 0.04;
      const a = (d) => `${x2 - head * Math.cos(angle + d)},${y2 - head * Math.sin(angle + d)}`;
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ef4444" stroke-width="${line}" stroke-linecap="round"/>` +
        `<polyline points="${a(0.5)} ${x2},${y2} ${a(-0.5)}" fill="none" stroke="#ef4444" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    return "";
  });
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${parts.join("")}</svg>`;
}

const escapeXml = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
for (const [i, row] of (defectPhotos ?? []).entries()) {
  const width = 1600;
  const height = 1200;
  const description = (Array.isArray(row.defects) ? row.defects[0] : row.defects)?.description ?? "Defect";
  const label = escapeXml(row.purpose === "fix" ? `Fixed: ${description}` : description);
  const files = await image(
    { colour: ["#8a8478", "#7d8a78", "#80786c", "#6f7c86", "#857a6e", "#7a7f86", "#6e8a7d"][i % 7], label },
    row.stamp_text.split("\n").map(escapeXml),
    width,
    height,
  );
  const upload = async (path, body) => {
    const { error } = await supabase.storage.from("defect-photos").upload(path, body, { contentType: "image/jpeg", upsert: true });
    if (error) throw new Error(`seed-photos: upload failed: ${error.message}`);
  };
  await upload(row.stamped_path, files.stamped);
  await upload(row.original_path, files.original);
  if (row.marked_path) {
    const marked = await sharp(files.stamped)
      .composite([{ input: Buffer.from(markupSvg(row.markup, width, height)) }])
      .jpeg({ quality: 82 })
      .toBuffer();
    await upload(row.marked_path, marked);
    await upload(row.thumb_path, await sharp(marked).resize(400).jpeg({ quality: 75 }).toBuffer());
  } else {
    await upload(row.thumb_path, files.thumb);
  }
}
console.log(`seed-photos: added ${defectPhotos?.length ?? 0} sample photos to the Hamilton defects`);
