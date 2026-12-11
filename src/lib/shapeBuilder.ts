import polygonClipping, { type MultiPolygon, type Ring } from 'polygon-clipping';
import * as opentype from 'opentype.js';
import type { PathOverlay, ShapeOverlay, TextOverlay } from './designObjects';
import { getCachedOpentypeFont } from './fontLibrary';

export type BooleanOp = 'weld' | 'subtract' | 'exclude';

/**
 * Sample an opentype.Path (M, L, Q, C, Z commands) into closed polygon rings in artboard inches.
 */
function opentypePathToMultiPolygon(path: opentype.Path, ptPerInch: number): MultiPolygon {
  const rings: Ring[] = [];
  let current: Ring = [];
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;

  const pushPt = (x: number, y: number) => {
    current.push([x / ptPerInch, y / ptPerInch]);
  };

  for (const cmd of path.commands) {
    if (cmd.type === 'M') {
      if (current.length >= 3) {
        current.push(current[0]);
        rings.push(current);
      }
      current = [];
      cx = cmd.x;
      cy = cmd.y;
      startX = cx;
      startY = cy;
      pushPt(cx, cy);
    } else if (cmd.type === 'L') {
      cx = cmd.x;
      cy = cmd.y;
      pushPt(cx, cy);
    } else if (cmd.type === 'Q') {
      const steps = 10;
      const x0 = cx,
        y0 = cy;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        const px = mt * mt * x0 + 2 * mt * t * cmd.x1 + t * t * cmd.x;
        const py = mt * mt * y0 + 2 * mt * t * cmd.y1 + t * t * cmd.y;
        pushPt(px, py);
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'C') {
      const steps = 12;
      const x0 = cx,
        y0 = cy;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        const px =
          mt * mt * mt * x0 +
          3 * mt * mt * t * cmd.x1 +
          3 * mt * t * t * cmd.x2 +
          t * t * t * cmd.x;
        const py =
          mt * mt * mt * y0 +
          3 * mt * mt * t * cmd.y1 +
          3 * mt * t * t * cmd.y2 +
          t * t * t * cmd.y;
        pushPt(px, py);
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'Z') {
      if (current.length >= 3) {
        pushPt(startX, startY);
        rings.push(current);
      }
      current = [];
      cx = startX;
      cy = startY;
    }
  }
  if (current.length >= 3) {
    current.push(current[0]);
    rings.push(current);
  }

  if (rings.length === 0) return [];
  // XOR all rings of a glyph/text together so inner counters (like inside 'O', 'A', 'e') become true holes!
  let combined: MultiPolygon = [[rings[0]]];
  for (let i = 1; i < rings.length; i++) {
    combined = polygonClipping.xor(combined, [[rings[i]]]);
  }
  return combined;
}

/**
 * Sample a TextOverlay into an exact MultiPolygon in artboard inches using opentype.js.
 */
function textOverlayToMultiPolygon(
  item: TextOverlay,
  artWIn: number,
  artHIn: number
): MultiPolygon {
  const otFont = getCachedOpentypeFont(item.fontId);
  if (!otFont || !item.text.trim()) return [];

  const PT = 72;
  const cx = (item.xPct / 100) * artWIn * PT;
  const cy = (item.yPct / 100) * artHIn * PT;
  const fontSizePt = Math.max(8, item.fontSizeIn * PT);
  const scale = fontSizePt / otFont.unitsPerEm;
  const glyphs = otFont.stringToGlyphs(item.text);

  let totalWidth = 0;
  const advances: number[] = [];
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    let adv = (g.advanceWidth ?? otFont.unitsPerEm * 0.5) * scale;
    if (i < glyphs.length - 1) {
      adv += otFont.getKerningValue(g, glyphs[i + 1]) * scale;
      adv += item.letterSpacing;
    }
    advances.push(adv);
    totalWidth += adv;
  }

  const combined = new opentype.Path();
  let cursorX = cx - totalWidth * 0.5;
  const baselineY = cy + fontSizePt * 0.35;
  for (let i = 0; i < glyphs.length; i++) {
    const gPath = glyphs[i].getPath(cursorX, baselineY, fontSizePt);
    for (const cmd of gPath.commands) combined.commands.push(cmd);
    cursorX += advances[i];
  }

  const bbox = combined.getBoundingBox();
  const actualCy = (bbox.y1 + bbox.y2) * 0.5;
  const dy = cy - actualCy;
  if (Math.abs(dy) > 0.1 && Number.isFinite(dy)) {
    for (const cmd of combined.commands) {
      if ('y' in cmd && typeof cmd.y === 'number') cmd.y += dy;
      if ('y1' in cmd && typeof cmd.y1 === 'number') cmd.y1 += dy;
      if ('y2' in cmd && typeof cmd.y2 === 'number') cmd.y2 += dy;
    }
  }

  return opentypePathToMultiPolygon(combined, PT);
}

/**
 * Sample any ShapeOverlay, PathOverlay, or TextOverlay into an exact MultiPolygon in artboard inches.
 */
