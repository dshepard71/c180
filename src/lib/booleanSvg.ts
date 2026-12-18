import polygonClipping, { type MultiPolygon, type Ring } from 'polygon-clipping';
import * as opentype from 'opentype.js';

/**
 * Sample an opentype.Path into an exact polygon-clipping MultiPolygon in points.
 * Correctly preserves inner letter holes (O, A, B, e, 0, 6, etc.) via XOR winding.
 */
export function opentypePathToMultiPolygonPt(path: opentype.Path): MultiPolygon {
  const rings: Ring[] = [];
  let current: Ring = [];
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;

  const pushPt = (x: number, y: number) => {
    current.push([x, y]);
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
      const steps = 8;
      const x0 = cx;
      const y0 = cy;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        pushPt(
          mt * mt * x0 + 2 * mt * t * cmd.x1 + t * t * cmd.x,
          mt * mt * y0 + 2 * mt * t * cmd.y1 + t * t * cmd.y
        );
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'C') {
      const steps = 10;
      const x0 = cx;
      const y0 = cy;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        pushPt(
          mt * mt * mt * x0 +
            3 * mt * mt * t * cmd.x1 +
            3 * mt * t * t * cmd.x2 +
            t * t * t * cmd.x,
          mt * mt * mt * y0 +
            3 * mt * mt * t * cmd.y1 +
            3 * mt * t * t * cmd.y2 +
            t * t * t * cmd.y
        );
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
  let combined: MultiPolygon = [[rings[0]]];
  for (let i = 1; i < rings.length; i++) {
    combined = polygonClipping.xor(combined, [[rings[i]]]);
  }
  return combined;
}

/**
 * Build a text string as an exact MultiPolygon centered at (cx, cy) with exact fontSizePt.
 */
export function textToMultiPolygonPt(
  font: opentype.Font,
  text: string,
  cx: number,
  cy: number,
  fontSizePt: number,
  letterSpacingPt = 0
): { mp: MultiPolygon; widthPt: number; heightPt: number; minX: number; maxX: number; minY: number; maxY: number } {
  const clean = text.trim();
  if (!clean) {
    return { mp: [], widthPt: 0, heightPt: 0, minX: cx, maxX: cx, minY: cy, maxY: cy };
  }

  const scale = fontSizePt / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(clean);
  const combined = new opentype.Path();

  let cursorX = 0;
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    const gPath = g.getPath(cursorX, 0, fontSizePt);
    for (const cmd of gPath.commands) combined.commands.push(cmd);
    let adv = (g.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
    if (i < glyphs.length - 1) {
      adv += font.getKerningValue(g, glyphs[i + 1]) * scale;
      adv += letterSpacingPt;
    }
    cursorX += adv;
  }

  const bbox = combined.getBoundingBox();
  if (!Number.isFinite(bbox.x1) || !Number.isFinite(bbox.x2)) {
    return { mp: [], widthPt: 0, heightPt: 0, minX: cx, maxX: cx, minY: cy, maxY: cy };
  }

  const curCx = (bbox.x1 + bbox.x2) * 0.5;
  const curCy = (bbox.y1 + bbox.y2) * 0.5;
  const dx = cx - curCx;
  const dy = cy - curCy;
  for (const cmd of combined.commands) {
    if ('x' in cmd && typeof cmd.x === 'number') cmd.x += dx;
    if ('y' in cmd && typeof cmd.y === 'number') cmd.y += dy;
    if ('x1' in cmd && typeof cmd.x1 === 'number') cmd.x1 += dx;
    if ('y1' in cmd && typeof cmd.y1 === 'number') cmd.y1 += dy;
    if ('x2' in cmd && typeof cmd.x2 === 'number') cmd.x2 += dx;
    if ('y2' in cmd && typeof cmd.y2 === 'number') cmd.y2 += dy;
  }

  const w = Math.max(0.1, bbox.x2 - bbox.x1);
  const h = Math.max(0.1, bbox.y2 - bbox.y1);
  return {
    mp: opentypePathToMultiPolygonPt(combined),
    widthPt: w,
    heightPt: h,
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minY: cy - h / 2,
    maxY: cy + h / 2,
  };
}

export interface WeldedTextOptions {
  /** Automatically slide disconnected letters (especially leading capital) into contact without squashing connected letters */
  autoConnectLetters?: boolean;
  /** Automatically drop floating i/j dots downward until they fuse with their stem */
  dropFloatingDots?: boolean;
  /** Manual horizontal nudge in pt applied ONLY to the first letter (+ moves closer/right, - moves left) */
  firstLetterNudgePt?: number;
}

function translateMp(mp: MultiPolygon, dx: number, dy: number): MultiPolygon {
  if (dx === 0 && dy === 0) return mp;
  return mp.map((poly) =>
    poly.map((ring) => ring.map(([x, y]): [number, number] => [x + dx, y + dy]))
  );
}

function mpsTouch(a: MultiPolygon, b: MultiPolygon): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const ba = getMultiPolygonBounds(a);
  const bb = getMultiPolygonBounds(b);
  if (ba.maxX < bb.minX || bb.maxX < ba.minX || ba.maxY < bb.minY || bb.maxY < ba.minY) {
    return false;
  }
  return unionAllMultiPolygons([a, b]).length < a.length + b.length;
}

