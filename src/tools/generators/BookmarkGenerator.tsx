import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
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
  type PackedSheetResult,
} from '../../lib/generatorEngine';

type MotifId = 'mountains' | 'star' | 'heart' | 'none';

function motifSvg(motif: MotifId, cx: number, yTop: number, size: number): string {
  const s = size / 100;
  const x = cx - size * 0.5;
  if (motif === 'mountains') {
    return `<g transform="translate(${x.toFixed(2)}, ${yTop.toFixed(2)}) scale(${s.toFixed(4)})">
      <path d="M6 82 L36 28 L56 62 L70 40 L94 82 Z" fill="none" stroke="#000000" stroke-width="5.5" stroke-linejoin="round"/>
      <path d="M26 46 L36 52 L45 44" fill="none" stroke="#000000" stroke-width="4" stroke-linecap="round"/>
      <circle cx="76" cy="22" r="9" fill="none" stroke="#000000" stroke-width="4.5"/>
    </g>`;
  }
  if (motif === 'star') {
    return `<g transform="translate(${x.toFixed(2)}, ${yTop.toFixed(2)}) scale(${s.toFixed(4)})">
      <polygon points="50,12 61,38 89,40 67,58 74,86 50,71 26,86 33,58 11,40 39,38" fill="none" stroke="#000000" stroke-width="5.5" stroke-linejoin="round"/>
    </g>`;
  }
  if (motif === 'heart') {
    return `<g transform="translate(${x.toFixed(2)}, ${yTop.toFixed(2)}) scale(${s.toFixed(4)})">
      <path d="M50 82 C20 62 12 42 20 28 C27 16 42 18 50 30 C58 18 73 16 80 28 C88 42 80 62 50 82 Z" fill="none" stroke="#000000" stroke-width="5.5"/>
    </g>`;
  }
  return '';
}