function overlayToMultiPolygon(
  item: ShapeOverlay | PathOverlay | TextOverlay,
  artWIn: number,
  artHIn: number
): MultiPolygon {
  if (item.kind === 'text') {
    return textOverlayToMultiPolygon(item, artWIn, artHIn);
  }
  const cx = (item.xPct / 100) * artWIn;
  const cy = (item.yPct / 100) * artHIn;
  const w = Math.max(0.05, item.widthIn);
  const h = Math.max(0.05, item.heightIn);
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;

  if (item.kind === 'path') {
    return item.polygons.map((poly) =>
      poly.map((ring) => ring.map(([nx, ny]): [number, number] => [x0 + nx * w, y0 + ny * h]))
    );
  }

  const ring: Ring = [];
  if (item.shape === 'rect' || item.shape === 'divider') {
    const hh = item.shape === 'divider' ? Math.max(0.04, item.strokeWidthPt / 72) : h;
    const ry0 = cy - hh / 2;
    ring.push([x0, ry0], [x0 + w, ry0], [x0 + w, ry0 + hh], [x0, ry0 + hh], [x0, ry0]);
  } else if (item.shape === 'rounded-rect') {
    const r = Math.min(w, h) * 0.16;
    const segs = 16;
    const corners: [number, number, number, number][] = [
      [x0 + w - r, y0 + r, -Math.PI / 2, 0],
      [x0 + w - r, y0 + h - r, 0, Math.PI / 2],
      [x0 + r, y0 + h - r, Math.PI / 2, Math.PI],
      [x0 + r, y0 + r, Math.PI, (3 * Math.PI) / 2],
    ];
    for (const [ccx, ccy, a0, a1] of corners) {
      for (let i = 0; i <= segs; i++) {
        const a = a0 + ((a1 - a0) * i) / segs;
        ring.push([ccx + Math.cos(a) * r, ccy + Math.sin(a) * r]);
      }
    }
    ring.push(ring[0]);
  } else if (item.shape === 'circle') {
    const segs = 128; // Smooth laser-grade circle
    const rx = w / 2;
    const ry = h / 2;
    for (let i = 0; i < segs; i++) {
      const a = (Math.PI * 2 * i) / segs;
      ring.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
    }
    ring.push(ring[0]);
  } else if (item.shape === 'star') {
    const rx = w / 2;
    const ry = h / 2;
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const rf = i % 2 === 0 ? 1 : 0.42;
      ring.push([cx + Math.cos(a) * rx * rf, cy + Math.sin(a) * ry * rf]);
    }
    ring.push(ring[0]);
  } else if (item.shape === 'heart') {
    // Parametric smooth heart curve normalized to [w, h]
    const segs = 96;
    const raw: [number, number][] = [];
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (let i = 0; i < segs; i++) {
      const t = (Math.PI * 2 * i) / segs;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      raw.push([hx, hy]);
      if (hx < minX) minX = hx;
      if (hx > maxX) maxX = hx;
      if (hy < minY) minY = hy;
      if (hy > maxY) maxY = hy;
    }
    const rw = maxX - minX || 1;
    const rh = maxY - minY || 1;
    for (const [hx, hy] of raw) {
      ring.push([x0 + ((hx - minX) / rw) * w, y0 + ((hy - minY) / rh) * h]);
    }
    ring.push(ring[0]);
  }

  return [[ring]];
}

/**
 * Perform exact Boolean Weld (Union), Subtract (Difference), or Exclude (XOR)
 * on 2 or more selected shapes, returning a single clean PathOverlay.
 */
export function runBooleanShapeOp(
  items: (ShapeOverlay | PathOverlay | TextOverlay)[],
  op: BooleanOp,
  artWIn: number,
  artHIn: number
): PathOverlay | null {
  if (items.length < 2) return null;

  const polys = items.map((it) => overlayToMultiPolygon(it, artWIn, artHIn)).filter((p) => p.length > 0);
  if (polys.length < 2) return null;
  let result: MultiPolygon;

  if (op === 'weld') {
    result = polygonClipping.union(polys[0], ...polys.slice(1));
  } else if (op === 'subtract') {
    result = polygonClipping.difference(polys[0], ...polys.slice(1));
  } else {
    result = polygonClipping.xor(polys[0], ...polys.slice(1));
  }

  if (!result || result.length === 0) return null;

  // Compute exact bounding box of resulting geometry
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const poly of result) {
    for (const ring of poly) {
      for (const [px, py] of ring) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
  }

  const bw = maxX - minX;
  const bh = maxY - minY;
  if (!Number.isFinite(bw) || !Number.isFinite(bh) || bw < 0.01 || bh < 0.01) return null;

  // Normalize polygons to [0..1, 0..1] inside the new bounding box so it stays draggable & resizable!
  const normalized: [number, number][][][] = result.map((poly) =>
    poly.map((ring) => ring.map(([px, py]): [number, number] => [(px - minX) / bw, (py - minY) / bh]))
  );

  const cxIn = (minX + maxX) * 0.5;
  const cyIn = (minY + maxY) * 0.5;
  const label = op === 'weld' ? 'Welded Shape' : op === 'subtract' ? 'Subtracted Shape' : 'Ring / Cutout';

  return {
    id: `path-${Date.now()}`,
    kind: 'path',
    name: label,
    polygons: normalized,
    xPct: Number(((cxIn / artWIn) * 100).toFixed(2)),
    yPct: Number(((cyIn / artHIn) * 100).toFixed(2)),
    widthIn: Number(bw.toFixed(3)),
    heightIn: Number(bh.toFixed(3)),
    strokeWidthPt: items[0].kind === 'text' ? 2 : items[0].strokeWidthPt,
    layer: items[0].layer,
  };
}
