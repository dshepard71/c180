/**
 * Browser-native Potrace-inspired Corner-Preserving Cubic Bezier Vector Tracer
 *
 * Implements Peter Selinger's Potrace pipeline directly on a binary Uint8Array mask:
 * 1. Exact pixel-boundary contour extraction with hole support (XOR decomposition).
 * 2. Straight-run & optimal polygon approximation (eliminates pixel stair-stepping).
 * 3. Corner detection (alphamax) + cubic Bezier curve fitting (keeps hair tips,
 *    eyelashes, and sharp corners crisp while fitting silky-smooth curves elsewhere).
 * 4. Emits clean SVG `M / L / C / Z` commands for Adobe Illustrator & GCC C180.
 */

export interface PotraceOptions {
  /** Minimum path area in pixels^2 to keep (suppresses tiny speckles). Default: 2 */
  turdSize?: number;
  /** Corner threshold (0 = all sharp corners, 1.0 = balanced Illustrator-like, 1.334 = all smooth). Default: 1.0 */
  alphaMax?: number;
  /** Polygon simplification tolerance in pixels (0.5 - 2.5). Default: 0.75 */
  simplifyEps?: number;
}

interface IntPt {
  x: number;
  y: number;
}

interface FloatPt {
  x: number;
  y: number;
}

interface RawPath {
  pts: IntPt[];
  area: number;
  sign: '+' | '-';
}

/**
 * Trace all closed pixel-boundary loops on a binary mask (1 = black/foreground, 0 = white/background)
 * using Potrace's exact XOR path decomposition (every loop is guaranteed simple & closed).
 */
function extractPotracePaths(mask: Uint8Array, w: number, h: number, turdSize: number): RawPath[] {
  const bm = new Uint8Array(mask);
  const paths: RawPath[] = [];

  const at = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    return bm[y * w + x];
  };

  // Find next foreground pixel in scanline order
  let scanY = 0;
  let scanX = 0;

  const findNext = (): IntPt | null => {
    for (let y = scanY; y < h; y++) {
      const startX = y === scanY ? scanX : 0;
      const rowOff = y * w;
      for (let x = startX; x < w; x++) {
        if (bm[rowOff + x]) {
          scanY = y;
          scanX = x;
          return { x, y };
        }
      }
    }
    return null;
  };

  while (true) {
    const start = findNext();
    if (!start) break;

    const sign: '+' | '-' = mask[start.y * w + start.x] ? '+' : '-';
    const pts: IntPt[] = [];
    let x = start.x;
    let y = start.y;
    let dx = 0;
    let dy = 1; // Start heading south along the left edge of pixel (x, y)
    let area = 0;

    let minY = y;
    let maxY = y;
    let maxX = x;

    let safety = 0;
    const maxSteps = (w + 2) * (h + 2) * 4;

    while (safety < maxSteps) {
      safety++;
      pts.push({ x, y });
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > maxX) maxX = x;

      // Advance along grid edge
      x += dx;
      y += dy;
      // Shoelace area accumulation (exact integer area for grid-aligned step)
      area += x * dy;

      if (x === start.x && y === start.y) break;

      // Screen coords (x right, y down), keeping foreground on the LEFT of the directed edge:
      const lx = x + ((dx + dy - 1) >> 1);
      const ly = y + ((dy - dx - 1) >> 1);
      const rx = x + ((dx - dy - 1) >> 1);
      const ry = y + ((dy + dx - 1) >> 1);

      const right = at(rx, ry);
      const left = at(lx, ly);

      if (right && !left) {
        // Saddle point: turn right for clean separation
        const tmp = dx;
        dx = -dy;
        dy = tmp;
      } else if (right) {
        // Turn right (y-down: (dx, dy) -> (-dy, dx))
        const tmp = dx;
        dx = -dy;
        dy = tmp;
      } else if (!left) {
        // Turn left (y-down: (dx, dy) -> (dy, -dx))
        const tmp = dx;
        dx = dy;
        dy = -tmp;
      }
      // else: go straight
    }

    // XOR-invert the interior of this traced path in `bm` so nested holes become the next foreground!
    let prevY = pts[pts.length - 1].y;
    for (let i = 0; i < pts.length; i++) {
      const curr = pts[i];
      if (curr.y !== prevY) {
        const rowY = curr.y < prevY ? curr.y : prevY;
        const rowOff = rowY * w;
        const flipEnd = Math.min(w, maxX);
        for (let fx = curr.x; fx < flipEnd; fx++) {
          bm[rowOff + fx] ^= 1;
        }
      }
      prevY = curr.y;
    }

    const absArea = Math.abs(area);
    if (absArea >= turdSize && pts.length >= 4) {
      paths.push({ pts, area: absArea, sign });
    }
  }

  return paths;
}

