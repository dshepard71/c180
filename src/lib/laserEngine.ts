import { renderOverlaysToSvg, type DesignOverlay } from './designObjects';
import { BUILTIN_FONTS, type FontEntry } from './fontLibrary';
import { normalizeCutSvgForC180 } from './c180SvgExport';
import { tracePotracePaths } from './potraceTracer';

export type ProcessingMode = 'vector' | 'line-art' | 'photo-sketch' | 'photo-dither';
export type DitherAlgo = 'stucki' | 'atkinson' | 'jarvis' | 'floyd';
export type PhotoMask = 'none' | 'oval' | 'circle' | 'rounded';
export type CutMode =
  | 'none'
  | 'contour'
  | 'ornament-ring'
  | 'custom-cutout'
  | 'rounded-rect'
  | 'arch'
  | 'notched-plaque'
  | 'circle'
  | 'oval';
export type HoleMode = 'none' | 'top-center' | 'top-corners';

export interface EraserStroke {
  /** Normalized artboard points [0..1, 0..1] */
  points: [number, number][];
  /** Brush radius as % of artboard min dimension (e.g. 2.5 = 2.5%) */
  radiusPct: number;
}

export interface LaserSettings {
  mode: ProcessingMode;
  threshold: number; // 0-255
  brightness: number; // -60 to 60
  contrast: number; // -100 to 100
  gamma: number; // 0.6 to 2.4 (>1 lifts dark shadows for wood engraving)
  whitePoint: number; // 180 to 255 (pixels >= whitePoint snap to pure white for clean skies)
  sharpen: number; // 0 to 100 (unsharp mask before dithering)
  ditherAlgo: DitherAlgo;
  ditherDpi: number; // 150, 200, 250, 300
  photoMask: PhotoMask; // Soft vignette/frame mask for photo engraving
  maskFeather: number; // 0 to 40 (% feather edge softness)
  clipPhotoToCut?: boolean; // Clip photo cleanly to the ornament/cut shape in artboard coordinates
  ornamentRingWidthIn?: number; // Frame ring width for ornament-ring template (e.g. 0.25")
  ornamentTwoLayer?: boolean; // Include inner ring cutline for 2-layer glued frame ornament
  eraserStrokes?: EraserStroke[]; // Freehand background eraser strokes in artboard coords
  cutoutPolygon?: [number, number][] | null; // Freehand lasso cutout around people/subject
  invert: boolean;
  despeckle: number; // min component area in px (0-80)
  simplify: number; // Douglas-Peucker epsilon (0.4 - 4.0)
  smoothness: number; // Chaikin passes (0 - 3)
  edgeStrength: number; // 0 - 100 (for photo-sketch mode)
  cutMode: CutMode;
  cutOffsetIn: number; // inches (0 - 1.5)
  cutOuterOnly: boolean; // fill interior holes in contour cut
  ornamentTab: boolean; // fuses a hanging tab onto top of Auto Contour cutline
  ornamentTabXPct?: number; // 0 to 100 (horizontal position of hanging tab along subject width, default 50 = balanced center)
  ornamentTabOuterIn?: number; // outer diameter of hanging loop in inches (default 0.3125 = 5/16")
  cornerRadiusIn: number; // for rounded-rect plaque & notched-plaque notch size
  archRiseIn?: number; // customizable arch rise height (inches) for Arch Sign
  insetBorderIn?: number; // 0 = off; >0 draws an engraved inset frame line inside sign blanks
  holeMode: HoleMode;
  holeDiameterIn: number; // e.g., 0.1875 (3/16")
  widthIn: number; // physical width in inches (GCC C180 max 18")
  heightIn: number; // physical height in inches (GCC C180 max 12")
  lockAspect: boolean;
  artScale: number; // 0.2 to 1.6 (scale of base artwork on artboard)
  artXPct: number; // 0 to 100 (center X % of base artwork)
  artYPct: number; // 0 to 100 (center Y % of base artwork)
  mirrorHorizontal: boolean; // Flip horizontally for reverse-engraving clear cast acrylic
  textAsOutlines: boolean; // Convert text to exact Bezier <path> outlines on export
}

export interface LaserResult {
  previewSvg: string;
  illustratorSvg: string;
  engravePathCount: number;
  cutPathCount: number;
  widthIn: number;
  heightIn: number;
  processingMs: number;
}

interface Point {
  x: number;
  y: number;
}

const PT_PER_INCH = 72; // Adobe Illustrator native SVG coordinate unit (72pt = 1in)
const MAX_VECTOR_DIM = 680; // Fast grid for contour cutline & alpha silhouette
const MAX_VECTOR_TRACE_DIM = 1600; // High-res grid for razor-sharp B&W Vector smooth tracing
const MAX_DITHER_DIM = 3600; // High-DPI resolution (up to 500 DPI) for crisp photo dithering & 1-bit line art

/**
 * Load an image (data URL or HTMLImageElement) onto an offscreen canvas scaled to maxDim.
 * Also extracts an alpha foreground mask if the image has genuine transparency (e.g. AI background removal).
 */
function imageToCanvas(
  img: HTMLImageElement,
  maxDim: number
): { canvas: HTMLCanvasElement; w: number; h: number; alphaMask: Uint8Array | null } {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(16, Math.round(natW * scale));
  const h = Math.max(16, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Draw raw first to detect if image has a transparent background (e.g. AI cutout PNG)
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const raw = ctx.getImageData(0, 0, w, h).data;
  let transparentCount = 0;
  const totalPx = w * h;
  for (let i = 3; i < raw.length; i += 4) {
    if (raw[i] < 245) transparentCount++;
  }
  let alphaMask: Uint8Array | null = null;
  if (transparentCount > totalPx * 0.04) {
    alphaMask = new Uint8Array(totalPx);
    for (let i = 0; i < totalPx; i++) {
      // Ignore faint wispy background edges (e.g. stray tree branches)
      alphaMask[i] = raw[i * 4 + 3] > 110 ? 1 : 0;
    }
  }

  // Composite over pure white so transparent areas become pure white (no laser burn)
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  return { canvas, w, h, alphaMask };
}

/**
 * Convert RGBA image data to grayscale Float32Array (0-255) with brightness, contrast, and gamma.
 * Gamma > 1.0 lifts dark shadows (crucial so dark jackets/hair don't burn solid black on wood).
 */
function toGrayscale(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  brightness: number,
  contrast: number,
  gamma: number,
  whitePoint = 255
): Float32Array {
  const gray = new Float32Array(w * h);
  const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));
  const invGamma = 1 / Math.max(0.2, gamma);
  const wp = Math.max(150, Math.min(255, whitePoint));

  // Precompute 256-entry LUT for gamma + brightness + contrast + white-point cutoff
  const lut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    let n = Math.pow(v / 255, invGamma) * 255;
    n = factor * (n - 128) + 128 + brightness * 1.6;
    if (n >= wp) {
      lut[v] = 255;
    } else if (wp < 255) {
      // Smoothly stretch [0..wp] to [0..255] so highlights stay clean without banding
      const stretched = (n / wp) * 255;
      lut[v] = stretched < 0 ? 0 : stretched > 255 ? 255 : stretched;
    } else {
      lut[v] = n < 0 ? 0 : n > 255 ? 255 : n;
    }
  }

  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    gray[i] = lut[lum < 0 ? 0 : lum > 255 ? 255 : lum];
  }
  return gray;
}

/**
 * Applies a soft vignette / frame mask (oval, circle, or rounded rectangle) fading cleanly to pure white (255)
 * so dithered portraits blend gracefully into wood plaques and slate coasters.
 */
function applyPhotoMask(
  gray: Float32Array,
  w: number,
  h: number,
  maskType: PhotoMask,
  featherPct: number
): Float32Array {
  if (maskType === 'none') return gray;
  const out = new Float32Array(gray);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const rx = w * 0.49;
  const ry = h * 0.49;
  const minR = Math.min(rx, ry);
  const feather = Math.max(0.01, featherPct / 100);

  for (let y = 0; y < h; y++) {
    const dy = (y - cy) / (maskType === 'circle' ? minR : ry);
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / (maskType === 'circle' ? minR : rx);
      let dist = 0;
      if (maskType === 'oval' || maskType === 'circle') {
        dist = Math.sqrt(dx * dx + dy * dy);
      } else {
        // Rounded rectangle SDF in normalized [-1..1] space
        const cr = 0.22;
        const qx = Math.max(0, Math.abs(dx) - (1 - cr));
        const qy = Math.max(0, Math.abs(dy) - (1 - cr));
        dist = (Math.sqrt(qx * qx + qy * qy) - cr) + 1;
      }

      if (dist >= 1) {
        out[y * w + x] = 255; // Pure white outside mask -> no laser burn
      } else if (dist > 1 - feather) {
        const t = (dist - (1 - feather)) / feather; // 0 -> 1
        // Smoothstep blend toward pure white (255)
        const blend = t * t * (3 - 2 * t);
        const orig = out[y * w + x];
        out[y * w + x] = orig + (255 - orig) * blend;
      }
    }
  }
  return out;
}

