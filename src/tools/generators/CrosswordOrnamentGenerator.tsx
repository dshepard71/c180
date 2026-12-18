import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Grid3x3,
  Loader2,
  Shuffle,
} from 'lucide-react';
import polygonClipping from 'polygon-clipping';
import NumericInput from '../../components/NumericInput';
import HangingHoleSlider from '../../components/HangingHoleSlider';
import {
  PT_PER_INCH,
  PT_PER_MM,
  buildC180SheetSvg,
  buildNormalizedTextOutline,
  downloadSvgFile,
  loadBundledFont,
  preloadAllBundledFonts,
  type GeneratedLaserItem,
  type PackedSheetResult,
} from '../../lib/generatorEngine';
import {
  circleMultiPolygon,
  multiPolygonToSvgPathD,
  roundedRectMultiPolygon,
} from '../../lib/booleanSvg';
import { solveCrosswordLayout } from '../../lib/crosswordSolver';
import type { CustomizerSpec } from '../../types/business';

const DEFAULT_NAMES = `BRITNEY
AMBER
TIFFANY
LEXI
MAEVE
CECE
ANNA`;

const CAPTION_FONTS = [
  { id: 'bundled:lobster', label: 'Lobster', family: 'GenLobster' },
  { id: 'bundled:pacifico', label: 'Pacifico', family: 'GenPacifico' },
  { id: 'bundled:great-vibes', label: 'Great Vibes', family: 'GenGreatVibes' },
];

type CrosswordInitialParams = Extract<CustomizerSpec, { generator: 'crossword-ornament' }>['params'];

interface CrosswordOrnamentGeneratorProps {
  initialParams?: CrosswordInitialParams | null;
}