/**
 * Collapse collinear consecutive points on an integer grid loop before polygon fitting.
 */
function collapseCollinear(pts: IntPt[]): FloatPt[] {
  const n = pts.length;
  if (n < 3) return pts;
  const out: FloatPt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i + n - 1) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    if (dx1 * dy2 !== dy1 * dx2) {
      out.push({ x: curr.x, y: curr.y });
    }
  }
  return out.length >= 3 ? out : pts;
}

/**
 * Sub-pixel staircase smoothing: eliminates 1-pixel horizontal/vertical pixel jogs
 * (both 45° staircases AND shallow/steep slopes like 10px down + 1px right)
 * while preserving genuine corners and acute tips.
 */
function smoothPixelStaircase(pts: FloatPt[]): FloatPt[] {
  const n = pts.length;
  if (n < 4) return pts;
  const out: FloatPt[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const prev = pts[(i + n - 1) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    // Smooth whenever at least one adjacent edge is a 1-2px pixel step (eliminates steep & shallow stair-stepping)
    if (d1 <= 2.1 || d2 <= 2.1) {
      out[i] = {
        x: 0.25 * prev.x + 0.5 * curr.x + 0.25 * next.x,
        y: 0.25 * prev.y + 0.5 * curr.y + 0.25 * next.y,
      };
    } else {
      out[i] = curr;
    }
  }
  return out;
}

/**
 * Douglas-Peucker closed-polygon simplification (preserves corners and removes pixel jitter).
 */
function simplifyClosed(pts: FloatPt[], eps: number): FloatPt[] {
  const n = pts.length;
  if (n <= 4 || eps <= 0) return pts;
  const epsSq = eps * eps;

  const perpDistSq = (p: FloatPt, a: FloatPt, b: FloatPt) => {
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

  function dp(arr: FloatPt[]): FloatPt[] {
    let maxD = 0;
    let idx = 0;
    const end = arr.length - 1;
    for (let i = 1; i < end; i++) {
      const d = perpDistSq(arr[i], arr[0], arr[end]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > epsSq) {
      const left = dp(arr.slice(0, idx + 1));
      const right = dp(arr.slice(idx));
      return left.slice(0, -1).concat(right);
    }
    return [arr[0], arr[end]];
  }

  let farIdx = 1;
  let maxDist = -1;
  for (let i = 1; i < n; i++) {
    const dx = pts[i].x - pts[0].x;
    const dy = pts[i].y - pts[0].y;
    const d = dx * dx + dy * dy;
    if (d > maxDist) {
      maxDist = d;
      farIdx = i;
    }
  }

  const h1 = dp(pts.slice(0, farIdx + 1));
  const h2 = dp(pts.slice(farIdx).concat([pts[0]]));
  const merged = h1.slice(0, -1).concat(h2.slice(0, -1));
  return merged.length >= 3 ? merged : pts;
}

function cross(a: FloatPt, b: FloatPt, c: FloatPt): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function dist(a: FloatPt, b: FloatPt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Potrace Stage 3: Corner detection + Cubic Bezier curve fitting.
 * For each polygon vertex v[i] between edge midpoints m_prev and m_next:
 * - Computes Potrace's corner parameter alpha = (4/3) * (dd - 0.5) / dd
 * - If alpha >= alphaMax -> emits a sharp corner (`L v[i] L m_next`) so hair tips & eyelashes stay razor-sharp!
 * - Otherwise -> emits a smooth cubic Bezier (`C cp1 cp2 m_next`) tangent to both edges!
 */
function polygonToPotraceBezierD(
  poly: FloatPt[],
  alphaMax: number,
  scaleX: number,
  scaleY: number,
  offsetX: number,
  offsetY: number
): string {
  const n = poly.length;
  if (n < 3) return '';

  const fmt = (v: number) => Number(v.toFixed(2)).toString();
  const tx = (x: number) => x * scaleX + offsetX;
  const ty = (y: number) => y * scaleY + offsetY;

  const mid = (a: FloatPt, b: FloatPt): FloatPt => ({
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
  });

  const startMid = mid(poly[n - 1], poly[0]);
  const cmds: string[] = [`M ${fmt(tx(startMid.x))} ${fmt(ty(startMid.y))}`];

  for (let i = 0; i < n; i++) {
    const pPrev = poly[(i + n - 1) % n];
    const pCurr = poly[i];
    const pNext = poly[(i + 1) % n];

    const mPrev = mid(pPrev, pCurr);
    const mNext = mid(pCurr, pNext);

    // Distance from pCurr to line through pPrev -> pNext (Potrace corner metric)
    const baseLen = dist(pPrev, pNext);
    let dd = 0;
    if (baseLen > 1e-6) {
      dd = Math.abs(cross(pPrev, pNext, pCurr)) / baseLen;
    }

    // Potrace alpha formula: small dd = smooth gentle bend; large dd = sharp corner
    // Also check interior turning angle so acute tips (like hair strands / eyelashes) stay razor-pointed!
    const v1x = pCurr.x - pPrev.x;
    const v1y = pCurr.y - pPrev.y;
    const v2x = pNext.x - pCurr.x;
    const v2y = pNext.y - pCurr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    let cosTurn = 1;
    if (len1 > 1e-6 && len2 > 1e-6) {
      cosTurn = (v1x * v2x + v1y * v2y) / (len1 * len2);
    }

    let alpha = dd > 1e-6 ? (4 / 3) * (1 - 0.5 / dd) : 0;
    if (alpha < 0.55) alpha = 0.55;

    // Sharp corner ONLY on genuine corners (not 1-2px pixel jogs):
    // - Acute tips (< 75° / cosTurn < -0.25) always stay razor-pointed (hair tips, eyelashes)
    // - Regular corners require both adjacent segments > 2.5px so pixel steps become smooth cubic Beziers
    const isGenuineCorner =
      cosTurn < -0.25 || (len1 > 2.5 && len2 > 2.5 && (alpha >= alphaMax || cosTurn < 0.25));
    if (isGenuineCorner) {
      cmds.push(`L ${fmt(tx(pCurr.x))} ${fmt(ty(pCurr.y))}`);
      cmds.push(`L ${fmt(tx(mNext.x))} ${fmt(ty(mNext.y))}`);
    } else {
      // Smooth cubic Bezier: control points along edges toward pCurr scaled by alpha
      const k = Math.min(1.0, Math.max(0.55, alpha));
      const cp1x = mPrev.x + k * (pCurr.x - mPrev.x);
      const cp1y = mPrev.y + k * (pCurr.y - mPrev.y);
      const cp2x = mNext.x + k * (pCurr.x - mNext.x);
      const cp2y = mNext.y + k * (pCurr.y - mNext.y);
      cmds.push(
        `C ${fmt(tx(cp1x))} ${fmt(ty(cp1y))} ${fmt(tx(cp2x))} ${fmt(ty(cp2y))} ${fmt(tx(mNext.x))} ${fmt(ty(mNext.y))}`
      );
    }
  }

  cmds.push('Z');
  return cmds.join(' ');
}

/**
 * Trace a binary mask into Illustrator-grade Potrace cubic Bezier SVG path strings.
 */
export function tracePotracePaths(
  mask: Uint8Array,
  w: number,
  h: number,
  scaleX: number,
  scaleY: number,
  offsetX: number,
  offsetY: number,
  options: PotraceOptions = {}
): string[] {
  const turdSize = options.turdSize ?? 2;
  const alphaMax = options.alphaMax ?? 1.0;
  const simplifyEps = Math.max(0.85, options.simplifyEps ?? 0.9);

  const rawPaths = extractPotracePaths(mask, w, h, turdSize);
  const svgPaths: string[] = [];

  for (const rp of rawPaths) {
    const collapsed = collapseCollinear(rp.pts);
    // Simplify pixel grid first (absorbs 1px jogs along steep/shallow edges), then destep remaining micro-jogs
    const preSimplified = simplifyClosed(collapsed, Math.max(0.85, simplifyEps));
    const destepped = smoothPixelStaircase(preSimplified);
    const poly = simplifyClosed(destepped, simplifyEps * 0.65);
    const d = polygonToPotraceBezierD(poly, alphaMax, scaleX, scaleY, offsetX, offsetY);
    if (d) svgPaths.push(d);
  }

  return svgPaths;
}