/**
 * Unsharp Mask sharpening on grayscale buffer so faces, eyes, and emblems stay crisp after dithering.
 */
function unsharpMask(gray: Float32Array, w: number, h: number, amountPct: number): Float32Array {
  if (amountPct <= 0) return gray;
  const amount = (amountPct / 100) * 1.8;
  const blurred = blurGray(gray, w, h);
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const v = gray[i] + amount * (gray[i] - blurred[i]);
    out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  return out;
}

/**
 * 3x3 box blur helper for smoother photo-sketch edge detection.
 */
function blurGray(gray: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let cnt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          sum += gray[ny * w + nx];
          cnt++;
        }
      }
      out[y * w + x] = sum / cnt;
    }
  }
  return out;
}

/**
 * Build binary foreground mask (1 = black/engrave, 0 = white/background).
 */
function buildBinaryMask(gray: Float32Array, w: number, h: number, settings: LaserSettings): Uint8Array {
  const mask = new Uint8Array(w * h);
  const { threshold, invert, mode, edgeStrength } = settings;

  if (mode === 'photo-sketch') {
    const smooth = blurGray(gray, w, h);
    const edgeWeight = edgeStrength / 100;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        // Sobel gradient
        const gx =
          -smooth[(y - 1) * w + (x - 1)] +
          smooth[(y - 1) * w + (x + 1)] -
          2 * smooth[y * w + (x - 1)] +
          2 * smooth[y * w + (x + 1)] -
          smooth[(y + 1) * w + (x - 1)] +
          smooth[(y + 1) * w + (x + 1)];
        const gy =
          -smooth[(y - 1) * w + (x - 1)] -
          2 * smooth[(y - 1) * w + x] -
          smooth[(y - 1) * w + (x + 1)] +
          smooth[(y + 1) * w + (x - 1)] +
          2 * smooth[(y + 1) * w + x] +
          smooth[(y + 1) * w + (x + 1)];
        const mag = Math.min(255, Math.sqrt(gx * gx + gy * gy) * 0.75);
        // Dark tones OR strong edges become black engrave lines
        const darkVal = gray[idx];
        const isEdge = mag > 255 - edgeWeight * 215;
        const isDark = darkVal < threshold * 0.75;
        const val = isEdge || isDark ? 1 : 0;
        mask[idx] = invert ? 1 - val : val;
      }
    }
  } else {
    for (let i = 0; i < w * h; i++) {
      const val = gray[i] < threshold ? 1 : 0;
      mask[i] = invert ? 1 - val : val;
    }
  }

  return mask;
}

/**
 * Remove tiny isolated foreground speckles below minArea pixels.
 */
