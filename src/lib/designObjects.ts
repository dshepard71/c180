import {
  BUILTIN_FONTS,
  buildOpentypeOutlinePathD,
  getCachedOpentypeFont,
  type FontEntry,
} from './fontLibrary';

export type OverlayLayer = 'engrave-fill' | 'engrave-outline' | 'cut';
export type ShapeKind = 'rect' | 'rounded-rect' | 'circle' | 'star' | 'heart' | 'divider';

export const LASER_FONTS = BUILTIN_FONTS;

export interface TextOverlay {
  id: string;
  kind: 'text';
  text: string;
  xPct: number; // 0-100 (% of artboard width)
  yPct: number; // 0-100 (% of artboard height)
  fontSizeIn: number; // height in inches
  fontId: string;
  letterSpacing: number;
  curvePct?: number; // -100 (smile/bottom arc) to +100 (arch/top arc), 0 = straight
  lineHeight?: number; // multiplier for multi-line text (default 1.2)
  textAlign?: 'left' | 'center' | 'right';
  rotationDeg?: number;
  layer: OverlayLayer;
}

export interface ShapeOverlay {
  id: string;
  kind: 'shape';
  shape: ShapeKind;
  xPct: number; // 0-100
  yPct: number; // 0-100
  widthIn: number;
  heightIn: number;
  lockRatio?: boolean;
  strokeWidthPt: number; // used for engrave-outline
  rotationDeg?: number;
  layer: OverlayLayer;
}

export interface ImageOverlay {
  id: string;
  kind: 'image';
  name: string;
  processedDataUrl: string; // Transparent-background pure black (#000000) PNG for clean layering
  xPct: number; // 0-100
  yPct: number; // 0-100
  widthIn: number;
  heightIn: number;
  aspect: number;
  rotationDeg?: number;
  layer: 'engrave-fill';
}

export interface PathOverlay {
  id: string;
  kind: 'path';
  name: string;
  polygons: [number, number][][][]; // MultiPolygon normalized to [0..1, 0..1]
  xPct: number;
  yPct: number;
  widthIn: number;
  heightIn: number;
  lockRatio?: boolean;
  strokeWidthPt: number;
  rotationDeg?: number;
  layer: OverlayLayer;
}

export interface StrokeOverlay {
  id: string;
  kind: 'stroke';
  name: string;
  /** Points normalized to [0..1, 0..1] relative to the artboard, shifted by (xPct - 50, yPct - 50) */
  points: [number, number][];
  xPct: number;
  yPct: number;
  strokeWidthPt: number;
  closed?: boolean;
  layer: 'engrave-outline' | 'cut';
}

export type DesignOverlay = TextOverlay | ShapeOverlay | ImageOverlay | PathOverlay | StrokeOverlay;

/**
 * Converts any uploaded/pasted image into a crisp, transparent-background pure-black (#000000)
 * PNG so clipart/logos layer cleanly over photos or other artwork in Illustrator & on the GCC C180.
 */
export function prepareClipartLayer(
  src: string,
  threshold = 185
): Promise<{ processedDataUrl: string; aspect: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const natW = img.naturalWidth || img.width || 400;
      const natH = img.naturalHeight || img.height || 400;
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const w = Math.max(16, Math.round(natW * scale));
      const h = Math.max(16, Math.round(natH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;

      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (a < 40 || lum >= threshold) {
          // Make white/light background fully transparent
          d[i] = 0;
          d[i + 1] = 0;
          d[i + 2] = 0;
          d[i + 3] = 0;
        } else {
          // Pure RGB Black (#000000) for GCC C180 engraving
          d[i] = 0;
          d[i + 1] = 0;
          d[i + 2] = 0;
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      resolve({ processedDataUrl: canvas.toDataURL('image/png'), aspect: natW / natH });
    };
    img.onerror = () => reject(new Error('Could not load clipart image.'));
    img.src = src;
  });
}

