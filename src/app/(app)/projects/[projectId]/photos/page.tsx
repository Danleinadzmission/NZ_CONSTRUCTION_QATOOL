import Link from "next/link";
import { formatNzDate, formatNzTime } from "@/lib/format";
import { photoUrl } from "@/lib/photos/paths";
import { PHOTO_COLUMNS, toSheetPhoto } from "@/lib/qa/data";
import { getSheetFormOptions } from "@/lib/qa/options";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Photos" };

const PAGE_SIZE = 200;

// NZ day boundaries for the date filter: "2026-12-04" -> midnight NZ time, as UTC.
function nzDayStart(day: string): string {
  const probe = new Date(`${day}T12:00:00Z`);
  const offset = new Intl.DateTimeFormat("en-NZ", { timeZone: "Pacific/Auckland", timeZoneName: "longOffset" })
    .formatToParts(probe)
    .find((p) => p.type === "timeZoneName")
    ?.value.replace("GMT", "") || "+13:00";
  return new Date(`${day}T00:00:00${offset}`).toISOString();
}

function nextDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Every photo on the project, newest first. RLS limits it to items this person can see.
export default async function PhotosPage({ params, searchParams }: PageProps<"/projects/[projectId]/photos">) {
  const { projectId } = await params;
  const q = await searchParams;
  const pick = (key: string) => (typeof q[key] === "string" && q[key] ? (q[key] as string) : "");
  const filters = { trade: pick("trade"), sheet: pick("sheet"), person: pick("person"), from: pick("from"), to: pick("to") };
  const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

  const supabase = await createClient();
  let query = supabase
    .from("qa_photos")
    .select(`${PHOTO_COLUMNS}, qa_items(title), qa_sheets(name)`)
    .eq("project_id", projectId)
    .eq("status", "ready")
    .is("removed_at", null)
    .order("taken_at", { ascending: false })
    .limit(PAGE_SIZE);
  if (filters.trade) query = query.eq("project_trade_id", filters.trade);
  if (filters.sheet) query = query.eq("sheet_id", filters.sheet);
  if (filters.person) query = query.eq("uploaded_by", filters.person);
  if (isDay(filters.from)) query = query.gte("taken_at", nzDayStart(filters.from));
  if (isDay(filters.to)) query = query.lt("taken_at", nzDayStart(nextDay(filters.to)));

  const [{ data }, options, { data: sheets }] = await Promise.all([
    query,
    getSheetFormOptions(projectId),
    supabase.from("qa_sheets").select("id, name").eq("project_id", projectId).order("name"),
  ]);
  const photos = (data ?? []).map((row) => ({
    ...toSheetPhoto(row),
    itemTitle: one(row.qa_items)?.title ?? "",
    sheetName: one(row.qa_sheets)?.name ?? "",
  }));
  const tradeName = (id: string | null) => options.trades.find((t) => t.value === id)?.label.split(" – ")[0];
  const select = "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">Photos</h2>

      <form className="flex flex-wrap items-end gap-2">
        <select name="trade" defaultValue={filters.trade} aria-label="Trade" className={select}>
          <option value="">Any trade</option>
          {options.trades.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <select name="sheet" defaultValue={filters.sheet} aria-label="Sheet" className={select}>
          <option value="">Any sheet</option>
          {(sheets ?? []).map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <select name="person" defaultValue={filters.person} aria-label="Taken by" className={select}>
          <option value="">Anyone</option>
          {options.people.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
        <label className="text-xs text-slate-600">
          From
          <input type="date" name="from" defaultValue={filters.from} className={`${select} block`} />
        </label>
        <label className="text-xs text-slate-600">
          To
          <input type="date" name="to" defaultValue={filters.to} className={`${select} block`} />
        </label>
        <button className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white">Filter</button>
        {filtered && (
          <Link href={`/projects/${projectId}/photos`} className="self-center text-sm text-teal-700 underline">Clear</Link>
        )}
      </form>

      <p className="text-sm text-slate-600">
        {photos.length} {photos.length === 1 ? "photo" : "photos"}
        {photos.length === PAGE_SIZE ? " (newest shown; narrow the filters to see older ones)" : ""}
      </p>

      {photos.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          {filtered ? "No photos match these filters." : "No photos on this project yet."}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo) => (
            <li key={photo.id}>
              <Link
                href={`/projects/${projectId}/sheets/${photo.sheet_id}?item=${photo.item_id}`}
                className="block overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
              >
                <span className="relative block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API */}
                  <img src={photoUrl(photo.id, "thumb")} alt={photo.itemTitle} className="aspect-square w-full object-cover" />
                  {tradeName(photo.project_trade_id) && (
                    <span className="absolute left-1.5 top-1.5 rounded bg-teal-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {tradeName(photo.project_trade_id)}
                    </span>
                  )}
                </span>
                <span className="block p-2 text-xs">
                  <span className="block truncate font-medium text-slate-900">{photo.itemTitle}</span>
                  <span className="block truncate text-slate-600">{photo.sheetName}</span>
                  <span className="block text-slate-500">
                    {formatNzDate(new Date(photo.taken_at))}, {formatNzTime(photo.taken_at)} · {photo.uploaded_by_name}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
