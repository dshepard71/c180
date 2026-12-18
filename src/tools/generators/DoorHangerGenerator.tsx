import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Home,
  Loader2,
} from 'lucide-react';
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
export default function DoorHangerGenerator() {
  const [mainScript, setMainScript] = useState<string>('Welcome');
  const [subLine, setSubLine] = useState<string>('THE SHEPARD FAMILY');
  const [scriptFontId, setScriptFontId] = useState<string>('bundled:lobster');
  const [diameterIn, setDiameterIn] = useState<number>(11.0);
  const [includeHangingHoles, setIncludeHangingHoles] = useState<boolean>(true);
  const [holeDiameterMm, setHoleDiameterMm] = useState<number>(5);
  const [layerMode, setLayerMode] = useState<'2-layer' | '1-layer'>('2-layer');
  const [previewStyle, setPreviewStyle] = useState<'assembled' | 'sheet'>('assembled');

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);
  const [assembledSvg, setAssembledSvg] = useState<string>('');

  const runCounterRef = useRef(0);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      setGenerating(true);
      try {
        const [scriptFont, subFont] = await Promise.all([
          loadBundledFont(scriptFontId),
          loadBundledFont('bundled:anton'),
        ]);
        if (runId !== runCounterRef.current) return;

        const D = Math.max(5.0, Math.min(11.5, diameterIn)) * PT_PER_INCH;
        const R = D * 0.5;
        const cx = R;
        const cy = R;

        // Top twin twine hanging holes at +/- 22 deg from top
        const holeR = holeDiameterMm * 0.5 * PT_PER_MM;
        const maxSafeRingR = R - holeR - 4 * PT_PER_MM;
        const holeRingR = Math.min(R * 0.87, maxSafeRingR);
        const a1 = -Math.PI / 2 - 0.34;
        const a2 = -Math.PI / 2 + 0.34;
        const h1x = cx + Math.cos(a1) * holeRingR;
        const h1y = cy + Math.sin(a1) * holeRingR;
        const h2x = cx + Math.cos(a2) * holeRingR;
        const h2y = cy + Math.sin(a2) * holeRingR;

        const holesCut = includeHangingHoles
          ? `<circle cx="${h1x.toFixed(2)}" cy="${h1y.toFixed(2)}" r="${holeR.toFixed(
              2
            )}"/><circle cx="${h2x.toFixed(2)}" cy="${h2y.toFixed(2)}" r="${holeR.toFixed(2)}"/>`
          : '';

        const outerCircleCut = `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${R.toFixed(2)}"/>`;

        // Engraved decorative inner ring + divider line
        const innerRing = `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(R * 0.91).toFixed(
          2
        )}" fill="none" stroke="#000000" stroke-width="2.2"/>`;

        // Main script ("Welcome")
        let scriptPathPositioned = '';
        let scriptCutW = 0;
        let scriptCutH = 0;
        let scriptLocalPath = '';
        if (mainScript.trim()) {
          let fs = D * 0.24;
          let out = buildNormalizedTextOutline(scriptFont, mainScript.trim(), fs, 0);
          if (out.widthPt > D * 0.78) {
            fs *= (D * 0.78) / out.widthPt;
            out = buildNormalizedTextOutline(scriptFont, mainScript.trim(), fs, 0);
          }
          scriptCutW = out.widthPt;
          scriptCutH = out.heightPt;
          scriptLocalPath = out.pathD;
          const sx = cx - out.widthPt * 0.5;
          const sy = cy - (subLine.trim() ? out.heightPt * 0.72 : out.heightPt * 0.5);
          scriptPathPositioned = `<g transform="translate(${sx.toFixed(2)}, ${sy.toFixed(
            2
          )})"><path d="${out.pathD}"/></g>`;
        }

        // Subtitle ("THE SHEPARD FAMILY")
        let subEngrave = '';
        if (subLine.trim()) {
          let fs = D * 0.068;
          let out = buildNormalizedTextOutline(subFont, subLine.trim().toUpperCase(), fs, 1.8);
          if (out.widthPt > D * 0.7) {
            fs *= (D * 0.7) / out.widthPt;
            out = buildNormalizedTextOutline(subFont, subLine.trim().toUpperCase(), fs, 1.2);
          }
          const bx = cx - out.widthPt * 0.5;
          const by = cy + D * 0.16 - out.heightPt * 0.5;
          subEngrave = `<g transform="translate(${bx.toFixed(2)}, ${by.toFixed(
            2
          )})"><path d="${out.pathD}" fill="#000000"/></g>`;
        }

        const items: GeneratedLaserItem[] = [];
        if (layerMode === '2-layer') {
          // Piece 1: Round Sign Backer (with decorative ring + engraved subtitle)
          items.push({
            label: 'Round Sign Backer',
            widthPt: D,
            heightPt: D,
            engraveInnerSvg: `${innerRing}${subEngrave}`,
            cutInnerSvg: `${outerCircleCut}${holesCut}`,
          });
          // Piece 2: 3D Raised Script Letters (cut out from 1/8" white/maple ply to glue on!)
          if (scriptLocalPath) {
            items.push({
              label: '3D Cutout Script',
              widthPt: scriptCutW,
              heightPt: scriptCutH,
              engraveInnerSvg: '',
              cutInnerSvg: `<path d="${scriptLocalPath}"/>`,
            });
          }
        } else {
          items.push({
            label: '1-Layer Door Hanger',
            widthPt: D,
            heightPt: D,
            engraveInnerSvg: `${innerRing}${scriptPathPositioned.replace('<path', '<path fill="#000000"')}${subEngrave}`,
            cutInnerSvg: `${outerCircleCut}${holesCut}`,
          });
        }

        const packed = buildC180SheetSvg(items, 0.25, 0.15);

        const pad = 14;
        const preview = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          D +
          pad * 2
        ).toFixed(2)} ${(D + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="dhWalnut" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#6b4428"/>
              <stop offset="100%" stop-color="#3f2514"/>
            </linearGradient>
          </defs>
          <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${R.toFixed(
          2
        )}" fill="url(#dhWalnut)" stroke="#241308" stroke-width="2.5"/>
          <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(R * 0.91).toFixed(
          2
        )}" fill="none" stroke="#e7c89a" stroke-width="2" opacity="0.65"/>
          ${
            includeHangingHoles
              ? `<circle cx="${h1x.toFixed(2)}" cy="${h1y.toFixed(2)}" r="${holeR.toFixed(
                  2
                )}" fill="#09090b"/><circle cx="${h2x.toFixed(2)}" cy="${h2y.toFixed(
                  2
                )}" r="${holeR.toFixed(2)}" fill="#09090b"/>`
              : ''
          }
          <g fill="${layerMode === '2-layer' ? '#faf5ee' : '#e7c89a'}" stroke="${
          layerMode === '2-layer' ? '#78350f' : 'none'
        }" stroke-width="1.2">${scriptPathPositioned}</g>
          <g>${subEngrave.replace(/#000000/g, '#f0d5a8')}</g>
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setAssembledSvg(preview);
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [mainScript, subLine, scriptFontId, diameterIn, includeHangingHoles, holeDiameterMm, layerMode]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Main Script Greeting
          </label>
          <input
            type="text"
            value={mainScript}
            onChange={(e) => setMainScript(e.target.value)}
            placeholder="Welcome"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-zinc-100"
          />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Bottom Family / Camp Line
          </label>
          <input
            type="text"
            value={subLine}
            onChange={(e) => setSubLine(e.target.value)}
            placeholder="THE SHEPARD FAMILY"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm uppercase text-zinc-100"
          />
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

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Sign Construction
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setLayerMode('2-layer')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold border ${
                layerMode === '2-layer'
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              3D 2-Layer Sign
              <span className="block text-[10px] font-normal opacity-80">Backer + Cutout Script</span>
            </button>
            <button
              type="button"
              onClick={() => setLayerMode('1-layer')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold border ${
                layerMode === '1-layer'
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              1-Layer Engraved
              <span className="block text-[10px] font-normal opacity-80">All Engraved on 1 Round</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Round Diameter (in · max 11.5&quot; for C180)
          </label>
          <NumericInput
            value={diameterIn}
            onChange={setDiameterIn}
            min={5.0}
            max={11.5}
            className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
          />
        </div>

        <HangingHoleSlider
          enabled={includeHangingHoles}
          onEnabledChange={setIncludeHangingHoles}
          holeDiameterMm={holeDiameterMm}
          onHoleDiameterMmChange={setHoleDiameterMm}
          checkboxLabel="Twin Top Twine Hanging Holes"
        />

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(sheet.illustratorSvg, `door-hanger-${layerMode}.svg`);
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Illustrator SVG
        </button>
      </div>

      {/* Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[520px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Home className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Round Welcome Sign Preview</span>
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
                  <AlertTriangle className="w-3.5 h-3.5" /> Split onto 2 sheets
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
            previewStyle === 'assembled' ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-zinc-700'
          }`}
        >
          {sheet && (
            <div
              className="w-full max-w-[680px] max-h-[460px] flex items-center justify-center [&>svg]:max-h-[440px] [&>svg]:w-auto [&>svg]:h-full"
              dangerouslySetInnerHTML={{
                __html: previewStyle === 'assembled' ? assembledSvg : sheet.previewSvg,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