/**
 * Convert text into a boolean-welded MultiPolygon centered at (cx, cy).
 * Converts each glyph independently first so overlapping cursive letters fuse cleanly
 * without XOR-carving holes at letter overlaps, and optionally drops floating i/j dots
 * and slides disconnected letters (such as leading capitals) into contact.
 */
export function weldedTextToMultiPolygonPt(
  font: opentype.Font,
  text: string,
  cx: number,
  cy: number,
  fontSizePt: number,
  letterSpacingPt = 0,
  options: WeldedTextOptions = {}
): {
  mp: MultiPolygon;
  widthPt: number;
  heightPt: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  pieceCount: number;
} {
  const clean = text.trim();
  if (!clean) {
    return { mp: [], widthPt: 0, heightPt: 0, minX: cx, maxX: cx, minY: cy, maxY: cy, pieceCount: 0 };
  }

  const scale = fontSizePt / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(clean);
  const entries: { mp: MultiPolygon; precededBySpace: boolean }[] = [];

  let cursorX = 0;
  let sawSpace = false;
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    const gPath = g.getPath(cursorX, 0, fontSizePt);
    const mp = opentypePathToMultiPolygonPt(gPath);
    if (mp.length > 0) {
      entries.push({ mp, precededBySpace: sawSpace });
      sawSpace = false;
    } else {
      sawSpace = true;
    }

    let adv = (g.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
    if (i < glyphs.length - 1) {
      adv += font.getKerningValue(g, glyphs[i + 1]) * scale;
      adv += letterSpacingPt;
    }
    cursorX += adv;
  }

  if (entries.length === 0) {
    return { mp: [], widthPt: 0, heightPt: 0, minX: cx, maxX: cx, minY: cy, maxY: cy, pieceCount: 0 };
  }

  // Pass 1: Drop floating i/j dots downward until they weld with their stem
  if (options.dropFloatingDots) {
    const dotOverlapPt = Math.max(1.2, fontSizePt * 0.032);
    for (const entry of entries) {
      if (entry.mp.length <= 1) continue;

      let stemIdx = 0;
      let maxArea = -1;
      for (let i = 0; i < entry.mp.length; i++) {
        const b = getMultiPolygonBounds([entry.mp[i]]);
        const area = b.width * b.height;
        if (area > maxArea) {
          maxArea = area;
          stemIdx = i;
        }
      }

      const stemPoly = entry.mp[stemIdx];
      const sb = getMultiPolygonBounds([stemPoly]);
      const tipThresholdY = sb.minY + Math.max(1.5, fontSizePt * 0.04);
      let tipSumX = 0;
      let tipCount = 0;
      for (const ring of stemPoly) {
        for (const [vx, vy] of ring) {
          if (vy <= tipThresholdY) {
            tipSumX += vx;
            tipCount++;
          }
        }
      }
      const tipX = tipCount > 0 ? tipSumX / tipCount : (sb.minX + sb.maxX) * 0.5;

      let merged: MultiPolygon = [stemPoly];
      for (let i = 0; i < entry.mp.length; i++) {
        if (i === stemIdx) continue;
        const p = entry.mp[i];
        const pb = getMultiPolygonBounds([p]);
        if (pb.maxY <= sb.minY + 1.5 && pb.height < sb.height * 0.55) {
          const dotCx = (pb.minX + pb.maxX) * 0.5;
          let dy = Math.max(0, sb.minY - pb.maxY) + dotOverlapPt;
          let dx = 0;
          let step = 0;
          while (step < 6 && !mpsTouch(merged, translateMp([p], dx, dy))) {
            step++;
            dy += dotOverlapPt * 0.75;
            dx += ((tipX - dotCx) * 0.65) / 6;
          }
          merged = unionAllMultiPolygons([merged, translateMp([p], dx, dy)]);
        } else {
          merged = unionAllMultiPolygons([merged, [p]]);
        }
      }
      entry.mp = merged;
    }
  }

  // Pass 2: Auto-connect disconnected letters (especially leading capital) + manual 1st-letter nudge
  const overlapPt = Math.max(1.2, fontSizePt * 0.03);
  const stepPt = Math.max(0.8, fontSizePt * 0.025);
  const maxSlidePt = fontSizePt * 0.45;

  if (options.autoConnectLetters && entries.length > 1 && !entries[1].precededBySpace) {
    if (!mpsTouch(entries[0].mp, entries[1].mp)) {
      const b0 = getMultiPolygonBounds(entries[0].mp);
      const b1 = getMultiPolygonBounds(entries[1].mp);
      let shift = Math.max(0, b1.minX - b0.maxX);
      while (shift <= maxSlidePt && !mpsTouch(translateMp(entries[0].mp, shift, 0), entries[1].mp)) {
        shift += stepPt;
      }
      if (shift <= maxSlidePt) {
        entries[0].mp = translateMp(entries[0].mp, shift + overlapPt, 0);
      }
    }
  }

  if (entries.length > 1 && options.firstLetterNudgePt) {
    entries[0].mp = translateMp(entries[0].mp, options.firstLetterNudgePt, 0);
  }

  if (options.autoConnectLetters && entries.length > 2) {
    let acc: MultiPolygon = entries[1].precededBySpace
      ? entries[1].mp
      : unionAllMultiPolygons([entries[0].mp, entries[1].mp]);

    for (let k = 2; k < entries.length; k++) {
      if (entries[k].precededBySpace) {
        acc = entries[k].mp;
        continue;
      }
      if (!mpsTouch(acc, entries[k].mp)) {
        const bAcc = getMultiPolygonBounds(acc);
        const bk = getMultiPolygonBounds(entries[k].mp);
        let shift = Math.max(0, bk.minX - bAcc.maxX);
        while (shift <= maxSlidePt && !mpsTouch(acc, translateMp(entries[k].mp, -shift, 0))) {
          shift += stepPt;
        }
        if (shift <= maxSlidePt) {
          const totalShift = -(shift + overlapPt);
          for (let j = k; j < entries.length; j++) {
            entries[j].mp = translateMp(entries[j].mp, totalShift, 0);
          }
        }
      }
      acc = unionAllMultiPolygons([acc, entries[k].mp]);
    }
  }

  const weldedRaw = unionAllMultiPolygons(entries.map((e) => e.mp));
  const b = getMultiPolygonBounds(weldedRaw);
  const curCx = (b.minX + b.maxX) * 0.5;
  const curCy = (b.minY + b.maxY) * 0.5;
  const dx = cx - curCx;
  const dy = cy - curCy;

  const shifted = translateMp(weldedRaw, dx, dy);

  return {
    mp: shifted,
    widthPt: b.width,
    heightPt: b.height,
    minX: cx - b.width * 0.5,
    maxX: cx + b.width * 0.5,
    minY: cy - b.height * 0.5,
    maxY: cy + b.height * 0.5,
    pieceCount: shifted.length,
  };
}

