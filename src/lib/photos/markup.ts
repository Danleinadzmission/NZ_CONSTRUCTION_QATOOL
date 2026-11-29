// Simple red markup on a defect photo: arrows, circles and freehand lines.
// Shapes are stored in 0–1 coordinates (fractions of the photo's width and
// height), so they draw the same on a phone screen and on the full-size photo.
// A circle's radius is a fraction of the photo's shorter side.

export type MarkupShape =
  | { type: "arrow"; x1: number; y1: number; x2: number; y2: number }
  | { type: "circle"; x: number; y: number; r: number }
  | { type: "line"; points: [number, number][] };

export type MarkupTool = MarkupShape["type"];

export const MARKUP_COLOUR = "#ef4444";

const clamp = (v: number) => Math.min(1, Math.max(0, v));

// Dragging across something circles it: the circle's centre is halfway along the
// drag, and its edge touches both ends.
export function circleFromDrag(start: [number, number], end: [number, number], width: number, height: number): MarkupShape {
  const dx = (end[0] - start[0]) * width;
  const dy = (end[1] - start[1]) * height;
  const r = Math.hypot(dx, dy) / 2 / Math.min(width, height);
  return { type: "circle", x: clamp((start[0] + end[0]) / 2), y: clamp((start[1] + end[1]) / 2), r };
}

// The two ends of an arrowhead at (x2, y2), in pixels.
export function arrowHead(x1: number, y1: number, x2: number, y2: number, size: number): [[number, number], [number, number]] {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const end = (turn: number): [number, number] => [x2 - size * Math.cos(angle + turn), y2 - size * Math.sin(angle + turn)];
  return [end(0.5), end(-0.5)];
}

// Line width scales with the photo, so it looks the same on a thumbnail and full size.
export function lineWidth(width: number, height: number): number {
  return Math.max(3, Math.round(Math.min(width, height) * 0.008));
}

// Too small to mean anything (a tap, not a drag).
export function isTooSmall(shape: MarkupShape): boolean {
  if (shape.type === "circle") return shape.r < 0.01;
  if (shape.type === "arrow") return Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) < 0.02;
  return shape.points.length < 2;
}

export function drawShapes(ctx: CanvasRenderingContext2D, shapes: MarkupShape[], width: number, height: number) {
  ctx.save();
  ctx.strokeStyle = MARKUP_COLOUR;
  ctx.lineWidth = lineWidth(width, height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const shape of shapes) {
    ctx.beginPath();
    if (shape.type === "circle") {
      ctx.arc(shape.x * width, shape.y * height, shape.r * Math.min(width, height), 0, Math.PI * 2);
    } else if (shape.type === "arrow") {
      const [x1, y1, x2, y2] = [shape.x1 * width, shape.y1 * height, shape.x2 * width, shape.y2 * height];
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      const [a, b] = arrowHead(x1, y1, x2, y2, Math.min(width, height) * 0.04);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(x2, y2);
      ctx.lineTo(b[0], b[1]);
    } else {
      shape.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * width, y * height) : ctx.lineTo(x * width, y * height)));
    }
    ctx.stroke();
  }
  ctx.restore();
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't save the markup."))), "image/jpeg", quality),
  );
}

// Browser only: the stamped photo with the markup drawn on, and its thumbnail.
export async function renderMarked(stamped: Blob, shapes: MarkupShape[]): Promise<{ marked: Blob; thumb: Blob }> {
  const bitmap = await createImageBitmap(stamped);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw on photos.");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  drawShapes(ctx, shapes, canvas.width, canvas.height);
  const marked = await toJpeg(canvas, 0.85);

  const scale = 400 / Math.max(canvas.width, canvas.height);
  const small = document.createElement("canvas");
  small.width = Math.round(canvas.width * scale);
  small.height = Math.round(canvas.height * scale);
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  return { marked, thumb: await toJpeg(small, 0.75) };
}
