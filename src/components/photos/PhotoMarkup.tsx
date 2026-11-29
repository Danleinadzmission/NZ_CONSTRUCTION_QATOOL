"use client";

import { useEffect, useRef, useState } from "react";
import { type MarkupShape, type MarkupTool, circleFromDrag, drawShapes, isTooSmall } from "@/lib/photos/markup";

const TOOLS: { tool: MarkupTool; label: string }[] = [
  { tool: "arrow", label: "Arrow" },
  { tool: "circle", label: "Circle" },
  { tool: "line", label: "Freehand" },
];

// Full-screen markup on a stamped photo: arrows, circles and freehand, in red.
// Works with a finger, a pen or a mouse.
export function PhotoMarkup({
  photo,
  initial,
  onSave,
  onCancel,
}: {
  photo: Blob; // the stamped photo
  initial: MarkupShape[];
  onSave: (shapes: MarkupShape[]) => void;
  onCancel: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [tool, setTool] = useState<MarkupTool>("arrow");
  const [shapes, setShapes] = useState<MarkupShape[]>(initial);
  const [drawing, setDrawing] = useState<MarkupShape | null>(null);
  const start = useRef<[number, number] | null>(null);

  useEffect(() => {
    let bitmap: ImageBitmap | null = null;
    createImageBitmap(photo).then((b) => {
      bitmap = b;
      setImage(b);
    });
    return () => bitmap?.close();
  }, [photo]);

  // Redraw the photo and every shape whenever something changes.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !image) return;
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    drawShapes(ctx, drawing ? [...shapes, drawing] : shapes, c.width, c.height);
  }, [image, shapes, drawing]);

  // Where the pointer is, as a fraction of the photo.
  function point(e: React.PointerEvent): [number, number] {
    const box = canvas.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)), Math.min(1, Math.max(0, (e.clientY - box.top) / box.height))];
  }

  function shapeTo(end: [number, number], previous: MarkupShape | null): MarkupShape {
    const s = start.current!;
    if (tool === "circle") return circleFromDrag(s, end, image!.width, image!.height);
    if (tool === "arrow") return { type: "arrow", x1: s[0], y1: s[1], x2: end[0], y2: end[1] };
    const points = previous?.type === "line" ? previous.points : [s];
    return { type: "line", points: [...points, end] };
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Mark up photo" className="fixed inset-0 z-[60] flex flex-col bg-black text-white">
      <div className="flex items-center justify-between gap-2 p-3">
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-sm font-semibold ring-1 ring-white/40">
          Cancel
        </button>
        <span className="text-sm text-slate-300">Draw on the photo</span>
        <button type="button" onClick={() => onSave(shapes)} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold">
          Save markup
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-2">
        <canvas
          ref={canvas}
          data-testid="markup-canvas"
          aria-label="Photo to mark up"
          className="max-h-full max-w-full touch-none object-contain"
          onPointerDown={(e) => {
            if (!image) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = point(e);
            setDrawing(null);
          }}
          onPointerMove={(e) => {
            if (!start.current) return;
            const end = point(e);
            setDrawing((prev) => shapeTo(end, prev));
          }}
          onPointerUp={(e) => {
            if (!start.current) return;
            const shape = shapeTo(point(e), drawing);
            start.current = null;
            setDrawing(null);
            if (!isTooSmall(shape)) setShapes((list) => [...list, shape]);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 p-3" role="toolbar" aria-label="Markup tools">
        {TOOLS.map((t) => (
          <button
            key={t.tool}
            type="button"
            aria-pressed={tool === t.tool}
            onClick={() => setTool(t.tool)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ${tool === t.tool ? "bg-red-500 ring-red-500" : "ring-white/40"}`}
          >
            {t.label}
          </button>
        ))}
        <button type="button" disabled={shapes.length === 0} onClick={() => setShapes((s) => s.slice(0, -1))} className="rounded-full px-4 py-2 text-sm ring-1 ring-white/40 disabled:opacity-40">
          Undo
        </button>
        <button type="button" disabled={shapes.length === 0} onClick={() => setShapes([])} className="rounded-full px-4 py-2 text-sm ring-1 ring-white/40 disabled:opacity-40">
          Clear
        </button>
      </div>
    </div>
  );
}
