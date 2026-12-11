import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Download,
  Loader2,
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

type CoasterShape = 'circle' | 'rounded-square' | 'hexagon';
type BorderStyle = 'double' | 'single' | 'dashed' | 'none';

function hexagonPoints(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return pts.join(' ');
}

export default function CoasterSetGenerator() {
  const [shape, setShape] = useState<CoasterShape>('circle');
  const [borderStyle, setBorderStyle] = useState<BorderStyle>('double');
  const [sizeIn, setSizeIn] = useState<number>(4.0);
  const [quantity, setQuantity] = useState<1 | 4 | 6>(4);
  const [includeCutOutline, setIncludeCutOutline] = useState<boolean>(true);

  const [topText, setTopText] = useState<string>('KEZAR LAKE');
  const [centerText, setCenterText] = useState<string>('S');
  const [bottomText, setBottomText] = useState<string>('MAINE · EST. 2026');
  const [centerFontId, setCenterFontId] = useState<string>('bundled:graduate');

  const [previewMaterial, setPreviewMaterial] = useState<'slate' | 'wood' | 'vectors'>('slate');

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);
  const [singlePreviewSvg, setSinglePreviewSvg] = useState<string>('');

  const runCounterRef = useRef(0);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      setGenerating(true);
      try {
        const [centerFont, subFont] = await Promise.all([
          loadBundledFont(centerFontId),
          loadBundledFont('bundled:anton'),
        ]);
        if (runId !== runCounterRef.current) return;

        const D = Math.max(2.5, Math.min(6.0, sizeIn)) * PT_PER_INCH;
        const cx = D * 0.5;
        const cy = D * 0.5;

        const makeShapeSvg = (inset: number, extraAttrs: string) => {
          if (shape === 'circle') {
            return `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(
              D * 0.5 -
              inset
            ).toFixed(2)}" ${extraAttrs}/>`;
          }
          if (shape === 'rounded-square') {
            const w = D - inset * 2;
            const rx = Math.max(4, w * 0.12);
            return `<rect x="${inset.toFixed(2)}" y="${inset.toFixed(2)}" width="${w.toFixed(
              2
            )}" height="${w.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${rx.toFixed(2)}" ${extraAttrs}/>`;
          }
          return `<polygon points="${hexagonPoints(cx, cy, D * 0.5 - inset)}" ${extraAttrs}/>`;
        };

        // Decorative border (engraved in #000000)
        const borderParts: string[] = [];
        const bInset = D * 0.065;
        if (borderStyle === 'single') {
          borderParts.push(makeShapeSvg(bInset, 'fill="none" stroke="#000000" stroke-width="2.6"'));
        } else if (borderStyle === 'double') {
          borderParts.push(makeShapeSvg(bInset, 'fill="none" stroke="#000000" stroke-width="2.6"'));
          borderParts.push(
            makeShapeSvg(bInset + D * 0.025, 'fill="none" stroke="#000000" stroke-width="1.2"')
          );
        } else if (borderStyle === 'dashed') {
          borderParts.push(
            makeShapeSvg(
              bInset,
              'fill="none" stroke="#000000" stroke-width="2.2" stroke-dasharray="6 4"'
            )
          );
        }

        // Top, Center, Bottom text outlines
        const textParts: string[] = [];
        const cleanTop = topText.trim().toUpperCase();
        const cleanCenter = centerText.trim();
        const cleanBottom = bottomText.trim().toUpperCase();

        if (cleanTop) {
          let fs = D * 0.082;
          let out = buildNormalizedTextOutline(subFont, cleanTop, fs, 1.4);
          const maxW = D * 0.62;
          if (out.widthPt > maxW) {
            fs *= maxW / out.widthPt;
            out = buildNormalizedTextOutline(subFont, cleanTop, fs, 1.0);
          }
          const tx = cx - out.widthPt * 0.5;
          const ty = D * 0.22 - out.heightPt * 0.5;
          textParts.push(
            `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
          );
        }

        if (cleanCenter) {
          const isSingleInitial = cleanCenter.length <= 2;
          let fs = D * (isSingleInitial ? 0.34 : 0.16);
          let out = buildNormalizedTextOutline(centerFont, cleanCenter, fs, 0.5);
          const maxW = D * 0.68;
          if (out.widthPt > maxW) {
            fs *= maxW / out.widthPt;
            out = buildNormalizedTextOutline(centerFont, cleanCenter, fs, 0.4);
          }
          const tx = cx - out.widthPt * 0.5;
          const ty = cy - out.heightPt * 0.5;
          textParts.push(
            `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
          );
        }

        if (cleanBottom) {
          let fs = D * 0.068;
          let out = buildNormalizedTextOutline(subFont, cleanBottom, fs, 1.2);
          const maxW = D * 0.62;
          if (out.widthPt > maxW) {
            fs *= maxW / out.widthPt;
            out = buildNormalizedTextOutline(subFont, cleanBottom, fs, 0.9);
          }
          const tx = cx - out.widthPt * 0.5;
          const ty = D * 0.78 - out.heightPt * 0.5;
          textParts.push(
            `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
          );
        }

        const engraveInner = `${borderParts.join('')}${textParts.join('')}`;
        const cutInner = includeCutOutline ? makeShapeSvg(0, '') : '';

        const items: GeneratedLaserItem[] = [];
        for (let i = 0; i < quantity; i++) {
          items.push({
            label: `Coaster ${i + 1}`,
            widthPt: D,
            heightPt: D,
            engraveInnerSvg: engraveInner,
            cutInnerSvg: cutInner,
          });
        }

        const packed = buildC180SheetSvg(items, 0.25, 0.15);

        // Realistic single-coaster slate or walnut preview
        const isSlate = previewMaterial === 'slate';
        const pad = 12;
        const previewEngrave = isSlate
          ? engraveInner.replace(/#000000/g, '#e4e4e7')
          : engraveInner.replace(/#000000/g, '#291507');
        const singleSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          D +
          pad * 2
        ).toFixed(2)} ${(D + pad * 2).toFixed(2)}" width="100%" height="100%">
          ${makeShapeSvg(
            0,
            `fill="${isSlate ? '#27272a' : '#d8ae74'}" stroke="${
              isSlate ? '#52525b' : '#6b3d17'
            }" stroke-width="2.5"`
          )}
          ${previewEngrave}
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setSinglePreviewSvg(singleSvg);
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [
    shape,
    borderStyle,
    sizeIn,
    quantity,
    includeCutOutline,
    topText,
    centerText,
    bottomText,
    centerFontId,
    previewMaterial,
  ]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        {/* Shape */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Coaster Shape
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['circle', 'Round'],
                ['rounded-square', 'Square'],
                ['hexagon', 'Hexagon'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setShape(id)}
                className={`py-1.5 rounded-lg text-xs font-semibold border ${
                  shape === id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Text Lines */}
        <div className="space-y-2">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Top Text
            </label>
            <input
              type="text"
              value={topText}
              onChange={(e) => setTopText(e.target.value)}
              placeholder="KEZAR LAKE"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Center Monogram or Name
            </label>
            <input
              type="text"
              value={centerText}
              onChange={(e) => setCenterText(e.target.value)}
              placeholder="S"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm font-bold text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Bottom Text
            </label>
            <input
              type="text"
              value={bottomText}
              onChange={(e) => setBottomText(e.target.value)}
              placeholder="MAINE · EST. 2026"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm text-zinc-100"
            />
          </div>
        </div>

        {/* Center Font */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Center Style Font
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { id: 'bundled:graduate', label: 'Varsity Bold', family: 'GenGraduate' },
              { id: 'bundled:lobster', label: 'Lobster', family: 'GenLobster' },
              { id: 'bundled:pacifico', label: 'Pacifico', family: 'GenPacifico' },
              { id: 'bundled:anton', label: 'Anton', family: 'GenAnton' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCenterFontId(f.id)}
                style={{ fontFamily: `'${f.family}', sans-serif` }}
                className={`py-1.5 px-2 rounded-lg text-xs border ${
                  centerFontId === f.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Border Style */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Engraved Border
          </label>
          <div className="grid grid-cols-4 gap-1">
            {(['double', 'single', 'dashed', 'none'] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBorderStyle(b)}
                className={`py-1.5 rounded-lg text-xs font-semibold capitalize border ${
                  borderStyle === b
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        </div>

        {/* Size + Quantity + Cut toggle */}
        <div className="space-y-3 pt-2 border-t border-zinc-800">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Diameter (in)
              </label>
              <NumericInput
                value={sizeIn}
                onChange={setSizeIn}
                min={2.5}
                max={6.0}
                className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Sheet Qty
              </label>
              <div className="grid grid-cols-3 gap-1">
                {([1, 4, 6] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuantity(q)}
                    className={`py-1.5 rounded-lg text-xs font-bold border ${
                      quantity === q
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {q}-up
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeCutOutline}
              onChange={(e) => setIncludeCutOutline(e.target.checked)}
              className="accent-amber-500"
            />
            Include Red outer cutline <span className="text-zinc-500">(uncheck for pre-cut slate coasters)</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(sheet.illustratorSvg, `coasters-${quantity}up-${shape}.svg`);
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download {quantity}-Up Illustrator SVG
        </button>
      </div>

      {/* Right Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[540px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <CircleDot className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Coaster Set Preview</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
              {(
                [
                  ['slate', 'Slate Look'],
                  ['wood', 'Wood Look'],
                  ['vectors', `${quantity}-Up Sheet`],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPreviewMaterial(m)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold ${
                    previewMaterial === m ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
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
          className={`flex-1 rounded-xl border p-6 flex flex-col items-center justify-center relative overflow-auto min-h-[420px] ${
            previewMaterial === 'vectors'
              ? 'bg-white border-zinc-700'
              : 'bg-zinc-950 border-zinc-800'
          }`}
        >
          {generating && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-zinc-900/90 text-amber-300 text-xs flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating...
            </div>
          )}
          {sheet && (
            <div
              className="w-full max-w-[680px] max-h-[460px] flex items-center justify-center [&>svg]:max-h-[440px] [&>svg]:w-auto [&>svg]:h-full"
              dangerouslySetInnerHTML={{
                __html: previewMaterial === 'vectors' ? sheet.previewSvg : singlePreviewSvg,
              }}
            />
          )}
        </div>
        <p className="text-[11px] text-zinc-500 mt-3">
          Switch to <strong>{quantity}-Up Sheet</strong> above to see your full C180 bed layout. Great for 4&quot; slate coasters, cork, or walnut sets!
        </p>
      </div>
    </div>
  );
}
