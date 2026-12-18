import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cat,
  Dog,
  Heart,
  Loader2,
  MapPin,
  Plus,
  Shuffle,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Trees,
  X,
} from 'lucide-react';
import polygonClipping, { type MultiPolygon, type Ring } from 'polygon-clipping';
import {
  PT_PER_INCH,
  PT_PER_MM,
  buildNormalizedTextOutline,
  loadBundledFont,
} from '../lib/generatorEngine';
import {
  catPawCutoutMultiPolygon,
  circleMultiPolygon,
  cowTagMultiPolygon,
  getCowTagHoleCenter,
  getMultiPolygonBounds,
  heartMultiPolygon,
  hollowStarMultiPolygon,
  multiPolygonToSvgPathD,
  pawPrintCutoutMultiPolygon,
  rectMultiPolygon,
  rotateMultiPolygon90CW,
  roundedRectMultiPolygon,
  starMultiPolygon,
  textToMultiPolygonPt,
  unionAllMultiPolygons,
  weldedTextToMultiPolygonPt,
} from '../lib/booleanSvg';
import { solveCrosswordLayout } from '../lib/crosswordSolver';
import type { CustomizerSpec } from '../types/business';

type CustomizerTab =
  | 'christmas-tree'
  | 'crossword-ornament'
  | 'cow-tag'
  | 'map-silhouette'
  | 'custom-sign';

type SignShape = 'rectangle' | 'rounded' | 'notched';
type SignFinish = 'routed-cedar' | '3d-backer';

function notchedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const x2 = x + w;
  const y2 = y + h;
  return [
    `M ${x + r} ${y}`,
    `L ${x2 - r} ${y}`,
    `A ${r} ${r} 0 0 0 ${x2} ${y + r}`,
    `L ${x2} ${y2 - r}`,
    `A ${r} ${r} 0 0 0 ${x2 - r} ${y2}`,
    `L ${x + r} ${y2}`,
    `A ${r} ${r} 0 0 0 ${x} ${y2 - r}`,
    `L ${x} ${y + r}`,
    `A ${r} ${r} 0 0 0 ${x + r} ${y}`,
    'Z',
  ].join(' ');
}

interface StateShapeData {
  code: string;
  name: string;
  width: number;
  height: number;
  topAnchor: { x: number; y: number };
  center: { x: number; y: number };
  rings: [number, number][][];
}

export interface AppliedCustomizerDesign {
  projectType: string;
  dimensions: string;
  details: string;
  photoDataUrl: string;
  customizerSpec: CustomizerSpec;
}

interface PublicCustomizerProps {
  onApplyDesign: (payload: AppliedCustomizerDesign) => void;
  onClose: () => void;
  initialTab?: CustomizerTab;
}

