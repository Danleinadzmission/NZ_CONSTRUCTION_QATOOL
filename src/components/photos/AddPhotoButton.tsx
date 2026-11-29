"use client";

import { useRef, useState } from "react";

// "+ Photo". On a phone: Take photo (opens the camera) or Choose photos (gallery).
// On a laptop the file picker opens straight away.
export function AddPhotoButton({
  onFiles,
  label = "+ Photo",
  compact = false,
}: {
  onFiles: (files: File[], source: "camera" | "gallery") => void;
  label?: string;
  compact?: boolean;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);

  function picked(input: HTMLInputElement | null, source: "camera" | "gallery") {
    const files = Array.from(input?.files ?? []).filter((f) => f.type.startsWith("image/") || f.type === "");
    if (input) input.value = ""; // so the same photo can be picked again
    setOpen(false);
    if (files.length) onFiles(files, source);
  }

  const button = compact
    ? "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
    : "rounded-lg border border-teal-700 bg-white px-4 py-2.5 text-sm font-semibold text-teal-800";

  return (
    <span className="relative inline-block">
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => picked(e.currentTarget, "camera")}
        data-testid="photo-camera-input"
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => picked(e.currentTarget, "gallery")}
        data-testid="photo-gallery-input"
      />
      {/* Phones and tablets: choose camera or gallery */}
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={`${button} lg:hidden`}>
        {label}
      </button>
      {/* Laptop: straight to the file picker */}
      <button type="button" onClick={() => gallery.current?.click()} className={`${button} hidden lg:inline-block`}>
        {label === "+ Photo" ? "+ Add photos" : label}
      </button>
      {open && (
        <span className="absolute left-0 top-full z-20 mt-1 flex w-48 flex-col overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-slate-200 lg:hidden">
          <button type="button" onClick={() => camera.current?.click()} className="px-4 py-3 text-left text-sm hover:bg-slate-50">
            📷 Take photo
          </button>
          <button type="button" onClick={() => gallery.current?.click()} className="border-t border-slate-100 px-4 py-3 text-left text-sm hover:bg-slate-50">
            🖼 Choose photos
          </button>
        </span>
      )}
    </span>
  );
}