/**
 * Rotate a MultiPolygon 90 degrees clockwise around (cx, cy).
 */
export function rotateMultiPolygon90CW(mp: MultiPolygon, cx: number, cy: number): MultiPolygon {
  return mp.map((poly) =>
    poly.map((ring) =>
      ring.map(([x, y]): [number, number] => [cx - (y - cy), cy + (x - cx)])
    )
  );
}

export function getCowTagHoleCenter(w: number): { cx: number; cy: number } {
  const neckR = w * 0.18;
  return { cx: w * 0.5, cy: neckR * 0.96 };
}

/**
 * Authentic livestock / farmhouse ear-tag silhouette in [0..w, 0..h].
 */
export function cowTagMultiPolygon(w: number, h: number): MultiPolygon {
  const neckR = w * 0.18;
  const leftNeckX = w * 0.5 - neckR;
  const rightNeckX = w * 0.5 + neckR;
  const neckEndY = h * 0.21;
  const shoulderEndY = h * 0.42;
  const bottomR = w * 0.095;

  const ring: Ring = [];
  const capSegs = 24;
  for (let i = 0; i <= capSegs; i++) {
    const a = Math.PI + (Math.PI * i) / capSegs;
    ring.push([w * 0.5 + Math.cos(a) * neckR, neckR + Math.sin(a) * neckR]);
  }

  ring.push([rightNeckX, neckEndY]);

  const cubic = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    p3: [number, number],
    steps = 18
  ) => {
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x =
        mt * mt * mt * p0[0] +
        3 * mt * mt * t * p1[0] +
        3 * mt * t * t * p2[0] +
        t * t * t * p3[0];
      const y =
        mt * mt * mt * p0[1] +
        3 * mt * mt * t * p1[1] +
        3 * mt * t * t * p2[1] +
        t * t * t * p3[1];
      ring.push([x, y]);
    }
  };

  cubic(
    [rightNeckX, neckEndY],
    [rightNeckX, neckEndY + (shoulderEndY - neckEndY) * 0.46],
    [w, neckEndY + (shoulderEndY - neckEndY) * 0.34],
    [w, shoulderEndY]
  );

  ring.push([w, h - bottomR]);
  const cornerSegs = 10;
  for (let i = 1; i <= cornerSegs; i++) {
    const a = (Math.PI * 0.5 * i) / cornerSegs;
    ring.push([w - bottomR + Math.cos(a) * bottomR, h - bottomR + Math.sin(a) * bottomR]);
  }
  ring.push([bottomR, h]);
  for (let i = 1; i <= cornerSegs; i++) {
    const a = Math.PI * 0.5 + (Math.PI * 0.5 * i) / cornerSegs;
    ring.push([bottomR + Math.cos(a) * bottomR, h - bottomR + Math.sin(a) * bottomR]);
  }
  ring.push([0, shoulderEndY]);

  cubic(
    [0, shoulderEndY],
    [0, neckEndY + (shoulderEndY - neckEndY) * 0.34],
    [leftNeckX, neckEndY + (shoulderEndY - neckEndY) * 0.46],
    [leftNeckX, neckEndY]
  );

  ring.push(ring[0]);
  return [[ring]];
}

