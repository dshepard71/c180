import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Sprout,
} from 'lucide-react';
import NumericInput from '../../components/NumericInput';
import {
  PT_PER_INCH,
  buildC180SheetSvg,
  buildNormalizedTextOutline,
  downloadSvgFile,
  loadBundledFont,
  preloadAllBundledFonts,
  type GeneratedLaserItem,
  type PackedSheetResult,
} from '../../lib/generatorEngine';

const DEFAULT_PLANTS = `Basil
Tomatoes
Rosemary
Mint
Peppers
Thyme`;

export default function PlantStakeGenerator() {
  const [plantsText, setPlantsText] = useState<string>(DEFAULT_PLANTS);
  const [fontId, setFontId] = useState<string>('bundled:lobster');
  const [stakeWidthIn, setStakeWidthIn] = useState<number>(1.0);
  const [stakeLengthIn, setStakeLengthIn] = useState<number>(5.5);
  const [includeLeaf, setIncludeLeaf] = useState<boolean>(true);

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);

  const runCounterRef = useRef(0);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  const plantsList = useMemo(
    () =>
      plantsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    [plantsText]
  );

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      if (plantsList.length === 0) {
        setSheet(null);
        return;
      }
      setGenerating(true);
      try {
        const font = await loadBundledFont(fontId);
        if (runId !== runCounterRef.current) return;

        const W = Math.max(0.65, Math.min(2.0, stakeWidthIn)) * PT_PER_INCH;
        const H = Math.max(3.5, Math.min(10.0, stakeLengthIn)) * PT_PER_INCH;
        const topR = W * 0.5;
        const tipH = W * 0.9;
        const neckY = H - tipH;

        // Clean pointed garden stake with rounded top & pointed tip
        const stakeCutPath = `M 0 ${topR.toFixed(2)} A ${topR.toFixed(2)} ${topR.toFixed(
          2
        )} 0 0 1 ${W.toFixed(2)} ${topR.toFixed(2)} L ${W.toFixed(2)} ${neckY.toFixed(
          2
        )} L ${(W * 0.5).toFixed(2)} ${H.toFixed(2)} L 0 ${neckY.toFixed(2)} Z`;

        const leafSize = W * 0.52;
        const leafSvg = includeLeaf
          ? `<g transform="translate(${(W * 0.5 - leafSize * 0.5).toFixed(2)}, ${(
              topR * 0.35
            ).toFixed(2)}) scale(${(leafSize / 100).toFixed(4)})">
              <path d="M50 88 C20 70 16 32 50 10 C84 32 80 70 50 88 Z" fill="none" stroke="#000000" stroke-width="6"/>
              <path d="M50 86 L50 24 M50 56 L34 44 M50 68 L66 56 M50 42 L64 32" fill="none" stroke="#000000" stroke-width="4.5" stroke-linecap="round"/>
            </g>`
          : '';

        const textTopStart = includeLeaf ? topR * 0.35 + leafSize + 10 : topR * 0.5;
        const availTextLen = Math.max(40, neckY - textTopStart - 16);

        const items: GeneratedLaserItem[] = [];
        for (const name of plantsList) {
          let fs = W * 0.48;
          let out = buildNormalizedTextOutline(font, name, fs, 0.4);
          if (out.widthPt > availTextLen) {
            fs *= availTextLen / out.widthPt;
            out = buildNormalizedTextOutline(font, name, fs, 0.3);
          }
          // Rotate text 90 degrees clockwise so it reads cleanly down the stake!
          const cx = W * 0.5;
          const cy = textTopStart + availTextLen * 0.5;
          const textSvg = out.pathD
            ? `<g transform="translate(${cx.toFixed(2)}, ${cy.toFixed(
                2
              )}) rotate(90) translate(${(-out.widthPt * 0.5).toFixed(2)}, ${(
                -out.heightPt * 0.5
              ).toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
            : '';

          items.push({
            label: name,
            widthPt: W,
            heightPt: H,
            engraveInnerSvg: `${leafSvg}${textSvg}`,
            cutInnerSvg: `<path d="${stakeCutPath}"/>`,
          });
        }

        const packed = buildC180SheetSvg(items, 0.16, 0.15);
        if (runId !== runCounterRef.current) return;
        setSheet(packed);
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [plantsList, fontId, stakeWidthIn, stakeLengthIn, includeLeaf]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Herbs / Plants <span className="font-normal text-zinc-500">(one per line)</span>
            </label>
            <span className="text-[11px] font-semibold text-emerald-400">
              {plantsList.length} stakes
            </span>
          </div>
          <textarea
            value={plantsText}
            onChange={(e) => setPlantsText(e.target.value)}
            rows={6}
            placeholder={'Basil\nTomatoes\nRosemary'}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 resize-y"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Label Font
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { id: 'bundled:lobster', label: 'Lobster', family: 'GenLobster' },
              { id: 'bundled:pacifico', label: 'Pacifico', family: 'GenPacifico' },
              { id: 'bundled:graduate', label: 'Varsity', family: 'GenGraduate' },
              { id: 'bundled:anton', label: 'Anton', family: 'GenAnton' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFontId(f.id)}
                style={{ fontFamily: `'${f.family}', sans-serif` }}
                className={`py-1.5 px-2 rounded-lg text-xs border ${
                  fontId === f.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Width (in)</label>
            <NumericInput
              value={stakeWidthIn}
              onChange={setStakeWidthIn}
              min={0.65}
              max={2.0}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Length (in)</label>
            <NumericInput
              value={stakeLengthIn}
              onChange={setStakeLengthIn}
              min={3.5}
              max={10.0}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeLeaf}
            onChange={(e) => setIncludeLeaf(e.target.checked)}
            className="accent-amber-500"
          />
          Include engraved herb leaf icon at top
        </label>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(sheet.illustratorSvg, `garden-stakes-${plantsList.length}.svg`);
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Batch Stakes SVG
        </button>
      </div>

      {/* Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[520px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Sprout className="w-4 h-4 text-emerald-400" />
            <span className="text-sm font-bold text-zinc-100">Garden Herb &amp; Plant Stakes Preview</span>
          </div>
          {sheet && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 font-mono">
                {sheet.sheetWidthIn.toFixed(2)}&quot; × {sheet.sheetHeightIn.toFixed(2)}&quot;
              </span>
              {sheet.exceedsC180Bed ? (
                <span className="px-2 py-1 rounded-full bg-red-500/20 text-red-300 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Exceeds C180
                </span>
              ) : (
                <span className="px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-300 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Fits C180
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex-1 rounded-xl bg-white border border-zinc-700 p-6 flex items-center justify-center overflow-auto min-h-[400px]">
          {sheet ? (
            <div
              className="w-full max-w-[740px] max-h-[460px] flex items-center justify-center [&>svg]:max-h-[440px] [&>svg]:w-auto [&>svg]:h-full"
              dangerouslySetInnerHTML={{ __html: sheet.previewSvg }}
            />
          ) : (
            <p className="text-zinc-400 text-sm">Enter plant names on the left to generate a batch of stakes.</p>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 mt-3">
          Great spring farmers-market seller! Cut from 1/8&quot; cedar or birch ply and bundle 6 stakes with twine.
        </p>
      </div>
    </div>
  );
}
