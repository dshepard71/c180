import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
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

export default function LuggageTagGenerator() {
  const [frontTitle, setFrontTitle] = useState<string>('SHEPARD');
  const [frontSub, setFrontSub] = useState<string>('BROWNFIELD, MAINE');
  const [includeBack, setIncludeBack] = useState<boolean>(true);
  const [backName, setBackName] = useState<string>('David Shepard');
  const [backPhone, setBackPhone] = useState<string>('207-555-0192');
  const [backEmail, setBackEmail] = useState<string>('shepscw.web.app');

  const [widthIn, setWidthIn] = useState<number>(2.25);
  const [heightIn, setHeightIn] = useState<number>(3.75);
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
        const [titleFont, bodyFont] = await Promise.all([
          loadBundledFont('bundled:graduate'),
          loadBundledFont('bundled:anton'),
        ]);
        if (runId !== runCounterRef.current) return;

        const W = Math.max(1.75, Math.min(3.5, widthIn)) * PT_PER_INCH;
        const H = Math.max(2.75, Math.min(5.5, heightIn)) * PT_PER_INCH;
        const rx = W * 0.14;

        // Top luggage strap slot
        const slotW = W * 0.44;
        const slotH = 12;
        const slotX = (W - slotW) * 0.5;
        const slotY = H * 0.08;

        const cutBase = `<rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(
          2
        )}" rx="${rx.toFixed(2)}" ry="${rx.toFixed(2)}"/><rect x="${slotX.toFixed(
          2
        )}" y="${slotY.toFixed(2)}" width="${slotW.toFixed(2)}" height="${slotH.toFixed(
          2
        )}" rx="6" ry="6"/>`;

        const inset = W * 0.07;
        const borderRect = `<rect x="${inset.toFixed(2)}" y="${(slotY + slotH + 12).toFixed(
          2
        )}" width="${(W - inset * 2).toFixed(2)}" height="${(
          H -
          (slotY + slotH + 12) -
          inset
        ).toFixed(2)}" rx="${(rx * 0.6).toFixed(2)}" ry="${(rx * 0.6).toFixed(
          2
        )}" fill="none" stroke="#000000" stroke-width="1.8"/>`;

        // Front engraving
        const frontParts: string[] = [borderRect];
        const bodyTop = slotY + slotH + 12;
        const bodyH = H - bodyTop - inset;
        const bodyCy = bodyTop + bodyH * 0.5;

        if (frontTitle.trim()) {
          let fs = W * 0.2;
          let out = buildNormalizedTextOutline(titleFont, frontTitle.trim().toUpperCase(), fs, 0.8);
          if (out.widthPt > W * 0.74) {
            fs *= (W * 0.74) / out.widthPt;
            out = buildNormalizedTextOutline(titleFont, frontTitle.trim().toUpperCase(), fs, 0.6);
          }
          const x = (W - out.widthPt) * 0.5;
          const y = bodyCy - (frontSub.trim() ? out.heightPt * 0.8 : out.heightPt * 0.5);
          frontParts.push(
            `<g transform="translate(${x.toFixed(2)}, ${y.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
          );
        }
        if (frontSub.trim()) {
          let fs = W * 0.095;
          let out = buildNormalizedTextOutline(bodyFont, frontSub.trim().toUpperCase(), fs, 1.0);
          if (out.widthPt > W * 0.74) {
            fs *= (W * 0.74) / out.widthPt;
            out = buildNormalizedTextOutline(bodyFont, frontSub.trim().toUpperCase(), fs, 0.8);
          }
          const x = (W - out.widthPt) * 0.5;
          const y = bodyCy + bodyH * 0.14 - out.heightPt * 0.5;
          frontParts.push(
            `<g transform="translate(${x.toFixed(2)}, ${y.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
          );
        }

        // Back contact lines
        const backParts: string[] = [borderRect];
        if (includeBack) {
          const rows = [
            { label: 'NAME', val: backName.trim() },
            { label: 'PHONE', val: backPhone.trim() },
            { label: 'INFO', val: backEmail.trim() },
          ].filter((r) => r.val.length > 0);
          const step = bodyH / Math.max(1, rows.length + 0.6);
          rows.forEach((r, idx) => {
            const ry = bodyTop + step * (idx + 0.8);
            let fs = W * 0.105;
            let out = buildNormalizedTextOutline(bodyFont, r.val.toUpperCase(), fs, 0.5);
            if (out.widthPt > W * 0.72) {
              fs *= (W * 0.72) / out.widthPt;
              out = buildNormalizedTextOutline(bodyFont, r.val.toUpperCase(), fs, 0.4);
            }
            const x = (W - out.widthPt) * 0.5;
            backParts.push(
              `<g transform="translate(${x.toFixed(2)}, ${(ry - out.heightPt * 0.5).toFixed(
                2
              )})"><path d="${out.pathD}" fill="#000000"/></g>`
            );
            backParts.push(
              `<line x1="${(inset + 10).toFixed(2)}" y1="${(ry + out.heightPt * 0.75).toFixed(
                2
              )}" x2="${(W - inset - 10).toFixed(2)}" y2="${(ry + out.heightPt * 0.75).toFixed(
                2
              )}" stroke="#000000" stroke-width="1"/>`
            );
          });
        }

        const items: GeneratedLaserItem[] = [
          {
            label: 'Luggage Tag Front',
            widthPt: W,
            heightPt: H,
            engraveInnerSvg: frontParts.join(''),
            cutInnerSvg: cutBase,
          },
        ];
        if (includeBack) {
          items.push({
            label: 'Luggage Tag Back',
            widthPt: W,
            heightPt: H,
            engraveInnerSvg: backParts.join(''),
            cutInnerSvg: cutBase,
          });
        }

        const packed = buildC180SheetSvg(items, 0.25, 0.15);

        const pad = 12;
        const gap = 22;
        const totalW = includeBack ? W * 2 + gap : W;
        const woodSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          totalW +
          pad * 2
        ).toFixed(2)} ${(H + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="lugWood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#e9c896"/>
              <stop offset="100%" stop-color="#c49052"/>
            </linearGradient>
          </defs>
          <g>
            <rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(2)}" rx="${rx.toFixed(
          2
        )}" ry="${rx.toFixed(2)}" fill="url(#lugWood)" stroke="#5c3312" stroke-width="1.8"/>
            <rect x="${slotX.toFixed(2)}" y="${slotY.toFixed(2)}" width="${slotW.toFixed(
          2
        )}" height="${slotH.toFixed(2)}" rx="6" ry="6" fill="#18181b" stroke="#5c3312" stroke-width="1"/>
            <g>${frontParts.join('').replace(/#000000/g, '#291507')}</g>
          </g>
          ${
            includeBack
              ? `<g transform="translate(${(W + gap).toFixed(2)}, 0)">
                  <rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(2)}" rx="${rx.toFixed(
                  2
                )}" ry="${rx.toFixed(2)}" fill="url(#lugWood)" stroke="#5c3312" stroke-width="1.8"/>
                  <rect x="${slotX.toFixed(2)}" y="${slotY.toFixed(2)}" width="${slotW.toFixed(
                  2
                )}" height="${slotH.toFixed(2)}" rx="6" ry="6" fill="#18181b" stroke="#5c3312" stroke-width="1"/>
                  <g>${backParts.join('').replace(/#000000/g, '#291507')}</g>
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
  }, [frontTitle, frontSub, includeBack, backName, backPhone, backEmail, widthIn, heightIn]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
            Front Text
          </label>
          <input
            type="text"
            value={frontTitle}
            onChange={(e) => setFrontTitle(e.target.value)}
            placeholder="SHEPARD"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm font-bold text-zinc-100"
          />
          <input
            type="text"
            value={frontSub}
            onChange={(e) => setFrontSub(e.target.value)}
            placeholder="BROWNFIELD, MAINE"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-xs text-zinc-100"
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-zinc-800">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeBack}
              onChange={(e) => setIncludeBack(e.target.checked)}
              className="accent-amber-500"
            />
            Include Back Contact Side
          </label>
          {includeBack && (
            <div className="space-y-1.5">
              <input
                type="text"
                value={backName}
                onChange={(e) => setBackName(e.target.value)}
                placeholder="Name"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100"
              />
              <input
                type="text"
                value={backPhone}
                onChange={(e) => setBackPhone(e.target.value)}
                placeholder="Phone"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100"
              />
              <input
                type="text"
                value={backEmail}
                onChange={(e) => setBackEmail(e.target.value)}
                placeholder="Email / Town"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800">
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Width (in)</label>
            <NumericInput
              value={widthIn}
              onChange={setWidthIn}
              min={1.75}
              max={3.5}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">Height (in)</label>
            <NumericInput
              value={heightIn}
              onChange={setHeightIn}
              min={2.75}
              max={5.5}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(sheet.illustratorSvg, `luggage-tag-${frontTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'tag'}.svg`);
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
            <Briefcase className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Luggage / Backpack Tag Preview</span>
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
              className="w-full max-w-[640px] max-h-[440px] flex items-center justify-center [&>svg]:max-h-[420px] [&>svg]:w-auto [&>svg]:h-full"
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