export default function CrosswordOrnamentGenerator({ initialParams }: CrosswordOrnamentGeneratorProps) {
  const [namesText, setNamesText] = useState<string>(DEFAULT_NAMES);
  const [layoutSeed, setLayoutSeed] = useState<number>(1);
  const [caption, setCaption] = useState<string>('Besties');
  const [yearText, setYearText] = useState<string>(String(new Date().getFullYear()));
  const [captionFontId, setCaptionFontId] = useState<string>('bundled:lobster');

  const [sizeIn, setSizeIn] = useState<number>(4.0);
  const [cornerRoundnessPct, setCornerRoundnessPct] = useState<number>(100); // 100 = Circle, 18 = Rounded Square
  const [showPoints, setShowPoints] = useState<boolean>(true);
  const [includeLoop, setIncludeLoop] = useState<boolean>(true);
  const [holeDiameterMm, setHoleDiameterMm] = useState<number>(3);
  const [layerMode, setLayerMode] = useState<'2-layer' | '1-layer'>('2-layer');
  const [previewStyle, setPreviewStyle] = useState<'assembled' | 'sheet'>('assembled');

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);
  const [assembledPreviewSvg, setAssembledPreviewSvg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runCounterRef = useRef(0);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    if (!initialParams) return;
    setNamesText(initialParams.namesText);
    setLayoutSeed(initialParams.layoutSeed);
    setCaption(initialParams.caption);
    setYearText(initialParams.yearText);
    setCaptionFontId(initialParams.captionFontId);
    setSizeIn(initialParams.sizeIn);
    setCornerRoundnessPct(initialParams.cornerRoundnessPct);
    setShowPoints(initialParams.showPoints);
    setLayerMode(initialParams.layerMode);
  }, [initialParams]);

  const namesList = useMemo(
    () =>
      namesText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    [namesText]
  );

  const solution = useMemo(
    () => solveCrosswordLayout(namesList, layoutSeed),
    [namesList, layoutSeed]
  );

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      if (solution.cells.length === 0) {
        setSheet(null);
        setAssembledPreviewSvg('');
        return;
      }

      setGenerating(true);
      setErrorMsg(null);
      try {
        const [tileFont, scriptFont] = await Promise.all([
          loadBundledFont('bundled:anton'),
          loadBundledFont(captionFontId),
        ]);
        if (runId !== runCounterRef.current) return;

        const D = Math.max(2.2, Math.min(10, sizeIn)) * PT_PER_INCH;
        const rimW = D * 0.055; // ~5.5% outer wooden rim thickness
        const cornerR = (D * 0.5) * (cornerRoundnessPct / 100);
        const innerCornerR = Math.max(0, cornerR - rimW);

        // Top hanging loop geometry (welded onto top center of ornament)
        const wallPt = 2.75 * PT_PER_MM;
        const loopHoleR = includeLoop ? holeDiameterMm * 0.5 * PT_PER_MM : 0;
        const loopOuterR = includeLoop ? loopHoleR + wallPt : 0;
        const embedPt = includeLoop ? Math.min(rimW * 0.35, wallPt * 0.5) : 0;
        const topExtra = includeLoop ? Math.max(0, loopOuterR + loopHoleR - embedPt) : 0;

        const cx = D * 0.5;
        const cy = topExtra + D * 0.5;
        const loopCy = includeLoop ? loopOuterR : 0;

        // Outer ornament silhouette (frame + welded top loop)
        const baseOuter = roundedRectMultiPolygon(0, topExtra, D, D, cornerR, 20);
        const outerWithLoop = includeLoop
          ? polygonClipping.union(baseOuter, circleMultiPolygon(cx, loopCy, loopOuterR, 40))
          : baseOuter;

        // Inner cavity of the rim
        const hasCaption = caption.trim().length > 0 || yearText.trim().length > 0;
        const captionBandH = hasCaption ? D * 0.19 : 0;

        const innerCavityBase = roundedRectMultiPolygon(
          rimW,
          topExtra + rimW,
          D - rimW * 2,
          D - rimW * 2,
          innerCornerR,
          20
        );

        // If caption exists, raise the bottom of the rim into a gentle curved/flat banner plaque for the caption!
        let rimMp = polygonClipping.difference(outerWithLoop, innerCavityBase);
        if (hasCaption) {
          const bannerTopY = topExtra + D - rimW - captionBandH;
          const bannerRect = roundedRectMultiPolygon(
            rimW * 0.4,
            bannerTopY,
            D - rimW * 0.8,
            captionBandH + rimW,
            rimW * 0.8,
            10
          );
          const clippedBanner = polygonClipping.intersection(bannerRect, baseOuter);
          rimMp = polygonClipping.union(rimMp, clippedBanner);
        }

        // Subtract hanging hole from both Backer and Rim
        const holeCircleSvg = includeLoop
          ? `<circle cx="${cx.toFixed(2)}" cy="${loopCy.toFixed(2)}" r="${loopHoleR.toFixed(2)}"/>`
          : '';
        const outerSilhouettePathD = multiPolygonToSvgPathD(outerWithLoop);
        const rimPathD = multiPolygonToSvgPathD(rimMp);

        // Compute safe interior rectangle for the crossword grid
        // For circles, inscribed safe square is ~0.68*D; for rounded squares it's larger (~0.80*D)!
        const roundFactor = cornerRoundnessPct / 100;
        const safeW = D * (0.80 - 0.13 * roundFactor);
        const availTop = topExtra + rimW + D * (0.05 + 0.04 * roundFactor);
        const availBottom =
          topExtra + D - rimW - (hasCaption ? captionBandH + D * 0.03 : D * (0.05 + 0.04 * roundFactor));
        const safeH = Math.max(D * 0.25, availBottom - availTop);

        const tileGap = Math.max(1.2, D * 0.006);
        const tileSize = Math.min(
          (safeW - tileGap * (solution.cols - 1)) / Math.max(1, solution.cols),
          (safeH - tileGap * (solution.rows - 1)) / Math.max(1, solution.rows),
          D * 0.14
        );

        const gridW = solution.cols * tileSize + (solution.cols - 1) * tileGap;
        const gridH = solution.rows * tileSize + (solution.rows - 1) * tileGap;
        const gridOriginX = cx - gridW * 0.5;
        const gridOriginY = availTop + (safeH - gridH) * 0.5;
        const tileCornerR = tileSize * 0.14;

        // Build each Scrabble tile's engrave (letter + point value) and cut (rounded square)
        const tileEngraveParts: string[] = [];
        const tileCutParts: string[] = [];
        const tilePreviewParts: string[] = [];

        const letterFontSizePt = tileSize * 0.64;
        const pointFontSizePt = tileSize * 0.23;

        for (const cell of solution.cells) {
          const tx = gridOriginX + cell.col * (tileSize + tileGap);
          const ty = gridOriginY + cell.row * (tileSize + tileGap);

          const letterOut = buildNormalizedTextOutline(tileFont, cell.letter, letterFontSizePt, 0);
          const lx = tx + (tileSize - letterOut.widthPt) * 0.5 - (showPoints ? tileSize * 0.05 : 0);
          const ly = ty + (tileSize - letterOut.heightPt) * 0.5 - (showPoints ? tileSize * 0.03 : 0);

          let cellEngrave = letterOut.pathD
            ? `<g transform="translate(${lx.toFixed(2)}, ${ly.toFixed(2)})"><path d="${letterOut.pathD}" fill="#000000"/></g>`
            : '';

          if (showPoints) {
            const ptOut = buildNormalizedTextOutline(
              tileFont,
              String(cell.points),
              pointFontSizePt,
              0
            );
            if (ptOut.pathD) {
              const px = tx + tileSize - ptOut.widthPt - tileSize * 0.11;
              const py = ty + tileSize - ptOut.heightPt - tileSize * 0.09;
              cellEngrave += `<g transform="translate(${px.toFixed(2)}, ${py.toFixed(2)})"><path d="${ptOut.pathD}" fill="#000000"/></g>`;
            }
          }

          tileEngraveParts.push(cellEngrave);

          const tileRectTag = `<rect x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" width="${tileSize.toFixed(
            2
          )}" height="${tileSize.toFixed(2)}" rx="${tileCornerR.toFixed(2)}" ry="${tileCornerR.toFixed(
            2
          )}"/>`;
          tileCutParts.push(tileRectTag);

          tilePreviewParts.push(`
            <rect x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" width="${tileSize.toFixed(2)}" height="${tileSize.toFixed(
            2
          )}" rx="${tileCornerR.toFixed(2)}" ry="${tileCornerR.toFixed(
            2
          )}" fill="#f3dfc1" stroke="#78350f" stroke-width="${Math.max(0.6, tileSize * 0.035).toFixed(2)}"/>
            ${cellEngrave}
          `);
        }

        // Build bottom caption & year outlines
        let captionEngraveSvg = '';
        if (hasCaption) {
          const bannerTopY = topExtra + D - rimW - captionBandH;
          const capClean = caption.trim();
          const yrClean = yearText.trim();

          if (capClean) {
            const capFontSize = D * (yrClean ? 0.105 : 0.125);
            let capOut = buildNormalizedTextOutline(scriptFont, capClean, capFontSize, 0);
            const maxCapW = D * 0.56;
            if (capOut.widthPt > maxCapW) {
              const shrink = maxCapW / capOut.widthPt;
              capOut = buildNormalizedTextOutline(scriptFont, capClean, capFontSize * shrink, 0);
            }
            const capX = cx - capOut.widthPt * 0.5;
            const capY = yrClean
              ? bannerTopY + captionBandH * 0.14
              : bannerTopY + (captionBandH - capOut.heightPt) * 0.5;
            captionEngraveSvg += `<g transform="translate(${capX.toFixed(2)}, ${capY.toFixed(
              2
            )})"><path d="${capOut.pathD}" fill="#000000"/></g>`;
          }

          if (yrClean) {
            const yrFontSize = D * 0.055;
            const yrOut = buildNormalizedTextOutline(scriptFont, yrClean, yrFontSize, 0.5);
            const yrX = cx - yrOut.widthPt * 0.5;
            const yrY = capClean
              ? bannerTopY + captionBandH * 0.68
              : bannerTopY + (captionBandH - yrOut.heightPt) * 0.5;
            captionEngraveSvg += `<g transform="translate(${yrX.toFixed(2)}, ${yrY.toFixed(
              2
            )})"><path d="${yrOut.pathD}" fill="#000000"/></g>`;
          }
        }

        const totalItemW = D;
        const totalItemH = D + topExtra;

        // Build C180 Export Sheet depending on 2-Layer vs 1-Layer mode
        const items: GeneratedLaserItem[] = [];
        if (layerMode === '2-layer') {
          // Piece 1: Dark Backer Disc
          items.push({
            label: 'Backer',
            widthPt: totalItemW,
            heightPt: totalItemH,
            engraveInnerSvg: '',
            cutInnerSvg: `<path d="${outerSilhouettePathD}"/>${holeCircleSvg}`,
          });
          // Piece 2: Light Top Rim + Caption + Scrabble Tiles (cut out & engraved!)
          items.push({
            label: 'Top Rim & Tiles',
            widthPt: totalItemW,
            heightPt: totalItemH,
            engraveInnerSvg: `${captionEngraveSvg}${tileEngraveParts.join('')}`,
            cutInnerSvg: `<path d="${rimPathD}"/>${holeCircleSvg}${tileCutParts.join('')}`,
          });
        } else {
          // 1-Layer Engraved Ornament (outer silhouette cut + inner rim, tiles & caption engraved)
          const tileOutlineEngrave = tileCutParts
            .map((r) => r.replace('/>', ' fill="none" stroke="#000000" stroke-width="1.1"/>'))
            .join('');
          const innerRimOutline = `<path d="${multiPolygonToSvgPathD(
            innerCavityBase
          )}" fill="none" stroke="#000000" stroke-width="1.4"/>`;
          items.push({
            label: '1-Layer Ornament',
            widthPt: totalItemW,
            heightPt: totalItemH,
            engraveInnerSvg: `${innerRimOutline}${tileOutlineEngrave}${tileEngraveParts.join(
              ''
            )}${captionEngraveSvg}`,
            cutInnerSvg: `<path d="${outerSilhouettePathD}"/>${holeCircleSvg}`,
          });
        }

        const packed = buildC180SheetSvg(items, 0.25, 0.15);

        // Build realistic assembled walnut + birch 2-layer preview SVG
        const pad = 12;
        const assembledSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          totalItemW +
          pad * 2
        ).toFixed(2)} ${(totalItemH + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="walnutBacker" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#5c3d28"/>
              <stop offset="50%" stop-color="#4a2f1d"/>
              <stop offset="100%" stop-color="#3a2315"/>
            </linearGradient>
            <linearGradient id="mapleTop" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f3dfc1"/>
              <stop offset="100%" stop-color="#d9b27c"/>
            </linearGradient>
          </defs>
          <!-- Backer -->
          <path d="${outerSilhouettePathD}" fill="${
            layerMode === '2-layer' ? 'url(#walnutBacker)' : 'url(#mapleTop)'
          }" stroke="#27170d" stroke-width="1.5"/>
          <!-- Top Rim & Caption Banner -->
          <path d="${rimPathD}" fill="url(#mapleTop)" fill-rule="evenodd" stroke="#6b3d17" stroke-width="1.2"/>
          <!-- Hanging Hole -->
          ${
            includeLoop
              ? `<circle cx="${cx.toFixed(2)}" cy="${loopCy.toFixed(2)}" r="${loopHoleR.toFixed(
                  2
                )}" fill="#18181b" stroke="#6b3d17" stroke-width="1"/>`
              : ''
          }
          <!-- Scrabble Tiles -->
          ${tilePreviewParts.join('')}
          <!-- Caption & Year -->
          <g fill="#2b1708">${captionEngraveSvg}</g>
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setAssembledPreviewSvg(assembledSvg);
      } catch (err) {
        if (runId !== runCounterRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to build Crossword Ornament');
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [
    solution,
    caption,
    yearText,
    captionFontId,
    sizeIn,
    cornerRoundnessPct,
    showPoints,
    includeLoop,
    holeDiameterMm,
    layerMode,
  ]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      {/* Left Control Panel */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        {/* Names */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Names <span className="font-normal text-zinc-500">(one per line)</span>
            </label>
            <button
              type="button"
              onClick={() => setLayoutSeed((s) => s + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-semibold text-amber-300"
              title="Generate an alternate intersecting crossword layout"
            >
              <Shuffle className="w-3 h-3" /> Shuffle Layout
            </button>
          </div>
          <textarea
            value={namesText}
            onChange={(e) => setNamesText(e.target.value)}
            rows={5}
            placeholder={'BRITNEY\nAMBER\nTIFFANY\nANNA'}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-xs font-bold tracking-wider uppercase text-zinc-100 focus:outline-none focus:border-amber-500 resize-y"
          />
          <div className="flex items-center justify-between mt-1 text-[11px]">
            <span className="text-zinc-400">
              Grid: <span className="text-zinc-200 font-semibold">{solution.cols} × {solution.rows}</span> ({solution.cells.length} tiles)
            </span>
            {solution.unplacedWords.length > 0 ? (
              <span className="text-amber-400 font-medium">
                Couldn&apos;t intersect: {solution.unplacedWords.join(', ')}
              </span>
            ) : (
              <span className="text-emerald-400 font-medium">All {solution.placements.length} names placed!</span>
            )}
          </div>
        </div>

        {/* Ornament Shape & Size */}
        <div className="space-y-2.5 pt-2 border-t border-zinc-800">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Ornament Shape
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCornerRoundnessPct(100)}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  cornerRoundnessPct >= 95
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                Circle
              </button>
              <button
                type="button"
                onClick={() => setCornerRoundnessPct(18)}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  cornerRoundnessPct < 95
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                Rounded Square
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
              <span>Corner Roundness</span>
              <span>{cornerRoundnessPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={2}
              value={cornerRoundnessPct}
              onChange={(e) => setCornerRoundnessPct(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">
                Diameter / Width (in)
              </label>
              <NumericInput
                value={sizeIn}
                onChange={setSizeIn}
                min={2.5}
                max={9.5}
                className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
              />
            </div>
            <div className="flex flex-col justify-end gap-1.5 pb-1.5">
              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPoints}
                  onChange={(e) => setShowPoints(e.target.checked)}
                  className="accent-amber-500"
                />
                Scrabble Numbers
              </label>
            </div>
          </div>

          <div className="pt-1">
            <HangingHoleSlider
              enabled={includeLoop}
              onEnabledChange={setIncludeLoop}
              holeDiameterMm={holeDiameterMm}
              onHoleDiameterMmChange={setHoleDiameterMm}
              checkboxLabel="Top Hanging Loop"
            />
          </div>
        </div>

        {/* Caption & Year */}
        <div className="space-y-2 pt-2 border-t border-zinc-800">
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
            Bottom Caption &amp; Year <span className="font-normal text-zinc-500">(optional)</span>
          </label>
          <div className="grid grid-cols-[1fr_90px] gap-2">
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Besties / Family"
              className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
            />
            <input
              type="text"
              value={yearText}
              onChange={(e) => setYearText(e.target.value)}
              placeholder="2026"
              className="rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-center font-semibold text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {CAPTION_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCaptionFontId(f.id)}
                style={{ fontFamily: `'${f.family}', cursive` }}
                className={`py-1.5 px-2 rounded-lg text-xs border truncate ${
                  captionFontId === f.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Export Layer Mode */}
        <div className="pt-2 border-t border-zinc-800">
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Laser Construction
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setLayerMode('2-layer')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                layerMode === '2-layer'
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              2-Layer Wood
              <span className="block text-[10px] font-normal opacity-80">Backer + Rim &amp; Tiles</span>
            </button>
            <button
              type="button"
              onClick={() => setLayerMode('1-layer')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                layerMode === '1-layer'
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              1-Layer Fast
              <span className="block text-[10px] font-normal opacity-80">All Engraved on 1 Disc</span>
            </button>
          </div>
        </div>

        {/* Download */}
        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            const slug = (caption.trim() || 'family').toLowerCase().replace(/[^a-z0-9]+/g, '-');
            downloadSvgFile(sheet.illustratorSvg, `crossword-ornament-${slug}-${layerMode}.svg`);
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Illustrator SVG
        </button>
      </div>

      {/* Right Preview Board */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[540px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Grid3x3 className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Crossword Ornament Preview</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setPreviewStyle('assembled')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  previewStyle === 'assembled' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Assembled Look
              </button>
              <button
                type="button"
                onClick={() => setPreviewStyle('sheet')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  previewStyle === 'sheet' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Laser Cut Sheet
              </button>
            </div>
            {sheet && (
              <span className="px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 font-mono">
                {sheet.sheetWidthIn.toFixed(2)}&quot; × {sheet.sheetHeightIn.toFixed(2)}&quot;
              </span>
            )}
            {sheet &&
              (sheet.exceedsC180Bed ? (
                <span className="px-2 py-1 rounded-full bg-red-500/20 text-red-300 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Exceeds C180
                </span>
              ) : (
                <span className="px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-300 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Fits C180
                </span>
              ))}
          </div>
        </div>

        <div
          className={`flex-1 rounded-xl border p-6 flex flex-col items-center justify-center relative overflow-auto min-h-[400px] ${
            previewStyle === 'assembled'
              ? 'bg-zinc-950 border-zinc-800'
              : 'bg-white border-zinc-700'
          }`}
        >
          {generating && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-zinc-900/90 text-amber-300 text-xs flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Solving...
            </div>
          )}

          {errorMsg ? (
            <div className="text-red-500 text-sm">{errorMsg}</div>
          ) : sheet ? (
            <div
              className="w-full max-w-[740px] max-h-[480px] flex items-center justify-center [&>svg]:max-h-[460px] [&>svg]:w-auto [&>svg]:h-full"
              dangerouslySetInnerHTML={{
                __html: previewStyle === 'assembled' ? assembledPreviewSvg : sheet.previewSvg,
              }}
            />
          ) : (
            <p className="text-zinc-500 text-sm">Enter 2 or more names to generate a crossword ornament.</p>
          )}
        </div>

        <p className="text-[11px] text-zinc-500 mt-3">
          {layerMode === '2-layer'
            ? '2-Layer Mode exports the walnut Backer on the left and the maple Rim + Caption + individual Scrabble Tiles on the right — switch to "Laser Cut Sheet" above to inspect all Red Cut & Black Engrave lines!'
            : '1-Layer Mode engraves the rim, tiles, letters, and caption onto one fast-cutting solid ornament disc.'}
        </p>
      </div>
    </div>
  );
}
