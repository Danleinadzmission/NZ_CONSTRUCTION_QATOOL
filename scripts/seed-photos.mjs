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