export function rectMultiPolygon(x: number, y: number, w: number, h: number): MultiPolygon {
  const ring: Ring = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x, y],
  ];
  return [[ring]];
}

export function roundedRectMultiPolygon(
  x: number,
  y: number,
  w: number,
  h: number,
  rInput: number,
  segsPerCorner = 14
): MultiPolygon {
  const r = Math.max(0, Math.min(rInput, w / 2, h / 2));
  if (r < 0.1) return rectMultiPolygon(x, y, w, h);

  const ring: Ring = [];
  const corners: [number, number, number, number][] = [
    [x + w - r, y + r, -Math.PI / 2, 0],
    [x + w - r, y + h - r, 0, Math.PI / 2],
    [x + r, y + h - r, Math.PI / 2, Math.PI],
    [x + r, y + r, Math.PI, (3 * Math.PI) / 2],
  ];
  for (const [ccx, ccy, a0, a1] of corners) {
    for (let i = 0; i <= segsPerCorner; i++) {
      const a = a0 + ((a1 - a0) * i) / segsPerCorner;
      ring.push([ccx + Math.cos(a) * r, ccy + Math.sin(a) * r]);
    }
  }
  ring.push(ring[0]);
  return [[ring]];
}

export function circleMultiPolygon(cx: number, cy: number, r: number, segs = 72): MultiPolygon {
  const ring: Ring = [];
  for (let i = 0; i < segs; i++) {
    const a = (Math.PI * 2 * i) / segs;
    ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  ring.push(ring[0]);
  return [[ring]];
}

export function ellipseMultiPolygon(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotRad = 0,
  segs = 32
): MultiPolygon {
  const ring: Ring = [];
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);
  for (let i = 0; i < segs; i++) {
    const a = (Math.PI * 2 * i) / segs;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    ring.push([cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR]);
  }
  ring.push(ring[0]);
  return [[ring]];
}

