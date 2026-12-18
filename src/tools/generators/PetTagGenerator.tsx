import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  PawPrint,
} from 'lucide-react';
import polygonClipping, { type MultiPolygon } from 'polygon-clipping';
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
  getMultiPolygonBounds,
  heartMultiPolygon,
  multiPolygonToSvgPathD,
  rectMultiPolygon,
  unionAllMultiPolygons,
} from '../../lib/booleanSvg';

type TagShape = 'bone' | 'circle' | 'heart';

function buildBoneMultiPolygon(w: number, h: number): MultiPolygon {
  const knobR = h * 0.29;
  const barH = h * 0.44;
  const leftX = knobR * 1.15;
  const rightX = w - knobR * 1.15;
  const topY = knobR * 1.05;
  const botY = h - knobR * 1.05;
  const bar = rectMultiPolygon(leftX, (h - barH) * 0.5, rightX - leftX, barH);
  return unionAllMultiPolygons([
    bar,
    circleMultiPolygon(leftX, topY, knobR, 36),
    circleMultiPolygon(leftX, botY, knobR, 36),
    circleMultiPolygon(rightX, topY, knobR, 36),
    circleMultiPolygon(rightX, botY, knobR, 36),
  ]);
}

export default function PetTagGenerator() {
  const [shape, setShape] = useState<TagShape>('bone');
  const [petName, setPetName] = useState<string>('SHARKY');
  const [includeBack, setIncludeBack] = useState<boolean>(true);
  const [backLine1, setBackLine1] = useState<string>('IF LOST CALL');
  const [backLine2, setBackLine2] = useState<string>('207-555-0192');
  const [fontId, setFontId] = useState<string>('bundled:luckiest-guy');
  const [widthIn, setWidthIn] = useState<number>(1.5);
  const [includeHangingHole, setIncludeHangingHole] = useState<boolean>(true);
  const [holeDiameterMm, setHoleDiameterMm] = useState<number>(3.5);
  const [includeCutOutline, setIncludeCutOutline] = useState<boolean>(true);
  const [previewStyle, setPreviewStyle] = useState<'wood' | 'vectors'>('wood');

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
      setGenerating(true);
      try {
        const [nameFont, backFont] = await Promise.all([
          loadBundledFont(fontId),
          loadBundledFont('bundled:anton'),
        ]);
        if (runId !== runCounterRef.current) return;

        const W = Math.max(1.0, Math.min(4.5, widthIn)) * PT_PER_INCH;
        const H = shape === 'bone' ? W * 0.56 : shape === 'heart' ? W * 0.92 : W;

        let baseMp: MultiPolygon;
        if (shape === 'bone') {
          baseMp = buildBoneMultiPolygon(W, H);
        } else if (shape === 'heart') {
          baseMp = heartMultiPolygon(W * 0.5, H * 0.5, W, H, 72);
        } else {
          baseMp = circleMultiPolygon(W * 0.5, H * 0.5, W * 0.5, 72);
        }

        // Top collar ring boss welded cleanly to top-center
        const holeR = holeDiameterMm * 0.5 * PT_PER_MM;
        const wallPt = 2.6 * PT_PER_MM;
        const bossOuterR = holeR + wallPt;
        const holeCx = W * 0.5;
        const holeCy =
          shape === 'bone'
            ? H * 0.28 - bossOuterR * 0.7
            : shape === 'heart'
            ? H * 0.14 - Math.max(0, holeR - 4) * 0.45
            : -bossOuterR * 0.35;

        const weldedOuter = includeHangingHole
          ? polygonClipping.union(baseMp, circleMultiPolygon(holeCx, holeCy, bossOuterR, 36))
          : baseMp;
        const bounds = getMultiPolygonBounds(weldedOuter);
        const tx = -bounds.minX;
        const ty = -bounds.minY;

        const outerD = multiPolygonToSvgPathD(weldedOuter, tx, ty);
        const finalHoleCx = holeCx + tx;
        const finalHoleCy = holeCy + ty;
        const holeCutSvg = includeHangingHole
          ? `<circle cx="${finalHoleCx.toFixed(2)}" cy="${finalHoleCy.toFixed(2)}" r="${holeR.toFixed(
              2
            )}"/>`
          : '';
        const cutBase = includeCutOutline ? `<path d="${outerD}"/>${holeCutSvg}` : '';

        // Front engraved name
        const cleanName = petName.trim();
        let frontEngrave = '';
        if (cleanName) {
          let fs = H * (shape === 'bone' ? 0.34 : 0.24);
          let out = buildNormalizedTextOutline(nameFont, cleanName, fs, 0.4);
          const maxW = W * (shape === 'bone' ? 0.62 : 0.72);
          if (out.widthPt > maxW) {
            fs *= maxW / out.widthPt;
            out = buildNormalizedTextOutline(nameFont, cleanName, fs, 0.3);
          }
          const nx = W * 0.5 + tx - out.widthPt * 0.5;
          const ny = H * (shape === 'heart' ? 0.48 : 0.52) + ty - out.heightPt * 0.5;
          frontEngrave = `<g transform="translate(${nx.toFixed(2)}, ${ny.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`;
        }

        // Optional Back side (phone number)
        let backEngrave = '';
        if (includeBack) {
          const lines = [backLine1.trim().toUpperCase(), backLine2.trim().toUpperCase()].filter(Boolean);
          const parts: string[] = [];
          const baseFs = H * (shape === 'bone' ? 0.16 : 0.13);
          const centerY = H * (shape === 'heart' ? 0.48 : 0.52) + ty;
          const step = baseFs * 1.25;
          const startY = centerY - ((lines.length - 1) * step) * 0.5;
          for (let i = 0; i < lines.length; i++) {
            let fs = baseFs;
            let out = buildNormalizedTextOutline(backFont, lines[i], fs, 0.5);
            const maxW = W * 0.62;
            if (out.widthPt > maxW) {
              fs *= maxW / out.widthPt;
              out = buildNormalizedTextOutline(backFont, lines[i], fs, 0.4);
            }
            const lx = W * 0.5 + tx - out.widthPt * 0.5;
            const ly = startY + i * step - out.heightPt * 0.5;
            parts.push(
              `<g transform="translate(${lx.toFixed(2)}, ${ly.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
            );
          }
          backEngrave = parts.join('');
        }

        const items: GeneratedLaserItem[] = [
          {
            label: 'Front',
            widthPt: bounds.width,
            heightPt: bounds.height,
            engraveInnerSvg: frontEngrave,
            cutInnerSvg: cutBase,
          },
        ];
        if (includeBack) {
          items.push({
            label: 'Back',
            widthPt: bounds.width,
            heightPt: bounds.height,
            engraveInnerSvg: backEngrave,
            cutInnerSvg: cutBase,
          });
        }

        const packed = buildC180SheetSvg(items, 0.25, 0.15);

        const pad = 12;
        const gap = 22;
        const totalPreviewW = includeBack ? bounds.width * 2 + gap : bounds.width;
        const woodSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          totalPreviewW +
          pad * 2
        ).toFixed(2)} ${(bounds.height + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="petWood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f3dfc1"/>
              <stop offset="100%" stop-color="#d4a76a"/>
            </linearGradient>
          </defs>
          <g>
            <path d="${outerD}" fill="url(#petWood)" stroke="#6b3d17" stroke-width="1.6"/>
            ${
              includeHangingHole
                ? `<circle cx="${finalHoleCx.toFixed(2)}" cy="${finalHoleCy.toFixed(2)}" r="${holeR.toFixed(2)}" fill="#18181b" stroke="#6b3d17" stroke-width="1"/>`
                : ''
            }
            <g fill="#231206">${frontEngrave}</g>
          </g>
          ${
            includeBack
              ? `<g transform="translate(${(bounds.width + gap).toFixed(2)}, 0)">
                  <path d="${outerD}" fill="url(#petWood)" stroke="#6b3d17" stroke-width="1.6"/>
                  ${
                    includeHangingHole
                      ? `<circle cx="${finalHoleCx.toFixed(2)}" cy="${finalHoleCy.toFixed(2)}" r="${holeR.toFixed(2)}" fill="#18181b" stroke="#6b3d17" stroke-width="1"/>`
                      : ''
                  }
                  <g fill="#231206">${backEngrave}</g>
                </g>`
              : ''
          }
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setWoodPreviewSvg(woodSvg);
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [shape, petName, includeBack, backLine1, backLine2, fontId, widthIn, includeHangingHole, holeDiameterMm, includeCutOutline]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Tag Shape
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['bone', 'Bone'],
                ['circle', 'Round'],
                ['heart', 'Heart'],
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

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Pet Name (Front)
          </label>
          <input
            type="text"
            value={petName}
            onChange={(e) => setPetName(e.target.value)}
            placeholder="SHARKY"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm font-bold text-zinc-100"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Name Font
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { id: 'bundled:luckiest-guy', label: 'Luckiest Guy', family: 'GenLuckiestGuy' },
              { id: 'bundled:lobster', label: 'Lobster', family: 'GenLobster' },
              { id: 'bundled:pacifico', label: 'Pacifico', family: 'GenPacifico' },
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

        <div className="space-y-2 pt-2 border-t border-zinc-800">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeBack}
              onChange={(e) => setIncludeBack(e.target.checked)}
              className="accent-amber-500"
            />
            Include Back Side (Contact Info)
          </label>
          {includeBack && (
            <div className="space-y-1.5">
              <input
                type="text"
                value={backLine1}
                onChange={(e) => setBackLine1(e.target.value)}
                placeholder="IF LOST CALL"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100"
              />
              <input
                type="text"
                value={backLine2}
                onChange={(e) => setBackLine2(e.target.value)}
                placeholder="207-555-0192"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs font-semibold text-zinc-100"
              />
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Tag Width (inches)
            </label>
            <div className="flex items-center gap-1">
              {[1.25, 1.5, 2.0].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setWidthIn(sz)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                    Math.abs(widthIn - sz) < 0.02
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {sz}&quot;
                </button>
              ))}
            </div>
          </div>
          <NumericInput
            value={widthIn}
            onChange={setWidthIn}
            min={0.75}
            max={4.5}
            className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
          />
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer mt-2">
            <input
              type="checkbox"
              checked={includeCutOutline}
              onChange={(e) => setIncludeCutOutline(e.target.checked)}
              className="accent-amber-500"
            />
            Include Red outer cutline <span className="text-zinc-500">(uncheck for anodized metal blanks)</span>
          </label>
        </div>

        <div className="pt-1 border-t border-zinc-800">
          <HangingHoleSlider
            enabled={includeHangingHole}
            onEnabledChange={setIncludeHangingHole}
            holeDiameterMm={holeDiameterMm}
            onHoleDiameterMmChange={setHoleDiameterMm}
            checkboxLabel="Top Collar Ring Hole"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            const slug = (petName.trim() || 'pet').toLowerCase().replace(/[^a-z0-9]+/g, '-');
            downloadSvgFile(sheet.illustratorSvg, `pet-tag-${shape}-${slug}.svg`);
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Illustrator SVG
        </button>
      </div>

      {/* Right Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[520px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <PawPrint className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Pet ID Tag / Keychain Preview</span>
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
                Wood Preview
              </button>
              <button
                type="button"
                onClick={() => setPreviewStyle('vectors')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  previewStyle === 'vectors' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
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
          className={`flex-1 rounded-xl border p-6 flex flex-col items-center justify-center relative overflow-auto min-h-[380px] ${
            previewStyle === 'wood' ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-zinc-700'
          }`}
        >
          {generating && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-zinc-900/90 text-amber-300 text-xs flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating...
            </div>
          )}
          {sheet && (
            <div
              className="w-full max-w-[660px] max-h-[420px] flex items-center justify-center [&>svg]:max-h-[400px] [&>svg]:w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{
                __html: previewStyle === 'wood' ? woodPreviewSvg : sheet.previewSvg,
              }}
            />
          )}
        </div>
        <p className="text-[11px] text-zinc-500 mt-3">
          Exports Front (and optional Back for double-sided engraving or two-layer glue-up) with exact 0.001pt Red cutlines and Black engrave text.
        </p>
      </div>
    </div>
  );
}
