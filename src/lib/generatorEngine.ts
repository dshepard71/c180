import * as opentype from 'opentype.js';
import {
  ensureOpentypeFontLoaded,
  getCachedOpentypeFont,
  type FontEntry,
} from './fontLibrary';
import { normalizeCutSvgForC180 } from './c180SvgExport';

export const PT_PER_INCH = 72;
export const PT_PER_MM = 72 / 25.4;
export const C180_MAX_W_IN = 18;
export const C180_MAX_H_IN = 12;

export interface BundledFontDef {
  id: string;
  label: string;
  file: string;
  family: string;
  category: 'display' | 'varsity' | 'script';
}

export const BUNDLED_GENERATOR_FONTS: BundledFontDef[] = [
  {
    id: 'bundled:luckiest-guy',
    label: 'Luckiest Guy',
    file: '/fonts/LuckiestGuy-Regular.ttf',
    family: 'GenLuckiestGuy',
    category: 'display',
  },
  {
    id: 'bundled:henny-penny',
    label: 'Henny Penny',
    file: '/fonts/HennyPenny-Regular.ttf',
    family: 'GenHennyPenny',
    category: 'display',
  },
  {
    id: 'bundled:pacifico',
    label: 'Pacifico',
    file: '/fonts/Pacifico-Regular.ttf',
    family: 'GenPacifico',
    category: 'script',
  },
  {
    id: 'bundled:lobster',
    label: 'Lobster',
    file: '/fonts/Lobster-Regular.ttf',
    family: 'GenLobster',
    category: 'script',
  },
  {
    id: 'bundled:great-vibes',
    label: 'Great Vibes',
    file: '/fonts/GreatVibes-Regular.ttf',
    family: 'GenGreatVibes',
    category: 'script',
  },
  {
    id: 'bundled:graduate',
    label: 'Varsity Bold',
    file: '/fonts/Graduate-Regular.ttf',
    family: 'GenGraduate',
    category: 'varsity',
  },
  {
    id: 'bundled:anton',
    label: 'Anton',
    file: '/fonts/Anton-Regular.ttf',
    family: 'GenAnton',
    category: 'varsity',
  },
  {
    id: 'bundled:national-park',
    label: 'National Park',
    file: '/fonts/NationalPark-Bold.ttf',
    family: 'GenNationalPark',
    category: 'display',
  },
  {
    id: 'bundled:arvo-bold',
    label: 'Arvo Slab',
    file: '/fonts/Arvo-Bold.ttf',
    family: 'GenArvoBold',
    category: 'varsity',
  },
];

const bundledFontCache = new Map<string, opentype.Font>();
const bundledFontPromises = new Map<string, Promise<opentype.Font>>();

/**
 * Load a bundled .ttf font from /fonts/, register it in document.fonts for UI buttons,
 * and parse it with opentype.js for exact vector Bezier outlines.
 */
export async function loadBundledFont(fontId: string): Promise<opentype.Font> {
  const cached = bundledFontCache.get(fontId);
  if (cached) return cached;

  const existingPromise = bundledFontPromises.get(fontId);
  if (existingPromise) return existingPromise;

  const def =
    BUNDLED_GENERATOR_FONTS.find((f) => f.id === fontId) || BUNDLED_GENERATOR_FONTS[0];

  const promise = (async () => {
    const res = await fetch(def.file);
    if (!res.ok) throw new Error(`Failed to load font ${def.label}`);
    const buffer = await res.arrayBuffer();

    // Register in browser for font button previews
    try {
      const face = new FontFace(def.family, buffer.slice(0));
      await face.load();
      document.fonts.add(face);
    } catch {
      // ignore if already registered
    }

    const parsed = opentype.parse(buffer);
    bundledFontCache.set(fontId, parsed);
    return parsed;
  })();

  bundledFontPromises.set(fontId, promise);
  return promise;
}

/**
 * Preload all bundled generator fonts in parallel so font selector buttons render in their true typeface.
 */
export function preloadAllBundledFonts(): void {
  for (const f of BUNDLED_GENERATOR_FONTS) {
    void loadBundledFont(f.id).catch(() => {});
  }
}

/**
 * Resolve either a bundled font ID or a local/uploaded FontEntry to an opentype.Font.
 */