export function starMultiPolygon(cx: number, cy: number, outerR: number, innerR: number): MultiPolygon {
  const ring: Ring = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  ring.push(ring[0]);
  return [[ring]];
}

/**
 * Hollow 5-point star outline (for tying twine through the top of a Christmas Name Tree).
 */
export function hollowStarMultiPolygon(cx: number, cy: number, outerR: number, wallThickness: number): MultiPolygon {
  const outer = starMultiPolygon(cx, cy, outerR, outerR * 0.46);
  const innerOuterR = Math.max(2, Math.min(outerR * 0.52, outerR - wallThickness * 2.55));
  const inner = starMultiPolygon(cx, cy, innerOuterR, innerOuterR * 0.46);
  return polygonClipping.difference(outer, inner);
}

/**
 * Crisp laser-cutout pet paw print silhouette (outer frame + hollow toe/pad cutouts, welded cleanly!).
 */
export function pawPrintCutoutMultiPolygon(cx: number, cy: number, sizePt: number): MultiPolygon {
  const s = sizePt / 100;
  // Outer paw contour built by unioning slightly expanded pad + 4 toes so it's one solid piece
  const outerPad = ellipseMultiPolygon(cx, cy + 16 * s, 27 * s, 22 * s, 0, 28);
  const outerT1 = ellipseMultiPolygon(cx - 28 * s, cy - 10 * s, 13 * s, 17 * s, -0.32, 24);
  const outerT2 = ellipseMultiPolygon(cx - 10 * s, cy - 26 * s, 13 * s, 18 * s, -0.1, 24);
  const outerT3 = ellipseMultiPolygon(cx + 10 * s, cy - 26 * s, 13 * s, 18 * s, 0.1, 24);
  const outerT4 = ellipseMultiPolygon(cx + 28 * s, cy - 10 * s, 13 * s, 17 * s, 0.32, 24);
  // Connecting bridge so all toes fuse strongly to main pad
  const bridge = circleMultiPolygon(cx, cy - 2 * s, 22 * s, 28);

  const solidOuter = polygonClipping.union(outerPad, outerT1, outerT2, outerT3, outerT4, bridge);

  // Inner cutout holes for the 4 toes + main pad (leaves a clean cutout paw frame!)
  const innerPad = ellipseMultiPolygon(cx, cy + 16 * s, 16 * s, 12.5 * s, 0, 24);
  const innerT1 = ellipseMultiPolygon(cx - 28 * s, cy - 10 * s, 6.2 * s, 9 * s, -0.32, 20);
  const innerT2 = ellipseMultiPolygon(cx - 10 * s, cy - 26 * s, 6.2 * s, 9.5 * s, -0.1, 20);
  const innerT3 = ellipseMultiPolygon(cx + 10 * s, cy - 26 * s, 6.2 * s, 9.5 * s, 0.1, 20);
  const innerT4 = ellipseMultiPolygon(cx + 28 * s, cy - 10 * s, 6.2 * s, 9 * s, 0.32, 20);

  return polygonClipping.difference(solidOuter, innerPad, innerT1, innerT2, innerT3, innerT4);
}

