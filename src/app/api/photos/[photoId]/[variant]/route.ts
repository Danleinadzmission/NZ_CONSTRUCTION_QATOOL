import { type NextRequest } from "next/server";
import { PHOTO_BUCKET, PHOTO_VARIANTS, type PhotoVariant } from "@/lib/photos/paths";
import { createClient } from "@/lib/supabase/server";

// Streams a photo to the browser, after checking (via RLS and the storage
// policies) that this person can see the item it belongs to.
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/photos/[photoId]/[variant]">) {
  const { photoId, variant } = await params;
  if (!PHOTO_VARIANTS.includes(variant as PhotoVariant)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: photo } = await supabase
    .from("qa_photos")
    .select("stamped_path, original_path, thumb_path")
    .eq("id", photoId)
    .maybeSingle();
  if (!photo) return new Response("Not found", { status: 404 });

  const path = { stamped: photo.stamped_path, original: photo.original_path, thumb: photo.thumb_path }[variant as PhotoVariant];
  const { data: file, error } = await supabase.storage.from(PHOTO_BUCKET).download(path);
  if (error || !file) return new Response("Not found", { status: 404 });

  return new Response(file, {
    headers: {
      "Content-Type": "image/jpeg",
      // Photos never change once saved, but they're private: only this browser may cache them.
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}
