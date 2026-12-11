import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Type,
  Upload,
} from 'lucide-react';
import polygonClipping, { type MultiPolygon } from 'polygon-clipping';
import NumericInput from '../../components/NumericInput';
import {
  BUNDLED_GENERATOR_FONTS,
  PT_PER_INCH,
  buildC180SheetSvg,
  downloadSvgFile,
  loadBundledFont,
  preloadAllBundledFonts,
  resolveGeneratorFont,
  type PackedSheetResult,
} from '../../lib/generatorEngine';
import {
  getMultiPolygonBounds,
  multiPolygonToSvgPathD,
  rectMultiPolygon,
  textToMultiPolygonPt,
  unionAllMultiPolygons,
} from '../../lib/booleanSvg';
import {
  loadSystemFontLibrary,
  loadUploadedFontFile,
  type FontEntry,
} from '../../lib/fontLibrary';

const MONOGRAM_FONT_IDS = ['bundled:graduate', 'bundled:anton', 'bundled:luckiest-guy'];

export default function SplitMonogramGenerator() {
  const [initial, setInitial] = useState<string>('S');
  const [familyName, setFamilyName] = useState<string>('SHEPARD');
  const [estText, setEstText] = useState<string>(`EST. ${new Date().getFullYear()}`);
  const [letterFontId, setLetterFontId] = useState<string>('bundled:graduate');
  const [extraFonts, setExtraFonts] = useState<FontEntry[]>([]);
  const [loadingSysFonts, setLoadingSysFonts] = useState<boolean>(false);
  const [fontStatusMsg, setFontStatusMsg] = useState<string | null>(null);

  const [heightIn, setHeightIn] = useState<number>(10.0);
  const [splitGapPct, setSplitGapPct] = useState<number>(24); // % of monogram height
  const [outputMode, setOutputMode] = useState<'cutout' | 'engrave'>('cutout');
  const [previewStyle, setPreviewStyle] = useState<'wood' | 'cutlines'>('wood');

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);
  const [woodPreviewSvg, setWoodPreviewSvg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      const cleanInit = (initial.trim().toUpperCase() || 'S').slice(0, 2);
      const cleanFamily = familyName.trim().toUpperCase();
      setGenerating(true);
      setErrorMsg(null);

      try {
        const [monoFont, nameFont] = await Promise.all([
          resolveGeneratorFont(letterFontId, extraFonts),
          loadBundledFont('bundled:anton'),
        ]);
        if (runId !== runCounterRef.current) return;

        // Build at normalized 300pt tall working scale
        const H = 300;
        const refInit = textToMultiPolygonPt(monoFont, cleanInit, 0, 0, 100, 0);
        const initFontSize = (H / Math.max(10, refInit.heightPt)) * 100;
        const initPlaced = textToMultiPolygonPt(monoFont, cleanInit, 0, 0, initFontSize, 0);

        const gapH = H * (splitGapPct / 100);
        const barH = 10;
        const barW = Math.max(initPlaced.widthPt * 1.12, 240);

        // Slice a horizontal gap cleanly through the middle of the giant initial!
        const sliceBox = rectMultiPolygon(-barW, -gapH * 0.5, barW * 2, gapH);
        const splitInit = polygonClipping.difference(initPlaced.mp, sliceBox);

        // Top & bottom horizontal bars framing the split window
        const topBarY = -gapH * 0.5 - barH * 0.55;
        const botBarY = gapH * 0.5 - barH * 0.45;
        const topBar = rectMultiPolygon(-barW * 0.5, topBarY, barW, barH);
        const botBar = rectMultiPolygon(-barW * 0.5, botBarY, barW, barH);

        // Subtle side connector posts if cutout mode so top & bottom halves are 100% unified as ONE piece!
        const allCutParts: MultiPolygon[] = [splitInit, topBar, botBar];

        // Family name inside the split window
        let namePlacedMp: MultiPolygon = [];
        if (cleanFamily) {
          const refFam = textToMultiPolygonPt(nameFont, cleanFamily, 0, 0, 100, 2.5);
          const fitByH = ((gapH * 0.72) / Math.max(10, refFam.heightPt)) * 100;
          const fitByW = ((barW * 0.88) / Math.max(10, refFam.widthPt)) * 100;
          const famSize = Math.min(fitByH, fitByW);
          const fam = textToMultiPolygonPt(nameFont, cleanFamily, 0, 0, famSize, 2.5);
          namePlacedMp = fam.mp;

          if (outputMode === 'cutout') {
            // Stretch/connect name slightly into top & bottom bars via subtle vertical bridges OR weld cleanly
            // Even cleaner: add left & right decorative end-caps bridging the two bars + fuse name to bottom bar!
            const capW = barH * 0.9;
            allCutParts.push(rectMultiPolygon(-barW * 0.5, topBarY, capW, botBarY + barH - topBarY));
            allCutParts.push(rectMultiPolygon(barW * 0.5 - capW, topBarY, capW, botBarY + barH - topBarY));
            // Position family name resting right on bottom bar so every letter welds cleanly!
            const famTouching = textToMultiPolygonPt(
              nameFont,
              cleanFamily,
              0,
              botBarY - fam.heightPt * 0.5 + 2.5,
              famSize,
              2.5
            );
            allCutParts.push(famTouching.mp);
          }
        } else if (outputMode === 'cutout') {
          const capW = barH * 0.9;
          allCutParts.push(rectMultiPolygon(-barW * 0.5, topBarY, capW, botBarY + barH - topBarY));
          allCutParts.push(rectMultiPolygon(barW * 0.5 - capW, topBarY, capW, botBarY + barH - topBarY));
        }

        // Optional EST. 2026 underneath bottom bar (centered in a small banner if cutout, or engraved below)
        const cleanEst = estText.trim().toUpperCase();
        let estMp: MultiPolygon = [];
        if (cleanEst) {
          const estSize = 24;
          const estY = outputMode === 'cutout' ? initPlaced.maxY + 26 : initPlaced.maxY + 24;
          const est = textToMultiPolygonPt(nameFont, cleanEst, 0, estY, estSize, 2);
          estMp = est.mp;
          if (outputMode === 'cutout') {
            // Frame EST. 2026 sandwiched solidly between upper & lower weld bars (4pt overlap top & bottom so nothing can detach!)
            const baseW = Math.max(est.widthPt + 32, initPlaced.widthPt * 0.78);
            const upperEstBarY = initPlaced.maxY - 6;
            const upperEstBarH = barH * 0.95;
            allCutParts.push(rectMultiPolygon(-baseW * 0.5, upperEstBarY, baseW, upperEstBarH));
            const estWelded = textToMultiPolygonPt(
              nameFont,
              cleanEst,
              0,
              upperEstBarY + upperEstBarH + est.heightPt * 0.5 - 3.5,
              estSize,
              2
            );
            allCutParts.push(estWelded.mp);
            allCutParts.push(
              rectMultiPolygon(-baseW * 0.5, estWelded.maxY - 3.5, baseW, barH * 0.95)
            );
            // Side end-posts connecting upper & lower EST bars so the entire EST banner is 100% locked solid
            const postW = barH * 0.85;
            const totalEstH = estWelded.maxY - 3.5 + barH * 0.95 - upperEstBarY;
            allCutParts.push(rectMultiPolygon(-baseW * 0.5, upperEstBarY, postW, totalEstH));
            allCutParts.push(rectMultiPolygon(baseW * 0.5 - postW, upperEstBarY, postW, totalEstH));
          }
        }

        const weldedFrame = unionAllMultiPolygons(
          outputMode === 'cutout' ? allCutParts : [splitInit, topBar, botBar, namePlacedMp, estMp]
        );
        const bounds = getMultiPolygonBounds(weldedFrame);

        const targetHpt = Math.max(144, Math.min(11.5, heightIn) * PT_PER_INCH);
        const scale = targetHpt / Math.max(1, bounds.height);
        const finalWpt = bounds.width * scale;
        const finalHpt = bounds.height * scale;

        const scaledMp: MultiPolygon = weldedFrame.map((poly) =>
          poly.map((ring) =>
            ring.map(([x, y]): [number, number] => [
              (x - bounds.minX) * scale,
              (y - bounds.minY) * scale,
            ])
          )
        );
        const pathD = multiPolygonToSvgPathD(scaledMp);

        const packed = buildC180SheetSvg(
          [
            {
              label: `Split Monogram ${cleanInit}`,
              widthPt: finalWpt,
              heightPt: finalHpt,
              engraveInnerSvg: outputMode === 'engrave' ? `<path d="${pathD}" fill="#000000" fill-rule="evenodd"/>` : '',
              cutInnerSvg: outputMode === 'cutout' ? `<path d="${pathD}"/>` : '',
            },
          ],
          0.2,
          0.15
        );

        const pad = 16;
        const woodSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          finalWpt +
          pad * 2
        ).toFixed(2)} ${(finalHpt + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="monoWood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f0d5a8"/>
              <stop offset="100%" stop-color="#cfa265"/>
            </linearGradient>
          </defs>
          <path d="${pathD}" fill="${outputMode === 'cutout' ? 'url(#monoWood)' : '#1c1917'
          }" fill-rule="evenodd" stroke="#6b3d17" stroke-width="${Math.max(
            0.8,
            finalHpt * 0.0025
          ).toFixed(2)}"/>
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setWoodPreviewSvg(woodSvg);
      } catch (err) {
        if (runId !== runCounterRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to build Split Monogram');
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 170);

    return () => window.clearTimeout(timer);
  }, [initial, familyName, estText, letterFontId, extraFonts, heightIn, splitGapPct, outputMode]);

  const handleLoadWindowsFonts = async () => {
    setLoadingSysFonts(true);
    setFontStatusMsg(null);
    try {
      const list = await loadSystemFontLibrary();
      setExtraFonts((prev) => [...prev.filter((f) => f.source === 'uploaded'), ...list]);
      setFontStatusMsg(`Loaded ${list.length} Windows fonts`);
    } catch (err) {
      setFontStatusMsg(err instanceof Error ? err.message : 'Could not load system fonts');
    } finally {
      setLoadingSysFonts(false);
    }
  };

  const handleUploadFont = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const entry = await loadUploadedFontFile(file);
      setExtraFonts((prev) => [entry, ...prev]);
      setLetterFontId(entry.id);
      setFontStatusMsg(`Added ${entry.label}`);
    } catch {
      setFontStatusMsg('Could not read that font file');
    } finally {
      e.target.value = '';
    }
  };

  const fontChoices = BUNDLED_GENERATOR_FONTS.filter((f) => MONOGRAM_FONT_IDS.includes(f.id));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-[90px_1fr] gap-2">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Initial
            </label>
            <input
              type="text"
              maxLength={2}
              value={initial}
              onChange={(e) => setInitial(e.target.value.toUpperCase())}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-2 text-lg font-black uppercase text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Family Name
            </label>
            <input
              type="text"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              placeholder="SHEPARD"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm font-bold uppercase text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Bottom Text <span className="font-normal text-zinc-500">(optional)</span>
          </label>
          <input
            type="text"
            value={estText}
            onChange={(e) => setEstText(e.target.value)}
            placeholder="EST. 2026"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm uppercase text-zinc-100 focus:outline-none focus:border-amber-500"
          />
        </div>

        {/* Initial Font */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Monogram Font
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleLoadWindowsFonts}
                disabled={loadingSysFonts}
                className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700"
              >
                {loadingSysFonts ? 'Loading...' : 'PC Fonts'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 inline-flex items-center gap-1"
              >
                <Upload className="w-3 h-3" /> .ttf
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".ttf,.otf,.woff"
                onChange={handleUploadFont}
                className="hidden"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {fontChoices.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLetterFontId(f.id)}
                style={{ fontFamily: `'${f.family}', sans-serif` }}
                className={`py-1.5 px-2 rounded-lg text-xs border truncate ${letterFontId === f.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                  }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {extraFonts.length > 0 && (
            <select
              value={extraFonts.some((f) => f.id === letterFontId) ? letterFontId : ''}
              onChange={(e) => {
                if (e.target.value) setLetterFontId(e.target.value);
              }}
              className="mt-2 w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200"
            >
              <option value="">Or pick from {extraFonts.length} PC / Uploaded fonts...</option>
              {extraFonts.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          )}
          {fontStatusMsg && <p className="text-[11px] text-zinc-400 mt-1">{fontStatusMsg}</p>}
        </div>

        {/* Output Mode + Height + Split Gap */}
        <div className="space-y-3 pt-2 border-t border-zinc-800">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Laser Layer Mode
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setOutputMode('cutout')}
                className={`py-2 px-2 rounded-lg text-xs font-semibold border ${outputMode === 'cutout'
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
              >
                Welded Cutout
                <span className="block text-[10px] font-normal opacity-80">1-Piece Red Cut</span>
              </button>
              <button
                type="button"
                onClick={() => setOutputMode('engrave')}
                className={`py-2 px-2 rounded-lg text-xs font-semibold border ${outputMode === 'engrave'
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
              >
                Engrave Graphic
                <span className="block text-[10px] font-normal opacity-80">Black Fill (Boards/Signs)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Height (in)
              </label>
              <NumericInput
                value={heightIn}
                onChange={setHeightIn}
                min={2.5}
                max={11.5}
                className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
              />
            </div>
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold uppercase text-zinc-400">Split Window</span>
                <span className="text-zinc-400">{splitGapPct}%</span>
              </div>
              <input
                type="range"
                min={16}
                max={34}
                step={1}
                value={splitGapPct}
                onChange={(e) => setSplitGapPct(Number(e.target.value))}
                className="w-full accent-amber-500 mt-2"
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            const slug = (familyName.trim() || initial).toLowerCase().replace(/[^a-z0-9]+/g, '-');
            downloadSvgFile(sheet.illustratorSvg, `split-monogram-${slug}.svg`);
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Illustrator SVG
        </button>
      </div>

      {/* Right Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[540px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Split Monogram Preview</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setPreviewStyle('wood')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${previewStyle === 'wood' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                  }`}
              >
                {outputMode === 'cutout' ? 'Wood Cutout' : 'Engrave Look'}
              </button>
              <button
                type="button"
                onClick={() => setPreviewStyle('cutlines')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${previewStyle === 'cutlines' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                  }`}
              >
                Laser Vectors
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
          className={`flex-1 rounded-xl border p-6 flex flex-col items-center justify-center relative overflow-auto min-h-[420px] ${previewStyle === 'wood' && outputMode === 'cutout'
              ? 'bg-zinc-950 border-zinc-800'
              : 'bg-white border-zinc-700'
            }`}
        >
          {generating && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-zinc-900/90 text-amber-300 text-xs flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Welding...
            </div>
          )}
          {errorMsg ? (
            <div className="text-red-500 text-sm">{errorMsg}</div>
          ) : sheet ? (
            <div
              className="w-full max-w-[520px] max-h-[460px] flex items-center justify-center [&>svg]:max-h-[440px] [&>svg]:w-auto [&>svg]:h-full"
              dangerouslySetInnerHTML={{
                __html: previewStyle === 'wood' ? woodPreviewSvg : sheet.previewSvg,
              }}
            />
          ) : null}
        </div>
        <p className="text-[11px] text-zinc-500 mt-3">
          Use <strong>Welded Cutout</strong> for wall signs &amp; door hangers, or <strong>Engrave Graphic</strong> for cutting boards, trays, and slate plaques!
        </p>
      </div>
    </div>
  );
}
