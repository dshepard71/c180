import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  GraduationCap,
  Loader2,
  Upload,
} from 'lucide-react';
import type { MultiPolygon, Ring } from 'polygon-clipping';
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
  gradCapMultiPolygon,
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

const NAME_FONT_IDS = ['bundled:anton', 'bundled:graduate', 'bundled:luckiest-guy'];
const SCRIPT_FONTS = [
  { id: 'bundled:lobster', label: 'Lobster', family: 'GenLobster' },
  { id: 'bundled:pacifico', label: 'Pacifico', family: 'GenPacifico' },
  { id: 'bundled:great-vibes', label: 'Great Vibes', family: 'GenGreatVibes' },
];

export default function GradSignGenerator() {
  const [topText, setTopText] = useState<string>('Congrats');
  const [gradName, setGradName] = useState<string>('ANTON');
  const [bottomText, setBottomText] = useState<string>(`CLASS OF ${new Date().getFullYear()}`);
  const [includeCap, setIncludeCap] = useState<boolean>(true);
  const [cakeStakes, setCakeStakes] = useState<'none' | 'single' | 'double'>('none');

  const [nameFontId, setNameFontId] = useState<string>('bundled:anton');
  const [scriptFontId, setScriptFontId] = useState<string>('bundled:lobster');
  const [extraFonts, setExtraFonts] = useState<FontEntry[]>([]);
  const [loadingSysFonts, setLoadingSysFonts] = useState<boolean>(false);
  const [fontStatusMsg, setFontStatusMsg] = useState<string | null>(null);

  const [widthIn, setWidthIn] = useState<number>(10.0);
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
      const cleanName = gradName.trim().toUpperCase();
      if (!cleanName) {
        setSheet(null);
        setWoodPreviewSvg('');
        return;
      }

      setGenerating(true);
      setErrorMsg(null);
      try {
        const [nameFont, scriptFont, bottomFont] = await Promise.all([
          resolveGeneratorFont(nameFontId, extraFonts),
          loadBundledFont(scriptFontId),
          loadBundledFont('bundled:anton'),
        ]);
        if (runId !== runCounterRef.current) return;

        // Build at normalized working scale (name height = 110pt), then scale to exact widthIn!
        const nameH = 110;
        const refName = textToMultiPolygonPt(nameFont, 'M', 0, 0, 100, 0);
        const nameFontSize = (nameH / Math.max(10, refName.heightPt)) * 100;

        // 1. Main Bold Name centered at (0, 0)
        const namePlaced = textToMultiPolygonPt(nameFont, cleanName, 0, 0, nameFontSize, 1.5);
        const allParts: MultiPolygon[] = [namePlaced.mp];

        const nameW = Math.max(120, namePlaced.widthPt);
        const barH = 8.5;

        // 2. Top Script ("Congrats") welded into top of Name
        const cleanTop = topText.trim();
        if (cleanTop) {
          const targetTopW = includeCap ? nameW * 0.72 : nameW * 0.95;
          const refTop = textToMultiPolygonPt(scriptFont, cleanTop, 0, 0, 100, 0);
          const topFontSize = Math.min(80, Math.max(36, (targetTopW / Math.max(10, refTop.widthPt)) * 100));
          const capRef = textToMultiPolygonPt(scriptFont, 'H', 0, 0, topFontSize, 0);
          const probeTop = textToMultiPolygonPt(scriptFont, cleanTop, 0, 0, topFontSize, 0);
          const topCx = includeCap ? namePlaced.minX + Math.min(probeTop.widthPt, targetTopW) * 0.52 : 0;
          const topCy = namePlaced.minY - capRef.heightPt * 0.42 - (probeTop.minY + capRef.heightPt * 0.5);
          const topPlaced = textToMultiPolygonPt(scriptFont, cleanTop, topCx, topCy, topFontSize, 0);
          allParts.push(topPlaced.mp);

          // Full-width reinforcing bridge bar under script baseline so every script letter welds solidly to the name
          const bridgeMinX = Math.min(namePlaced.minX, topPlaced.minX);
          const bridgeMaxX = Math.max(namePlaced.maxX, topPlaced.maxX);
          allParts.push(
            rectMultiPolygon(bridgeMinX, namePlaced.minY - 4, bridgeMaxX - bridgeMinX, barH * 0.95)
          );
        }

        // 3. Graduation Cap perched on top-right corner of the Name
        if (includeCap) {
          const capSize = Math.min(108, Math.max(78, nameH * 0.86));
          const capCx = namePlaced.maxX - capSize * 0.24;
          const capCy = namePlaced.minY - capSize * 0.14;
          allParts.push(gradCapMultiPolygon(capCx, capCy, capSize));
        }

        // 4. Bottom "CLASS OF 2026" sandwiched between two crisp horizontal weld bars!
        const cleanBottom = bottomText.trim().toUpperCase();
        let bottomEdgeY = namePlaced.maxY;

        if (cleanBottom) {
          const barW = nameW + 10;
          // Upper weld bar fusing bottom of Name to top of CLASS OF 2026
          const upperBarY = namePlaced.maxY - 3.5;
          allParts.push(rectMultiPolygon(-barW * 0.5, upperBarY, barW, barH));

          // Fit bottom text cleanly to span ~94% of barW
          const refBot = textToMultiPolygonPt(bottomFont, cleanBottom, 0, 0, 100, 1.2);
          const botFontSize = Math.min(
            38,
            Math.max(18, ((barW * 0.94) / Math.max(10, refBot.widthPt)) * 100)
          );
          const botEstH = (refBot.heightPt / 100) * botFontSize;
          const botCy = upperBarY + barH + botEstH * 0.5 - 2.4;
          const botPlaced = textToMultiPolygonPt(bottomFont, cleanBottom, 0, botCy, botFontSize, 1.2);
          allParts.push(botPlaced.mp);

          // Lower weld bar anchoring the bottom of CLASS OF 2026
          const lowerBarY = botPlaced.maxY - 2.6;
          allParts.push(rectMultiPolygon(-barW * 0.5, lowerBarY, barW, barH));
          bottomEdgeY = lowerBarY + barH;
        } else {
          // Even without bottom text, add a clean base bar so all letters stay welded as one piece
          const barW = nameW + 6;
          allParts.push(rectMultiPolygon(-barW * 0.5, namePlaced.maxY - 4, barW, barH));
          bottomEdgeY = namePlaced.maxY - 4 + barH;
        }

        // 5. Optional Cake Topper Stakes welded onto the bottom bar!
        if (cakeStakes !== 'none') {
          const stakeW = 11;
          const stakeH = 125;
          const tipH = 22;
          const makeStake = (sx: number): MultiPolygon => {
            const ring: Ring = [
              [sx - stakeW * 0.5, bottomEdgeY - 4],
              [sx + stakeW * 0.5, bottomEdgeY - 4],
              [sx + stakeW * 0.42, bottomEdgeY + stakeH - tipH],
              [sx, bottomEdgeY + stakeH],
              [sx - stakeW * 0.42, bottomEdgeY + stakeH - tipH],
              [sx - stakeW * 0.5, bottomEdgeY - 4],
            ];
            return [[ring]];
          };
          if (cakeStakes === 'single') {
            allParts.push(makeStake(0));
          } else {
            const offset = Math.min(nameW * 0.28, 70);
            allParts.push(makeStake(-offset));
            allParts.push(makeStake(offset));
          }
        }

        // 6. True Boolean Union into ONE clean cut path!
        // Keep only the single main welded piece (drops any tiny floating islands like dotted zeros)
        const weldedAll = unionAllMultiPolygons(allParts);
        const polyArea = (ring: [number, number][]) => {
          let a = 0;
          for (let i = 0; i < ring.length; i++) {
            const [x1, y1] = ring[i];
            const [x2, y2] = ring[(i + 1) % ring.length];
            a += x1 * y2 - x2 * y1;
          }
          return Math.abs(a) * 0.5;
        };
        const welded: MultiPolygon =
          weldedAll.length > 1
            ? [
                weldedAll.reduce((best, cur) =>
                  polyArea(cur[0]) > polyArea(best[0]) ? cur : best
                ),
              ]
            : weldedAll;
        const bounds = getMultiPolygonBounds(welded);

        const targetWpt = Math.max(144, widthIn * PT_PER_INCH);
        const scale = targetWpt / Math.max(1, bounds.width);
        const finalWpt = bounds.width * scale;
        const finalHpt = bounds.height * scale;

        const scaledMp: MultiPolygon = welded.map((poly) =>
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
              label: `Grad Sign ${cleanName}`,
              widthPt: finalWpt,
              heightPt: finalHpt,
              engraveInnerSvg: '',
              cutInnerSvg: `<path d="${pathD}"/>`,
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
            <linearGradient id="gradBirch" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f3dfc1"/>
              <stop offset="50%" stop-color="#e4c392"/>
              <stop offset="100%" stop-color="#d2a86e"/>
            </linearGradient>
          </defs>
          <path d="${pathD}" fill="url(#gradBirch)" fill-rule="evenodd" stroke="#6b3d17" stroke-width="${Math.max(
          0.8,
          finalWpt * 0.0022
        ).toFixed(2)}" stroke-linejoin="round"/>
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setWoodPreviewSvg(woodSvg);
      } catch (err) {
        if (runId !== runCounterRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to build Grad Sign');
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [topText, gradName, bottomText, includeCap, cakeStakes, nameFontId, scriptFontId, extraFonts, widthIn]);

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
      setNameFontId(entry.id);
      setFontStatusMsg(`Added ${entry.label}`);
    } catch {
      setFontStatusMsg('Could not read that font file');
    } finally {
      e.target.value = '';
    }
  };

  const nameChoices = BUNDLED_GENERATOR_FONTS.filter((f) => NAME_FONT_IDS.includes(f.id));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      {/* Left Control Panel */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="space-y-2.5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Top Script
            </label>
            <input
              type="text"
              value={topText}
              onChange={(e) => setTopText(e.target.value)}
              placeholder="Congrats"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Graduate&apos;s Name
            </label>
            <input
              type="text"
              value={gradName}
              onChange={(e) => setGradName(e.target.value)}
              placeholder="ANTON"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-base font-bold uppercase tracking-wider text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Bottom Banner
            </label>
            <input
              type="text"
              value={bottomText}
              onChange={(e) => setBottomText(e.target.value)}
              placeholder="CLASS OF 2026"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm font-semibold uppercase text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Script Font */}
        <div className="pt-1 border-t border-zinc-800">
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Top Script Font
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {SCRIPT_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setScriptFontId(f.id)}
                style={{ fontFamily: `'${f.family}', cursive` }}
                className={`py-1.5 px-2 rounded-lg text-xs border truncate ${
                  scriptFontId === f.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Name Font */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Name Font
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
            {nameChoices.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setNameFontId(f.id)}
                style={{ fontFamily: `'${f.family}', sans-serif` }}
                className={`py-1.5 px-2 rounded-lg text-xs border truncate ${
                  nameFontId === f.id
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
              value={extraFonts.some((f) => f.id === nameFontId) ? nameFontId : ''}
              onChange={(e) => {
                if (e.target.value) setNameFontId(e.target.value);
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

        {/* Cap + Cake Topper Stakes + Width */}
        <div className="space-y-3 pt-2 border-t border-zinc-800">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCap}
                onChange={(e) => setIncludeCap(e.target.checked)}
                className="accent-amber-500"
              />
              Include Graduation Cap &amp; Tassel
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Sign vs. Cake Topper Stakes
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['none', 'Wall Sign'],
                  ['single', '1 Stake'],
                  ['double', '2 Stakes'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setCakeStakes(mode);
                    if (mode !== 'none' && widthIn > 7) setWidthIn(5.5);
                    if (mode === 'none' && widthIn < 7) setWidthIn(10.0);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    cakeStakes === mode
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Overall Width (inches)
              </label>
              <span className="text-[11px] text-zinc-400">Max C180: 17.5&quot;</span>
            </div>
            <NumericInput
              value={widthIn}
              onChange={setWidthIn}
              min={3}
              max={17.5}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
        </div>

        {/* Download */}
        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            const slug = gradName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'grad';
            downloadSvgFile(
              sheet.illustratorSvg,
              `grad-${cakeStakes === 'none' ? 'sign' : 'topper'}-${slug}.svg`
            );
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Welded Cutout SVG
        </button>
      </div>

      {/* Right Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[540px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Grad Sign / Cake Topper Preview</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setPreviewStyle('wood')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  previewStyle === 'wood' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Wood Cutout
              </button>
              <button
                type="button"
                onClick={() => setPreviewStyle('cutlines')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  previewStyle === 'cutlines' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Red Cutlines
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
            previewStyle === 'wood'
              ? 'bg-gradient-to-b from-stone-900 via-zinc-950 to-zinc-950 border-zinc-800'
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
              className="w-full max-w-[720px] max-h-[480px] flex items-center justify-center [&>svg]:max-h-[460px] [&>svg]:w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{
                __html: previewStyle === 'wood' ? woodPreviewSvg : sheet.previewSvg,
              }}
            />
          ) : (
            <p className="text-zinc-500 text-sm">Enter a graduate&apos;s name to build your sign.</p>
          )}
        </div>

        <p className="text-[11px] text-zinc-500 mt-3">
          Script, grad cap, bold name, bars, and optional cake stakes are all Boolean-welded into one clean <span className="text-red-400 font-semibold">0.001&quot; Red Cut</span> path.
        </p>
      </div>
    </div>
  );
}
