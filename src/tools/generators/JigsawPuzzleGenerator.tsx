import { useState, useEffect, useMemo, useRef } from 'react';
import { Download, Puzzle, Shuffle, Upload, Trash2, AlertTriangle, Type } from 'lucide-react';
import type * as opentype from 'opentype.js';
import NumericInput from '../../components/NumericInput';
import {
  buildC180SheetSvg,
  buildNormalizedTextOutline,
  downloadSvgFile,
  loadBundledFont,
  preloadAllBundledFonts,
  PT_PER_INCH,
  type GeneratedLaserItem,
} from '../../lib/generatorEngine';
import { processImageForLaser, type DitherAlgo, type LaserSettings } from '../../lib/laserEngine';
import { rectToPathD } from '../../lib/c180SvgExport';

type PuzzleEngraveMode = 'photo-dither' | 'vector' | 'line-art' | 'none';

/** Simple deterministic Mulberry32 PRNG so each seed produces a reproducible jigsaw layout */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate classic interlocking jigsaw Bezier seam paths (single-line shared seams — zero double-cuts!)
 * Ordered with all internal horizontal/vertical seams FIRST, and the outer rounded perimeter LAST.
 */
function buildJigsawCutPaths(
  widthPt: number,
  heightPt: number,
  cols: number,
  rows: number,
  cornerRadiusPt: number,
  tabSizePct: number,
  seed: number
): { internalPaths: string[]; outerPath: string } {
  const rand = mulberry32(seed);
  const cellW = widthPt / cols;
  const cellH = heightPt / rows;
  const minCell = Math.min(cellW, cellH);
  const fmt = (n: number) => n.toFixed(2);
  const baseTabPx = minCell * Math.max(0.16, Math.min(0.3, (tabSizePct / 100) * 0.24));

  // Build one classic jigsaw tab segment from (x0, y0) to (x1, y1) with balanced pixel-consistent tab size
  // and distinct organic offset/skew so blank-sky pieces never false-fit!
  const buildTabSegment = (x0: number, y0: number, x1: number, y1: number, flip: number): string => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy * flip;
    const ny = ux * flip;

    // Distinct organic variation per tab (prevents identical sky pieces & false fits)
    const c = 0.5 + (rand() - 0.5) * 0.2; // ±10% center shift along edge
    const tPx = baseTabPx * (0.86 + rand() * 0.28); // balanced physical depth
    const skew = (rand() - 0.5) * 0.05; // slight left/right head lean
    const neckHalfPx = minCell * (0.095 + (rand() - 0.5) * 0.025);
    const headHalfPx = minCell * (0.185 + (rand() - 0.5) * 0.035);

    const pt = (alongPx: number, outPx: number) => [
      x0 + ux * alongPx + nx * outPx,
      y0 + uy * alongPx + ny * outPx,
    ];

    const centerPx = c * len;
    const skewPx = skew * minCell;

    const p1 = pt(centerPx - neckHalfPx - minCell * 0.09, -tPx * 0.14);
    const p2 = pt(centerPx - neckHalfPx * 0.85, tPx * 0.14);
    const p3 = pt(centerPx - neckHalfPx, tPx * 0.36);

    const p4 = pt(centerPx - headHalfPx + skewPx, tPx * 0.62);
    const p5 = pt(centerPx - headHalfPx * 0.84 + skewPx, tPx * 1.06);
    const p6 = pt(centerPx + skewPx, tPx * 1.06);

    const p7 = pt(centerPx + headHalfPx * 0.84 + skewPx, tPx * 1.06);
    const p8 = pt(centerPx + headHalfPx + skewPx, tPx * 0.62);
    const p9 = pt(centerPx + neckHalfPx, tPx * 0.36);

    const p10 = pt(centerPx + neckHalfPx * 0.85, tPx * 0.14);
    const p11 = pt(centerPx + neckHalfPx + minCell * 0.09, -tPx * 0.14);
    const p12 = [x1, y1];

    return [
      `C ${fmt(p1[0])} ${fmt(p1[1])} ${fmt(p2[0])} ${fmt(p2[1])} ${fmt(p3[0])} ${fmt(p3[1])}`,
      `C ${fmt(p4[0])} ${fmt(p4[1])} ${fmt(p5[0])} ${fmt(p5[1])} ${fmt(p6[0])} ${fmt(p6[1])}`,
      `C ${fmt(p7[0])} ${fmt(p7[1])} ${fmt(p8[0])} ${fmt(p8[1])} ${fmt(p9[0])} ${fmt(p9[1])}`,
      `C ${fmt(p10[0])} ${fmt(p10[1])} ${fmt(p11[0])} ${fmt(p11[1])} ${fmt(p12[0])} ${fmt(p12[1])}`,
    ].join(' ');
  };

  // Pick mixed in/out directions so no row or column has 3+ identical consecutive flips
  const pickMixedFlip = (prevFlip: number, sameRun: number): { flip: number; nextRun: number } => {
    let flip = rand() < 0.5 ? 1 : -1;
    if (sameRun >= 2 && flip === prevFlip) {
      flip = -prevFlip;
    }
    return { flip, nextRun: flip === prevFlip ? sameRun + 1 : 1 };
  };

  const internalPaths: string[] = [];

  // 1. Horizontal internal seams (one continuous path per row divider)
  for (let r = 1; r < rows; r++) {
    const y = r * cellH;
    const parts: string[] = [`M 0.00 ${fmt(y)}`];
    let prevFlip = 0;
    let sameRun = 0;
    for (let c = 0; c < cols; c++) {
      const x0 = c * cellW;
      const x1 = (c + 1) * cellW;
      const res = pickMixedFlip(prevFlip, sameRun);
      prevFlip = res.flip;
      sameRun = res.nextRun;
      parts.push(buildTabSegment(x0, y, x1, y, res.flip));
    }
    internalPaths.push(`<path d="${parts.join(' ')}" />`);
  }

  // 2. Vertical internal seams (one continuous path per column divider)
  for (let c = 1; c < cols; c++) {
    const x = c * cellW;
    const parts: string[] = [`M ${fmt(x)} 0.00`];
    let prevFlip = 0;
    let sameRun = 0;
    for (let r = 0; r < rows; r++) {
      const y0 = r * cellH;
      const y1 = (r + 1) * cellH;
      const res = pickMixedFlip(prevFlip, sameRun);
      prevFlip = res.flip;
      sameRun = res.nextRun;
      parts.push(buildTabSegment(x, y0, x, y1, res.flip));
    }
    internalPaths.push(`<path d="${parts.join(' ')}" />`);
  }

  // 3. Outer rounded-rectangle border (cut LAST so pieces stay steady during interior cuts!)
  const rClamped = Math.max(0, Math.min(cornerRadiusPt, Math.min(cellW, cellH) * 0.38));
  const outerPath = `<path d="${rectToPathD(0, 0, widthPt, heightPt, rClamped, rClamped)}" />`;

  return { internalPaths, outerPath };
}

