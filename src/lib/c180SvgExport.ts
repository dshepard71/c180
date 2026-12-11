/**
 * GCC LaserPro C180 / Adobe Illustrator SVG Export Normalizer
 *
 * Ensures every exported cut layer meets strict GCC C180 Manual Color Fill requirements:
 * 1. Separate <path> elements instead of compound paths (no multi-subpath <path d="M...Z M...Z">).
 * 2. Cut primitives (<circle>, <ellipse>, <rect>, <line>, <polygon>, <polyline>) converted to <path>.
 * 3. Ordered with inner holes first and outer perimeter last (ascending bounding-box area).
 * 4. Strict GCC vector cut attributes explicitly on every cut <path>:
 *    fill="none" stroke="rgb(255, 0, 0)" stroke-width="0.001pt" stroke-miterlimit="10"
 * 5. Zero transparency/flattening triggers (no opacity, mix-blend-mode, filter, or clip-path).
 */

export const GCC_CUT_PATH_ATTRS =
  'fill="none" stroke="rgb(255, 0, 0)" stroke-width="0.001pt" stroke-miterlimit="10"';

const FORBIDDEN_CUT_ATTR_RE =
  /\s+(?:opacity|fill-opacity|stroke-opacity|mix-blend-mode|filter|clip-path|style)\s*=\s*(?:"[^"]*"|'[^']*')/gi;

const FMT = (n: number) => Number(n.toFixed(3)).toString();

function getAttr(attrStr: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = attrStr.match(re);
  return m ? (m[1] ?? m[2] ?? '') : null;
}