function renderWatermarkedRaster(
  svgMarkup: string,
  addWatermark: boolean
): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const natW = img.naturalWidth || 720;
        const natH = img.naturalHeight || 720;
        const maxDim = 860;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const w = Math.max(120, Math.round(natW * scale));
        const h = Math.max(120, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.fillStyle = '#231812';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        if (addWatermark) {
          ctx.save();
          ctx.fillStyle = 'rgba(255, 253, 248, 0.24)';
          ctx.font = `600 ${Math.max(12, Math.round(w * 0.026))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.translate(w * 0.5, h * 0.5);
          ctx.rotate(-0.28);
          ctx.fillText("Shep's Custom Woodworks Preview", 0, 0);
          ctx.restore();

          ctx.fillStyle = 'rgba(255, 253, 248, 0.55)';
          ctx.font = `600 ${Math.max(11, Math.round(w * 0.02))}px sans-serif`;
          ctx.textAlign = 'right';
          ctx.fillText('shepscw.web.app', w - 14, h - 12);
        }

        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to render preview'));
    };
    img.src = url;
  });
}

export default function PublicCustomizer({
  onApplyDesign,
  onClose,
  initialTab = 'christmas-tree',
}: PublicCustomizerProps) {
  const [tab, setTab] = useState<CustomizerTab>(initialTab);
  const [rendering, setRendering] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [cleanAttachmentUrl, setCleanAttachmentUrl] = useState<string>('');

  // 1. Name Tree state
  const [treeRows, setTreeRows] = useState<
    { id: string; name: string; petType: 'none' | 'dog' | 'cat' }[]
  >([
    { id: 't1', name: 'AVA', petType: 'none' },
    { id: 't2', name: 'MIKE', petType: 'none' },
    { id: 't3', name: 'SHARKY', petType: 'dog' },
    { id: 't4', name: 'FRANKIE', petType: 'cat' },
  ]);
  const [treeNewName, setTreeNewName] = useState('');
  const [treeStarStyle, setTreeStarStyle] = useState<'hollow' | 'solid' | 'none'>('hollow');
  const [treeYear, setTreeYear] = useState(String(new Date().getFullYear()));
  const [treeFontId, setTreeFontId] = useState('bundled:anton');
  const [treeHeightIn, setTreeHeightIn] = useState(4.25);

  // 2. Crossword Ornament state
  const [cwNames, setCwNames] = useState('BRITNEY\nAMBER\nTIFFANY\nLEXI\nANNA');
  const [cwSeed, setCwSeed] = useState(1);
  const [cwCaption, setCwCaption] = useState('Besties');
  const [cwYear, setCwYear] = useState(String(new Date().getFullYear()));
  const [cwFontId, setCwFontId] = useState('bundled:lobster');
  const [cwShape, setCwShape] = useState<'circle' | 'square'>('circle');
  const [cwLayer, setCwLayer] = useState<'2-layer' | '1-layer'>('2-layer');
  const [cwSizeIn, setCwSizeIn] = useState(4.0);

  // 3. Cow Tag state
  const [cowNames, setCowNames] = useState('Adrienne\nJedwin\nWyatt\nBrady');
  const [cowFontId, setCowFontId] = useState('bundled:pacifico');
  const [cowOrient, setCowOrient] = useState<'vertical' | 'horizontal'>('vertical');
  const [cowLayer, setCowLayer] = useState<'2-layer' | '1-layer'>('2-layer');
  const [cowHeightIn, setCowHeightIn] = useState(3.8);

  // 4. State Map state
  const [states, setStates] = useState<StateShapeData[]>([]);
  const [mapCode, setMapCode] = useState('ME');
  const [mapCaption, setMapCaption] = useState('Brownfield, ME');
  const [mapFontId, setMapFontId] = useState('bundled:pacifico');
  const [mapPinType, setMapPinType] = useState<'heart' | 'star' | 'circle' | 'none'>('heart');
  const [mapPinX, setMapPinX] = useState(38);
  const [mapPinY, setMapPinY] = useState(72);
  const [mapSizeIn, setMapSizeIn] = useState(4.0);
  const mapBoxMetaRef = useRef<{
    vbMinX: number;
    vbMinY: number;
    vbW: number;
    vbH: number;
    offX: number;
    offY: number;
    stW: number;
    stH: number;
  } | null>(null);

  // 5. Custom Sign state
  const [signShape, setSignShape] = useState<SignShape>('rectangle');
  const [signFinish, setSignFinish] = useState<SignFinish>('routed-cedar');
  const [signMain, setSignMain] = useState('THE SHEPARD CAMP');
  const [signSub, setSignSub] = useState('BROWNFIELD, MAINE • EST. 2020');
  const [signFontId, setSignFontId] = useState('bundled:national-park');
  const [signSizeLabel, setSignSizeLabel] = useState('18" × 8"');
  const [signGraphicNote, setSignGraphicNote] = useState('');

  const runRef = useRef(0);

  useEffect(() => {
    if (tab !== 'map-silhouette' || states.length > 0) return;
    fetch('/data/us-states.json')
      .then((r) => r.json())
      .then((data: StateShapeData[]) => {
        if (Array.isArray(data)) setStates(data);
      })
      .catch(() => {
        // ignore
      });
  }, [tab, states.length]);

  const cwSolution = useMemo(() => {
    const words = cwNames
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    return solveCrosswordLayout(words, cwSeed);
  }, [cwNames, cwSeed]);

  const currentMapState = useMemo(
    () => states.find((s) => s.code === mapCode) || states[0] || null,
    [states, mapCode]
  );

  // Render active customizer preview to watermarked raster image
  useEffect(() => {
    const runId = ++runRef.current;
    const timer = window.setTimeout(async () => {
      setRendering(true);
      try {
        let rawSvg = '';

        if (tab === 'christmas-tree') {
          const validRows = treeRows.filter((r) => r.name.trim().length > 0);
          if (validRows.length === 0) {
            setPreviewUrl('');
            setCleanAttachmentUrl('');
            return;
          }
          const sorted = [...validRows].sort((a, b) => {
            const al = a.name.trim().length + (a.petType !== 'none' ? 1.5 : 0);
            const bl = b.name.trim().length + (b.petType !== 'none' ? 1.5 : 0);
            return al - bl;
          });
          const otFont = await loadBundledFont(treeFontId);
          if (runId !== runRef.current) return;

          const rowH = 36;
          const barH = 5.2;
          const overlap = 2.8;
          const allParts: MultiPolygon[] = [];
          const refM = textToMultiPolygonPt(otFont, 'M', 0, 0, 100, 0);
          const fontSizePt = (rowH / Math.max(10, refM.heightPt)) * 100;
          const yearFs = fontSizePt * 0.85;
          let cursorY = 0;

          if (treeStarStyle !== 'none') {
            const sr = rowH * 0.72;
            const scy = sr * 0.9;
            allParts.push(
              treeStarStyle === 'solid'
                ? starMultiPolygon(0, scy, sr, sr * 0.46)
                : hollowStarMultiPolygon(0, scy, sr, 4.8)
            );
            cursorY = scy + sr * 0.62;
          }

          const widths: number[] = [];
          for (let i = 0; i < sorted.length; i++) {
            const r = sorted[i];
            const txt = r.name.trim().toUpperCase();
            const rowCy = cursorY + rowH * 0.5;
            const nextY = cursorY + rowH + barH * 0.35 - overlap;
            const hasPaw = r.petType !== 'none';
            const tmp = textToMultiPolygonPt(otFont, txt, 0, rowCy, fontSizePt, 1.2);
            let rawPaw: MultiPolygon | null = null;
            let pb: { minX: number; minY: number; width: number; height: number } | null = null;
            let pawScale = 1;
            let pawW = 0;
            const pawGap = hasPaw ? rowH * 0.14 : 0;

            if (hasPaw) {
              rawPaw =
                r.petType === 'cat'
                  ? catPawCutoutMultiPolygon(0, 0, 100)
                  : pawPrintCutoutMultiPolygon(0, 0, 100);
              pb = getMultiPolygonBounds(rawPaw);
              pawScale = (nextY + barH * 0.15 - cursorY) / Math.max(1, pb.height);
              pawW = pb.width * pawScale;
            }

            const totalW = tmp.widthPt + (hasPaw ? pawGap + pawW : 0);
            widths.push(totalW);
            const textCx = hasPaw ? -(pawGap + pawW) * 0.5 : 0;
            const placed = textToMultiPolygonPt(otFont, txt, textCx, rowCy, fontSizePt, 1.2);
            allParts.push(placed.mp);

            if (rawPaw && pb) {
              const lx = placed.maxX + pawGap;
              const b = pb;
              allParts.push(
                rawPaw.map((poly) =>
                  poly.map((ring) =>
                    ring.map(([x, y]): [number, number] => [
                      lx + (x - b.minX) * pawScale,
                      cursorY + (y - b.minY) * pawScale,
                    ])
                  )
                )
              );
            }

            if (i > 0) {
              const bw = Math.max(widths[i - 1], totalW) + 4;
              allParts.push(rectMultiPolygon(-bw * 0.5, cursorY - barH * 0.5, bw, barH));
            } else if (treeStarStyle !== 'none') {
              const sbw = Math.min(totalW + 2, rowH * 1.25);
              allParts.push(rectMultiPolygon(-sbw * 0.5, cursorY - barH * 0.4, sbw, barH));
            }
            cursorY = nextY;
          }

          const lastW = widths[widths.length - 1] || rowH * 2;
          allParts.push(rectMultiPolygon(-lastW * 0.5 - 2, cursorY - barH * 0.35, lastW + 4, barH));

          if (treeYear.trim()) {
            const yCy = cursorY + barH * 0.5 + rowH * 0.42;
            const yp = textToMultiPolygonPt(otFont, treeYear.trim(), 0, yCy, yearFs, 1.0);
            allParts.push(yp.mp);
            allParts.push(rectMultiPolygon(yp.minX, cursorY - barH * 0.35, yp.widthPt, barH * 1.35));
          }

          const welded = unionAllMultiPolygons(allParts);
          const b = getMultiPolygonBounds(welded);
          const targetH = treeHeightIn * PT_PER_INCH;
          const sc = targetH / Math.max(1, b.height);
          const scaled: MultiPolygon = welded.map((p) =>
            p.map((ring) => ring.map(([x, y]): [number, number] => [(x - b.minX) * sc, (y - b.minY) * sc]))
          );
          const finalW = b.width * sc;
          const finalH = b.height * sc;
          const d = multiPolygonToSvgPathD(scaled, 0, 0);
          const pad = 26;
          rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="${-pad} ${-pad} ${(
            finalW +
            pad * 2
          ).toFixed(2)} ${(finalH + pad * 2).toFixed(2)}">
            <rect x="${-pad}" y="${-pad}" width="${(finalW + pad * 2).toFixed(2)}" height="${(
              finalH +
              pad * 2
            ).toFixed(2)}" fill="#1f150f"/>
            <defs><linearGradient id="bw" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f3dfc1"/><stop offset="100%" stop-color="#d7b07c"/></linearGradient></defs>
            <path d="${d}" fill="url(#bw)" fill-rule="evenodd" stroke="#854d0e" stroke-width="1.2"/>
          </svg>`;
        } else if (tab === 'crossword-ornament') {
          const [tileFont, scriptFont] = await Promise.all([
            loadBundledFont('bundled:anton'),
            loadBundledFont(cwFontId),
          ]);
          if (runId !== runRef.current) return;

          const D = cwSizeIn * PT_PER_INCH;
          const rimW = D * 0.055;
          const roundPct = cwShape === 'circle' ? 100 : 18;
          const cornerR = D * 0.5 * (roundPct / 100);
          const innerCornerR = Math.max(0, cornerR - rimW);
          const holeR = 1.5 * PT_PER_MM;
          const wallPt = 2.75 * PT_PER_MM;
          const outerR = holeR + wallPt;
          const embed = Math.min(rimW * 0.35, wallPt * 0.5);
          const topExtra = Math.max(0, outerR + holeR - embed);
          const cx = D * 0.5;
          const loopCy = outerR;

          const baseOuter = roundedRectMultiPolygon(0, topExtra, D, D, cornerR, 20);
          const outerWithLoop = polygonClipping.union(baseOuter, circleMultiPolygon(cx, loopCy, outerR, 36));
          const hasCap = cwCaption.trim().length > 0 || cwYear.trim().length > 0;
          const capBandH = hasCap ? D * 0.19 : 0;
          const innerCav = roundedRectMultiPolygon(rimW, topExtra + rimW, D - rimW * 2, D - rimW * 2, innerCornerR, 20);
          let rimMp = polygonClipping.difference(outerWithLoop, innerCav);
          if (hasCap) {
            const bTop = topExtra + D - rimW - capBandH;
            const bRect = roundedRectMultiPolygon(rimW * 0.4, bTop, D - rimW * 0.8, capBandH + rimW, rimW * 0.8, 10);
            rimMp = polygonClipping.union(rimMp, polygonClipping.intersection(bRect, baseOuter));
          }

          const rf = roundPct / 100;
          const safeW = D * (0.8 - 0.13 * rf);
          const availTop = topExtra + rimW + D * (0.05 + 0.04 * rf);
          const availBot = topExtra + D - rimW - (hasCap ? capBandH + 2 : D * (0.05 + 0.04 * rf));
          const availH = Math.max(20, availBot - availTop);
          const cellSize = Math.min(safeW / Math.max(1, cwSolution.cols), availH / Math.max(1, cwSolution.rows), D * 0.135);
          const gridOx = cx - cwSolution.cols * cellSize * 0.5;
          const gridOy = availTop + (availH - cwSolution.rows * cellSize) * 0.5;

          const tiles: string[] = [];
          for (const cell of cwSolution.cells) {
            const x = gridOx + cell.col * cellSize + 0.7;
            const y = gridOy + cell.row * cellSize + 0.7;
            const s = cellSize - 1.4;
            const out = buildNormalizedTextOutline(tileFont, cell.letter, s * 0.62, 0);
            const lx = x + (s - out.widthPt) * 0.5;
            const ly = y + (s - out.heightPt) * 0.5;
            tiles.push(
              `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${s.toFixed(2)}" height="${s.toFixed(
                2
              )}" rx="${(s * 0.14).toFixed(2)}" fill="#f5e6cf" stroke="#6b3d17" stroke-width="0.9"/>` +
                (out.pathD
                  ? `<g transform="translate(${lx.toFixed(2)}, ${ly.toFixed(2)})"><path d="${out.pathD}" fill="#2b1708"/></g>`
                  : '')
            );
          }

          let capMarkup = '';
          if (hasCap) {
            const bannerTop = topExtra + D - rimW - capBandH;
            const label = [cwCaption.trim(), cwYear.trim()].filter(Boolean).join(' • ');
            if (label) {
              let fs = D * 0.075;
              let out = buildNormalizedTextOutline(scriptFont, label, fs, 0.3);
              if (out.widthPt > D * 0.56) {
                fs *= (D * 0.56) / out.widthPt;
                out = buildNormalizedTextOutline(scriptFont, label, fs, 0.2);
              }
              const lx = cx - out.widthPt * 0.5;
              const ly = bannerTop + (capBandH - out.heightPt) * 0.5;
              capMarkup = `<g transform="translate(${lx.toFixed(2)}, ${ly.toFixed(2)})"><path d="${out.pathD}" fill="#2b1708"/></g>`;
            }
          }

          const pad = 20;
          rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="${-pad} ${-pad} ${(
            D +
            pad * 2
          ).toFixed(2)} ${(D + topExtra + pad * 2).toFixed(2)}">
            <rect x="${-pad}" y="${-pad}" width="${(D + pad * 2).toFixed(2)}" height="${(
              D +
              topExtra +
              pad * 2
            ).toFixed(2)}" fill="#1f150f"/>
            <path d="${multiPolygonToSvgPathD(outerWithLoop)}" fill="${
              cwLayer === '2-layer' ? '#4a2f1d' : '#e7c89a'
            }" stroke="#27170d" stroke-width="1.5"/>
            <path d="${multiPolygonToSvgPathD(rimMp)}" fill="#e7c89a" fill-rule="evenodd" stroke="#6b3d17" stroke-width="1.1"/>
            <circle cx="${cx.toFixed(2)}" cy="${loopCy.toFixed(2)}" r="${holeR.toFixed(2)}" fill="#1f150f"/>
            ${tiles.join('')}
            ${capMarkup}
          </svg>`;
        } else if (tab === 'cow-tag') {
          const names = cowNames
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (names.length === 0) {
            setPreviewUrl('');
            setCleanAttachmentUrl('');
            return;
          }
          const otFont = await loadBundledFont(cowFontId);
          if (runId !== runRef.current) return;

          const H = cowHeightIn * PT_PER_INCH;
          const W = H * 0.68;
          const tagD = multiPolygonToSvgPathD(cowTagMultiPolygon(W, H));
          const holePt = getCowTagHoleCenter(W);
          const holeR = 2 * PT_PER_MM;

          const cols = Math.min(3, names.length);
          const rows = Math.ceil(names.length / cols);
          const gap = 22;
          const pad = 20;
          const totalW = cols * W + (cols - 1) * gap;
          const totalH = rows * H + (rows - 1) * gap;

          const cards = names
            .map((n, idx) => {
              const cx = W * 0.5;
              const cy = cowOrient === 'vertical' ? H * 0.61 : H * 0.68;
              const maxSpan = cowOrient === 'vertical' ? H * 0.64 : W * 0.8;
              const maxCross = cowOrient === 'vertical' ? W * 0.42 : H * 0.3;
              const cowOpts = { autoConnectLetters: true, dropFloatingDots: true };
              let fs = cowOrient === 'vertical' ? W * 0.42 : H * 0.25;
              let welded = weldedTextToMultiPolygonPt(otFont, n, cx, cy, fs, 0, cowOpts);
              if (welded.widthPt > maxSpan) {
                fs *= maxSpan / Math.max(1, welded.widthPt);
                welded = weldedTextToMultiPolygonPt(otFont, n, cx, cy, fs, 0, cowOpts);
              }
              if (welded.heightPt > maxCross) {
                fs *= maxCross / Math.max(1, welded.heightPt);
                welded = weldedTextToMultiPolygonPt(otFont, n, cx, cy, fs, 0, cowOpts);
              }
              const mp = cowOrient === 'vertical' ? rotateMultiPolygon90CW(welded.mp, cx, cy) : welded.mp;
              const nd = multiPolygonToSvgPathD(mp);
              const col = idx % cols;
              const row = Math.floor(idx / cols);
              return `<g transform="translate(${(col * (W + gap)).toFixed(2)}, ${(row * (H + gap)).toFixed(2)})">
                <path d="${tagD}" fill="#6b462b" stroke="#241308" stroke-width="1.5"/>
                <circle cx="${holePt.cx.toFixed(2)}" cy="${holePt.cy.toFixed(2)}" r="${holeR.toFixed(2)}" fill="#1f150f"/>
                <path d="${nd}" fill="${cowLayer === '2-layer' ? '#f5e6cf' : '#e6c596'}" fill-rule="evenodd" stroke="${
                cowLayer === '2-layer' ? '#6b3d17' : 'none'
              }" stroke-width="0.9"/>
              </g>`;
            })
            .join('');

          rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="${-pad} ${-pad} ${(
            totalW +
            pad * 2
          ).toFixed(2)} ${(totalH + pad * 2).toFixed(2)}">
            <rect x="${-pad}" y="${-pad}" width="${(totalW + pad * 2).toFixed(2)}" height="${(
              totalH +
              pad * 2
            ).toFixed(2)}" fill="#1f150f"/>
            ${cards}
          </svg>`;
        } else if (tab === 'map-silhouette') {
          if (!currentMapState) {
            setPreviewUrl('');
            setCleanAttachmentUrl('');
            return;
          }
          const capFont = await loadBundledFont(mapFontId);
          if (runId !== runRef.current) return;

          const targetMaxPt = mapSizeIn * PT_PER_INCH;
          const sc = targetMaxPt / Math.max(currentMapState.width, currentMapState.height);
          const stW = currentMapState.width * sc;
          const stH = currentMapState.height * sc;
          let stateMp: MultiPolygon = currentMapState.rings.map((ring) => {
            const sr: Ring = ring.map(([x, y]) => [x * sc, y * sc]);
            if (sr.length > 0 && (sr[0][0] !== sr[sr.length - 1][0] || sr[0][1] !== sr[sr.length - 1][1])) {
              sr.push(sr[0]);
            }
            return [sr];
          });

          const holeR = 1.5 * PT_PER_MM;
          const outerR = holeR + 2.75 * PT_PER_MM;
          const hx = currentMapState.topAnchor.x * sc;
          const hy = currentMapState.topAnchor.y * sc - outerR * 0.42;
          stateMp = polygonClipping.union(stateMp, circleMultiPolygon(hx, hy, outerR, 36));
          const b = getMultiPolygonBounds(stateMp);
          const tx = -b.minX;
          const ty = -b.minY;

          let pinSvg = '';
          if (mapPinType !== 'none') {
            const px = (mapPinX / 100) * stW + tx;
            const py = (mapPinY / 100) * stH + ty;
            const pSize = 0.1 * Math.min(stW, stH);
            const pMp =
              mapPinType === 'heart'
                ? heartMultiPolygon(px, py, pSize, pSize * 0.92, 48)
                : mapPinType === 'star'
                ? starMultiPolygon(px, py, pSize * 0.55, pSize * 0.24)
                : circleMultiPolygon(px, py, pSize * 0.42, 36);
            pinSvg = `<path d="${multiPolygonToSvgPathD(pMp)}" fill="#1f150f"/>`;
          }

          let capSvg = '';
          const capLines = mapCaption.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          if (capLines.length > 0) {
            const fs = Math.max(8, 0.11 * Math.min(stW, stH));
            const step = fs * 1.18;
            const outs = capLines.map((l) => buildNormalizedTextOutline(capFont, l, fs, 0.3));
            const totalBH =
              outs.length === 1 ? outs[0].heightPt : (outs.length - 1) * step + outs[outs.length - 1].heightPt;
            const cx = 0.5 * stW + tx;
            const sy = 0.46 * stH + ty - totalBH * 0.5;
            capSvg = outs
              .map((o, i) =>
                o.pathD
                  ? `<g transform="translate(${(cx - o.widthPt * 0.5).toFixed(2)}, ${(sy + i * step).toFixed(
                      2
                    )})"><path d="${o.pathD}" fill="#2b1708"/></g>`
                  : ''
              )
              .join('');
          }

          const pad = 20;
          const vbW = b.width + pad * 2;
          const vbH = b.height + pad * 2;
          mapBoxMetaRef.current = {
            vbMinX: -pad,
            vbMinY: -pad,
            vbW,
            vbH,
            offX: tx,
            offY: ty,
            stW,
            stH,
          };

          rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="${-pad} ${-pad} ${vbW.toFixed(
            2
          )} ${vbH.toFixed(2)}">
            <rect x="${-pad}" y="${-pad}" width="${vbW.toFixed(2)}" height="${vbH.toFixed(2)}" fill="#1f150f"/>
            <path d="${multiPolygonToSvgPathD(stateMp, tx, ty)}" fill="#e7c89a" stroke="#6b3d17" stroke-width="1.4"/>
            <circle cx="${(hx + tx).toFixed(2)}" cy="${(hy + ty).toFixed(2)}" r="${holeR.toFixed(2)}" fill="#1f150f"/>
            ${pinSvg}
            ${capSvg}
          </svg>`;
        } else {
          // 5. Custom Cabin / Router Sign
          const [mainFont, subFont] = await Promise.all([
            loadBundledFont(signFontId),
            loadBundledFont('bundled:national-park'),
          ]);
          if (runId !== runRef.current) return;

          const W = 560;
          const H = 260;
          const cx = W * 0.5;
          const is3D = signFinish === '3d-backer';

          const palette = is3D
            ? { bgStart: '#5a3822', bgEnd: '#3b2213', ink: '#f5e8d3' }
            : { bgStart: '#d7a269', bgEnd: '#bc8146', ink: '#241307' };

          let boardSvg = '';
          if (signShape === 'rectangle') {
            boardSvg = `<rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="6" fill="url(#signWood)" stroke="#241308" stroke-width="3"/>`;
          } else if (signShape === 'rounded') {
            boardSvg = `<rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="30" fill="url(#signWood)" stroke="#241308" stroke-width="3"/>`;
          } else {
            boardSvg = `<path d="${notchedRectPath(18, 18, W - 36, H - 36, 22)}" fill="url(#signWood)" stroke="#241308" stroke-width="3"/>`;
          }

          const textMaxW = W * 0.84;
          const mainBaseY = signSub.trim() ? 108 : H * 0.5;
          const subBaseY = 172;

          let mainSvg = '';
          if (signMain.trim()) {
            let fs = W * 0.13;
            let out = buildNormalizedTextOutline(mainFont, signMain.trim(), fs, 0.8);
            if (out.widthPt > textMaxW) {
              fs *= textMaxW / Math.max(1, out.widthPt);
              out = buildNormalizedTextOutline(mainFont, signMain.trim(), fs, 0.6);
            }
            const sx = cx - out.widthPt * 0.5;
            const sy = mainBaseY - out.heightPt * 0.5;
            mainSvg = `<g transform="translate(${sx.toFixed(2)}, ${sy.toFixed(2)})"><path d="${out.pathD}" fill="${palette.ink}"/></g>`;
          }

          let subSvg = '';
          if (signSub.trim()) {
            let fs = W * 0.044;
            let out = buildNormalizedTextOutline(subFont, signSub.trim().toUpperCase(), fs, 1.4);
            if (out.widthPt > textMaxW) {
              fs *= textMaxW / Math.max(1, out.widthPt);
              out = buildNormalizedTextOutline(subFont, signSub.trim().toUpperCase(), fs, 1.0);
            }
            const bx = cx - out.widthPt * 0.5;
            const by = subBaseY - out.heightPt * 0.5;
            subSvg = `<g transform="translate(${bx.toFixed(2)}, ${by.toFixed(2)})"><path d="${out.pathD}" fill="${palette.ink}" opacity="0.92"/></g>`;
          }

          const grainLines = Array.from({ length: 6 })
            .map((_, idx) => {
              const gy = 40 + idx * 36;
              return `<path d="M 24 ${gy} Q ${W * 0.5} ${gy + (idx % 2 === 0 ? 4 : -4)} ${W - 24} ${gy}" fill="none" stroke="#000000" stroke-width="1" opacity="0.06"/>`;
            })
            .join('');

          rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${Math.round(
            (H / W) * 760
          )}" viewBox="0 0 ${W} ${H}">
            <defs>
              <linearGradient id="signWood" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="${palette.bgStart}"/>
                <stop offset="100%" stop-color="${palette.bgEnd}"/>
              </linearGradient>
              <filter id="signShadow" x="-10%" y="-10%" width="120%" height="120%">
                <feDropShadow dx="1.5" dy="2" stdDeviation="1.4" flood-color="#000000" flood-opacity="0.5"/>
              </filter>
            </defs>
            <rect x="0" y="0" width="${W}" height="${H}" fill="#1f150f"/>
            ${boardSvg}
            ${grainLines}
            <g ${is3D ? 'filter="url(#signShadow)"' : ''}>
              ${mainSvg}
              ${subSvg}
            </g>
          </svg>`;
        }

        if (!rawSvg || runId !== runRef.current) return;
        const [watermarked, clean] = await Promise.all([
          renderWatermarkedRaster(rawSvg, true),
          renderWatermarkedRaster(rawSvg, false),
        ]);
        if (runId !== runRef.current) return;
        setPreviewUrl(watermarked);
        setCleanAttachmentUrl(clean);
      } catch {
        // ignore transient render error
      } finally {
        if (runId === runRef.current) setRendering(false);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [
    tab,
    treeRows,
    treeStarStyle,
    treeYear,
    treeFontId,
    treeHeightIn,
    cwNames,
    cwSeed,
    cwCaption,
    cwYear,
    cwFontId,
    cwShape,
    cwLayer,
    cwSizeIn,
    cwSolution,
    cowNames,
    cowFontId,
    cowOrient,
    cowLayer,
    cowHeightIn,
    currentMapState,
    mapCaption,
    mapFontId,
    mapPinType,
    mapPinX,
    mapPinY,
    mapSizeIn,
    signShape,
    signFinish,
    signMain,
    signSub,
    signFontId,
  ]);

  const handleMapClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (tab !== 'map-silhouette' || !mapBoxMetaRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const m = mapBoxMetaRef.current;
    const rx = ((e.clientX - rect.left) / rect.width) * m.vbW + m.vbMinX;
    const ry = ((e.clientY - rect.top) / rect.height) * m.vbH + m.vbMinY;
    setMapPinX(Math.max(5, Math.min(95, Math.round(((rx - m.offX) / m.stW) * 100))));
    setMapPinY(Math.max(5, Math.min(95, Math.round(((ry - m.offY) / m.stH) * 100))));
  };

  const handleSubmitDesign = () => {
    if (tab === 'christmas-tree') {
      const valid = treeRows.filter((r) => r.name.trim());
      if (valid.length === 0) return;
      onApplyDesign({
        projectType: 'Laser-Engraved Ornament / Keepsake',
        dimensions: `${treeHeightIn}" tall Family Name Tree`,
        details: `Custom Family Name Tree Ornament (${treeStarStyle} star, Year: ${treeYear || 'None'}):\nNames: ${valid
          .map((r) => `${r.name.trim().toUpperCase()}${r.petType !== 'none' ? ` (${r.petType} paw)` : ''}`)
          .join(', ')}`,
        photoDataUrl: cleanAttachmentUrl || previewUrl,
        customizerSpec: {
          generator: 'christmas-tree',
          params: {
            rows: valid.map((r) => ({ name: r.name.trim().toUpperCase(), petType: r.petType })),
            starStyle: treeStarStyle,
            yearText: treeYear,
            fontId: treeFontId,
            heightIn: treeHeightIn,
          },
        },
      });
    } else if (tab === 'crossword-ornament') {
      const names = cwNames.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      onApplyDesign({
        projectType: 'Laser-Engraved Ornament / Keepsake',
        dimensions: `${cwSizeIn}" ${cwShape === 'circle' ? 'Round' : 'Rounded Square'} Crossword`,
        details: `Crossword Ornament (${cwLayer}):\nNames: ${names.join(', ')}\nCaption: ${cwCaption || '—'} • Year: ${
          cwYear || '—'
        }`,
        photoDataUrl: cleanAttachmentUrl || previewUrl,
        customizerSpec: {
          generator: 'crossword-ornament',
          params: {
            namesText: cwNames,
            layoutSeed: cwSeed,
            caption: cwCaption,
            yearText: cwYear,
            captionFontId: cwFontId,
            sizeIn: cwSizeIn,
            cornerRoundnessPct: cwShape === 'circle' ? 100 : 18,
            showPoints: true,
            layerMode: cwLayer,
          },
        },
      });
    } else if (tab === 'cow-tag') {
      const names = cowNames.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      onApplyDesign({
        projectType: 'Laser-Engraved Ornament / Keepsake',
        dimensions: `${cowHeightIn}" tall Cow Tag (${names.length} tag${names.length === 1 ? '' : 's'})`,
        details: `Cow Tag Stocking/Tree Ornaments (${cowLayer}, ${cowOrient} script):\nNames: ${names.join(', ')}`,
        photoDataUrl: cleanAttachmentUrl || previewUrl,
        customizerSpec: {
          generator: 'cow-tag',
          params: {
            namesText: cowNames,
            fontId: cowFontId,
            orientation: cowOrient,
            layerMode: cowLayer,
            heightIn: cowHeightIn,
          },
        },
      });
    } else if (tab === 'map-silhouette') {
      onApplyDesign({
        projectType: 'Laser-Engraved Ornament / Keepsake',
        dimensions: `${mapSizeIn}" State Map (${mapCode})`,
        details: `State Map Ornament (${currentMapState?.name || mapCode}):\nCaption: ${mapCaption.replace(
          /\n/g,
          ' / '
        )}\nPin: ${mapPinType} at (${mapPinX}%, ${mapPinY}%)`,
        photoDataUrl: cleanAttachmentUrl || previewUrl,
        customizerSpec: {
          generator: 'map-silhouette',
          params: {
            selectedCode: mapCode,
            caption: mapCaption,
            captionFontId: mapFontId,
            captionXPct: 50,
            captionYPct: 46,
            pinType: mapPinType,
            pinXPct: mapPinX,
            pinYPct: mapPinY,
            maxDimIn: mapSizeIn,
          },
        },
      });
    } else {
      const trimmedGraphic = signGraphicNote.trim();
      onApplyDesign({
        projectType: 'Carved / Routed Sign',
        dimensions: signSizeLabel,
        details: `Custom Sign (${signShape}, ${
          signFinish === 'routed-cedar' ? 'Routed Cedar / Pine' : '3D on Backer'
        }):\nMain text: ${signMain}\nSub line: ${signSub || '—'}${
          trimmedGraphic ? `\nGraphic / Artwork idea: ${trimmedGraphic}` : ''
        }`,
        photoDataUrl: cleanAttachmentUrl || previewUrl,
        customizerSpec: {
          generator: 'custom-sign',
          params: {
            mainText: signMain,
            subLine: signSub,
            fontId: signFontId,
            sizeLabel: signSizeLabel,
            signShape,
            finishTheme: signFinish,
            ...(trimmedGraphic ? { graphicNote: trimmedGraphic } : {}),
          },
        },
      });
    }
  };

  const TABS: { id: CustomizerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'christmas-tree', label: 'Name Tree', icon: Trees },
    { id: 'crossword-ornament', label: 'Crossword', icon: Sparkles },
    { id: 'cow-tag', label: 'Cow Tags', icon: Tag },
    { id: 'map-silhouette', label: 'State Map', icon: MapPin },
    { id: 'custom-sign', label: 'Custom Sign', icon: Heart },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div
        className="w-full max-w-5xl rounded-2xl bg-[#FFFDF8] border border-[#DFCEB8] text-[#2B1E16] shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col"
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#2B1D14] text-[#FAF5EC] flex items-center justify-between gap-3">
          <div>
            <div className="text-sm sm:text-base font-extrabold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Design &amp; Preview Your Custom Piece
            </div>
            <p className="text-[11px] text-[#D8C7B4]">
              Personalize your names and layout live, then attach it directly to a free quote request.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customizer"
            title="Close"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Item Type Tabs */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#F5EBDC] border-b border-[#DFCEB8] flex flex-wrap gap-1.5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#9A4A12] text-white border-[#9A4A12]'
                  : 'bg-[#FFFDF8] text-[#5B4333] border-[#DFCEB8] hover:border-[#9A4A12]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5">
          {/* Controls Column */}
          <div className="space-y-4 text-xs">
            {tab === 'christmas-tree' && (
              <>
                <div className="space-y-1.5">
                  <div className="font-bold text-[#4A3628] uppercase tracking-wider text-[11px]">
                    Family &amp; Pet Names
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {treeRows.map((r) => (
                      <div key={r.id} className="flex items-center gap-1">
                        <input
                          type="text"
                          value={r.name}
                          onChange={(e) =>
                            setTreeRows((prev) =>
                              prev.map((x) => (x.id === r.id ? { ...x, name: e.target.value.toUpperCase() } : x))
                            )
                          }
                          className="flex-1 rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5 font-bold"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setTreeRows((prev) =>
                              prev.map((x) =>
                                x.id === r.id ? { ...x, petType: x.petType === 'dog' ? 'none' : 'dog' } : x
                              )
                            )
                          }
                          title="Dog paw"
                          className={`p-1.5 rounded-lg border cursor-pointer ${
                            r.petType === 'dog'
                              ? 'bg-[#9A4A12] text-white border-[#9A4A12]'
                              : 'bg-[#FAF6EE] text-[#7A5E4B] border-[#DFCEB8]'
                          }`}
                        >
                          <Dog className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setTreeRows((prev) =>
                              prev.map((x) =>
                                x.id === r.id ? { ...x, petType: x.petType === 'cat' ? 'none' : 'cat' } : x
                              )
                            )
                          }
                          title="Cat paw"
                          className={`p-1.5 rounded-lg border cursor-pointer ${
                            r.petType === 'cat'
                              ? 'bg-[#9A4A12] text-white border-[#9A4A12]'
                              : 'bg-[#FAF6EE] text-[#7A5E4B] border-[#DFCEB8]'
                          }`}
                        >
                          <Cat className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setTreeRows((prev) => prev.filter((x) => x.id !== r.id))}
                          className="p-1.5 rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5 pt-1">
                    <input
                      type="text"
                      value={treeNewName}
                      onChange={(e) => setTreeNewName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (!treeNewName.trim()) return;
                          setTreeRows((p) => [
                            ...p,
                            { id: `t-${Date.now()}`, name: treeNewName.trim().toUpperCase(), petType: 'none' },
                          ]);
                          setTreeNewName('');
                        }
                      }}
                      placeholder="Add name..."
                      className="flex-1 rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!treeNewName.trim()) return;
                        setTreeRows((p) => [
                          ...p,
                          { id: `t-${Date.now()}`, name: treeNewName.trim().toUpperCase(), petType: 'none' },
                        ]);
                        setTreeNewName('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#2B1E16] text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Year</label>
                    <input
                      type="text"
                      value={treeYear}
                      onChange={(e) => setTreeYear(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Top Star</label>
                    <div className="grid grid-cols-3 gap-1">
                      {(['hollow', 'solid', 'none'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setTreeStarStyle(s)}
                          className={`py-1.5 rounded-lg font-semibold capitalize border cursor-pointer ${
                            treeStarStyle === s
                              ? 'bg-[#9A4A12] text-white border-[#9A4A12]'
                              : 'bg-[#FAF6EE] border-[#DFCEB8]'
                          }`}
                        >
                          {s === 'none' ? 'Off' : s}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Letter Style</label>
                    <select
                      value={treeFontId}
                      onChange={(e) => setTreeFontId(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="bundled:anton">Block Bold</option>
                      <option value="bundled:graduate">Varsity</option>
                      <option value="bundled:luckiest-guy">Playful Bold</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Height</label>
                    <select
                      value={treeHeightIn}
                      onChange={(e) => setTreeHeightIn(Number(e.target.value))}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value={3.5}>3.5&quot; Ornament</option>
                      <option value={4.25}>4.25&quot; Classic</option>
                      <option value={5.5}>5.5&quot; Large</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {tab === 'crossword-ornament' && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-[#4A3628] uppercase tracking-wider text-[11px]">
                      Names (one per line)
                    </label>
                    <button
                      type="button"
                      onClick={() => setCwSeed((s) => s + 1)}
                      className="px-2 py-1 rounded-lg bg-[#2B1E16] text-amber-300 font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Shuffle className="w-3 h-3" /> Shuffle
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={cwNames}
                    onChange={(e) => setCwNames(e.target.value)}
                    className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5 font-mono uppercase"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Bottom Caption</label>
                    <input
                      type="text"
                      value={cwCaption}
                      onChange={(e) => setCwCaption(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Year</label>
                    <input
                      type="text"
                      value={cwYear}
                      onChange={(e) => setCwYear(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Shape</label>
                    <select
                      value={cwShape}
                      onChange={(e) => setCwShape(e.target.value as 'circle' | 'square')}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="circle">Round</option>
                      <option value="square">Square</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Style</label>
                    <select
                      value={cwLayer}
                      onChange={(e) => setCwLayer(e.target.value as '2-layer' | '1-layer')}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="2-layer">2-Layer 3D</option>
                      <option value="1-layer">1-Layer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Size</label>
                    <select
                      value={cwSizeIn}
                      onChange={(e) => setCwSizeIn(Number(e.target.value))}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value={3.5}>3.5&quot;</option>
                      <option value={4.0}>4.0&quot;</option>
                      <option value={5.0}>5.0&quot;</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-[#4A3628] mb-1">Caption Script</label>
                  <select
                    value={cwFontId}
                    onChange={(e) => setCwFontId(e.target.value)}
                    className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                  >
                    <option value="bundled:lobster">Lobster Script</option>
                    <option value="bundled:pacifico">Pacifico Script</option>
                    <option value="bundled:great-vibes">Great Vibes</option>
                  </select>
                </div>
              </>
            )}

            {tab === 'cow-tag' && (
              <>
                <div>
                  <label className="block font-bold text-[#4A3628] uppercase tracking-wider text-[11px] mb-1">
                    Names (one per tag)
                  </label>
                  <textarea
                    rows={4}
                    value={cowNames}
                    onChange={(e) => setCowNames(e.target.value)}
                    className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Script Font</label>
                    <select
                      value={cowFontId}
                      onChange={(e) => setCowFontId(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="bundled:pacifico">Pacifico</option>
                      <option value="bundled:lobster">Lobster</option>
                      <option value="bundled:great-vibes">Great Vibes</option>
                      <option value="bundled:luckiest-guy">Bold Block</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Direction</label>
                    <select
                      value={cowOrient}
                      onChange={(e) => setCowOrient(e.target.value as 'vertical' | 'horizontal')}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="vertical">Vertical Script</option>
                      <option value="horizontal">Horizontal</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Style</label>
                    <select
                      value={cowLayer}
                      onChange={(e) => setCowLayer(e.target.value as '2-layer' | '1-layer')}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="2-layer">2-Layer 3D Raised</option>
                      <option value="1-layer">1-Layer Engraved</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Tag Height</label>
                    <select
                      value={cowHeightIn}
                      onChange={(e) => setCowHeightIn(Number(e.target.value))}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value={3.25}>3.25&quot; Ornament</option>
                      <option value={3.8}>3.8&quot; Classic</option>
                      <option value={4.5}>4.5&quot; Stocking Tag</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {tab === 'map-silhouette' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">State</label>
                    <select
                      value={mapCode}
                      onChange={(e) => setMapCode(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      {states.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Size</label>
                    <select
                      value={mapSizeIn}
                      onChange={(e) => setMapSizeIn(Number(e.target.value))}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value={3.5}>3.5&quot; Ornament</option>
                      <option value={4.0}>4.0&quot; Ornament</option>
                      <option value={6.0}>6.0&quot; Wall Plaque</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-[#4A3628] mb-1">Engraved Text</label>
                  <textarea
                    rows={2}
                    value={mapCaption}
                    onChange={(e) => setMapCaption(e.target.value)}
                    className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Font</label>
                    <select
                      value={mapFontId}
                      onChange={(e) => setMapFontId(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="bundled:pacifico">Pacifico</option>
                      <option value="bundled:lobster">Lobster</option>
                      <option value="bundled:great-vibes">Great Vibes</option>
                      <option value="bundled:graduate">Varsity</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Location Pin</label>
                    <select
                      value={mapPinType}
                      onChange={(e) => setMapPinType(e.target.value as 'heart' | 'star' | 'circle' | 'none')}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="heart">Heart</option>
                      <option value="star">Star</option>
                      <option value="circle">Circle</option>
                      <option value="none">No Pin</option>
                    </select>
                  </div>
                </div>
                <p className="text-[11px] text-[#7A5E4B]">
                  Tip: Click anywhere on the state preview to move your heart/star pin to your town!
                </p>
              </>
            )}

            {tab === 'custom-sign' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Sign Shape</label>
                    <select
                      value={signShape}
                      onChange={(e) => setSignShape(e.target.value as SignShape)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="rectangle">Classic Rectangle</option>
                      <option value="rounded">Rounded Plaque</option>
                      <option value="notched">Notched Corner</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Wood &amp; Finish</label>
                    <select
                      value={signFinish}
                      onChange={(e) => setSignFinish(e.target.value as SignFinish)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="routed-cedar">Routed Cedar / Pine</option>
                      <option value="3d-backer">3D on Backer</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-[#4A3628] mb-1">Main Wording</label>
                  <input
                    type="text"
                    value={signMain}
                    onChange={(e) => setSignMain(e.target.value)}
                    className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#4A3628] mb-1">Bottom / Est. Line</label>
                  <input
                    type="text"
                    value={signSub}
                    onChange={(e) => setSignSub(e.target.value)}
                    className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Sign Font</label>
                    <select
                      value={signFontId}
                      onChange={(e) => setSignFontId(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value="bundled:national-park">National Park</option>
                      <option value="bundled:arvo-bold">Arvo Slab</option>
                      <option value="bundled:graduate">Varsity / Camp</option>
                      <option value="bundled:anton">Trailhead Bold</option>
                      <option value="bundled:lobster">Lobster Script</option>
                      <option value="bundled:pacifico">Pacifico Script</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#4A3628] mb-1">Approx. Size</label>
                    <select
                      value={signSizeLabel}
                      onChange={(e) => setSignSizeLabel(e.target.value)}
                      className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2 py-1.5"
                    >
                      <option value='12" × 6"'>12&quot; &times; 6&quot;</option>
                      <option value='18" × 8"'>18&quot; &times; 8&quot;</option>
                      <option value='24" × 10"'>24&quot; &times; 10&quot;</option>
                      <option value='30" × 12"'>30&quot; &times; 12&quot;</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-[#4A3628] mb-1">
                    Graphic / Artwork Idea <span className="font-normal text-[#7A5E4B]">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={signGraphicNote}
                    onChange={(e) => setSignGraphicNote(e.target.value)}
                    placeholder="e.g. Pine trees, loon, moose, mountains, paw print..."
                    className="w-full rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] px-2.5 py-1.5"
                  />
                </div>
              </>
            )}

            {/* Free Quote Note + CTA */}
            <div className="p-3 rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] space-y-2">
              <div className="text-[11px] text-[#5B4333] leading-snug">
                <strong className="text-[#2B1E16]">Free Custom Quote:</strong> We&apos;ll reply with exact pricing, wood options, and a design proof before we build.
              </div>
              <button
                type="button"
                disabled={!previewUrl || rendering}
                onClick={handleSubmitDesign}
                className="w-full py-2.5 px-4 rounded-xl bg-[#9A4A12] hover:bg-[#7F3B0D] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Star className="w-3.5 h-3.5" />
                Request Free Quote for This Design
              </button>
            </div>
          </div>

          {/* Copy-Proof Watermarked Raster Preview */}
          <div className="rounded-2xl bg-[#231812] border border-[#3E2C20] p-4 flex flex-col items-center justify-center min-h-[380px] relative select-none">
            {rendering && (
              <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/50 text-amber-200 text-[11px] flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating preview...
              </div>
            )}
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Custom woodwork preview"
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
                onClick={handleMapClick}
                className={`max-h-[430px] w-auto max-w-full rounded-xl shadow-lg ${
                  tab === 'map-silhouette' ? 'cursor-crosshair' : ''
                }`}
              />
            ) : (
              <div className="text-xs text-[#CBB8A2]">Enter your names or wording to see a live preview.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