/**
 * Laser-cutout cat paw print silhouette (tri-lobed kitty pad + 4 sleeker, arched toe beans).
 */
export function catPawCutoutMultiPolygon(cx: number, cy: number, sizePt: number): MultiPolygon {
  const s = sizePt / 100;
  // Tri-lobed kitty main pad (center mound + two lower side lobes)
  const padTop = circleMultiPolygon(cx, cy + 12 * s, 17.5 * s, 26);
  const padL = circleMultiPolygon(cx - 12 * s, cy + 23 * s, 14.5 * s, 24);
  const padR = circleMultiPolygon(cx + 12 * s, cy + 23 * s, 14.5 * s, 24);
  // 4 daintier, sleeker cat toe beans in a tighter, higher arch
  const outerT1 = ellipseMultiPolygon(cx - 24 * s, cy - 6 * s, 10.5 * s, 14.5 * s, -0.24, 24);
  const outerT2 = ellipseMultiPolygon(cx - 9 * s, cy - 26 * s, 10.5 * s, 15.5 * s, -0.07, 24);
  const outerT3 = ellipseMultiPolygon(cx + 9 * s, cy - 26 * s, 10.5 * s, 15.5 * s, 0.07, 24);
  const outerT4 = ellipseMultiPolygon(cx + 24 * s, cy - 6 * s, 10.5 * s, 14.5 * s, 0.24, 24);
  // Reinforcing bridge fusing all 4 toes cleanly to the tri-lobed pad
  const bridge = circleMultiPolygon(cx, cy - 2 * s, 19.5 * s, 28);

  const solidOuter = polygonClipping.union(
    padTop,
    padL,
    padR,
    outerT1,
    outerT2,
    outerT3,
    outerT4,
    bridge
  );

  // Inner tri-lobed pad cutout + 4 dainty toe-bean cutouts
  const innerPad = polygonClipping.union(
    circleMultiPolygon(cx, cy + 12 * s, 9.5 * s, 22),
    circleMultiPolygon(cx - 9.5 * s, cy + 21 * s, 7.2 * s, 20),
    circleMultiPolygon(cx + 9.5 * s, cy + 21 * s, 7.2 * s, 20)
  );
  const innerT1 = ellipseMultiPolygon(cx - 24 * s, cy - 6 * s, 4.8 * s, 7.8 * s, -0.24, 20);
  const innerT2 = ellipseMultiPolygon(cx - 9 * s, cy - 26 * s, 4.8 * s, 8.6 * s, -0.07, 20);
  const innerT3 = ellipseMultiPolygon(cx + 9 * s, cy - 26 * s, 4.8 * s, 8.6 * s, 0.07, 20);
  const innerT4 = ellipseMultiPolygon(cx + 24 * s, cy - 6 * s, 4.8 * s, 7.8 * s, 0.24, 20);

  return polygonClipping.difference(solidOuter, innerPad, innerT1, innerT2, innerT3, innerT4);
}

/**
 * Parametric smooth heart MultiPolygon centered at (cx, cy) with width w and height h.
 */
