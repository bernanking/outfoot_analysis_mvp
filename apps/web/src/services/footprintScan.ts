import { mediaLimits } from "@outfoot/contracts";

// Corners are clockwise in image coordinates, starting at the top left.
// Detection and resampling are separate so the displayed ink is never thresholded.
export interface Point { x: number; y: number }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function area(points: Point[]) {
  return points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length]!;
    return sum + a.x * b.y - a.y * b.x;
  }, 0) / 2;
}
export function isValidPaper(points: Point[]) {
  return points.length === 4 && points.every((p, i) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
    && cross(p, points[(i + 1) % 4]!, points[(i + 2) % 4]!) > .002) && area(points) > .025;
}
function hull(points: Point[]): Point[] {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  function chain(ordered: Point[]) {
    const stack: Point[] = [];
    for (const p of ordered) {
      while (stack.length >= 2 && cross(stack.at(-2)!, stack.at(-1)!, p) <= 0) stack.pop();
      stack.push(p);
    }
    stack.pop();
    return stack;
  }
  return [...chain(points), ...chain(points.reverse())];
}
function quadrilateral(contour: Point[]) {
  const corners = [...contour];
  while (corners.length > 4) {
    let leastArea = Infinity, leastIndex = 0;
    for (let i = 0; i < corners.length; i++) {
      const triangle = cross(corners[(i + corners.length - 1) % corners.length]!, corners[i]!, corners[(i + 1) % corners.length]!);
      if (triangle < leastArea) { leastArea = triangle; leastIndex = i; }
    }
    corners.splice(leastIndex, 1);
  }
  const first = corners.reduce((best, p, i) => p.x + p.y < corners[best]!.x + corners[best]!.y ? i : best, 0);
  return [...corners.slice(first), ...corners.slice(0, first)];
}
// Require a continuous edge along each proposed side: a foot-shaped contour,
// disconnected objects or a page cut off by the camera frame is insufficient.
function edgeCoverage(edge: Uint8Array, width: number, a: Point, b: Point) {
  let hits = 0;
  for (let i = 1; i <= 32; i++) {
    const t = i / 33;
    const x = Math.round(a.x + (b.x - a.x) * t), y = Math.round(a.y + (b.y - a.y) * t);
    let found = false;
    for (let dy = -2; dy <= 2 && !found; dy++) {
      for (let dx = -2; dx <= 2; dx++) if (edge[(y + dy) * width + x + dx]) { found = true; break; }
    }
    if (found) hits++;
  }
  return hits / 32;
}
function collectEdge(remaining: Uint8Array, queue: Int32Array, start: number, width: number) {
  let size = 1;
  queue[0] = start;
  remaining[start] = 0;
  for (let n = 0; n < size; n++) {
    const pixel = queue[n]!;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const neighbor = pixel + dy * width + dx;
        if (!remaining[neighbor]) continue;
        remaining[neighbor] = 0;
        queue[size++] = neighbor;
      }
    }
  }
  return size;
}

function outerHull(queue: Int32Array, size: number, width: number, height: number) {
  // Only the first and last edge pixel of each row can be a hull vertex.
  const rows = new Map<number, [number, number]>();
  for (let n = 0; n < size; n++) {
    const pixel = queue[n]!, x = pixel % width, y = Math.floor(pixel / width);
    if (x <= 2 || x >= width - 3 || y <= 2 || y >= height - 3) return [];
    const row = rows.get(y);
    if (row) {
      row[0] = Math.min(x, row[0]);
      row[1] = Math.max(x, row[1]);
    } else {
      rows.set(y, [x, x]);
    }
  }
  const extremes = Array.from(rows, ([y, [left, right]]) => [{ x: left, y }, { x: right, y }]);
  return hull(extremes.flat());
}

export function detectPaper(gray: Uint8Array, width: number, height: number): Point[] | null {
  const smooth = new Uint8Array(gray.length), strength = new Uint16Array(gray.length);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    smooth[i] = (4 * gray[i]! + gray[i - 1]! + gray[i + 1]! + gray[i - width]! + gray[i + width]!) / 8;
  }
  for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
    const i = y * width + x;
    strength[i] = Math.abs(smooth[i + 1]! - smooth[i - 1]!) + Math.abs(smooth[i + width]! - smooth[i - width]!);
  }
  let best: Point[] | null = null, bestScore = 0;
  const queue = new Int32Array(gray.length);
  for (const threshold of [70, 38, 18, 8]) {
    const edge = Uint8Array.from(strength, value => Number(value >= threshold));
    const todo = edge.slice();
    for (let start = 0; start < todo.length; start++) {
      if (!todo[start]) continue;
      const size = collectEdge(todo, queue, start, width);
      if (size < Math.min(width, height)) continue;
      const boundary = outerHull(queue, size, width, height);
      if (boundary.length < 4) continue;
      const corners = quadrilateral(boundary), pageArea = area(corners);
      if (pageArea < width * height * .12 || pageArea < area(boundary) * .92) continue;
      const coverage = Math.min(...corners.map((a, i) => edgeCoverage(edge, width, a, corners[(i + 1) % 4]!)));
      if (coverage < .75) continue;
      const score = pageArea * coverage;
      const normalized = corners.map(p => ({ x: p.x / (width - 1), y: p.y / (height - 1) }));
      if (score > bestScore && isValidPaper(normalized)) { best = normalized; bestScore = score; }
    }
  }
  return best;
}

