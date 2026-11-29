import { type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// A photo on a secure defect list link (works logged out). shared_defect_photo
// checks the link is valid and the photo is on a defect in that list, and only
// then gives the file's path; the file is then fetched with the secret key.
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/shared/defects/[token]/photos/[photoId]/[variant]">) {
  const { token, photoId, variant } = await params;
  if (variant !== "full" && variant !== "thumb") return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data } = await supabase.rpc("shared_defect_photo", { link_token: token, target_photo_id: photoId, variant });
  const found = (data as { bucket: string; path: string }[] | null)?.[0];
  if (!found) return new Response("Not found", { status: 404 });

  const { data: file } = await createAdminClient().storage.from(found.bucket).download(found.path);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(file, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "Referrer-Policy": "no-referrer" },
  });
}