export function heartMultiPolygon(cx: number, cy: number, w: number, h: number, segs = 72): MultiPolygon {
  const raw: [number, number][] = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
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
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const ring: Ring = raw.map(([hx, hy]) => [
    x0 + ((hx - minX) / rw) * w,
    y0 + ((hy - minY) / rh) * h,
  ]);
  ring.push(ring[0]);
  return [[ring]];
}

/**
 * Crisp laser-cutout Graduation Cap (mortarboard + cap dome + hanging tassel)
 * centered near (cx, cy) with overall width `sizePt`, tilted slightly for dynamic style!
 */
export function gradCapMultiPolygon(cx: number, cy: number, sizePt: number): MultiPolygon {
  const s = sizePt / 100;
  const tx = (x: number) => cx + (x - 50) * s;
  const ty = (y: number) => cy + (y - 50) * s;

  // Tilted mortarboard diamond top
  const board: Ring = [
    [tx(6), ty(22)],
    [tx(58), ty(12)],
    [tx(98), ty(38)],
    [tx(46), ty(50)],
    [tx(6), ty(22)],
  ];

  // Cap skull-band underneath with clean cutout gap feel (welded cleanly at edges)
  const baseOuter: Ring = [
    [tx(22), ty(36)],
    [tx(74), ty(47)],
    [tx(69), ty(68)],
    [tx(44), ty(65)],
    [tx(18), ty(56)],
    [tx(22), ty(36)],
  ];

  // Inner subtle window cutout inside cap so the mortarboard rim reads unmistakably
  const rimSlit: Ring = [
    [tx(29), ty(42)],
    [tx(67), ty(50)],
    [tx(65), ty(56)],
    [tx(27), ty(48)],
    [tx(29), ty(42)],
  ];

  // Hanging tassel cord + tassel bulb on right side
  const tasselCord: Ring = [
    [tx(85), ty(36)],
    [tx(90), ty(37)],
    [tx(89), ty(76)],
    [tx(84), ty(76)],
    [tx(85), ty(36)],
  ];
  const tasselBulb: Ring = [
    [tx(83), ty(72)],
    [tx(90), ty(72)],
    [tx(92), ty(92)],
    [tx(81), ty(92)],
    [tx(83), ty(72)],
  ];

  const solidCap = polygonClipping.union([[board]], [[baseOuter]], [[tasselCord]], [[tasselBulb]]);
  return polygonClipping.difference(solidCap, [[rimSlit]]);
}

/**
 * Union an array of MultiPolygons cleanly into one single MultiPolygon.
 */
export function unionAllMultiPolygons(list: MultiPolygon[]): MultiPolygon {
  const nonEmpty = list.filter((mp) => mp.length > 0);
  if (nonEmpty.length === 0) return [];
  let acc = nonEmpty[0];
  for (let i = 1; i < nonEmpty.length; i++) {
    acc = polygonClipping.union(acc, nonEmpty[i]);
  }
  return acc;
}

export function getMultiPolygonBounds(mp: MultiPolygon): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of mp) {
    for (const ring of poly) {
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0.1, maxX - minX),
    height: Math.max(0.1, maxY - minY),
  };
}

/**
 * Convert a polygon-clipping MultiPolygon into an SVG `<path d="...">` string,
 * optionally translating by (tx, ty).
 */
export function multiPolygonToSvgPathD(mp: MultiPolygon, tx = 0, ty = 0): string {
  const parts: string[] = [];
  for (const poly of mp) {
    for (const ring of poly) {
      if (ring.length < 3) continue;
      parts.push(`M${(ring[0][0] + tx).toFixed(2)} ${(ring[0][1] + ty).toFixed(2)}`);
      for (let i = 1; i < ring.length; i++) {
        parts.push(`L${(ring[i][0] + tx).toFixed(2)} ${(ring[i][1] + ty).toFixed(2)}`);
      }
      parts.push('Z');
    }
  }
  return parts.join(' ');
}