function despeckleMask(mask: Uint8Array, w: number, h: number, minArea: number): Uint8Array {
  if (minArea <= 1) return mask;
  const out = new Uint8Array(mask);
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const comp: number[] = [];

  for (let i = 0; i < w * h; i++) {
    if (out[i] === 0 || visited[i]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    comp.length = 0;

    while (head < tail) {
      const curr = queue[head++];
      comp.push(curr);
      const cx = curr % w;
      const cy = (curr - cx) / w;
      if (cx > 0) {
        const n = curr - 1;
        if (out[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (cx < w - 1) {
        const n = curr + 1;
        if (out[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (cy > 0) {
        const n = curr - w;
        if (out[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (cy < h - 1) {
        const n = curr + w;
        if (out[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    if (comp.length < minArea) {
      for (let k = 0; k < comp.length; k++) {
        out[comp[k]] = 0;
      }
    }
  }
  return out;
}

/**
 * Exact 1D-separable Euclidean Distance Transform (Felzenszwalb & Huttenlocher).
 * Returns squared Euclidean distance from every pixel to nearest 1-pixel.
 */
function euclideanDistanceTransformSq(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e12;
  const f = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    f[i] = mask[i] ? 0 : INF;
  }

  const v = new Int32Array(Math.max(w, h));
  const z = new Float32Array(Math.max(w, h) + 1);
  const d = new Float32Array(Math.max(w, h));

  function edt1d(src: Float32Array, offset: number, stride: number, n: number) {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      const fq = src[offset + q * stride];
      let s = (fq + q * q - (src[offset + v[k] * stride] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (fq + q * q - (src[offset + v[k] * stride] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const dq = q - v[k];
      d[q] = dq * dq + src[offset + v[k] * stride];
    }
    for (let q = 0; q < n; q++) {
      src[offset + q * stride] = d[q];
    }
  }

  // Transform along columns
  for (let x = 0; x < w; x++) edt1d(f, x, w, h);
  // Transform along rows
  for (let y = 0; y < h; y++) edt1d(f, y * w, 1, w);

  return f;
}

/**
 * Fill interior holes in a binary mask (keeps only exterior background reachable from edges).
 */
function fillInteriorHoles(mask: Uint8Array, w: number, h: number): Uint8Array {
  const exterior = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const enqueue = (idx: number) => {
    if (mask[idx] === 0 && exterior[idx] === 0) {
      exterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    enqueue(x);
    enqueue((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    enqueue(y * w);
    enqueue(y * w + (w - 1));
  }

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % w;
    const cy = (curr - cx) / w;
    if (cx > 0) enqueue(curr - 1);
    if (cx < w - 1) enqueue(curr + 1);
    if (cy > 0) enqueue(curr - w);
    if (cy < h - 1) enqueue(curr + w);
  }

  const filled = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    filled[i] = exterior[i] ? 0 : 1;
  }
  return filled;
}

/**
 * Marching Squares contour tracer.
 * Returns closed polygon loops in pixel coordinates.
 */
function traceContours(mask: Uint8Array, w: number, h: number): Point[][] {
  // Pad by 1 pixel of 0s around the border so all contours close cleanly
  const pw = w + 2;
  const ph = h + 2;
  const padded = new Uint8Array(pw * ph);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      padded[(y + 1) * pw + (x + 1)] = mask[y * w + x];
    }
  }

  // Directed segments map: key = "x2,y2" (doubled integer coords to avoid float keys)
  const nextMap = new Map<number, number[]>();
  const stride = (pw + 2) * 2;
  const encode = (x2: number, y2: number) => y2 * stride + x2;

  const addSeg = (ax: number, ay: number, bx: number, by: number) => {
    const k = encode(ax, ay);
    const v = encode(bx, by);
    let arr = nextMap.get(k);
    if (!arr) {
      arr = [v];
      nextMap.set(k, arr);
    } else {
      arr.push(v);
    }
  };

  for (let y = 0; y < ph - 1; y++) {
    for (let x = 0; x < pw - 1; x++) {
      const tl = padded[y * pw + x];
      const tr = padded[y * pw + (x + 1)];
      const br = padded[(y + 1) * pw + (x + 1)];
      const bl = padded[(y + 1) * pw + x];
      const code = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (code === 0 || code === 15) continue;

      // Coordinates in doubled grid (so midpoints are exact integers)
      const topX = x * 2 + 1,
        topY = y * 2;
      const rightX = (x + 1) * 2,
        rightY = y * 2 + 1;
      const bottomX = x * 2 + 1,
        bottomY = (y + 1) * 2;
      const leftX = x * 2,
        leftY = y * 2 + 1;

      switch (code) {
        case 1:
          addSeg(leftX, leftY, bottomX, bottomY);
          break;
        case 2:
          addSeg(bottomX, bottomY, rightX, rightY);
          break;
        case 3:
          addSeg(leftX, leftY, rightX, rightY);
          break;
        case 4:
          addSeg(rightX, rightY, topX, topY);
          break;
        case 5:
          addSeg(leftX, leftY, topX, topY);
          addSeg(rightX, rightY, bottomX, bottomY);
          break;
        case 6:
          addSeg(bottomX, bottomY, topX, topY);
          break;
        case 7:
          addSeg(leftX, leftY, topX, topY);
          break;
        case 8:
          addSeg(topX, topY, leftX, leftY);
          break;
        case 9:
          addSeg(topX, topY, bottomX, bottomY);
          break;
        case 10:
          addSeg(topX, topY, rightX, rightY);
          addSeg(bottomX, bottomY, leftX, leftY);
          break;
        case 11:
          addSeg(topX, topY, rightX, rightY);
          break;
        case 12:
          addSeg(rightX, rightY, leftX, leftY);
          break;
        case 13:
          addSeg(rightX, rightY, bottomX, bottomY);
          break;
        case 14:
          addSeg(bottomX, bottomY, leftX, leftY);
          break;
      }
    }
  }

  const loops: Point[][] = [];
  const decode = (key: number): Point => {
    const x2 = key % stride;
    const y2 = (key - x2) / stride;
    // Subtract 1 from padded coordinates to align back with original [0..w, 0..h]
    return { x: x2 / 2 - 1, y: y2 / 2 - 1 };
  };

  for (const [startKey] of nextMap) {
    while (true) {
      const list = nextMap.get(startKey);
      if (!list || list.length === 0) break;

      const poly: Point[] = [decode(startKey)];
      let curr = list.pop()!;
      if (list.length === 0) nextMap.delete(startKey);

      let safety = 0;
      while (curr !== startKey && safety < 200000) {
        safety++;
        poly.push(decode(curr));
        const nxt = nextMap.get(curr);
        if (!nxt || nxt.length === 0) break;
        const nextVal = nxt.pop()!;
        if (nxt.length === 0) nextMap.delete(curr);
        curr = nextVal;
      }
      if (poly.length >= 3) {
        loops.push(poly);
      }
    }
  }

  return loops;
}

/**
 * Douglas-Peucker simplification for closed polygon.
 */
function simplifyClosedPolygon(pts: Point[], epsilon: number): Point[] {
  if (pts.length <= 4 || epsilon <= 0) return pts;

  const perpDistSq = (p: Point, a: Point, b: Point) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) {
      const px = p.x - a.x;
      const py = p.y - a.y;
      return px * px + py * py;
    }
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const projX = a.x + t * dx;
    const projY = a.y + t * dy;
    const ex = p.x - projX;
    const ey = p.y - projY;
    return ex * ex + ey * ey;
  };

  const epsSq = epsilon * epsilon;

  function dp(arr: Point[]): Point[] {
    let maxDist = 0;
    let index = 0;
    const end = arr.length - 1;
    for (let i = 1; i < end; i++) {
      const d = perpDistSq(arr[i], arr[0], arr[end]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (maxDist > epsSq) {
      const left = dp(arr.slice(0, index + 1));
      const right = dp(arr.slice(index));
      return left.slice(0, -1).concat(right);
    }
    return [arr[0], arr[end]];
  }

  // Split closed ring at farthest point from pts[0] so DP handles closed loops symmetrically
  let farIdx = 1;
  let maxD = -1;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[0].x;
    const dy = pts[i].y - pts[0].y;
    const d = dx * dx + dy * dy;
    if (d > maxD) {
      maxD = d;
      farIdx = i;
    }
  }

  const firstHalf = dp(pts.slice(0, farIdx + 1));
  const secondHalf = dp(pts.slice(farIdx).concat([pts[0]]));
  const merged = firstHalf.slice(0, -1).concat(secondHalf.slice(0, -1));
  return merged.length >= 3 ? merged : pts;
}

/**
 * Chaikin corner-cutting smoothing for closed polygon.
 */
function chaikinSmooth(pts: Point[], passes: number): Point[] {
  let curr = pts;
  for (let p = 0; p < passes; p++) {
    if (curr.length < 3) break;
    const next: Point[] = [];
    const n = curr.length;
    for (let i = 0; i < n; i++) {
      const a = curr[i];
      const b = curr[(i + 1) % n];
      next.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      next.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    curr = next;
  }
  return curr;
}

/**
 * Convert closed polygon to smooth SVG path string using midpoint quadratic Beziers.
 */
function polygonToSvgPath(pts: Point[], scaleX: number, scaleY: number, offsetX: number, offsetY: number): string {
  const n = pts.length;
  if (n < 3) return '';

  const fmt = (v: number) => v.toFixed(2);
  const tx = (x: number) => x * scaleX + offsetX;
  const ty = (y: number) => y * scaleY + offsetY;

  const mid0x = (tx(pts[n - 1].x) + tx(pts[0].x)) * 0.5;
  const mid0y = (ty(pts[n - 1].y) + ty(pts[0].y)) * 0.5;

  let d = `M ${fmt(mid0x)} ${fmt(mid0y)}`;
  for (let i = 0; i < n; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const cx = tx(curr.x);
    const cy = ty(curr.y);
    const mx = (cx + tx(next.x)) * 0.5;
    const my = (cy + ty(next.y)) * 0.5;
    d += ` Q ${fmt(cx)} ${fmt(cy)} ${fmt(mx)} ${fmt(my)}`;
  }
  d += ' Z';
  return d;
}

/**
 * High-DPI 1-bit error-diffusion dithering for photographic laser engraving.
 * Supports Stucki (best for wood), Atkinson (clean portraits/highlights), Jarvis, and Floyd-Steinberg.
 */
function ditherToDataUrl(
  gray: Float32Array,
  w: number,
  h: number,
  algo: DitherAlgo,
  invert: boolean
): string {
  const buf = new Float32Array(gray);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(w, h);
  const out = imgData.data;

  // Serpentine scanning prevents diagonal worm artifacts on portraits
  for (let y = 0; y < h; y++) {
    const leftToRight = (y & 1) === 0;
    const xStart = leftToRight ? 0 : w - 1;
    const xEnd = leftToRight ? w : -1;
    const dir = leftToRight ? 1 : -1;

    for (let x = xStart; x !== xEnd; x += dir) {
      const idx = y * w + x;
      const oldVal = buf[idx];
      const newVal = oldVal < 128 ? 0 : 255;
      const err = oldVal - newVal;
      const finalVal = invert ? 255 - newVal : newVal;

      const p = idx * 4;
      if (finalVal === 0) {
        // Engraved dither dot: pure black, fully opaque
        out[p] = 0;
        out[p + 1] = 0;
        out[p + 2] = 0;
        out[p + 3] = 255;
      } else {
        // Un-engraved background: fully transparent (no white pixels)
        out[p] = 0;
        out[p + 1] = 0;
        out[p + 2] = 0;
        out[p + 3] = 0;
      }

      const add = (dx: number, dy: number, weight: number) => {
        const nx = x + dx * dir;
        const ny = y + dy;
        if (nx >= 0 && nx < w && ny < h) {
          buf[ny * w + nx] += err * weight;
        }
      };

      if (algo === 'atkinson') {
        // Diffuses 6/8 (75%) of error -> super crisp portraits, clean bright skies/faces
        const w8 = 1 / 8;
        add(1, 0, w8);
        add(2, 0, w8);
        add(-1, 1, w8);
        add(0, 1, w8);
        add(1, 1, w8);
        add(0, 2, w8);
      } else if (algo === 'stucki') {
        // Sharp, balanced wood-engraving favorite
        add(1, 0, 8 / 42);
        add(2, 0, 4 / 42);
        add(-2, 1, 2 / 42);
        add(-1, 1, 4 / 42);
        add(0, 1, 8 / 42);
        add(1, 1, 4 / 42);
        add(2, 1, 2 / 42);
        add(-2, 2, 1 / 42);
        add(-1, 2, 2 / 42);
        add(0, 2, 4 / 42);
        add(1, 2, 2 / 42);
        add(2, 2, 1 / 42);
      } else if (algo === 'floyd') {
        add(1, 0, 7 / 16);
        add(-1, 1, 3 / 16);
        add(0, 1, 5 / 16);
        add(1, 1, 1 / 16);
      } else {
        // Jarvis-Judice-Ninke
        add(1, 0, 7 / 48);
        add(2, 0, 5 / 48);
        add(-2, 1, 3 / 48);
        add(-1, 1, 5 / 48);
        add(0, 1, 7 / 48);
        add(1, 1, 5 / 48);
        add(2, 1, 3 / 48);
        add(-2, 2, 1 / 48);
        add(-1, 2, 3 / 48);
        add(0, 2, 5 / 48);
        add(1, 2, 3 / 48);
        add(2, 2, 1 / 48);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * High-DPI 1-bit crisp threshold (NO dithering / NO halftone dots) for clean ink line art.
 * Engraved ink lines are pure opaque black rgba(0, 0, 0, 255); un-engraved background is fully transparent rgba(0, 0, 0, 0).
 */
function lineArtToDataUrl(
  gray: Float32Array,
  w: number,
  h: number,
  threshold: number,
  invert: boolean
): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(w, h);
  const out = imgData.data;

  for (let i = 0; i < w * h; i++) {
    const isInk = invert ? gray[i] >= threshold : gray[i] < threshold;
    const p = i * 4;
    if (isInk) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = 255;
    } else {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = 0;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

interface OrnamentGeom {
  cx: number;
  cy: number;
  outerR: number;
  innerR: number;
  bailCy: number;
  bailOuterR: number;
  bailHoleR: number;
  fusedOuterPathD: string;
}

/**
 * Computes exact geometry for a classic round ornament with a seamlessly fused top hanging bail
 * and optional inner frame ring (for 2-layer ornaments or photo-clipped 1-layer ornaments).
 */
function getOrnamentGeometry(
  widthPt: number,
  heightPt: number,
  holeDiameterIn: number,
  ringWidthIn: number
): OrnamentGeom {
  const pad = 3;
  const holeR = Math.max(4, (holeDiameterIn * PT_PER_INCH) * 0.5);
  const bailOuterR = Math.max(holeR + 0.11 * PT_PER_INCH, Math.min(widthPt, heightPt) * 0.085);
  // Bail protrudes above main circle by ~1.45 * bailOuterR
  const bailProtrusion = bailOuterR * 1.45;
  const maxRByW = (widthPt - pad * 2) * 0.5;
  const maxRByH = (heightPt - pad * 2 - bailProtrusion) * 0.5;
  const outerR = Math.max(18, Math.min(maxRByW, maxRByH));

  const cx = widthPt * 0.5;
  const cy = heightPt - pad - outerR;
  const d = outerR + bailOuterR * 0.45;
  const bailCy = cy - d;

  // Circle-circle intersection for a single seamless 2-arc fused outer path
  const yFromMain = (outerR * outerR - bailOuterR * bailOuterR + d * d) / (2 * d);
  const xOff = Math.sqrt(Math.max(1, outerR * outerR - yFromMain * yFromMain));
  const p1x = cx - xOff;
  const p1y = cy - yFromMain;
  const p2x = cx + xOff;
  const p2y = cy - yFromMain;

  const fusedOuterPathD = [
    `M ${p1x.toFixed(2)} ${p1y.toFixed(2)}`,
    `A ${bailOuterR.toFixed(2)} ${bailOuterR.toFixed(2)} 0 1 1 ${p2x.toFixed(2)} ${p2y.toFixed(2)}`,
    `A ${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 1 1 ${p1x.toFixed(2)} ${p1y.toFixed(2)}`,
    'Z',
  ].join(' ');

  const ringPt = Math.max(0, ringWidthIn * PT_PER_INCH);
  const innerR = Math.max(outerR * 0.35, outerR - ringPt);

  return {
    cx,
    cy,
    outerR,
    innerR,
    bailCy,
    bailOuterR,
    bailHoleR: holeR,
    fusedOuterPathD,
  };
}

/**
 * Ray-casting point-in-polygon check for normalized artboard polygon [0..1, 0..1].
 */
function pointInPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Distance squared from point (px, py) to line segment (ax, ay)-(bx, by).
 */
function distToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

/**
 * Applies artboard-space clipping (ornament inner ring, circle/oval/plaque, or custom lasso cutout)
 * AND freehand background eraser strokes directly to a grayscale buffer so pan/zoom works like a
 * real picture frame and exported SVGs need zero <clipPath> support in laser drivers.
 */
function applyArtboardMasksAndEraser(
  gray: Float32Array,
  w: number,
  h: number,
  offsetX: number,
  offsetY: number,
  artW: number,
  artH: number,
  widthPt: number,
  heightPt: number,
  settings: LaserSettings,
  ornamentGeom: OrnamentGeom | null
): Float32Array {
  const eraserStrokes = settings.eraserStrokes || [];
  const cutoutPoly = settings.cutoutPolygon && settings.cutoutPolygon.length >= 3 ? settings.cutoutPolygon : null;
  const shouldClipCut =
    Boolean(settings.clipPhotoToCut) &&
    (settings.cutMode === 'ornament-ring' ||
      settings.cutMode === 'circle' ||
      settings.cutMode === 'oval' ||
      settings.cutMode === 'rounded-rect');

  if (!shouldClipCut && !cutoutPoly && eraserStrokes.length === 0) {
    return gray;
  }

  const out = new Float32Array(gray);
  const minArtDim = Math.min(widthPt, heightPt);

  // Precompute cutout bounding box in normalized coords for fast rejection
  let polyMinX = 1;
  let polyMaxX = 0;
  let polyMinY = 1;
  let polyMaxY = 0;
  if (cutoutPoly) {
    for (const [px, py] of cutoutPoly) {
      if (px < polyMinX) polyMinX = px;
      if (px > polyMaxX) polyMaxX = px;
      if (py < polyMinY) polyMinY = py;
      if (py > polyMaxY) polyMaxY = py;
    }
  }

  // Precompute eraser stroke segments in artboard point coordinates with bounding boxes
  const preparedErasers = eraserStrokes
    .filter((s) => s.points.length > 0)
    .map((s) => {
      const rPt = Math.max(2, (s.radiusPct / 100) * minArtDim);
      const pts = s.points.map(([nx, ny]) => [nx * widthPt, ny * heightPt] as const);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y] of pts) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      return { pts, rSq: rPt * rPt, minX: minX - rPt, maxX: maxX + rPt, minY: minY - rPt, maxY: maxY + rPt };
    });

  const circleR = Math.min(widthPt, heightPt) * 0.5 - 2;
  const ovalRx = widthPt * 0.5 - 2;
  const ovalRy = heightPt * 0.5 - 2;
  const rectPad = 2;
  const rectRx = Math.min(settings.cornerRadiusIn * PT_PER_INCH, Math.min(widthPt, heightPt) * 0.45);
  const invW = 1 / w;
  const invH = 1 / h;

  for (let py = 0; py < h; py++) {
    const ay = offsetY + (py + 0.5) * invH * artH;
    const ny = ay / heightPt;
    for (let px = 0; px < w; px++) {
      const idx = py * w + px;
      if (out[idx] >= 254.5) continue; // already pure white
      const ax = offsetX + (px + 0.5) * invW * artW;
      const nx = ax / widthPt;

      // 1. Cutout Lasso polygon mask
      if (cutoutPoly) {
        if (nx < polyMinX || nx > polyMaxX || ny < polyMinY || ny > polyMaxY || !pointInPolygon(nx, ny, cutoutPoly)) {
          out[idx] = 255;
          continue;
        }
      }

      // 2. Artboard cut-shape frame clipping
      if (shouldClipCut) {
        if (settings.cutMode === 'ornament-ring' && ornamentGeom) {
          const clipR = settings.ornamentTwoLayer ? ornamentGeom.innerR : ornamentGeom.outerR - 3;
          const dx = ax - ornamentGeom.cx;
          const dy = ay - ornamentGeom.cy;
          if (dx * dx + dy * dy > clipR * clipR) {
            out[idx] = 255;
            continue;
          }
        } else if (settings.cutMode === 'circle') {
          const dx = ax - widthPt * 0.5;
          const dy = ay - heightPt * 0.5;
          if (dx * dx + dy * dy > circleR * circleR) {
            out[idx] = 255;
            continue;
          }
        } else if (settings.cutMode === 'oval') {
          const dx = (ax - widthPt * 0.5) / ovalRx;
          const dy = (ay - heightPt * 0.5) / ovalRy;
          if (dx * dx + dy * dy > 1) {
            out[idx] = 255;
            continue;
          }
        } else if (settings.cutMode === 'rounded-rect') {
          const halfW = widthPt * 0.5 - rectPad;
          const halfH = heightPt * 0.5 - rectPad;
          const qx = Math.max(0, Math.abs(ax - widthPt * 0.5) - (halfW - rectRx));
          const qy = Math.max(0, Math.abs(ay - heightPt * 0.5) - (halfH - rectRx));
          if (qx * qx + qy * qy > rectRx * rectRx) {
            out[idx] = 255;
            continue;
          }
        }
      }

      // 3. Freehand background eraser strokes
      if (preparedErasers.length > 0) {
        let erased = false;
        for (const stroke of preparedErasers) {
          if (ax < stroke.minX || ax > stroke.maxX || ay < stroke.minY || ay > stroke.maxY) continue;
          const pts = stroke.pts;
          if (pts.length === 1) {
            const dx = ax - pts[0][0];
            const dy = ay - pts[0][1];
            if (dx * dx + dy * dy <= stroke.rSq) {
              erased = true;
              break;
            }
          } else {
            for (let i = 0; i < pts.length - 1; i++) {
              if (distToSegmentSq(ax, ay, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= stroke.rSq) {
                erased = true;
                break;
              }
            }
            if (erased) break;
          }
        }
        if (erased) {
          out[idx] = 255;
        }
      }
    }
  }

  return out;
}

/**
 * Stamp a solidly fused circular hanging loop + neck bridge onto the top contour of `dilatedMask`
 * at horizontal position `xPct` (0..100 of subject width). Guarantees the tab always welds solidly
 * into the silhouette — even on multi-person photos, sloped edges, or 0" cutout offset.
 */
function stampFusedOrnamentTab(
  dilatedMask: Uint8Array,
  dw: number,
  dh: number,
  pxPerInch: number,
  holeDiameterIn: number,
  outerDiameterIn: number,
  xPct: number
): { tabCx: number; tabCy: number; holeRadiusPt: number } | null {
  const holeRIn = Math.max(0.03, (holeDiameterIn || 0.125) * 0.5);
  const outerRIn = Math.max(holeRIn + 0.045, (outerDiameterIn || 0.3125) * 0.5);
  const tabOuterR = Math.max(4, outerRIn * pxPerInch);

  let minX = dw;
  let maxX = -1;
  for (let y = 0; y < dh; y++) {
    const rowOff = y * dw;
    for (let x = 0; x < dw; x++) {
      if (dilatedMask[rowOff + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
  }
  if (maxX < minX) return null;

  const clampedPct = Math.max(0, Math.min(100, xPct));
  let tabCx = minX + (maxX - minX) * (clampedPct / 100);

  const findTopYInBand = (cx: number, halfBand: number): number => {
    const xStart = Math.max(0, Math.floor(cx - halfBand));
    const xEnd = Math.min(dw - 1, Math.ceil(cx + halfBand));
    for (let y = 0; y < dh; y++) {
      const rowOff = y * dw;
      for (let x = xStart; x <= xEnd; x++) {
        if (dilatedMask[rowOff + x]) return y;
      }
    }
    return dh;
  };

  let surfaceY = findTopYInBand(tabCx, Math.max(2, tabOuterR * 0.45));
  if (surfaceY >= dh) {
    // If chosen X falls in an empty gap between disconnected pieces, snap to nearest solid column
    let bestX = Math.round(tabCx);
    let bestY = dh;
    const maxSpan = Math.max(Math.round(tabCx - minX), Math.round(maxX - tabCx));
    for (let d = 1; d <= maxSpan; d++) {
      const lx = Math.round(tabCx) - d;
      if (lx >= minX) {
        const ly = findTopYInBand(lx, 2);
        if (ly < dh) {
          bestX = lx;
          bestY = ly;
          break;
        }
      }
      const rx = Math.round(tabCx) + d;
      if (rx <= maxX) {
        const ry = findTopYInBand(rx, 2);
        if (ry < dh) {
          bestX = rx;
          bestY = ry;
          break;
        }
      }
    }
    if (bestY >= dh) return null;
    tabCx = bestX;
    surfaceY = bestY;
  }

  // Position loop so its lower ~45% seats into the contour, plus a solid neck weld down to surfaceY
  const tabCy = Math.max(tabOuterR + 2, surfaceY - tabOuterR * 0.45);
  const rSq = tabOuterR * tabOuterR;
  const y0 = Math.max(1, Math.floor(tabCy - tabOuterR));
  const y1 = Math.min(dh - 2, Math.ceil(tabCy + tabOuterR));
  const x0 = Math.max(1, Math.floor(tabCx - tabOuterR));
  const x1 = Math.min(dw - 2, Math.ceil(tabCx + tabOuterR));
  for (let y = y0; y <= y1; y++) {
    const dy = y - tabCy;
    const rowOff = y * dw;
    for (let x = x0; x <= x1; x++) {
      const dx = x - tabCx;
      if (dx * dx + dy * dy <= rSq) {
        dilatedMask[rowOff + x] = 1;
      }
    }
  }

  // Solid neck bridge from loop center down into the contour surface so sloped/narrow tops never detach
  const neckHalfW = Math.max(2, tabOuterR * 0.65);
  const neckYStart = Math.max(1, Math.floor(tabCy));
  const neckYEnd = Math.min(dh - 2, Math.ceil(surfaceY + tabOuterR * 0.65));
  const neckX0 = Math.max(1, Math.floor(tabCx - neckHalfW));
  const neckX1 = Math.min(dw - 2, Math.ceil(tabCx + neckHalfW));
  for (let y = neckYStart; y <= neckYEnd; y++) {
    const rowOff = y * dw;
    for (let x = neckX0; x <= neckX1; x++) {
      dilatedMask[rowOff + x] = 1;
    }
  }

  return {
    tabCx,
    tabCy,
    holeRadiusPt: holeRIn * PT_PER_INCH,
  };
}

/**
 * Main pipeline: processes an image into both a high-visibility Preview SVG and
 * a true-to-scale Adobe Illustrator / GCC C180 Laser SVG.
 */
export function processImageForLaser(
  img: HTMLImageElement,
  settings: LaserSettings,
  overlays: DesignOverlay[] = [],
  availableFonts: FontEntry[] = BUILTIN_FONTS
): LaserResult {
  const t0 = performance.now();

  // Compute physical dimensions in Adobe Illustrator points (72pt = 1in)
  const widthIn = Math.max(0.5, settings.widthIn);
  const heightIn = Math.max(0.5, settings.heightIn);
  const widthPt = widthIn * PT_PER_INCH;
  const heightPt = heightIn * PT_PER_INCH;

  // Reserve outer padding for contour cutlines so offset never clips outside the artboard
  const marginPt =
    settings.cutMode === 'none' || settings.cutMode === 'ornament-ring' || settings.cutMode === 'custom-cutout'
      ? 0
      : Math.max(0, settings.cutOffsetIn) * PT_PER_INCH;
  const innerW = Math.max(10, widthPt - marginPt * 2);
  const innerH = Math.max(10, heightPt - marginPt * 2);

  const ornamentGeom =
    settings.cutMode === 'ornament-ring'
      ? getOrnamentGeometry(
          widthPt,
          heightPt,
          settings.holeDiameterIn || 0.1875,
          settings.ornamentRingWidthIn ?? 0.25
        )
      : null;

  // Working vector canvas (fast 680px max for crisp tracing & contour cutline)
  const { canvas: vecCanvas, w, h, alphaMask } = imageToCanvas(img, MAX_VECTOR_DIM);
  const vecCtx = vecCanvas.getContext('2d', { willReadFrequently: true })!;
  const vecImgData = vecCtx.getImageData(0, 0, w, h);
  let vecGray = toGrayscale(vecImgData.data, w, h, settings.brightness, settings.contrast, settings.gamma);

  // Fit image inside inner area preserving aspect ratio, then apply user scale & drag position
  const baseFitScale = Math.min(innerW / w, innerH / h);
  const fitScale = baseFitScale * Math.max(0.15, settings.artScale ?? 1);
  const artW = w * fitScale;
  const artH = h * fitScale;
  const centerX = ((settings.artXPct ?? 50) / 100) * widthPt;
  const centerY = ((settings.artYPct ?? 50) / 100) * heightPt;
  const offsetX = centerX - artW * 0.5;
  const offsetY = centerY - artH * 0.5;

  // Apply artboard-space clipping (ornament frame / cutout lasso) and background eraser strokes
  vecGray = applyArtboardMasksAndEraser(
    vecGray,
    w,
    h,
    offsetX,
    offsetY,
    artW,
    artH,
    widthPt,
    heightPt,
    settings,
    ornamentGeom
  );

  let engraveContent = '';
  let engravePathCount = 0;

  // Build binary mask for vectorization AND/OR contour cutline
  let mask = buildBinaryMask(vecGray, w, h, settings);
  mask = despeckleMask(mask, w, h, settings.despeckle);

  if (settings.mode === 'photo-dither' || settings.mode === 'line-art') {
    // Render at true laser DPI (up to MAX_DITHER_DIM) so portraits & fine ink lines stay razor sharp!
    const targetPx = Math.min(
      MAX_DITHER_DIM,
      Math.max(900, Math.round(Math.max(artW / PT_PER_INCH, artH / PT_PER_INCH) * settings.ditherDpi))
    );
    const { canvas: dCanvas, w: dw, h: dh } = imageToCanvas(img, targetPx);
    const dCtx = dCanvas.getContext('2d', { willReadFrequently: true })!;
    const dData = dCtx.getImageData(0, 0, dw, dh);
    let dGray = toGrayscale(
      dData.data,
      dw,
      dh,
      settings.mode === 'line-art' ? 0 : settings.brightness,
      settings.contrast,
      settings.mode === 'line-art' ? 1.0 : settings.gamma,
      settings.mode === 'line-art' ? 255 : settings.whitePoint
    );
    if (settings.mode === 'photo-dither') {
      dGray = unsharpMask(dGray, dw, dh, settings.sharpen);
      dGray = applyPhotoMask(dGray, dw, dh, settings.photoMask, settings.maskFeather);
    }
    dGray = applyArtboardMasksAndEraser(
      dGray,
      dw,
      dh,
      offsetX,
      offsetY,
      artW,
      artH,
      widthPt,
      heightPt,
      settings,
      ornamentGeom
    );
    const rasterUrl =
      settings.mode === 'line-art'
        ? lineArtToDataUrl(dGray, dw, dh, settings.threshold, settings.invert)
        : ditherToDataUrl(dGray, dw, dh, settings.ditherAlgo, settings.invert);
    // Use SVG 1.1 xlink:href + preserveAspectRatio + pixelated rendering so Illustrator keeps crisp 1-bit dots/lines
    engraveContent = `    <image x="${offsetX.toFixed(2)}" y="${offsetY.toFixed(2)}" width="${artW.toFixed(2)}" height="${artH.toFixed(2)}" preserveAspectRatio="none" image-rendering="pixelated" xlink:href="${rasterUrl}" />`;
    engravePathCount = 1;
  } else {
    // High-resolution vector trace (up to 1600px) so fine ink lines, eyes, smiles & details stay silky-smooth!
    const traceDim = settings.mode === 'vector' ? MAX_VECTOR_TRACE_DIM : MAX_VECTOR_DIM;
    let traceMask = mask;
    let traceW = w;
    let traceH = h;
    let traceScaleX = fitScale;
    let traceScaleY = fitScale;

    if (traceDim > MAX_VECTOR_DIM) {
      const { canvas: hiCanvas, w: hw, h: hh } = imageToCanvas(img, traceDim);
      const hiCtx = hiCanvas.getContext('2d', { willReadFrequently: true })!;
      const hiData = hiCtx.getImageData(0, 0, hw, hh);
      let hiGray = toGrayscale(hiData.data, hw, hh, settings.brightness, settings.contrast, 1.0);
      hiGray = applyArtboardMasksAndEraser(
        hiGray,
        hw,
        hh,
        offsetX,
        offsetY,
        artW,
        artH,
        widthPt,
        heightPt,
        settings,
        ornamentGeom
      );
      traceMask = buildBinaryMask(hiGray, hw, hh, settings);
      if (settings.despeckle > 0) {
        traceMask = despeckleMask(traceMask, hw, hh, settings.despeckle);
      }
      traceW = hw;
      traceH = hh;
      traceScaleX = artW / hw;
      traceScaleY = artH / hh;
    }

    let paths: string[];
    if (settings.mode === 'vector') {
      // Illustrator-grade Potrace corner-preserving cubic Bezier tracing!
      const alphaMax =
        settings.smoothness <= 0 ? 0.0 : settings.smoothness === 1 ? 0.9 : settings.smoothness === 2 ? 1.05 : 1.25;
      paths = tracePotracePaths(traceMask, traceW, traceH, traceScaleX, traceScaleY, offsetX, offsetY, {
        turdSize: Math.max(1, settings.despeckle),
        alphaMax,
        simplifyEps: Math.max(0.35, settings.simplify),
      });
    } else {
      const rawLoops = traceContours(traceMask, traceW, traceH);
      paths = [];
      for (const loop of rawLoops) {
        const simplified = simplifyClosedPolygon(loop, settings.simplify);
        const smoothed = chaikinSmooth(simplified, settings.smoothness);
        const d = polygonToSvgPath(smoothed, traceScaleX, traceScaleY, offsetX, offsetY);
        if (d) paths.push(d);
      }
    }
    engravePathCount = paths.length;
    if (paths.length > 0) {
      engraveContent = `    <path d="${paths.join(' ')}" fill="#000000" fill-rule="evenodd" stroke="none" />`;
    }
  }

  // Build Cut Layer (#FF0000, stroke only, 0.001in = 0.072pt for GCC C180)
  const cutElements: string[] = [];
  if (settings.cutMode === 'contour') {
    // If image has a transparent cutout (e.g. AI Cutout People), use its exact alpha silhouette so
    // bright white shirts/hats stay solidly inside the red cutline—AND apply Eraser strokes & Cutout polygon
    // so erasing stray lines immediately shrinks & re-centers the red cutout + hanging loop!
    let contourSourceMask = mask;
    if (alphaMask) {
      const cleanedAlpha = new Uint8Array(alphaMask);
      const eraserStrokes = settings.eraserStrokes || [];
      const cutoutPoly =
        settings.cutoutPolygon && settings.cutoutPolygon.length >= 3 ? settings.cutoutPolygon : null;

      if (eraserStrokes.length > 0 || cutoutPoly) {
        const minArtDim = Math.min(widthPt, heightPt);
        const preparedErasers = eraserStrokes
          .filter((s) => s.points.length > 0)
          .map((s) => {
            const rPt = Math.max(2, (s.radiusPct / 100) * minArtDim);
            const pts = s.points.map(([nx, ny]) => [nx * widthPt, ny * heightPt] as const);
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const [x, y] of pts) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
            return { pts, rSq: rPt * rPt, minX: minX - rPt, maxX: maxX + rPt, minY: minY - rPt, maxY: maxY + rPt };
          });

        const invW = 1 / w;
        const invH = 1 / h;
        for (let py = 0; py < h; py++) {
          const ay = offsetY + (py + 0.5) * invH * artH;
          const ny = ay / heightPt;
          for (let px = 0; px < w; px++) {
            const idx = py * w + px;
            if (!cleanedAlpha[idx]) continue;
            const ax = offsetX + (px + 0.5) * invW * artW;
            const nx = ax / widthPt;

            if (cutoutPoly && !pointInPolygon(nx, ny, cutoutPoly)) {
              cleanedAlpha[idx] = 0;
              continue;
            }

            for (const stroke of preparedErasers) {
              if (ax < stroke.minX || ax > stroke.maxX || ay < stroke.minY || ay > stroke.maxY) continue;
              const pts = stroke.pts;
              let hit = false;
              if (pts.length === 1) {
                const dx = ax - pts[0][0];
                const dy = ay - pts[0][1];
                hit = dx * dx + dy * dy <= stroke.rSq;
              } else {
                for (let i = 0; i < pts.length - 1; i++) {
                  if (distToSegmentSq(ax, ay, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= stroke.rSq) {
                    hit = true;
                    break;
                  }
                }
              }
              if (hit) {
                cleanedAlpha[idx] = 0;
                break;
              }
            }
          }
        }
      }

      // Despeckle stray tiny islands/branches so the red cutline hugs just the main subject
      contourSourceMask = despeckleMask(cleanedAlpha, w, h, Math.max(40, settings.despeckle * 4));
    }
    // Dilate binary mask in padded space (0 = exact outline with no expansion)
    const pxPerInchContour = PT_PER_INCH / fitScale;
    const offsetPx = Math.max(0, Math.round(Math.max(0, settings.cutOffsetIn) * pxPerInchContour));
    const tabPadPx = settings.ornamentTab
      ? Math.ceil(((settings.ornamentTabOuterIn ?? 0.3125) * 0.5) * pxPerInchContour * 2.4) + 8
      : 4;
    const pad = Math.max(offsetPx + 4, tabPadPx);
    const dw = w + pad * 2;
    const dh = h + pad * 2;
    const dilatedInput = new Uint8Array(dw * dh);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        dilatedInput[(y + pad) * dw + (x + pad)] = contourSourceMask[y * w + x];
      }
    }

    let dilatedMask: Uint8Array;
    if (offsetPx === 0) {
      dilatedMask = dilatedInput;
    } else {
      const distSq = euclideanDistanceTransformSq(dilatedInput, dw, dh);
      const threshSq = offsetPx * offsetPx;
      dilatedMask = new Uint8Array(dw * dh);
      for (let i = 0; i < dw * dh; i++) {
        dilatedMask[i] = distSq[i] <= threshSq ? 1 : 0;
      }
    }

    if (settings.cutOuterOnly) {
      dilatedMask = fillInteriorHoles(dilatedMask, dw, dh);
    }

    // Optional Ornament / Keychain Hanging Tab fused seamlessly onto top contour!
    let tabHolePt: { cx: number; cy: number; r: number } | null = null;
    if (settings.ornamentTab) {
      const stamped = stampFusedOrnamentTab(
        dilatedMask,
        dw,
        dh,
        pxPerInchContour,
        settings.holeDiameterIn || 0.125,
        settings.ornamentTabOuterIn ?? 0.3125,
        settings.ornamentTabXPct ?? 50
      );
      if (stamped) {
        tabHolePt = {
          cx: (stamped.tabCx - pad) * fitScale + offsetX,
          cy: (stamped.tabCy - pad) * fitScale + offsetY,
          r: stamped.holeRadiusPt,
        };
      }
    }

    const cutLoops = traceContours(dilatedMask, dw, dh);
    for (const loop of cutLoops) {
      // Shift back by -pad
      const shifted = loop.map((p) => ({ x: p.x - pad, y: p.y - pad }));
      const simplified = simplifyClosedPolygon(shifted, Math.max(1.2, settings.simplify * 1.4));
      const smoothed = chaikinSmooth(simplified, Math.max(2, settings.smoothness));
      const d = polygonToSvgPath(smoothed, fitScale, fitScale, offsetX, offsetY);
      if (d) cutElements.push(`    <path d="${d}" />`);
    }

    if (tabHolePt) {
      cutElements.push(
        `    <circle cx="${tabHolePt.cx.toFixed(2)}" cy="${tabHolePt.cy.toFixed(2)}" r="${tabHolePt.r.toFixed(2)}" />`
      );
    }
  } else if (settings.cutMode === 'ornament-ring' && ornamentGeom) {
    // Classic Round Ornament Template: fused outer circle + hanging bail + hanging hole + optional inner frame ring
    cutElements.push(`    <path d="${ornamentGeom.fusedOuterPathD}" />`);
    cutElements.push(
      `    <circle cx="${ornamentGeom.cx.toFixed(2)}" cy="${ornamentGeom.bailCy.toFixed(2)}" r="${ornamentGeom.bailHoleR.toFixed(2)}" />`
    );
    if (settings.ornamentTwoLayer) {
      cutElements.push(
        `    <circle cx="${ornamentGeom.cx.toFixed(2)}" cy="${ornamentGeom.cy.toFixed(2)}" r="${ornamentGeom.innerR.toFixed(2)}" />`
      );
    }
  } else if (settings.cutMode === 'custom-cutout' && settings.cutoutPolygon && settings.cutoutPolygon.length >= 3) {
    // Freehand People / Subject Cutout: rasterize lasso polygon in artboard space -> smooth offset dilation -> optional hanging tab!
    const gridMax = 420;
    const gridScale = gridMax / Math.max(widthPt, heightPt);
    const gw = Math.max(40, Math.round(widthPt * gridScale));
    const gh = Math.max(40, Math.round(heightPt * gridScale));

    // Rasterize polygon using offscreen canvas (fast & exact)
    const polyCanvas = document.createElement('canvas');
    polyCanvas.width = gw;
    polyCanvas.height = gh;
    const pCtx = polyCanvas.getContext('2d', { willReadFrequently: true })!;
    pCtx.fillStyle = '#000000';
    pCtx.fillRect(0, 0, gw, gh);
    pCtx.fillStyle = '#FFFFFF';
    pCtx.beginPath();
    settings.cutoutPolygon.forEach(([nx, ny], idx) => {
      const gx = nx * gw;
      const gy = ny * gh;
      if (idx === 0) pCtx.moveTo(gx, gy);
      else pCtx.lineTo(gx, gy);
    });
    pCtx.closePath();
    pCtx.fill();

    const pData = pCtx.getImageData(0, 0, gw, gh).data;
    const pxPerInchCutout = PT_PER_INCH * gridScale;
    const offsetPx = Math.max(0, Math.round(Math.max(0, settings.cutOffsetIn) * pxPerInchCutout));
    const tabPadPx = settings.ornamentTab
      ? Math.ceil(((settings.ornamentTabOuterIn ?? 0.3125) * 0.5) * pxPerInchCutout * 2.4) + 12
      : 24;
    const pad = Math.max(offsetPx + 24, tabPadPx);
    const dw = gw + pad * 2;
    const dh = gh + pad * 2;
    const dilatedInput = new Uint8Array(dw * dh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        if (pData[(y * gw + x) * 4] > 128) {
          dilatedInput[(y + pad) * dw + (x + pad)] = 1;
        }
      }
    }

    let dilatedMask: Uint8Array;
    if (offsetPx === 0) {
      dilatedMask = dilatedInput;
    } else {
      const distSq = euclideanDistanceTransformSq(dilatedInput, dw, dh);
      const threshSq = offsetPx * offsetPx;
      dilatedMask = new Uint8Array(dw * dh);
      for (let i = 0; i < dw * dh; i++) {
        dilatedMask[i] = distSq[i] <= threshSq ? 1 : 0;
      }
    }
    dilatedMask = fillInteriorHoles(dilatedMask, dw, dh);

    // Optional fused hanging bail solidly welded onto the top contour of the cutout silhouette
    let tabHolePt: { cx: number; cy: number; r: number } | null = null;
    if (settings.ornamentTab) {
      const stamped = stampFusedOrnamentTab(
        dilatedMask,
        dw,
        dh,
        pxPerInchCutout,
        settings.holeDiameterIn || 0.125,
        settings.ornamentTabOuterIn ?? 0.3125,
        settings.ornamentTabXPct ?? 50
      );
      if (stamped) {
        tabHolePt = {
          cx: (stamped.tabCx - pad) / gridScale,
          cy: (stamped.tabCy - pad) / gridScale,
          r: stamped.holeRadiusPt,
        };
      }
    }

    const cutLoops = traceContours(dilatedMask, dw, dh);
    const invScale = 1 / gridScale;
    for (const loop of cutLoops) {
      const shifted = loop.map((p) => ({ x: p.x - pad, y: p.y - pad }));
      const simplified = simplifyClosedPolygon(shifted, 1.5);
      const smoothed = chaikinSmooth(simplified, 2);
      const d = polygonToSvgPath(smoothed, invScale, invScale, 0, 0);
      if (d) cutElements.push(`    <path d="${d}" />`);
    }
    if (tabHolePt) {
      cutElements.push(
        `    <circle cx="${tabHolePt.cx.toFixed(2)}" cy="${tabHolePt.cy.toFixed(2)}" r="${tabHolePt.r.toFixed(2)}" />`
      );
    }
  } else if (settings.cutMode === 'rounded-rect') {
    const pad = 2;
    const rx = Math.min(settings.cornerRadiusIn * PT_PER_INCH, Math.min(widthPt, heightPt) * 0.45);
    cutElements.push(
      `    <rect x="${pad.toFixed(2)}" y="${pad.toFixed(2)}" width="${(widthPt - pad * 2).toFixed(2)}" height="${(heightPt - pad * 2).toFixed(2)}" rx="${rx.toFixed(2)}" />`
    );
  } else if (settings.cutMode === 'arch') {
    const pad = 2;
    const wA = widthPt - pad * 2;
    const hA = heightPt - pad * 2;
    const defaultRise = Math.min(wA * 0.5, hA * 0.45);
    const archRise = Math.max(6, Math.min(hA * 0.92, settings.archRiseIn !== undefined ? settings.archRiseIn * PT_PER_INCH : defaultRise));
    const rx = wA * 0.5;
    const left = pad;
    const right = widthPt - pad;
    const top = pad;
    const bot = heightPt - pad;
    const shoulderY = top + archRise;
    const d = `M ${left.toFixed(2)} ${bot.toFixed(2)} L ${left.toFixed(2)} ${shoulderY.toFixed(2)} A ${rx.toFixed(2)} ${archRise.toFixed(2)} 0 0 1 ${right.toFixed(2)} ${shoulderY.toFixed(2)} L ${right.toFixed(2)} ${bot.toFixed(2)} Z`;
    cutElements.push(`    <path d="${d}" />`);
  } else if (settings.cutMode === 'notched-plaque') {
    // Classic rustic hand-carved sign plaque with concave notched corners
    const pad = 2;
    const left = pad;
    const right = widthPt - pad;
    const top = pad;
    const bot = heightPt - pad;
    const notch = Math.max(12, Math.min(Math.max(0.35, settings.cornerRadiusIn) * PT_PER_INCH, Math.min(widthPt, heightPt) * 0.28));
    const d = [
      `M ${(left + notch).toFixed(2)} ${top.toFixed(2)}`,
      `L ${(right - notch).toFixed(2)} ${top.toFixed(2)}`,
      `A ${notch.toFixed(2)} ${notch.toFixed(2)} 0 0 0 ${right.toFixed(2)} ${(top + notch).toFixed(2)}`,
      `L ${right.toFixed(2)} ${(bot - notch).toFixed(2)}`,
      `A ${notch.toFixed(2)} ${notch.toFixed(2)} 0 0 0 ${(right - notch).toFixed(2)} ${bot.toFixed(2)}`,
      `L ${(left + notch).toFixed(2)} ${bot.toFixed(2)}`,
      `A ${notch.toFixed(2)} ${notch.toFixed(2)} 0 0 0 ${left.toFixed(2)} ${(bot - notch).toFixed(2)}`,
      `L ${left.toFixed(2)} ${(top + notch).toFixed(2)}`,
      `A ${notch.toFixed(2)} ${notch.toFixed(2)} 0 0 0 ${(left + notch).toFixed(2)} ${top.toFixed(2)}`,
      'Z',
    ].join(' ');
    cutElements.push(`    <path d="${d}" />`);
  } else if (settings.cutMode === 'circle') {
    const r = Math.min(widthPt, heightPt) * 0.5 - 2;
    cutElements.push(
      `    <circle cx="${(widthPt * 0.5).toFixed(2)}" cy="${(heightPt * 0.5).toFixed(2)}" r="${r.toFixed(2)}" />`
    );
  } else if (settings.cutMode === 'oval') {
    cutElements.push(
      `    <ellipse cx="${(widthPt * 0.5).toFixed(2)}" cy="${(heightPt * 0.5).toFixed(2)}" rx="${(widthPt * 0.5 - 2).toFixed(2)}" ry="${(heightPt * 0.5 - 2).toFixed(2)}" />`
    );
  }

  // Optional Hanging Holes (also on Cut layer in #FF0000)
  const holeR = (settings.holeDiameterIn * PT_PER_INCH) * 0.5;
  if (settings.holeMode === 'top-center' && holeR > 0) {
    const cy = Math.max(holeR + 10, heightPt * 0.08);
    cutElements.push(`    <circle cx="${(widthPt * 0.5).toFixed(2)}" cy="${cy.toFixed(2)}" r="${holeR.toFixed(2)}" />`);
  } else if (settings.holeMode === 'top-corners' && holeR > 0) {
    const inset = Math.max(holeR + 14, Math.min(widthPt, heightPt) * 0.08);
    cutElements.push(`    <circle cx="${inset.toFixed(2)}" cy="${inset.toFixed(2)}" r="${holeR.toFixed(2)}" />`);
    cutElements.push(
      `    <circle cx="${(widthPt - inset).toFixed(2)}" cy="${inset.toFixed(2)}" r="${holeR.toFixed(2)}" />`
    );
  }

  // Render interactive Design Overlays (Text + Shapes) into Engrave & Cut layers
  const previewStroke = Math.max(1.2, Math.max(widthPt, heightPt) * 0.003);
  const illustratorOverlays = renderOverlaysToSvg(
    overlays,
    widthPt,
    heightPt,
    false,
    0.001,
    availableFonts,
    settings.textAsOutlines
  );
  const previewOverlays = renderOverlaysToSvg(
    overlays,
    widthPt,
    heightPt,
    true,
    previewStroke,
    availableFonts,
    settings.textAsOutlines
  );

  // Optional Engraved Inset Border Line (great for hand-carved router signs & laser plaques!)
  let insetBorderMarkup = '';
  const insetPt = Math.max(0, (settings.insetBorderIn ?? 0) * PT_PER_INCH);
  if (insetPt >= 4 && insetPt < Math.min(widthPt, heightPt) * 0.42) {
    const borderStrokePt = Math.max(1.8, Math.min(4.5, Math.min(widthPt, heightPt) * 0.0045));
    const sw = borderStrokePt.toFixed(2);
    if (settings.cutMode === 'circle') {
      const r = Math.max(6, Math.min(widthPt, heightPt) * 0.5 - 2 - insetPt);
      insetBorderMarkup = `    <circle cx="${(widthPt * 0.5).toFixed(2)}" cy="${(heightPt * 0.5).toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="#000000" stroke-width="${sw}" />`;
    } else if (settings.cutMode === 'oval') {
      const rx = Math.max(6, widthPt * 0.5 - 2 - insetPt);
      const ry = Math.max(6, heightPt * 0.5 - 2 - insetPt);
      insetBorderMarkup = `    <ellipse cx="${(widthPt * 0.5).toFixed(2)}" cy="${(heightPt * 0.5).toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="none" stroke="#000000" stroke-width="${sw}" />`;
    } else if (settings.cutMode === 'arch') {
      const pad = 2 + insetPt;
      const wA = Math.max(12, widthPt - pad * 2);
      const hA = Math.max(12, heightPt - pad * 2);
      const fullW = widthPt - 4;
      const fullH = heightPt - 4;
      const defaultRise = Math.min(fullW * 0.5, fullH * 0.45);
      const outerRise = Math.max(6, Math.min(fullH * 0.92, settings.archRiseIn !== undefined ? settings.archRiseIn * PT_PER_INCH : defaultRise));
      const innerRise = Math.max(4, Math.min(hA * 0.92, outerRise * (wA / Math.max(12, fullW))));
      const rx = wA * 0.5;
      const left = pad;
      const right = widthPt - pad;
      const top = pad;
      const bot = heightPt - pad;
      const shoulderY = top + innerRise;
      const d = `M ${left.toFixed(2)} ${bot.toFixed(2)} L ${left.toFixed(2)} ${shoulderY.toFixed(2)} A ${rx.toFixed(2)} ${innerRise.toFixed(2)} 0 0 1 ${right.toFixed(2)} ${shoulderY.toFixed(2)} L ${right.toFixed(2)} ${bot.toFixed(2)} Z`;
      insetBorderMarkup = `    <path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linejoin="round" />`;
    } else if (settings.cutMode === 'notched-plaque') {
      const pad = 2 + insetPt;
      const left = pad;
      const right = widthPt - pad;
      const top = pad;
      const bot = heightPt - pad;
      const baseNotch = Math.max(12, Math.min(Math.max(0.35, settings.cornerRadiusIn) * PT_PER_INCH, Math.min(widthPt, heightPt) * 0.28));
      const notch = Math.max(8, Math.min(baseNotch + insetPt * 0.25, Math.min(right - left, bot - top) * 0.32));
      const d = [
        `M ${(left + notch).toFixed(2)} ${top.toFixed(2)}`,
        `L ${(right - notch).toFixed(2)} ${top.toFixed(2)}`,
        `A ${notch.toFixed(2)} ${notch.toFixed(2)} 0 0 0 ${right.toFixed(2)} ${(top + notch).toFixed(2)}`,
        `L ${right.toFixed(2)} ${(bot - notch).toFixed(2)}`,
        `A ${notch.toFixed(2)} ${notch.toFixed(2)} 0 0 0 ${(right - notch).toFixed(2)} ${bot.toFixed(2)}`,
        `L ${(left + notch).toFixed(2)} ${bot.toFixed(2)}`,
        `A ${notch.toFixed(2)} ${notch.toFixed(2)} 0 0 0 ${left.toFixed(2)} ${(bot - notch).toFixed(2)}`,
        `L ${left.toFixed(2)} ${(top + notch).toFixed(2)}`,
        `A ${notch.toFixed(2)} ${notch.toFixed(2)} 0 0 0 ${(left + notch).toFixed(2)} ${top.toFixed(2)}`,
        'Z',
      ].join(' ');
      insetBorderMarkup = `    <path d="${d}" fill="none" stroke="#000000" stroke-width="${sw}" stroke-linejoin="round" />`;
    } else if (settings.cutMode === 'rounded-rect' || settings.cutMode === 'none') {
      const pad = 2 + insetPt;
      const wR = Math.max(12, widthPt - pad * 2);
      const hR = Math.max(12, heightPt - pad * 2);
      const rx = Math.max(0, Math.min(settings.cornerRadiusIn * PT_PER_INCH, Math.min(widthPt, heightPt) * 0.45) - insetPt * 0.5);
      insetBorderMarkup = `    <rect x="${pad.toFixed(2)}" y="${pad.toFixed(2)}" width="${wR.toFixed(2)}" height="${hR.toFixed(2)}" rx="${rx.toFixed(2)}" fill="none" stroke="#000000" stroke-width="${sw}" />`;
    }
  }

  const allIllustratorEngrave = [engraveContent, insetBorderMarkup, ...illustratorOverlays.engraveMarkup].filter(Boolean).join('\n');
  const rawIllustratorCut = [...cutElements, ...illustratorOverlays.cutMarkup].filter(Boolean).join('\n');
  const allIllustratorCut = normalizeCutSvgForC180(rawIllustratorCut, '    ');

  const allPreviewEngrave = [engraveContent, insetBorderMarkup, ...previewOverlays.engraveMarkup].filter(Boolean).join('\n');
  const allPreviewCut = [...cutElements, ...previewOverlays.cutMarkup].filter(Boolean).join('\n');

  const cutPathCount = (allIllustratorCut.match(/<path\b/gi) || []).length || (cutElements.length + illustratorOverlays.cutMarkup.length);
  engravePathCount += illustratorOverlays.engraveMarkup.length;

  const wrapMirror = (inner: string) =>
    settings.mirrorHorizontal && inner
      ? `    <g transform="translate(${widthPt.toFixed(2)}, 0) scale(-1, 1)">\n${inner}\n    </g>`
      : inner;

  // Build Adobe Illustrator SVG 1.1 export for GCC LaserPro C180 (Manual Color Fill mode):
  // - Exact physical width/height in inches with matching 72pt/in viewBox (100% scale, zero resampling)
  // - <g id="Engrave"> first, <g id="Cut"> second
  // - Separate <path> elements in Cut (inner holes first, outer perimeter last)
  // - Strict GCC cut attributes explicitly on every cut <path> with zero transparency/filter/clip attributes
  const illustratorSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg version="1.1"
     xmlns="http://www.w3.org/2000/svg"
     xmlns:xlink="http://www.w3.org/1999/xlink"
     width="${widthIn.toFixed(3)}in"
     height="${heightIn.toFixed(3)}in"
     viewBox="0 0 ${widthPt.toFixed(2)} ${heightPt.toFixed(2)}">
  <title>C180 Laser Studio Export (${widthIn.toFixed(2)}in x ${heightIn.toFixed(2)}in)</title>
  <!-- Engrave Layer: Pure RGB Black (#000000) -->
  <g id="Engrave" fill="#000000" stroke="none">
${wrapMirror(allIllustratorEngrave)}
  </g>
  <!-- Cut Layer: Pure RGB Red rgb(255, 0, 0), Hairline 0.001pt Stroke, Separate Paths (Inner Holes First) -->
  <g id="Cut">
${wrapMirror(allIllustratorCut)}
  </g>
</svg>
`;

  // Preview SVG uses a screen-visible red stroke so hairline is clearly visible on monitor
  const previewSvg = `<svg version="1.1"
     xmlns="http://www.w3.org/2000/svg"
     xmlns:xlink="http://www.w3.org/1999/xlink"
     viewBox="0 0 ${widthPt.toFixed(2)} ${heightPt.toFixed(2)}"
     width="100%" height="100%">
  <g id="Engrave" fill="#000000" stroke="none">
${wrapMirror(allPreviewEngrave)}
  </g>
  <g id="Cut" fill="none" stroke="#FF0000" stroke-width="${previewStroke.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">
${wrapMirror(allPreviewCut)}
  </g>
</svg>`;

  return {
    previewSvg,
    illustratorSvg,
    engravePathCount,
    cutPathCount,
    widthIn,
    heightIn,
    processingMs: Math.round(performance.now() - t0),
  };
}
