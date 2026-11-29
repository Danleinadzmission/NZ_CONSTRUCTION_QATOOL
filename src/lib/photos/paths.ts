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

// Defect photos: their own private bucket, {company}/{project}/{defect}/{photo}/{variant}.jpg
export const DEFECT_PHOTO_BUCKET = "defect-photos";
export const DEFECT_PHOTO_VARIANTS = ["full", "stamped", "original", "thumb", "marked"] as const;
export type DefectPhotoVariant = (typeof DEFECT_PHOTO_VARIANTS)[number];

export function defectPhotoPath(
  ids: { companyId: string; projectId: string; defectId: string; photoId: string },
  variant: "stamped" | "original" | "thumb" | "marked",
): string {
  return `${ids.companyId}/${ids.projectId}/${ids.defectId}/${ids.photoId}/${variant}.jpg`;
}

// "full" is the marked-up copy if there is one, otherwise the stamped one.
export function defectPhotoUrl(photoId: string, variant: DefectPhotoVariant = "full"): string {
  return `/api/defect-photos/${photoId}/${variant}`;
}