export default function JigsawPuzzleGenerator() {
  const [widthIn, setWidthIn] = useState<number>(7);
  const [heightIn, setHeightIn] = useState<number>(5);
  const [cols, setCols] = useState<number>(5);
  const [rows, setRows] = useState<number>(4);
  const [cornerRadiusIn, setCornerRadiusIn] = useState<number>(0.25);
  const [tabSizePct, setTabSizePct] = useState<number>(100);
  const [seed, setSeed] = useState<number>(4217);
  const [includeTray, setIncludeTray] = useState<boolean>(false);
  const [trayBorderIn, setTrayBorderIn] = useState<number>(0.4);

  // Optional Engraved Text Overlay (pure vector outlines, GCC C180 safe)
  const [customText, setCustomText] = useState<string>('');
  const [textPosition, setTextPosition] = useState<'top' | 'center' | 'bottom'>('bottom');
  const [textFontId, setTextFontId] = useState<string>('bundled:anton');
  const [textSizeIn, setTextSizeIn] = useState<number>(0.45);
  const [loadedFont, setLoadedFont] = useState<opentype.Font | null>(null);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    let active = true;
    loadBundledFont(textFontId)
      .then((f) => {
        if (active) setLoadedFont(f);
      })
      .catch(() => {
        if (active) setLoadedFont(null);
      });
    return () => {
      active = false;
    };
  }, [textFontId]);

  // Artwork & Engrave state
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('custom-puzzle');
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [engraveMode, setEngraveMode] = useState<PuzzleEngraveMode>('photo-dither');
  const [ditherAlgo, setDitherAlgo] = useState<DitherAlgo>('stucki');
  const [ditherDpi, setDitherDpi] = useState<number>(200);
  const [threshold, setThreshold] = useState<number>(145);
  const [brightness, setBrightness] = useState<number>(0);
  const [contrast, setContrast] = useState<number>(10);
  const [gamma, setGamma] = useState<number>(1.25);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load HTMLImageElement whenever imageSrc changes
  useEffect(() => {
    if (!imageSrc) {
      setLoadedImg(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setLoadedImg(img);
    img.src = imageSrc;
  }, [imageSrc]);

  // Support Ctrl+V image paste directly into the Puzzle Generator
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              setImageSrc(reader.result);
              setImageName('pasted-puzzle');
            }
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const sheet = useMemo(() => {
    const wPt = Math.max(72, widthIn * PT_PER_INCH);
    const hPt = Math.max(72, heightIn * PT_PER_INCH);
    const cCount = Math.max(2, Math.min(14, Math.round(cols)));
    const rCount = Math.max(2, Math.min(12, Math.round(rows)));
    const cornerPt = Math.max(0, cornerRadiusIn * PT_PER_INCH);

    // 1. Optional artwork engraving (using the exact GCC C180 Laser Engine: Potrace B&W Vector / Photo Dither / Line Art)
    let engraveInnerSvg = '';
    if (loadedImg && engraveMode !== 'none') {
      const laserSettings: LaserSettings = {
        mode: engraveMode,
        threshold,
        brightness,
        contrast,
        gamma: engraveMode === 'photo-dither' ? gamma : 1.0,
        whitePoint: 255,
        sharpen: engraveMode === 'photo-dither' ? 45 : 0,
        ditherAlgo,
        ditherDpi,
        photoMask: 'none',
        maskFeather: 0,
        clipPhotoToCut: false,
        ornamentRingWidthIn: 0.25,
        ornamentTwoLayer: false,
        eraserStrokes: [],
        cutoutPolygon: null,
        invert: false,
        despeckle: 0,
        simplify: 0.7,
        smoothness: 2,
        edgeStrength: 50,
        cutMode: 'none',
        cutOffsetIn: 0,
        cutOuterOnly: true,
        ornamentTab: false,
        cornerRadiusIn: 0,
        holeMode: 'none',
        holeDiameterIn: 0.125,
        widthIn,
        heightIn,
        lockAspect: false,
        artScale: 1,
        artXPct: 50,
        artYPct: 50,
        mirrorHorizontal: false,
        textAsOutlines: true,
      };
      const res = processImageForLaser(loadedImg, laserSettings, []);
      const match = res.illustratorSvg.match(/<g id="Engrave"[^>]*>([\s\S]*?)<\/g>/i);
      if (match && match[1]) {
        engraveInnerSvg = match[1].trim();
      }
    }

    // 1b. Optional Vector Custom Text Overlay (pure black vector <path>, zero white rects)
    if (customText.trim() && loadedFont) {
      let fsPt = Math.max(10, textSizeIn * PT_PER_INCH);
      let out = buildNormalizedTextOutline(loadedFont, customText.trim(), fsPt, 1.0);
      const maxTextW = wPt * 0.88;
      if (out.widthPt > maxTextW && out.widthPt > 0) {
        fsPt *= maxTextW / out.widthPt;
        out = buildNormalizedTextOutline(loadedFont, customText.trim(), fsPt, 0.8);
      }
      if (out.pathD) {
        const tx = (wPt - out.widthPt) * 0.5;
        const padY = Math.max(10, hPt * 0.06);
        const ty =
          textPosition === 'top'
            ? padY
            : textPosition === 'center'
            ? (hPt - out.heightPt) * 0.5
            : Math.max(padY, hPt - out.heightPt - padY);
        const textPathSvg = `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)})"><path d="${out.pathD}" fill="#000000" stroke="none" /></g>`;
        engraveInnerSvg = engraveInnerSvg ? `${engraveInnerSvg}\n${textPathSvg}` : textPathSvg;
      }
    }

    // 2. Interlocking single-line puzzle cut seams (interior first, outer perimeter last)
    const { internalPaths, outerPath } = buildJigsawCutPaths(
      wPt,
      hPt,
      cCount,
      rCount,
      cornerPt,
      tabSizePct,
      seed
    );

    const items: GeneratedLaserItem[] = [
      {
        label: `Puzzle (${cCount}x${rCount})`,
        widthPt: wPt,
        heightPt: hPt,
        engraveInnerSvg,
        cutInnerSvg: [...internalPaths, outerPath].join('\n'),
      },
    ];

    // 3. Optional Matching Tray Frame + Solid Backer Board (great for kids' puzzles!)
    if (includeTray) {
      const borderPt = Math.max(14, trayBorderIn * PT_PER_INCH);
      const trayW = wPt + borderPt * 2;
      const trayH = hPt + borderPt * 2;
      const outerTrayR = cornerPt + borderPt * 0.5;
      const innerCutD = rectToPathD(borderPt, borderPt, wPt, hPt, cornerPt, cornerPt);
      const outerTrayD = rectToPathD(0, 0, trayW, trayH, outerTrayR, outerTrayR);

      items.push({
        label: 'Tray Rim Frame',
        widthPt: trayW,
        heightPt: trayH,
        engraveInnerSvg: '',
        cutInnerSvg: `<path d="${innerCutD}" />\n<path d="${outerTrayD}" />`,
      });
      items.push({
        label: 'Tray Solid Backer',
        widthPt: trayW,
        heightPt: trayH,
        engraveInnerSvg: '',
        cutInnerSvg: `<path d="${outerTrayD}" />`,
      });
    }

    return buildC180SheetSvg(items, 0.2, 0.15);
  }, [
    widthIn,
    heightIn,
    cols,
    rows,
    cornerRadiusIn,
    tabSizePct,
    seed,
    includeTray,
    trayBorderIn,
    loadedImg,
    engraveMode,
    ditherAlgo,
    ditherDpi,
    threshold,
    brightness,
    contrast,
    gamma,
    customText,
    textPosition,
    textSizeIn,
    loadedFont,
  ]);

  const pieceCount = Math.max(2, Math.round(cols)) * Math.max(2, Math.round(rows));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Controls */}
      <div className="lg:col-span-4 space-y-4">
        <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Puzzle className="w-4 h-4 text-amber-400" />
              Jigsaw Puzzle Generator
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {pieceCount} pieces
            </span>
          </div>

          {/* Photo / Artwork Upload */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-zinc-300">
              1. Photo or Line Art (Optional — or press Ctrl+V)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 py-2 px-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                {imageSrc ? 'Change Image' : 'Upload Photo / Line Art'}
              </button>
              {imageSrc && (
                <button
                  type="button"
                  onClick={() => {
                    setImageSrc(null);
                    setImageName('custom-puzzle');
                  }}
                  className="p-2 rounded-xl bg-zinc-950 hover:bg-red-500/20 border border-zinc-800 text-zinc-400 hover:text-red-300 cursor-pointer"
                  title="Remove image (cut blank puzzle)"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setImageName(f.name.replace(/\.[^.]+$/, ''));
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setImageSrc(reader.result);
                  };
                  reader.readAsDataURL(f);
                  e.target.value = '';
                }}
              />
            </div>

            {imageSrc && (
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px]">
                  {(
                    [
                      ['photo-dither', 'Photo Dither'],
                      ['vector', 'B&W Vector'],
                      ['line-art', 'Line Art'],
                      ['none', 'Cut Only'],
                    ] as [PuzzleEngraveMode, string][]
                  ).map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEngraveMode(m)}
                      className={`py-1 rounded font-semibold cursor-pointer ${
                        engraveMode === m ? 'bg-zinc-800 text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {engraveMode === 'photo-dither' && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-0.5">Dither Style</label>
                      <select
                        value={ditherAlgo}
                        onChange={(e) => setDitherAlgo(e.target.value as DitherAlgo)}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1 text-zinc-200"
                      >
                        <option value="stucki">Stucki (Wood)</option>
                        <option value="atkinson">Atkinson (Portraits)</option>
                        <option value="jarvis">Jarvis</option>
                        <option value="floyd">Floyd-Steinberg</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-0.5">Laser DPI</label>
                      <select
                        value={ditherDpi}
                        onChange={(e) => setDitherDpi(Number(e.target.value))}
                        className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1 text-zinc-200"
                      >
                        <option value={150}>150 DPI</option>
                        <option value={200}>200 DPI (Wood)</option>
                        <option value={250}>250 DPI</option>
                        <option value={300}>300 DPI</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-0.5">Brightness ({brightness})</label>
                      <input
                        type="range"
                        min={-50}
                        max={50}
                        value={brightness}
                        onChange={(e) => setBrightness(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-0.5">Gamma ({gamma.toFixed(2)})</label>
                      <input
                        type="range"
                        min={0.6}
                        max={2.0}
                        step={0.05}
                        value={gamma}
                        onChange={(e) => setGamma(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  </div>
                )}

                {(engraveMode === 'vector' || engraveMode === 'line-art') && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-0.5">Threshold ({threshold})</label>
                      <input
                        type="range"
                        min={40}
                        max={240}
                        value={threshold}
                        onChange={(e) => setThreshold(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-0.5">Contrast ({contrast})</label>
                      <input
                        type="range"
                        min={-40}
                        max={60}
                        value={contrast}
                        onChange={(e) => setContrast(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Puzzle Size & Grid */}
          <div className="pt-2 border-t border-zinc-800 space-y-2.5">
            <label className="block text-[11px] font-semibold text-zinc-300">2. Puzzle Size &amp; Piece Grid</label>
            <div className="grid grid-cols-4 gap-1 text-[10px]">
              {[
                { label: '5"×7"', w: 7, h: 5, c: 5, r: 4 },
                { label: '6"×6"', w: 6, h: 6, c: 4, r: 4 },
                { label: '8"×10"', w: 10, h: 8, c: 6, r: 5 },
                { label: 'Kids 3×3', w: 6, h: 6, c: 3, r: 3 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setWidthIn(p.w);
                    setHeightIn(p.h);
                    setCols(p.c);
                    setRows(p.r);
                  }}
                  className="py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-semibold cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">Width (in)</label>
                <NumericInput
                  min={2}
                  max={17}
                  decimals={2}
                  value={widthIn}
                  onChange={setWidthIn}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">Height (in)</label>
                <NumericInput
                  min={2}
                  max={11.5}
                  decimals={2}
                  value={heightIn}
                  onChange={setHeightIn}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">Columns (Across)</label>
                <NumericInput
                  min={2}
                  max={14}
                  decimals={0}
                  value={cols}
                  onChange={setCols}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">Rows (Down)</label>
                <NumericInput
                  min={2}
                  max={12}
                  decimals={0}
                  value={rows}
                  onChange={setRows}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">Corner Radius (in)</label>
                <NumericInput
                  min={0}
                  max={1}
                  decimals={2}
                  value={cornerRadiusIn}
                  onChange={setCornerRadiusIn}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">Tab Size ({tabSizePct}%)</label>
                <input
                  type="range"
                  min={75}
                  max={125}
                  value={tabSizePct}
                  onChange={(e) => setTabSizePct(Number(e.target.value))}
                  className="w-full mt-2"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSeed(Math.floor(Math.random() * 99999) + 1)}
              className="w-full py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-amber-400" />
              Randomize Puzzle Tabs
            </button>
          </div>

          {/* Optional Engraved Text Overlay */}
          <div className="pt-2 border-t border-zinc-800 space-y-2 text-xs">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300">
              <Type className="w-3.5 h-3.5 text-amber-400" />
              3. Custom Engraved Text (Optional)
            </label>
            <input
              type="text"
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              placeholder="e.g. THE SHEPARD FAMILY · 2026"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-zinc-100"
            />
            {customText.trim() && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-0.5">Position</label>
                  <select
                    value={textPosition}
                    onChange={(e) => setTextPosition(e.target.value as 'top' | 'center' | 'bottom')}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1 text-zinc-200"
                  >
                    <option value="top">Top</option>
                    <option value="center">Center</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-0.5">Font</label>
                  <select
                    value={textFontId}
                    onChange={(e) => setTextFontId(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1 text-zinc-200"
                  >
                    <option value="bundled:anton">Bold Block</option>
                    <option value="bundled:playfair">Classic Serif</option>
                    <option value="bundled:pacifico">Script</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-0.5">Height (in)</label>
                  <NumericInput
                    min={0.18}
                    max={1.5}
                    decimals={2}
                    value={textSizeIn}
                    onChange={setTextSizeIn}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1 text-zinc-200"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Optional Tray */}
          <div className="pt-2 border-t border-zinc-800 space-y-2 text-xs">
            <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeTray}
                onChange={(e) => setIncludeTray(e.target.checked)}
                className="rounded accent-amber-500"
              />
              Add Matching Frame Rim + Solid Backer Tray
            </label>
            {includeTray && (
              <div>
                <label className="block text-[10px] text-zinc-400 mb-0.5">Tray Rim Width (in)</label>
                <NumericInput
                  min={0.25}
                  max={1.25}
                  decimals={2}
                  value={trayBorderIn}
                  onChange={setTrayBorderIn}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                />
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => downloadSvgFile(sheet.illustratorSvg, `${imageName}-${cols}x${rows}-puzzle.svg`)}
          className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Export GCC C180 Puzzle SVG
        </button>
      </div>

      {/* Right Live Preview */}
      <div className="lg:col-span-8 flex flex-col gap-3">
        <div className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-zinc-300">
            Sheet Size:{' '}
            <strong className="font-mono text-white">
              {sheet.sheetWidthIn.toFixed(2)}&quot; × {sheet.sheetHeightIn.toFixed(2)}&quot;
            </strong>{' '}
            <span className="text-zinc-500">
              • Single-line shared seams (zero double-cuts) • Interior seams cut first
            </span>
          </div>
          {sheet.exceedsC180Bed && (
            <span className="inline-flex items-center gap-1 text-red-300 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" /> Exceeds 18&quot;×12&quot; C180 bed
            </span>
          )}
        </div>

        <div className="flex-1 min-h-[420px] rounded-2xl bg-white border border-zinc-800 p-4 flex items-center justify-center overflow-hidden">
          <div
            className="w-full h-full max-h-[640px] flex items-center justify-center"
            dangerouslySetInnerHTML={{ __html: sheet.previewSvg }}
          />
        </div>
      </div>
    </div>
  );
}