const PT_PER_INCH = 72;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildStarPath(cx: number, cy: number, rx: number, ry: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const rFactor = i % 2 === 0 ? 1 : 0.42;
    const px = cx + Math.cos(angle) * rx * rFactor;
    const py = cy + Math.sin(angle) * ry * rFactor;
    pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`);
  }
  return pts.join(' ') + ' Z';
}

function buildHeartPath(cx: number, cy: number, w: number, h: number): string {
  const topY = cy - h * 0.28;
  const botY = cy + h * 0.5;
  const leftX = cx - w * 0.5;
  const rightX = cx + w * 0.5;
  return [
    `M ${cx.toFixed(2)} ${botY.toFixed(2)}`,
    `C ${(cx - w * 0.55).toFixed(2)} ${(cy + h * 0.1).toFixed(2)}, ${leftX.toFixed(2)} ${(cy - h * 0.48).toFixed(2)}, ${(cx - w * 0.25).toFixed(2)} ${(cy - h * 0.48).toFixed(2)}`,
    `C ${(cx - w * 0.08).toFixed(2)} ${(cy - h * 0.48).toFixed(2)}, ${cx.toFixed(2)} ${topY.toFixed(2)}, ${cx.toFixed(2)} ${(cy - h * 0.16).toFixed(2)}`,
    `C ${cx.toFixed(2)} ${topY.toFixed(2)}, ${(cx + w * 0.08).toFixed(2)} ${(cy - h * 0.48).toFixed(2)}, ${(cx + w * 0.25).toFixed(2)} ${(cy - h * 0.48).toFixed(2)}`,
    `C ${rightX.toFixed(2)} ${(cy - h * 0.48).toFixed(2)}, ${(cx + w * 0.55).toFixed(2)} ${(cy + h * 0.1).toFixed(2)}, ${cx.toFixed(2)} ${botY.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/**
 * Renders user-added Text & Shape overlays into SVG markup split cleanly by Engrave vs Cut layer.
 */
export function renderOverlaysToSvg(
  overlays: DesignOverlay[],
  widthPt: number,
  heightPt: number,
  isPreview: boolean,
  cutStrokeWidth: number,
  availableFonts: FontEntry[] = BUILTIN_FONTS,
  textAsOutlines = false
): { engraveMarkup: string[]; cutMarkup: string[] } {
  const engraveMarkup: string[] = [];
  const cutMarkup: string[] = [];

  const wrapRotate = (markup: string, deg: number | undefined, cx: number, cy: number) =>
    deg && Math.abs(deg) > 0.05
      ? `    <g transform="rotate(${deg.toFixed(1)} ${cx.toFixed(2)} ${cy.toFixed(2)})">\n${markup}\n    </g>`
      : markup;

  for (const item of overlays) {
    const cx = (item.xPct / 100) * widthPt;
    const cy = (item.yPct / 100) * heightPt;

    if (item.kind === 'text') {
      const font = availableFonts.find((f) => f.id === item.fontId) ?? BUILTIN_FONTS[0];
      const fontSizePt = Math.max(8, item.fontSizeIn * PT_PER_INCH);
      const curvePct = item.curvePct ?? 0;
      const lines = (item.text || '').split(/\r?\n/);
      const lineStepPt = fontSizePt * (item.lineHeight ?? 1.2);
      const anchor = item.textAlign === 'left' ? 'start' : item.textAlign === 'right' ? 'end' : 'middle';
      const fillAttr = item.layer === 'engrave-fill' ? '#000000' : 'none';
      const strokeAttr = item.layer === 'cut' ? '#FF0000' : item.layer === 'engrave-outline' ? '#000000' : 'none';
      const swAttr =
        item.layer === 'cut'
          ? cutStrokeWidth.toFixed(3)
          : item.layer === 'engrave-outline'
          ? Math.max(1, fontSizePt * 0.04).toFixed(2)
          : '0';

      // Curved / Arched text (great for camp signs, round door hangers & ornaments!)
      if (Math.abs(curvePct) >= 2 && item.text.trim()) {
        const singleLine = escapeXml(lines.join(' '));
        const arcId = `arc-${item.id}-${isPreview ? 'p' : 'i'}`;
        // Map |curvePct| (2..100) to an intuitive arc radius relative to artboard size
        const baseSpan = Math.max(widthPt * 0.65, fontSizePt * Math.max(4, singleLine.length * 0.65));
        const t = Math.min(100, Math.abs(curvePct)) / 100; // 0.02..1
        const radius = Math.max(fontSizePt * 1.4, (baseSpan * 0.55) / Math.max(0.08, t));
        const archUp = curvePct > 0;
        // Build a nearly-full circular arc whose midpoint passes right through (cx, cy)
        const arcCenterY = archUp ? cy + radius : cy - radius;
        const halfAngle = Math.min(Math.PI * 0.85, (baseSpan * 1.4) / (2 * radius));
        const startA = archUp ? -Math.PI / 2 - halfAngle : Math.PI / 2 + halfAngle;
        const endA = archUp ? -Math.PI / 2 + halfAngle : Math.PI / 2 - halfAngle;
        const sx = cx + Math.cos(startA) * radius;
        const sy = arcCenterY + Math.sin(startA) * radius;
        const ex = cx + Math.cos(endA) * radius;
        const ey = arcCenterY + Math.sin(endA) * radius;
        const largeArc = halfAngle > Math.PI / 2 ? 1 : 0;
        const sweep = archUp ? 1 : 0;
        const pathD = `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} ${sweep} ${ex.toFixed(2)} ${ey.toFixed(2)}`;

        const el = wrapRotate(
          `    <defs><path id="${arcId}" d="${pathD}" /></defs>\n    <text font-family="${font.family}" font-size="${fontSizePt.toFixed(2)}" font-weight="${font.weight}" letter-spacing="${item.letterSpacing}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${swAttr}" dominant-baseline="central"><textPath href="#${arcId}" xlink:href="#${arcId}" startOffset="50%" text-anchor="middle">${singleLine}</textPath></text>`,
          item.rotationDeg,
          cx,
          cy
        );
        if (item.layer === 'cut') cutMarkup.push(el);
        else engraveMarkup.push(el);
        continue;
      }

      // Straight (single or multi-line) text: emit exact Bezier <path> outlines if opentype.Font is loaded
      const otFont = textAsOutlines ? getCachedOpentypeFont(font.id) : undefined;
      if (otFont && item.text.trim()) {
        const startY = cy - ((lines.length - 1) * lineStepPt) / 2;
        const linePaths: string[] = [];
        lines.forEach((line, idx) => {
          if (!line.trim()) return;
          const ly = startY + idx * lineStepPt;
          const d = buildOpentypeOutlinePathD(otFont, line, cx, ly, fontSizePt, item.letterSpacing);
          if (d) linePaths.push(d);
        });
        if (linePaths.length > 0) {
          const el = wrapRotate(
            `    <path d="${linePaths.join(' ')}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${swAttr}" />`,
            item.rotationDeg,
            cx,
            cy
          );
          if (item.layer === 'cut') cutMarkup.push(el);
          else engraveMarkup.push(el);
          continue;
        }
      }

      // Standard SVG text (supports multi-line + alignment)
      const startY = cy - ((lines.length - 1) * lineStepPt) / 2;
      const lineEls = lines
        .map((line, idx) => {
          const ly = startY + idx * lineStepPt;
          const safeLine = escapeXml(line);
          return `    <text x="${cx.toFixed(2)}" y="${ly.toFixed(2)}" text-anchor="${anchor}" dominant-baseline="central" font-family="${font.family}" font-size="${fontSizePt.toFixed(2)}" font-weight="${font.weight}" letter-spacing="${item.letterSpacing}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${swAttr}">${safeLine}</text>`;
        })
        .join('\n');
      const wrapped = wrapRotate(lineEls, item.rotationDeg, cx, cy);
      if (item.layer === 'cut') cutMarkup.push(wrapped);
      else engraveMarkup.push(wrapped);
    } else if (item.kind === 'image') {
      const w = Math.max(8, item.widthIn * PT_PER_INCH);
      const h = Math.max(8, item.heightIn * PT_PER_INCH);
      const x = cx - w / 2;
      const y = cy - h / 2;
      engraveMarkup.push(
        wrapRotate(
          `    <image x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none" image-rendering="pixelated" xlink:href="${item.processedDataUrl}" />`,
          item.rotationDeg,
          cx,
          cy
        )
      );
    } else if (item.kind === 'path') {
      const w = Math.max(6, item.widthIn * PT_PER_INCH);
      const h = Math.max(6, item.heightIn * PT_PER_INCH);
      const x = cx - w / 2;
      const y = cy - h / 2;
      const isCut = item.layer === 'cut';
      const fillAttr = item.layer === 'engrave-fill' ? '#000000' : 'none';
      const strokeAttr = isCut ? '#FF0000' : item.layer === 'engrave-outline' ? '#000000' : 'none';
      const swAttr = isCut
        ? cutStrokeWidth.toFixed(3)
        : item.layer === 'engrave-outline'
        ? Math.max(1, item.strokeWidthPt).toFixed(2)
        : '0';

      const dParts: string[] = [];
      for (const poly of item.polygons) {
        for (const ring of poly) {
          if (ring.length < 3) continue;
          const segs = ring.map(
            ([nx, ny], idx) => `${idx === 0 ? 'M' : 'L'} ${(x + nx * w).toFixed(2)} ${(y + ny * h).toFixed(2)}`
          );
          dParts.push(segs.join(' ') + ' Z');
        }
      }
      if (dParts.length > 0) {
        const el = wrapRotate(
          `    <path d="${dParts.join(' ')}" fill="${fillAttr}" fill-rule="evenodd" stroke="${strokeAttr}" stroke-width="${swAttr}" stroke-linejoin="round" />`,
          item.rotationDeg,
          cx,
          cy
        );
        if (isCut) cutMarkup.push(el);
        else engraveMarkup.push(el);
      }
    } else if (item.kind === 'stroke') {
      if (item.points.length >= 2) {
        const dxPt = ((item.xPct - 50) / 100) * widthPt;
        const dyPt = ((item.yPct - 50) / 100) * heightPt;
        const pts = item.points.map(([nx, ny]) => [nx * widthPt + dxPt, ny * heightPt + dyPt] as const);
        // Smooth quadratic Bezier midpoint curve so mouse/finger strokes look natural
        let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
        if (pts.length === 2) {
          d += ` L ${pts[1][0].toFixed(2)} ${pts[1][1].toFixed(2)}`;
        } else {
          for (let i = 1; i < pts.length - 1; i++) {
            const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
            const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
            d += ` Q ${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`;
          }
          const last = pts[pts.length - 1];
          d += ` L ${last[0].toFixed(2)} ${last[1].toFixed(2)}`;
        }
        if (item.closed) d += ' Z';

        const isCut = item.layer === 'cut';
        const strokeAttr = isCut ? '#FF0000' : '#000000';
        const swAttr = isCut ? cutStrokeWidth.toFixed(3) : Math.max(0.8, item.strokeWidthPt).toFixed(2);
        const el = `    <path d="${d}" fill="none" stroke="${strokeAttr}" stroke-width="${swAttr}" stroke-linecap="round" stroke-linejoin="round" />`;
        if (isCut) cutMarkup.push(el);
        else engraveMarkup.push(el);
      }
    } else {
      const w = Math.max(6, item.widthIn * PT_PER_INCH);
      const h = Math.max(6, item.heightIn * PT_PER_INCH);
      const x = cx - w / 2;
      const y = cy - h / 2;

      const isCut = item.layer === 'cut';
      const fillAttr = item.layer === 'engrave-fill' ? '#000000' : 'none';
      const strokeAttr = isCut ? '#FF0000' : item.layer === 'engrave-outline' ? '#000000' : 'none';
      const swAttr = isCut
        ? cutStrokeWidth.toFixed(3)
        : item.layer === 'engrave-outline'
        ? Math.max(1, isPreview ? item.strokeWidthPt : item.strokeWidthPt).toFixed(2)
        : '0';

      let el = '';
      if (item.shape === 'rect') {
        el = `    <rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${swAttr}" />`;
      } else if (item.shape === 'rounded-rect') {
        const rx = Math.min(w, h) * 0.16;
        el = `    <rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${rx.toFixed(2)}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${swAttr}" />`;
      } else if (item.shape === 'circle') {
        el = `    <ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${(w / 2).toFixed(2)}" ry="${(h / 2).toFixed(2)}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${swAttr}" />`;
      } else if (item.shape === 'star') {
        el = `    <path d="${buildStarPath(cx, cy, w / 2, h / 2)}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${swAttr}" stroke-linejoin="round" />`;
      } else if (item.shape === 'heart') {
        el = `    <path d="${buildHeartPath(cx, cy, w, h)}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${swAttr}" stroke-linejoin="round" />`;
      } else if (item.shape === 'divider') {
        const lineStroke = isCut ? '#FF0000' : '#000000';
        const lineW = isCut ? cutStrokeWidth.toFixed(3) : Math.max(2, item.strokeWidthPt).toFixed(2);
        el = `    <line x1="${x.toFixed(2)}" y1="${cy.toFixed(2)}" x2="${(x + w).toFixed(2)}" y2="${cy.toFixed(2)}" stroke="${lineStroke}" stroke-width="${lineW}" stroke-linecap="round" />`;
      }

      if (el) {
        const wrappedEl = wrapRotate(el, item.rotationDeg, cx, cy);
        if (isCut) cutMarkup.push(wrappedEl);
        else engraveMarkup.push(wrappedEl);
      }
    }
  }

  return { engraveMarkup, cutMarkup };
}