export default function BookmarkGenerator() {
  const [text, setText] = useState<string>('READ MORE BOOKS');
  const [fontId, setFontId] = useState<string>('bundled:pacifico');
  const [motif, setMotif] = useState<MotifId>('mountains');
  const [widthIn, setWidthIn] = useState<number>(2.0);
  const [heightIn, setHeightIn] = useState<number>(6.0);
  const [includeBorder, setIncludeBorder] = useState<boolean>(true);
  const [includeTasselHole, setIncludeTasselHole] = useState<boolean>(true);
  const [holeDiameterMm, setHoleDiameterMm] = useState<number>(5);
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
        const font = await loadBundledFont(fontId);
        if (runId !== runCounterRef.current) return;

        const W = Math.max(1.25, Math.min(3.0, widthIn)) * PT_PER_INCH;
        const H = Math.max(4.0, Math.min(9.0, heightIn)) * PT_PER_INCH;
        const rx = W * 0.16;
        const inset = W * 0.08;

        const holeR = holeDiameterMm * 0.5 * PT_PER_MM;
        const minHoleCy = (includeBorder ? inset : 0) + holeR + 4 * PT_PER_MM;
        const holeCx = W * 0.5;
        const holeCy = Math.max(W * 0.24, minHoleCy);

        const cutParts: string[] = [
          `<rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(2)}" rx="${rx.toFixed(
            2
          )}" ry="${rx.toFixed(2)}"/>`,
        ];
        if (includeTasselHole) {
          cutParts.push(
            `<circle cx="${holeCx.toFixed(2)}" cy="${holeCy.toFixed(2)}" r="${holeR.toFixed(2)}"/>`
          );
        }

        const engraveParts: string[] = [];
        if (includeBorder) {
          engraveParts.push(
            `<rect x="${inset.toFixed(2)}" y="${inset.toFixed(2)}" width="${(
              W -
              inset * 2
            ).toFixed(2)}" height="${(H - inset * 2).toFixed(2)}" rx="${(rx * 0.72).toFixed(
              2
            )}" ry="${(rx * 0.72).toFixed(2)}" fill="none" stroke="#000000" stroke-width="1.8"/>`
          );
        }

        const motifSize = W * 0.56;
        const motifTop = includeTasselHole ? holeCy + holeR + 14 : inset + 16;
        if (motif !== 'none') {
          engraveParts.push(motifSvg(motif, W * 0.5, motifTop, motifSize));
        }

        // Vertical rotated text down the length of the bookmark
        const cleanText = text.trim();
        if (cleanText) {
          const textTop = motif !== 'none' ? motifTop + motifSize + 14 : motifTop + 10;
          const availLen = Math.max(50, H - inset - textTop - 16);
          let fs = W * 0.36;
          let out = buildNormalizedTextOutline(font, cleanText, fs, 0.5);
          if (out.widthPt > availLen) {
            fs *= availLen / out.widthPt;
            out = buildNormalizedTextOutline(font, cleanText, fs, 0.4);
          }
          const cy = textTop + availLen * 0.5;
          if (out.pathD) {
            engraveParts.push(
              `<g transform="translate(${(W * 0.5).toFixed(2)}, ${cy.toFixed(
                2
              )}) rotate(90) translate(${(-out.widthPt * 0.5).toFixed(2)}, ${(
                -out.heightPt * 0.5
              ).toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
            );
          }
        }

        const packed = buildC180SheetSvg(
          [
            {
              label: 'Bookmark',
              widthPt: W,
              heightPt: H,
              engraveInnerSvg: engraveParts.join(''),
              cutInnerSvg: cutParts.join(''),
            },
          ],
          0.2,
          0.15
        );

        const pad = 12;
        const woodSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          W +
          pad * 2
        ).toFixed(2)} ${(H + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="bmWood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f3dfc1"/>
              <stop offset="100%" stop-color="#cfa265"/>
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(2)}" rx="${rx.toFixed(
          2
        )}" ry="${rx.toFixed(2)}" fill="url(#bmWood)" stroke="#6b3d17" stroke-width="1.8"/>
          ${
            includeTasselHole
              ? `<circle cx="${holeCx.toFixed(2)}" cy="${holeCy.toFixed(2)}" r="${holeR.toFixed(
                  2
                )}" fill="#18181b" stroke="#6b3d17" stroke-width="1"/>`
              : ''
          }
          <g>${engraveParts.join('').replace(/#000000/g, '#291507')}</g>
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setWoodPreviewSvg(woodSvg);
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [text, fontId, motif, widthIn, heightIn, includeBorder, includeTasselHole, holeDiameterMm]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Bookmark Text / Quote
          </label>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="READ MORE BOOKS"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-zinc-100"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Font
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { id: 'bundled:pacifico', label: 'Pacifico', family: 'GenPacifico' },
              { id: 'bundled:lobster', label: 'Lobster', family: 'GenLobster' },
              { id: 'bundled:great-vibes', label: 'Great Vibes', family: 'GenGreatVibes' },
              { id: 'bundled:graduate', label: 'Varsity', family: 'GenGraduate' },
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

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Top Motif
          </label>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['mountains', 'Mtn'],
                ['star', 'Star'],
                ['heart', 'Heart'],
                ['none', 'None'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMotif(id)}
                className={`py-1.5 rounded-lg text-xs font-semibold border ${
                  motif === id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                {label}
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
              min={1.25}
              max={3.0}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Height (in)</label>
            <NumericInput
              value={heightIn}
              onChange={setHeightIn}
              min={4.0}
              max={9.0}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeBorder}
              onChange={(e) => setIncludeBorder(e.target.checked)}
              className="accent-amber-500"
            />
            Engraved inner border
          </label>
          <HangingHoleSlider
            enabled={includeTasselHole}
            onEnabledChange={setIncludeTasselHole}
            holeDiameterMm={holeDiameterMm}
            onHoleDiameterMmChange={setHoleDiameterMm}
            checkboxLabel="Top Tassel Hole"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(sheet.illustratorSvg, `bookmark-${motif}.svg`);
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
            <BookOpen className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Wooden Bookmark Preview</span>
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
                Wood Look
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
          className={`flex-1 rounded-xl border p-6 flex items-center justify-center overflow-auto min-h-[400px] ${
            previewStyle === 'wood' ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-zinc-700'
          }`}
        >
          {sheet && (
            <div
              className="w-full max-w-[300px] max-h-[460px] flex items-center justify-center [&>svg]:max-h-[440px] [&>svg]:w-auto [&>svg]:h-full"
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