export async function resolveGeneratorFont(
  fontId: string,
  extraFonts: FontEntry[] = []
): Promise<opentype.Font> {
  if (fontId.startsWith('bundled:')) {
    return loadBundledFont(fontId);
  }
  const cached = getCachedOpentypeFont(fontId);
  if (cached) return cached;
  const entry = extraFonts.find((f) => f.id === fontId);
  if (entry) {
    const loaded = await ensureOpentypeFontLoaded(entry);
    if (loaded) return loaded;
  }
  return loadBundledFont(BUNDLED_GENERATOR_FONTS[0].id);
}

export interface MeasuredTextOutline {
  pathD: string;
  widthPt: number;
  heightPt: number;
  /** Original bbox before normalization to (0, 0) */
  rawMinX: number;
  rawMinY: number;
}

/**
 * Measure and build an exact Bezier SVG path for `text` using opentype.js,
 * normalized so its tight bounding box starts at (0, 0) -> (widthPt, heightPt).
 */
export function buildNormalizedTextOutline(
  font: opentype.Font,
  text: string,
  fontSizePt: number,
  letterSpacingPt = 0
): MeasuredTextOutline {
  const clean = text.trim();
  if (!clean) {
    return { pathD: '', widthPt: 0, heightPt: 0, rawMinX: 0, rawMinY: 0 };
  }

  const scale = fontSizePt / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(clean);

  const combined = new opentype.Path();
  let cursorX = 0;
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    const gPath = g.getPath(cursorX, 0, fontSizePt);
    for (const cmd of gPath.commands) {
      combined.commands.push(cmd);
    }
    let adv = (g.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
    if (i < glyphs.length - 1) {
      adv += font.getKerningValue(g, glyphs[i + 1]) * scale;
      adv += letterSpacingPt;
    }
    cursorX += adv;
  }

  const bbox = combined.getBoundingBox();
  if (!Number.isFinite(bbox.x1) || !Number.isFinite(bbox.x2)) {
    return { pathD: '', widthPt: 0, heightPt: 0, rawMinX: 0, rawMinY: 0 };
  }

  const dx = -bbox.x1;
  const dy = -bbox.y1;
  for (const cmd of combined.commands) {
    if ('x' in cmd && typeof cmd.x === 'number') cmd.x += dx;
    if ('y' in cmd && typeof cmd.y === 'number') cmd.y += dy;
    if ('x1' in cmd && typeof cmd.x1 === 'number') cmd.x1 += dx;
    if ('y1' in cmd && typeof cmd.y1 === 'number') cmd.y1 += dy;
    if ('x2' in cmd && typeof cmd.x2 === 'number') cmd.x2 += dx;
    if ('y2' in cmd && typeof cmd.y2 === 'number') cmd.y2 += dy;
  }

  return {
    pathD: combined.toPathData(2),
    widthPt: Math.max(0.1, bbox.x2 - bbox.x1),
    heightPt: Math.max(0.1, bbox.y2 - bbox.y1),
    rawMinX: bbox.x1,
    rawMinY: bbox.y1,
  };
}

// ============================================================================
// Exact Euclidean Offset Contour + Welded Hanging Hoop Geometry
// ============================================================================

interface Point {
  x: number;
  y: number;
}

function euclideanDistanceTransformSq(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e12;
  const f = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) f[i] = mask[i] ? 0 : INF;

  const maxDim = Math.max(w, h);
  const v = new Int32Array(maxDim);
  const z = new Float32Array(maxDim + 1);
  const d = new Float32Array(maxDim);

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
    for (let q = 0; q < n; q++) src[offset + q * stride] = d[q];
  }

  for (let x = 0; x < w; x++) edt1d(f, x, w, h);
  for (let y = 0; y < h; y++) edt1d(f, y * w, 1, w);
  return f;
}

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
  for (let i = 0; i < w * h; i++) filled[i] = exterior[i] ? 0 : 1;
  return filled;
}