// Unit rectangle -> source quadrilateral. For a parallelogram g and h are zero.
export function paperTransform(points: Point[]) {
  const [a, b, c, d] = points as [Point, Point, Point, Point];
  const x1 = b.x - c.x, x2 = d.x - c.x, y1 = b.y - c.y, y2 = d.y - c.y;
  const dx = a.x - b.x + c.x - d.x, dy = a.y - b.y + c.y - d.y;
  const determinant = x1 * y2 - x2 * y1;
  const g = (dx * y2 - x2 * dy) / determinant, h = (x1 * dy - dx * y1) / determinant;
  return {
    ax: b.x - a.x + g * b.x, bx: d.x - a.x + h * d.x, cx: a.x,
    ay: b.y - a.y + g * b.y, by: d.y - a.y + h * d.y, cy: a.y, g, h
  };
}
export function mapPaper(m: ReturnType<typeof paperTransform>, u: number, v: number): Point {
  const w = m.g * u + m.h * v + 1;
  return { x: (m.ax * u + m.bx * v + m.cx) / w, y: (m.ay * u + m.by * v + m.cy) / w };
}
/**
 * For a rectangle in an uncropped pinhole photo, its two world axes are
 * orthogonal. Estimate focal length in pixels from that constraint. When one
 * vanishing point is too distant or the estimate is unstable, use observed
 * edge lengths. Neither path establishes physical scale.
 */
export function paperDimensions(corners: Point[], imageWidth: number, imageHeight: number) {
  const [a, b, c, d] = corners as [Point, Point, Point, Point];
  const w = Math.max(distance(a, b), distance(c, d));
  const h = Math.max(distance(a, d), distance(b, c));
  const observed = { width: w, height: h };
  const m = paperTransform(corners);
  if (Math.abs(m.g * m.h) < .001) return observed;

  const centerX = (imageWidth - 1) / 2, centerY = (imageHeight - 1) / 2;
  const ux = m.ax - centerX * m.g, uy = m.ay - centerY * m.g;
  const vx = m.bx - centerX * m.h, vy = m.by - centerY * m.h;
  const focalSquared = -(ux * vx + uy * vy) / (m.g * m.h);
  const frame = Math.max(imageWidth, imageHeight);
  if (focalSquared < (.3 * frame) ** 2 || focalSquared > (3 * frame) ** 2) return observed;
  const ratio = Math.sqrt((ux * ux + uy * uy + focalSquared * m.g * m.g)
    / (vx * vx + vy * vy + focalSquared * m.h * m.h));
  // Avoid large extrapolations from an already cropped or distorted photo.
  if (ratio < .55 * w / h || ratio > 1.8 * w / h) return observed;
  const height = Math.min(h, w / ratio);
  return { width: height * ratio, height };
}
function context(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("이미지를 열지 못했습니다.");
  return ctx;
}
function scaledCanvas(image: HTMLImageElement, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = context(canvas);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}
export function findImagePaper(image: HTMLImageElement) {
  const canvas = scaledCanvas(image, 420);
  try {
    const { data } = context(canvas).getImageData(0, 0, canvas.width, canvas.height);
    const gray = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) / 256;
    return detectPaper(gray, canvas.width, canvas.height);
  } finally { canvas.width = canvas.height = 0; }
}
export async function scanImagePaper(image: HTMLImageElement, points: Point[], signal: AbortSignal): Promise<File> {
  if (!isValidPaper(points)) throw new Error("용지의 네 모서리를 확인해 주세요.");
  signal.throwIfAborted();
  const source = scaledCanvas(image, 2880), output = document.createElement("canvas");
  try {
    const width = source.width, height = source.height;
    const pixels = context(source).getImageData(0, 0, width, height).data;
    source.width = source.height = 0;
    const corners = points.map(p => ({ x: p.x * (width - 1), y: p.y * (height - 1) }));
    const { width: w, height: h } = paperDimensions(corners, width, height);
    const scale = Math.min(1, 2880 / Math.max(w, h));
    output.width = Math.max(2, Math.round(w * scale));
    output.height = Math.max(2, Math.round(h * scale));
    const ctx = context(output);
    const result = ctx.createImageData(output.width, output.height);
    const m = paperTransform(corners);
    let lastYield = performance.now();
    for (let y = 0; y < output.height; y++) {
      const v = y / (output.height - 1);
      if (performance.now() - lastYield > 18) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
        lastYield = performance.now();
      }
      for (let x = 0; x < output.width; x++) {
        const pt = mapPaper(m, x / (output.width - 1), v);
        const sx = Math.max(0, Math.min(width - 1, pt.x)), sy = Math.max(0, Math.min(height - 1, pt.y));
        const x0 = Math.floor(sx), y0 = Math.floor(sy), wx = sx - x0, wy = sy - y0;
        const left = (y0 * width + x0) * 4, right = left + (x0 + 1 < width ? 4 : 0);
        const below = y0 + 1 < height ? width * 4 : 0;
        const dst = (y * output.width + x) * 4;
        for (let channel = 0; channel < 3; channel++) {
          const l = left + channel, r = right + channel;
          const top = (1 - wx) * pixels[l]! + wx * pixels[r]!;
          const bottom = (1 - wx) * pixels[l + below]! + wx * pixels[r + below]!;
          result.data[dst + channel] = (1 - wy) * top + wy * bottom;
        }
        result.data[dst + 3] = 255;
      }
    }
    ctx.putImageData(result, 0, 0);
    for (const quality of [.94, .86]) {
      const jpeg = await new Promise<Blob | null>(resolve => output.toBlob(resolve, "image/jpeg", quality));
      signal.throwIfAborted();
      if (jpeg?.type === "image/jpeg" && jpeg.size > 0 && jpeg.size <= mediaLimits.maxBytes) {
        return new File([jpeg], "footprint-scan.jpg", { type: jpeg.type });
      }
    }
    throw new Error("보정 이미지를 저장하지 못했습니다.");
  } finally { source.width = source.height = output.width = output.height = 0; }
}
