import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cake,
  CheckCircle2,
  Download,
  Loader2,
} from 'lucide-react';
import type { MultiPolygon, Ring } from 'polygon-clipping';
import NumericInput from '../../components/NumericInput';
import {
  PT_PER_INCH,
  buildC180SheetSvg,
  downloadSvgFile,
  loadBundledFont,
  preloadAllBundledFonts,
  type PackedSheetResult,
} from '../../lib/generatorEngine';
import {
  getMultiPolygonBounds,
  multiPolygonToSvgPathD,
  rectMultiPolygon,
  textToMultiPolygonPt,
  unionAllMultiPolygons,
} from '../../lib/booleanSvg';

const PRESETS = [
  { label: 'Mr & Mrs', line1: 'Mr & Mrs', line2: 'SHEPARD' },
  { label: 'Birthday', line1: 'Happy Birthday', line2: 'MAYA' },
  { label: 'Anniversary', line1: '50 Years', line2: 'TOGETHER' },
  { label: 'Cheers', line1: 'Cheers to', line2: '40 YEARS' },
];

export default function CakeTopperGenerator() {
  const [line1, setLine1] = useState<string>('Mr & Mrs');
  const [line2, setLine2] = useState<string>('SHEPARD');
  const [scriptFontId, setScriptFontId] = useState<string>('bundled:lobster');
  const [stakes, setStakes] = useState<'single' | 'double' | 'none'>('double');
  const [widthIn, setWidthIn] = useState<number>(6.0);
  const [previewStyle, setPreviewStyle] = useState<'wood' | 'cutlines'>('wood');

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);
  const [woodPreviewSvg, setWoodPreviewSvg] = useState<string>('');

  const runCounterRef = useRef(0);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      const c1 = line1.trim();
      const c2 = line2.trim().toUpperCase();
      if (!c1 && !c2) {
        setSheet(null);
        return;
      }
      setGenerating(true);
      try {
        const [scriptFont, boldFont] = await Promise.all([
          loadBundledFont(scriptFontId),
          loadBundledFont('bundled:anton'),
        ]);
        if (runId !== runCounterRef.current) return;

        const parts: MultiPolygon[] = [];
        let mainW = 220;
        let bottomY = 0;

        if (c2) {
          const placed2 = textToMultiPolygonPt(boldFont, c2, 0, 0, 92, 1.5);
          parts.push(placed2.mp);
          mainW = Math.max(160, placed2.widthPt);
          const barW = mainW + 14;
          // Base weld bar under bold line
          parts.push(rectMultiPolygon(-barW * 0.5, placed2.maxY - 4, barW, 8.5));
          bottomY = placed2.maxY + 4.5;

          if (c1) {
            const ref1 = textToMultiPolygonPt(scriptFont, c1, 0, 0, 100, 0);
            const fs1 = Math.min(76, Math.max(38, ((barW * 1.15) / Math.max(10, ref1.widthPt)) * 100));
            // Measure cap-only reference ('H') so descenders ('p', 'y', 'g') don't push the baseline too high!
            const capRef = textToMultiPolygonPt(scriptFont, 'H', 0, 0, fs1, 0);
            const placed1 = textToMultiPolygonPt(scriptFont, c1, 0, 0, fs1, 0);
            // Position script so the main letter baseline sits squarely inside the top weld bar
            const scriptShiftY = placed2.minY - capRef.heightPt * 0.42 - (placed1.minY + capRef.heightPt * 0.5);
            const placed1Shifted = textToMultiPolygonPt(scriptFont, c1, 0, scriptShiftY, fs1, 0);
            parts.push(placed1Shifted.mp);
            // Full-width top weld bar spanning BOTH the script and the bold name so every single letter (including H and y!) welds solidly
            const bridgeMinX = Math.min(placed2.minX, placed1Shifted.minX);
            const bridgeMaxX = Math.max(placed2.maxX, placed1Shifted.maxX);
            parts.push(rectMultiPolygon(bridgeMinX, placed2.minY - 4, bridgeMaxX - bridgeMinX, 8.5));
          }
        } else if (c1) {
          const placed1 = textToMultiPolygonPt(scriptFont, c1, 0, 0, 96, 0);
          parts.push(placed1.mp);
          mainW = placed1.widthPt;
          parts.push(rectMultiPolygon(-mainW * 0.45, placed1.maxY - 4, mainW * 0.9, 8.5));
          bottomY = placed1.maxY + 4.5;
        }

        // Pointed cake stakes
        if (stakes !== 'none') {
          const stakeW = 10.5;
          const stakeH = 135;
          const tipH = 22;
          const makeStake = (sx: number): MultiPolygon => {
            const ring: Ring = [
              [sx - stakeW * 0.5, bottomY - 4],
              [sx + stakeW * 0.5, bottomY - 4],
              [sx + stakeW * 0.4, bottomY + stakeH - tipH],
              [sx, bottomY + stakeH],
              [sx - stakeW * 0.4, bottomY + stakeH - tipH],
              [sx - stakeW * 0.5, bottomY - 4],
            ];
            return [[ring]];
          };
          if (stakes === 'single') {
            parts.push(makeStake(0));
          } else {
            const off = Math.min(mainW * 0.28, 72);
            parts.push(makeStake(-off));
            parts.push(makeStake(off));
          }
        }

        // Boolean union + keep single main connected piece (zero loose islands!)
        const weldedAll = unionAllMultiPolygons(parts);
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
            ? [weldedAll.reduce((b, c) => (polyArea(c[0]) > polyArea(b[0]) ? c : b))]
            : weldedAll;

        const bounds = getMultiPolygonBounds(welded);
        const targetW = Math.max(3.5, Math.min(14, widthIn)) * PT_PER_INCH;
        const scale = targetW / Math.max(1, bounds.width);
        const finalW = bounds.width * scale;
        const finalH = bounds.height * scale;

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
              label: 'Cake Topper',
              widthPt: finalW,
              heightPt: finalH,
              engraveInnerSvg: '',
              cutInnerSvg: `<path d="${pathD}"/>`,
            },
          ],
          0.2,
          0.15
        );

        const pad = 14;
        const woodSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          finalW +
          pad * 2
        ).toFixed(2)} ${(finalH + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="ctGold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f7e3b5"/>
              <stop offset="50%" stop-color="#e5be6d"/>
              <stop offset="100%" stop-color="#c9973e"/>
            </linearGradient>
          </defs>
          <path d="${pathD}" fill="url(#ctGold)" fill-rule="evenodd" stroke="#78350f" stroke-width="1.2"/>
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setWoodPreviewSvg(woodSvg);
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 160);

    return () => window.clearTimeout(timer);
  }, [line1, line2, scriptFontId, stakes, widthIn]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Quick Presets
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setLine1(p.line1);
                  setLine2(p.line2);
                }}
                className="py-1.5 px-2 rounded-lg text-xs font-semibold bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Top Script Line
            </label>
            <input
              type="text"
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              placeholder="Mr & Mrs"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Bottom Name / Milestone
            </label>
            <input
              type="text"
              value={line2}
              onChange={(e) => setLine2(e.target.value)}
              placeholder="SHEPARD"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm font-bold uppercase text-zinc-100"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Script Font
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'bundled:lobster', label: 'Lobster', family: 'GenLobster' },
              { id: 'bundled:pacifico', label: 'Pacifico', family: 'GenPacifico' },
              { id: 'bundled:great-vibes', label: 'Great Vibes', family: 'GenGreatVibes' },
            ].map((f) => (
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

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Width (in)</label>
            <NumericInput
              value={widthIn}
              onChange={setWidthIn}
              min={3.5}
              max={14}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Stakes</label>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['single', '1'],
                  ['double', '2'],
                  ['none', '0'],
                ] as const
              ).map(([s, lbl]) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStakes(s)}
                  className={`py-1.5 rounded-lg text-xs font-bold border ${
                    stakes === s
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(sheet.illustratorSvg, `cake-topper-${(line2 || line1).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`);
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Welded Cutout SVG
        </button>
      </div>

      {/* Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[520px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Cake className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Cake Topper / Event Sign Preview</span>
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
                Gold / Wood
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
          className={`flex-1 rounded-xl border p-6 flex items-center justify-center overflow-auto min-h-[400px] ${
            previewStyle === 'wood' ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-zinc-700'
          }`}
        >
          {sheet && (
            <div
              className="w-full max-w-[540px] max-h-[460px] flex items-center justify-center [&>svg]:max-h-[440px] [&>svg]:w-auto [&>svg]:h-full"
              dangerouslySetInnerHTML={{
                __html: previewStyle === 'wood' ? woodPreviewSvg : sheet.previewSvg,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
