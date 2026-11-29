export const PHOTO_BUCKET = "qa-photos";
export const PHOTO_VARIANTS = ["stamped", "original", "thumb"] as const;
export type PhotoVariant = (typeof PHOTO_VARIANTS)[number];

// Storage layout: {company}/{project}/{item}/{photo}/{variant}.jpg
export function photoPath(
  ids: { companyId: string; projectId: string; itemId: string; photoId: string },
  variant: PhotoVariant,
): string {
  return `${ids.companyId}/${ids.projectId}/${ids.itemId}/${ids.photoId}/${variant}.jpg`;
}

// Where the browser loads a photo from (our own server checks permission first).
export function photoUrl(photoId: string, variant: PhotoVariant = "stamped"): string {
  return `/api/photos/${photoId}/${variant}`;
}