function getNumAttr(attrStr: string, name: string, fallback = 0): number {
  const raw = getAttr(attrStr, name);
  if (raw === null || raw === '') return fallback;
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Convert SVG primitive shapes into an equivalent <path> `d` string.
 */
export function circleToPathD(cx: number, cy: number, r: number): string {
  if (!(r > 0)) return '';
  const x0 = cx - r;
  const x1 = cx + r;
  return `M ${FMT(x0)} ${FMT(cy)} A ${FMT(r)} ${FMT(r)} 0 1 0 ${FMT(x1)} ${FMT(cy)} A ${FMT(r)} ${FMT(r)} 0 1 0 ${FMT(x0)} ${FMT(cy)} Z`;
}

export function ellipseToPathD(cx: number, cy: number, rx: number, ry: number): string {
  if (!(rx > 0) || !(ry > 0)) return '';
  const x0 = cx - rx;
  const x1 = cx + rx;
  return `M ${FMT(x0)} ${FMT(cy)} A ${FMT(rx)} ${FMT(ry)} 0 1 0 ${FMT(x1)} ${FMT(cy)} A ${FMT(rx)} ${FMT(ry)} 0 1 0 ${FMT(x0)} ${FMT(cy)} Z`;
}

export function rectToPathD(x: number, y: number, w: number, h: number, rxIn = 0, ryIn = 0): string {
  if (!(w > 0) || !(h > 0)) return '';
  let rx = rxIn > 0 ? rxIn : ryIn > 0 ? ryIn : 0;
  let ry = ryIn > 0 ? ryIn : rxIn > 0 ? rxIn : 0;
  rx = Math.min(rx, w * 0.5);
  ry = Math.min(ry, h * 0.5);

  if (rx <= 0.0001 && ry <= 0.0001) {
    return `M ${FMT(x)} ${FMT(y)} L ${FMT(x + w)} ${FMT(y)} L ${FMT(x + w)} ${FMT(y + h)} L ${FMT(x)} ${FMT(y + h)} Z`;
  }

  const x0 = x;
  const x1 = x + w;
  const y0 = y;
  const y1 = y + h;
  return [
    `M ${FMT(x0 + rx)} ${FMT(y0)}`,
    `L ${FMT(x1 - rx)} ${FMT(y0)}`,
    `A ${FMT(rx)} ${FMT(ry)} 0 0 1 ${FMT(x1)} ${FMT(y0 + ry)}`,
    `L ${FMT(x1)} ${FMT(y1 - ry)}`,
    `A ${FMT(rx)} ${FMT(ry)} 0 0 1 ${FMT(x1 - rx)} ${FMT(y1)}`,
    `L ${FMT(x0 + rx)} ${FMT(y1)}`,
    `A ${FMT(rx)} ${FMT(ry)} 0 0 1 ${FMT(x0)} ${FMT(y1 - ry)}`,
    `L ${FMT(x0)} ${FMT(y0 + ry)}`,
    `A ${FMT(rx)} ${FMT(ry)} 0 0 1 ${FMT(x0 + rx)} ${FMT(y0)}`,
    'Z',
  ].join(' ');
}

export function lineToPathD(x1: number, y1: number, x2: number, y2: number): string {
  return `M ${FMT(x1)} ${FMT(y1)} L ${FMT(x2)} ${FMT(y2)}`;
}

export function pointsToPathD(pointsStr: string, closed: boolean): string {
  const nums = pointsStr
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  if (nums.length < 4) return '';
  const parts: string[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    parts.push(`${i === 0 ? 'M' : 'L'} ${FMT(nums[i])} ${FMT(nums[i + 1])}`);
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}

/**
 * Split a compound SVG path `d` string into individual single-subpath `d` strings.
 * Handles both absolute `M` and relative `m` subpath starts cleanly.
 */
export function splitSvgSubpaths(d: string): string[] {
  const tokenRe = /([MmZzLlHhVvCcSsQqTtAa])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;
  const tokens: Array<{ type: 'cmd' | 'num'; val: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(d)) !== null) {
    if (m[1]) tokens.push({ type: 'cmd', val: m[1] });
    else if (m[2]) tokens.push({ type: 'num', val: m[2] });
  }
  if (tokens.length === 0) return [];

  const subpaths: string[] = [];
  let currentParts: string[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  let i = 0;
  const readNum = (): number => {
    if (i < tokens.length && tokens[i].type === 'num') {
      return parseFloat(tokens[i++].val);
    }
    return 0;
  };
  const hasNum = () => i < tokens.length && tokens[i].type === 'num';

  let cmd = '';
  while (i < tokens.length) {
    if (tokens[i].type === 'cmd') {
      cmd = tokens[i++].val;
    }

    if (cmd === 'M' || cmd === 'm') {
      if (currentParts.length > 0) {
        subpaths.push(currentParts.join(' '));
        currentParts = [];
      }
      let firstPair = true;
      while (hasNum()) {
        const x = readNum();
        const y = readNum();
        if (cmd === 'm') {
          cx += x;
          cy += y;
        } else {
          cx = x;
          cy = y;
        }
        if (firstPair) {
          sx = cx;
          sy = cy;
          currentParts.push(`M ${FMT(cx)} ${FMT(cy)}`);
          firstPair = false;
        } else {
          currentParts.push(`L ${FMT(cx)} ${FMT(cy)}`);
        }
      }
    } else if (cmd === 'Z' || cmd === 'z') {
      currentParts.push('Z');
      cx = sx;
      cy = sy;
    } else if (cmd === 'L' || cmd === 'l') {
      while (hasNum()) {
        const x = readNum();
        const y = readNum();
        cx = cmd === 'l' ? cx + x : x;
        cy = cmd === 'l' ? cy + y : y;
        currentParts.push(`L ${FMT(cx)} ${FMT(cy)}`);
      }
    } else if (cmd === 'H' || cmd === 'h') {
      while (hasNum()) {
        const x = readNum();
        cx = cmd === 'h' ? cx + x : x;
        currentParts.push(`L ${FMT(cx)} ${FMT(cy)}`);
      }
    } else if (cmd === 'V' || cmd === 'v') {
      while (hasNum()) {
        const y = readNum();
        cy = cmd === 'v' ? cy + y : y;
        currentParts.push(`L ${FMT(cx)} ${FMT(cy)}`);
      }
    } else if (cmd === 'C' || cmd === 'c') {
      while (hasNum()) {
        const x1 = readNum();
        const y1 = readNum();
        const x2 = readNum();
        const y2 = readNum();
        const x = readNum();
        const y = readNum();
        const ax1 = cmd === 'c' ? cx + x1 : x1;
        const ay1 = cmd === 'c' ? cy + y1 : y1;
        const ax2 = cmd === 'c' ? cx + x2 : x2;
        const ay2 = cmd === 'c' ? cy + y2 : y2;
        const ax = cmd === 'c' ? cx + x : x;
        const ay = cmd === 'c' ? cy + y : y;
        cx = ax;
        cy = ay;
        currentParts.push(`C ${FMT(ax1)} ${FMT(ay1)} ${FMT(ax2)} ${FMT(ay2)} ${FMT(ax)} ${FMT(ay)}`);
      }
    } else if (cmd === 'S' || cmd === 's') {
      while (hasNum()) {
        const x2 = readNum();
        const y2 = readNum();
        const x = readNum();
        const y = readNum();
        const ax2 = cmd === 's' ? cx + x2 : x2;
        const ay2 = cmd === 's' ? cy + y2 : y2;
        const ax = cmd === 's' ? cx + x : x;
        const ay = cmd === 's' ? cy + y : y;
        cx = ax;
        cy = ay;
        currentParts.push(`S ${FMT(ax2)} ${FMT(ay2)} ${FMT(ax)} ${FMT(ay)}`);
      }
    } else if (cmd === 'Q' || cmd === 'q') {
      while (hasNum()) {
        const x1 = readNum();
        const y1 = readNum();
        const x = readNum();
        const y = readNum();
        const ax1 = cmd === 'q' ? cx + x1 : x1;
        const ay1 = cmd === 'q' ? cy + y1 : y1;
        const ax = cmd === 'q' ? cx + x : x;
        const ay = cmd === 'q' ? cy + y : y;
        cx = ax;
        cy = ay;
        currentParts.push(`Q ${FMT(ax1)} ${FMT(ay1)} ${FMT(ax)} ${FMT(ay)}`);
      }
    } else if (cmd === 'T' || cmd === 't') {
      while (hasNum()) {
        const x = readNum();
        const y = readNum();
        const ax = cmd === 't' ? cx + x : x;
        const ay = cmd === 't' ? cy + y : y;
        cx = ax;
        cy = ay;
        currentParts.push(`T ${FMT(ax)} ${FMT(ay)}`);
      }
    } else if (cmd === 'A' || cmd === 'a') {
      while (hasNum()) {
        const rx = readNum();
        const ry = readNum();
        const rot = readNum();
        const largeArc = readNum();
        const sweep = readNum();
        const x = readNum();
        const y = readNum();
        const ax = cmd === 'a' ? cx + x : x;
        const ay = cmd === 'a' ? cy + y : y;
        cx = ax;
        cy = ay;
        currentParts.push(
          `A ${FMT(rx)} ${FMT(ry)} ${FMT(rot)} ${largeArc ? 1 : 0} ${sweep ? 1 : 0} ${FMT(ax)} ${FMT(ay)}`
        );
      }
    } else {
      // Unknown token safety
      i++;
    }
  }

  if (currentParts.length > 0) {
    subpaths.push(currentParts.join(' '));
  }

  return subpaths.filter((s) => s.trim().length > 0);
}

/**
 * Estimate the axis-aligned bounding-box area of an absolute-coordinate single subpath `d`.
 * Used to sort inner holes (smaller bbox area) before outer perimeters (larger bbox area).
 */
export function estimatePathBBoxArea(d: string): number {
  const tokenRe = /([MLCSQTAZ])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  const tokens: Array<{ type: 'cmd' | 'num'; val: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(d)) !== null) {
    if (m[1]) tokens.push({ type: 'cmd', val: m[1] });
    else if (m[2]) tokens.push({ type: 'num', val: m[2] });
  }

  let i = 0;
  let cx = 0;
  let cy = 0;
  const readNum = () => (i < tokens.length && tokens[i].type === 'num' ? parseFloat(tokens[i++].val) : 0);
  const hasNum = () => i < tokens.length && tokens[i].type === 'num';

  let cmd = '';
  while (i < tokens.length) {
    if (tokens[i].type === 'cmd') cmd = tokens[i++].val;
    if (cmd === 'M' || cmd === 'L' || cmd === 'T') {
      while (hasNum()) {
        cx = readNum();
        cy = readNum();
        include(cx, cy);
      }
    } else if (cmd === 'Q' || cmd === 'S') {
      while (hasNum()) {
        const x1 = readNum();
        const y1 = readNum();
        cx = readNum();
        cy = readNum();
        include(x1, y1);
        include(cx, cy);
      }
    } else if (cmd === 'C') {
      while (hasNum()) {
        const x1 = readNum();
        const y1 = readNum();
        const x2 = readNum();
        const y2 = readNum();
        cx = readNum();
        cy = readNum();
        include(x1, y1);
        include(x2, y2);
        include(cx, cy);
      }
    } else if (cmd === 'A') {
      while (hasNum()) {
        const rx = Math.abs(readNum());
        const ry = Math.abs(readNum());
        readNum(); // rot
        readNum(); // largeArc
        readNum(); // sweep
        const nx = readNum();
        const ny = readNum();
        // Include endpoints and conservative arc extent around midpoint
        include(cx, cy);
        include(nx, ny);
        const mx = (cx + nx) * 0.5;
        const my = (cy + ny) * 0.5;
        include(mx - rx, my - ry);
        include(mx + rx, my + ry);
        cx = nx;
        cy = ny;
      }
    } else if (cmd === 'Z') {
      // no args
    } else {
      i++;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return 0;
  return Math.max(0, maxX - minX) * Math.max(0, maxY - minY);
}

interface CutItem {
  area: number;
  markup: string;
}

/**
 * Normalize a block of SVG cut markup for GCC LaserPro C180:
 * - Converts primitives (<circle>, <ellipse>, <rect>, <line>, <polygon>, <polyline>) into <path>.
 * - Splits compound <path> elements into individual <path> elements.
 * - Sorts <path> elements ascending by bounding-box area (inner holes first, outer perimeter last).
 * - Applies explicit GCC C180 attributes to every <path> and strips transparency/filter/clip attrs.
 * - Preserves <g transform="..."> wrappers (normalizing their contents recursively) and <text> cut overlays.
 */
export function normalizeCutSvgForC180(rawCutSvg: string, indent = '    '): string {
  if (!rawCutSvg || !rawCutSvg.trim()) return '';

  const items: CutItem[] = [];
  const passthrough: string[] = [];

  // 1. Extract and recursively normalize any <g ...>...</g> blocks (e.g., rotated overlays)
  //    Strip any forbidden attributes from <g> while keeping transform if present.
  let remaining = rawCutSvg.replace(
    /<g\b([^>]*)>([\s\S]*?)<\/g>/gi,
    (_match, gAttrs: string, inner: string) => {
      const transform = getAttr(gAttrs, 'transform');
      const normalizedInner = normalizeCutSvgForC180(inner, indent + '  ');
      if (!normalizedInner) return '';
      if (transform) {
        passthrough.push(`${indent}<g transform="${transform}">\n${normalizedInner}\n${indent}</g>`);
      } else {
        passthrough.push(normalizedInner);
      }
      return '';
    }
  );

  // 2. Preserve any <defs>...</defs> and <text>...</text> (e.g., non-outlined cut text overlays),
  //    enforcing strict GCC C180 stroke attributes on <text>.
  remaining = remaining.replace(/<defs\b[^>]*>[\s\S]*?<\/defs>/gi, (m) => {
    passthrough.push(`${indent}${m.trim()}`);
    return '';
  });

  remaining = remaining.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, (_m, attrs: string, body: string) => {
    const cleaned = attrs
      .replace(FORBIDDEN_CUT_ATTR_RE, '')
      .replace(/\s+(?:fill|stroke|stroke-width|stroke-miterlimit|stroke-linecap|stroke-linejoin)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
    passthrough.push(`${indent}<text${cleaned} ${GCC_CUT_PATH_ATTRS}>${body}</text>`);
    return '';
  });

  // 3. Extract all geometric elements (<path>, <circle>, <ellipse>, <rect>, <line>, <polygon>, <polyline>)
  const shapeRe = /<(path|circle|ellipse|rect|line|polygon|polyline)\b([^>]*)\/?>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = shapeRe.exec(remaining)) !== null) {
    const tag = sm[1].toLowerCase();
    const attrs = sm[2];
    const transform = getAttr(attrs, 'transform');
    const transformAttr = transform ? ` transform="${transform}"` : '';

    let pathD = '';
    if (tag === 'path') {
      pathD = getAttr(attrs, 'd') ?? '';
    } else if (tag === 'circle') {
      pathD = circleToPathD(getNumAttr(attrs, 'cx'), getNumAttr(attrs, 'cy'), getNumAttr(attrs, 'r'));
    } else if (tag === 'ellipse') {
      pathD = ellipseToPathD(
        getNumAttr(attrs, 'cx'),
        getNumAttr(attrs, 'cy'),
        getNumAttr(attrs, 'rx'),
        getNumAttr(attrs, 'ry')
      );
    } else if (tag === 'rect') {
      pathD = rectToPathD(
        getNumAttr(attrs, 'x'),
        getNumAttr(attrs, 'y'),
        getNumAttr(attrs, 'width'),
        getNumAttr(attrs, 'height'),
        getNumAttr(attrs, 'rx'),
        getNumAttr(attrs, 'ry')
      );
    } else if (tag === 'line') {
      pathD = lineToPathD(
        getNumAttr(attrs, 'x1'),
        getNumAttr(attrs, 'y1'),
        getNumAttr(attrs, 'x2'),
        getNumAttr(attrs, 'y2')
      );
    } else if (tag === 'polygon') {
      pathD = pointsToPathD(getAttr(attrs, 'points') ?? '', true);
    } else if (tag === 'polyline') {
      pathD = pointsToPathD(getAttr(attrs, 'points') ?? '', false);
    }

    if (!pathD.trim()) continue;

    // Split compound paths into individual <path> elements
    const subpaths = splitSvgSubpaths(pathD);
    for (const sp of subpaths) {
      const area = estimatePathBBoxArea(sp);
      items.push({
        area,
        markup: `${indent}<path d="${sp}"${transformAttr} ${GCC_CUT_PATH_ATTRS} />`,
      });
    }
  }

  // 4. Sort ascending by area: inner holes first, outer perimeter last
  items.sort((a, b) => a.area - b.area);

  // Place normalized subpaths first (inner -> outer), and any rotated/text groups before outer perimeter if needed
  if (passthrough.length === 0) {
    return items.map((it) => it.markup).join('\n');
  }
  if (items.length === 0) {
    return passthrough.join('\n');
  }
  // Put passthrough (e.g., rotated interior overlays) before the final outer perimeter path
  const innerPaths = items.slice(0, -1).map((it) => it.markup);
  const outerPath = items[items.length - 1].markup;
  return [...innerPaths, ...passthrough, outerPath].join('\n');
}