function traceContours(mask: Uint8Array, w: number, h: number): Point[][] {
  const pw = w + 2;
  const ph = h + 2;
  const padded = new Uint8Array(pw * ph);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      padded[(y + 1) * pw + (x + 1)] = mask[y * w + x];
    }
  }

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

      const topX = x * 2 + 1, topY = y * 2;
      const rightX = (x + 1) * 2, rightY = y * 2 + 1;
      const bottomX = x * 2 + 1, bottomY = (y + 1) * 2;
      const leftX = x * 2, leftY = y * 2 + 1;

      switch (code) {
        case 1: addSeg(leftX, leftY, bottomX, bottomY); break;
        case 2: addSeg(bottomX, bottomY, rightX, rightY); break;
        case 3: addSeg(leftX, leftY, rightX, rightY); break;
        case 4: addSeg(rightX, rightY, topX, topY); break;
        case 5: addSeg(leftX, leftY, topX, topY); addSeg(bottomX, bottomY, rightX, rightY); break;
        case 6: addSeg(bottomX, bottomY, topX, topY); break;
        case 7: addSeg(leftX, leftY, topX, topY); break;
        case 8: addSeg(topX, topY, leftX, leftY); break;
        case 9: addSeg(topX, topY, bottomX, bottomY); break;
        case 10: addSeg(topX, topY, rightX, rightY); addSeg(leftX, leftY, bottomX, bottomY); break;
        case 11: addSeg(topX, topY, rightX, rightY); break;
        case 12: addSeg(rightX, rightY, leftX, leftY); break;
        case 13: addSeg(rightX, rightY, bottomX, bottomY); break;
        case 14: addSeg(bottomX, bottomY, leftX, leftY); break;
      }
    }
  }

  const loops: Point[][] = [];
  const decode = (key: number): Point => {
    const x2 = key % stride;
    const y2 = (key - x2) / stride;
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
      if (poly.length >= 3) loops.push(poly);
    }
  }
  return loops;
}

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
    const ex = p.x - (a.x + t * dx);
    const ey = p.y - (a.y + t * dy);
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

function chaikinSmoothClosed(pts: Point[], passes: number): Point[] {
  let curr = pts;
  for (let p = 0; p < passes; p++) {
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

function polygonToSmoothSvgPath(pts: Point[], scaleX: number, scaleY: number, offsetX: number, offsetY: number): string {
  if (pts.length < 3) return '';
  const n = pts.length;
  const sx = (p: Point) => (p.x * scaleX + offsetX).toFixed(2);
  const sy = (p: Point) => (p.y * scaleY + offsetY).toFixed(2);
  const parts: string[] = [`M${sx(pts[0])} ${sy(pts[0])}`];
  for (let i = 1; i < n; i++) {
    parts.push(`L${sx(pts[i])} ${sy(pts[i])}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

export type HoopSize = 'none' | 'small' | 'large';

export interface HoopSpec {
  outerRadiusPt: number;
  holeRadiusPt: number;
}

export function getHoopSpec(size: HoopSize): HoopSpec | null {
  if (size === 'none') return null;
  if (size === 'small') {
    return {
      outerRadiusPt: 4.5 * PT_PER_MM, // 9mm outer boss
      holeRadiusPt: 1.75 * PT_PER_MM, // 3.5mm jump-ring hole
    };
  }
  return {
    outerRadiusPt: 6.0 * PT_PER_MM, // 12mm outer boss
    holeRadiusPt: 2.5 * PT_PER_MM,  // 5.0mm carabiner/lanyard hole
  };
}

export function getHoopSpecFromDiameterMm(holeDiameterMm: number, wallMm = 2.8): HoopSpec {
  const clampedHoleMm = Math.max(1.5, Math.min(12, holeDiameterMm));
  const holeRadiusPt = clampedHoleMm * 0.5 * PT_PER_MM;
  const outerRadiusPt = (clampedHoleMm * 0.5 + wallMm) * PT_PER_MM;
  return { outerRadiusPt, holeRadiusPt };
}

export interface OffsetContourInput {
  /** Width & height of the inner artwork bounding box in points (72pt = 1in) */
  artWidthPt: number;
  artHeightPt: number;
  /** SVG inner markup (in [0..artWidthPt, 0..artHeightPt]) to rasterize for the offset silhouette */
  silhouetteSvgInner: string;
  /** Offset distance in mm (e.g., 3, 4, 5) */
  offsetMm: number;
  /** Hanging hoop option */
  hoopSize: HoopSize;
  /** Optional exact hanging hole diameter in mm (overrides preset hole size when hoopSize !== 'none') */
  hoopHoleDiameterMm?: number;
  /** Manual hoop nudges in mm */
  hoopNudgeXMm: number;
  hoopNudgeYMm: number;
}

export interface OffsetContourOutput {
  /** Full item bounding width & height in points */
  itemWidthPt: number;
  itemHeightPt: number;
  /** Translation (tx, ty) in points to place the inner artwork inside the item's [0..itemWidthPt, 0..itemHeightPt] box */
  artTxPt: number;
  artTyPt: number;
  /** Red cut outer contour SVG path(s) in item coordinates */
  outerCutPathsD: string[];
  /** Optional circular hoop hole in item coordinates */
  hoopHole: { cx: number; cy: number; r: number } | null;
}

/**
 * Rasterize an SVG silhouette offscreen, compute exact Euclidean offset + welded hanging hoop,
 * and trace ultra-smooth vector cut paths in exact Adobe Illustrator points (72pt/in).
 */
export async function generateOffsetCutContour(
  input: OffsetContourInput
): Promise<OffsetContourOutput> {
  const offsetPt = Math.max(1.5, input.offsetMm * PT_PER_MM);
  const hoopSpec =
    input.hoopSize === 'none'
      ? null
      : typeof input.hoopHoleDiameterMm === 'number' && input.hoopHoleDiameterMm > 0
      ? getHoopSpecFromDiameterMm(input.hoopHoleDiameterMm)
      : getHoopSpec(input.hoopSize);

  const nudgeXPt = input.hoopNudgeXMm * PT_PER_MM;
  const nudgeYPt = input.hoopNudgeYMm * PT_PER_MM;

  // Extra margin around the artwork so offset + hoop never clip
  const hoopExtraLeft = hoopSpec ? hoopSpec.outerRadiusPt * 2.1 + Math.max(0, -nudgeXPt) : 0;
  const hoopExtraRight = hoopSpec ? Math.max(0, nudgeXPt) : 0;
  const hoopExtraVert = hoopSpec ? Math.abs(nudgeYPt) + hoopSpec.outerRadiusPt : 0;

  const padLeft = offsetPt + hoopExtraLeft + 4;
  const padRight = offsetPt + hoopExtraRight + 4;
  const padTop = offsetPt + hoopExtraVert + 4;
  const padBottom = offsetPt + hoopExtraVert + 4;

  const worldW = input.artWidthPt + padLeft + padRight;
  const worldH = input.artHeightPt + padTop + padBottom;

  // High-resolution raster scale (~3.5 px/pt = ~252 DPI, capped at 900px max dim for snappy performance)
  const pxPerPt = Math.min(4.0, Math.max(1.8, 860 / Math.max(worldW, worldH)));
  const cw = Math.max(48, Math.ceil(worldW * pxPerPt));
  const ch = Math.max(48, Math.ceil(worldH * pxPerPt));

  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}" viewBox="0 0 ${worldW.toFixed(2)} ${worldH.toFixed(2)}">
    <rect width="100%" height="100%" fill="#FFFFFF"/>
    <g transform="translate(${padLeft.toFixed(2)}, ${padTop.toFixed(2)})">${input.silhouetteSvgInner}</g>
  </svg>`;

  const img = await loadSvgDataImage(svgStr);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(img, 0, 0, cw, ch);

  const imgData = ctx.getImageData(0, 0, cw, ch).data;
  const mask = new Uint8Array(cw * ch);
  let minMaskX = cw;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const idx = (y * cw + x) * 4;
      if (imgData[idx] < 160) {
        mask[y * cw + x] = 1;
        if (x < minMaskX) minMaskX = x;
      }
    }
  }

  // Exact Euclidean Distance Transform for silky offset
  const distSq = euclideanDistanceTransformSq(mask, cw, ch);
  const offsetPx = offsetPt * pxPerPt;
  const offsetPxSq = offsetPx * offsetPx;

  const dilated = new Uint8Array(cw * ch);
  for (let i = 0; i < cw * ch; i++) {
    if (distSq[i] <= offsetPxSq) dilated[i] = 1;
  }

  // Compute hanging hoop center & weld its outer boss circle directly into the dilated mask!
  let hoopCenterWorld: { x: number; y: number } | null = null;
  if (hoopSpec) {
    // Anchor hoop right on the left edge of the dilated contour so it fuses strongly
    const leftEdgeWorldX = (minMaskX < cw ? minMaskX / pxPerPt : padLeft) - offsetPt;
    const defaultHoopX =
      leftEdgeWorldX - Math.max(hoopSpec.outerRadiusPt * 0.25, hoopSpec.holeRadiusPt * 0.55);
    const defaultHoopY = padTop + input.artHeightPt * 0.5;

    const hx = defaultHoopX + nudgeXPt;
    const hy = defaultHoopY + nudgeYPt;
    hoopCenterWorld = { x: hx, y: hy };

    const hcxPx = hx * pxPerPt;
    const hcyPx = hy * pxPerPt;
    const outerRPx = hoopSpec.outerRadiusPt * pxPerPt;
    const outerRSq = outerRPx * outerRPx;

    // Also add a short reinforcing neck between hoop center and the nearest offset edge so small nudges don't detach
    const x0 = Math.max(0, Math.floor(hcxPx - outerRPx - 2));
    const x1 = Math.min(cw - 1, Math.ceil(hcxPx + outerRPx + 2));
    const y0 = Math.max(0, Math.floor(hcyPx - outerRPx - 2));
    const y1 = Math.min(ch - 1, Math.ceil(hcyPx + outerRPx + 2));
    for (let y = y0; y <= y1; y++) {
      const dy = y - hcyPx;
      for (let x = x0; x <= x1; x++) {
        const dx = x - hcxPx;
        if (dx * dx + dy * dy <= outerRSq) {
          dilated[y * cw + x] = 1;
        }
      }
    }
  }

  // Fill any tiny interior pockets so keychain/tag is one solid piece
  const solidOuter = fillInteriorHoles(dilated, cw, ch);

  // Trace outer contours
  const rawLoops = traceContours(solidOuter, cw, ch);

  // Compute tight bounding box across all traced loops (in world pt) so output item starts cleanly at (0, 0)
  let minPtX = Infinity;
  let minPtY = Infinity;
  let maxPtX = -Infinity;
  let maxPtY = -Infinity;

  const smoothLoops: Point[][] = [];
  for (const loop of rawLoops) {
    const simplified = simplifyClosedPolygon(loop, 0.75);
    const smoothed = chaikinSmoothClosed(simplified, 2);
    if (smoothed.length < 3) continue;
    smoothLoops.push(smoothed);
    for (const p of smoothed) {
      const wx = p.x / pxPerPt;
      const wy = p.y / pxPerPt;
      if (wx < minPtX) minPtX = wx;
      if (wy < minPtY) minPtY = wy;
      if (wx > maxPtX) maxPtX = wx;
      if (wy > maxPtY) maxPtY = wy;
    }
  }

  if (!Number.isFinite(minPtX)) {
    minPtX = 0;
    minPtY = 0;
    maxPtX = worldW;
    maxPtY = worldH;
  }

  const invScale = 1 / pxPerPt;
  const outerCutPathsD = smoothLoops.map((pts) =>
    polygonToSmoothSvgPath(pts, invScale, invScale, -minPtX, -minPtY)
  );

  return {
    itemWidthPt: Math.max(1, maxPtX - minPtX),
    itemHeightPt: Math.max(1, maxPtY - minPtY),
    artTxPt: padLeft - minPtX,
    artTyPt: padTop - minPtY,
    outerCutPathsD,
    hoopHole:
      hoopSpec && hoopCenterWorld
        ? {
            cx: hoopCenterWorld.x - minPtX,
            cy: hoopCenterWorld.y - minPtY,
            r: hoopSpec.holeRadiusPt,
          }
        : null,
  };
}

function loadSvgDataImage(svgMarkup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

// ============================================================================
// Multi-Item C180 Sheet Packing & Adobe Illustrator SVG 1.1 Export
// ============================================================================

export interface GeneratedLaserItem {
  label: string;
  widthPt: number;
  heightPt: number;
  /** SVG elements placed inside <g id="Engrave"> at item local (0,0) */
  engraveInnerSvg: string;
  /** SVG elements placed inside <g id="Cut"> at item local (0,0) */
  cutInnerSvg: string;
}

export interface PackedSheetResult {
  illustratorSvg: string;
  previewSvg: string;
  sheetWidthIn: number;
  sheetHeightIn: number;
  itemCount: number;
  exceedsC180Bed: boolean;
}

/**
 * Pack 1 or more generated laser items into clean rows (max 17.5" wide for GCC C180)
 * and emit both a Preview SVG and an exact Adobe Illustrator SVG 1.1 file.
 */
export function buildC180SheetSvg(
  items: GeneratedLaserItem[],
  gapIn = 0.2,
  marginIn = 0.15
): PackedSheetResult {
  const maxRowWidthPt = (C180_MAX_W_IN - 0.5) * PT_PER_INCH;
  const gapPt = gapIn * PT_PER_INCH;
  const marginPt = marginIn * PT_PER_INCH;

  const placements: { item: GeneratedLaserItem; x: number; y: number }[] = [];
  let cursorX = marginPt;
  let cursorY = marginPt;
  let rowHeight = 0;
  let maxUsedX = marginPt;

  for (const item of items) {
    if (cursorX > marginPt && cursorX + item.widthPt > maxRowWidthPt) {
      cursorX = marginPt;
      cursorY += rowHeight + gapPt;
      rowHeight = 0;
    }
    placements.push({ item, x: cursorX, y: cursorY });
    cursorX += item.widthPt + gapPt;
    if (cursorX - gapPt > maxUsedX) maxUsedX = cursorX - gapPt;
    if (item.heightPt > rowHeight) rowHeight = item.heightPt;
  }

  const totalWpt = Math.max(72, maxUsedX + marginPt);
  const totalHpt = Math.max(36, cursorY + rowHeight + marginPt);
  const sheetWidthIn = totalWpt / PT_PER_INCH;
  const sheetHeightIn = totalHpt / PT_PER_INCH;

  const engraveGroups = placements
    .map(
      (p) =>
        `    <g transform="translate(${p.x.toFixed(2)}, ${p.y.toFixed(2)})">${p.item.engraveInnerSvg}</g>`
    )
    .join('\n');

  const illustratorCutGroups = placements
    .map((p) => {
      const normalized = normalizeCutSvgForC180(p.item.cutInnerSvg, '      ');
      if (!normalized) return '';
      return `    <g transform="translate(${p.x.toFixed(2)}, ${p.y.toFixed(2)})">\n${normalized}\n    </g>`;
    })
    .filter(Boolean)
    .join('\n');

  const previewCutGroups = placements
    .map(
      (p) =>
        `    <g transform="translate(${p.x.toFixed(2)}, ${p.y.toFixed(2)})">${p.item.cutInnerSvg}</g>`
    )
    .join('\n');

  // Exact Adobe Illustrator SVG 1.1 for GCC LaserPro C180 (Manual Color Fill mode):
  // - Exact physical dimensions in inches with matching 72pt/in viewBox
  // - <g id="Engrave"> first, <g id="Cut"> second
  // - Separate <path> elements in Cut (inner holes first, outer perimeter last)
  // - Explicit fill="none" stroke="rgb(255, 0, 0)" stroke-width="0.001pt" stroke-miterlimit="10" on every cut <path>
  const illustratorSvg = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="${sheetWidthIn.toFixed(
    4
  )}in" height="${sheetHeightIn.toFixed(4)}in" viewBox="0 0 ${totalWpt.toFixed(2)} ${totalHpt.toFixed(
    2
  )}">
  <g id="Engrave" fill="#000000" stroke="none">
${engraveGroups}
  </g>
  <g id="Cut">
${illustratorCutGroups}
  </g>
</svg>`;

  // Preview SVG uses visible red stroke (~1.1pt scaled nicely) so the cut contour pops clearly on screen
  const previewCutStroke = Math.max(0.8, Math.min(2.2, Math.max(totalWpt, totalHpt) * 0.0032));
  const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWpt.toFixed(
    2
  )} ${totalHpt.toFixed(2)}" width="100%" height="100%">
  <g id="Engrave" fill="#111111" stroke="none">
${engraveGroups}
  </g>
  <g id="Cut" fill="none" stroke="#DC2626" stroke-width="${previewCutStroke.toFixed(
    2
  )}" stroke-linecap="round" stroke-linejoin="round">
${previewCutGroups}
  </g>
</svg>`;

  return {
    illustratorSvg,
    previewSvg,
    sheetWidthIn,
    sheetHeightIn,
    itemCount: items.length,
    exceedsC180Bed: sheetWidthIn > C180_MAX_W_IN || sheetHeightIn > C180_MAX_H_IN,
  };
}

export function downloadSvgFile(svgContent: string, filename: string): void {
  const suggested = filename.replace(/\.svg$/i, '');
  const chosen = window.prompt('Name your SVG file:', suggested);
  if (chosen === null) return; // Cancelled
  const cleanName =
    chosen
      .trim()
      .replace(/\.svg$/i, '')
      .replace(/[^a-zA-Z0-9_\- ]+/g, '')
      .replace(/\s+/g, '-') || suggested;

  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cleanName}.svg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
