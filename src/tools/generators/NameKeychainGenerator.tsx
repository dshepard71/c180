import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Download,
  Loader2,
  Minus,
  Plus,
  Sparkles,
  Upload,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import NumericInput from '../../components/NumericInput';
import {
  BUNDLED_GENERATOR_FONTS,
  PT_PER_MM,
  buildC180SheetSvg,
  buildNormalizedTextOutline,
  downloadSvgFile,
  generateOffsetCutContour,
  preloadAllBundledFonts,
  resolveGeneratorFont,
  type GeneratedLaserItem,
  type HoopSize,
  type PackedSheetResult,
} from '../../lib/generatorEngine';
import {
  loadSystemFontLibrary,
  loadUploadedFontFile,
  type FontEntry,
} from '../../lib/fontLibrary';

const KEYCHAIN_FONT_IDS = [
  'bundled:luckiest-guy',
  'bundled:henny-penny',
  'bundled:pacifico',
  'bundled:lobster',
  'bundled:great-vibes',
  'bundled:graduate',
];

export default function NameKeychainGenerator() {
  const [namesText, setNamesText] = useState<string>('Becky');
  const [fontId, setFontId] = useState<string>('bundled:luckiest-guy');
  const [extraFonts, setExtraFonts] = useState<FontEntry[]>([]);
  const [loadingSysFonts, setLoadingSysFonts] = useState<boolean>(false);
  const [fontStatusMsg, setFontStatusMsg] = useState<string | null>(null);

  const [unit, setUnit] = useState<'mm' | 'in'>('mm');
  const [nameWidthMm, setNameWidthMm] = useState<number>(75); // ~3 inches
  const [offsetMm, setOffsetMm] = useState<number>(4);
  const [letterSpacingPt, setLetterSpacingPt] = useState<number>(0);

  const [hoopSize, setHoopSize] = useState<HoopSize>('small');
  const [hoopNudgeXMm, setHoopNudgeXMm] = useState<number>(0);
  const [hoopNudgeYMm, setHoopNudgeYMm] = useState<number>(0);

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  const namesList = useMemo(
    () =>
      namesText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    [namesText]
  );

  const displayWidthValue = unit === 'mm' ? Number(nameWidthMm.toFixed(1)) : Number((nameWidthMm / 25.4).toFixed(2));

  const setWidthFromDisplay = (val: number) => {
    const mm = unit === 'mm' ? val : val * 25.4;
    setNameWidthMm(Math.max(20, Math.min(420, mm)));
  };

  const stepWidth = (delta: number) => {
    const stepMm = unit === 'mm' ? 5 : 0.25 * 25.4;
    setNameWidthMm((prev) => Math.max(20, Math.min(420, prev + delta * stepMm)));
  };

  // Debounced geometry regeneration
  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      if (namesList.length === 0) {
        setSheet(null);
        return;
      }
      setGenerating(true);
      setErrorMsg(null);
      try {
        const otFont = await resolveGeneratorFont(fontId, extraFonts);
        if (runId !== runCounterRef.current) return;

        const targetMaxWidthPt = nameWidthMm * PT_PER_MM;

        // Measure all names at reference size 100pt so the longest name sets uniform letter height
        const refSize = 100;
        let maxRefWidth = 1;
        for (const name of namesList) {
          const m = buildNormalizedTextOutline(otFont, name, refSize, letterSpacingPt);
          if (m.widthPt > maxRefWidth) maxRefWidth = m.widthPt;
        }
        const uniformFontSizePt = Math.max(8, (targetMaxWidthPt / maxRefWidth) * refSize);

        const items: GeneratedLaserItem[] = [];
        for (const name of namesList) {
          const outline = buildNormalizedTextOutline(
            otFont,
            name,
            uniformFontSizePt,
            letterSpacingPt
          );
          if (!outline.pathD) continue;

          const engravePath = `<path d="${outline.pathD}" fill="#000000"/>`;
          const contour = await generateOffsetCutContour({
            artWidthPt: outline.widthPt,
            artHeightPt: outline.heightPt,
            silhouetteSvgInner: engravePath,
            offsetMm,
            hoopSize,
            hoopNudgeXMm,
            hoopNudgeYMm,
          });
          if (runId !== runCounterRef.current) return;

          const engraveInnerSvg = `<g transform="translate(${contour.artTxPt.toFixed(
            2
          )}, ${contour.artTyPt.toFixed(2)})">${engravePath}</g>`;

          const cutParts: string[] = contour.outerCutPathsD.map((d) => `<path d="${d}"/>`);
          if (contour.hoopHole) {
            cutParts.push(
              `<circle cx="${contour.hoopHole.cx.toFixed(2)}" cy="${contour.hoopHole.cy.toFixed(
                2
              )}" r="${contour.hoopHole.r.toFixed(2)}"/>`
            );
          }

          items.push({
            label: name,
            widthPt: contour.itemWidthPt,
            heightPt: contour.itemHeightPt,
            engraveInnerSvg,
            cutInnerSvg: cutParts.join(''),
          });
        }

        if (runId !== runCounterRef.current) return;
        const packed = buildC180SheetSvg(items);
        setSheet(packed);
      } catch (err) {
        if (runId !== runCounterRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to generate keychain SVG');
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 160);

    return () => window.clearTimeout(timer);
  }, [
    namesList,
    fontId,
    extraFonts,
    nameWidthMm,
    offsetMm,
    letterSpacingPt,
    hoopSize,
    hoopNudgeXMm,
    hoopNudgeYMm,
  ]);

  const handleLoadWindowsFonts = async () => {
    setLoadingSysFonts(true);
    setFontStatusMsg(null);
    try {
      const list = await loadSystemFontLibrary();
      setExtraFonts((prev) => {
        const uploaded = prev.filter((f) => f.source === 'uploaded');
        return [...uploaded, ...list];
      });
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
      setFontId(entry.id);
      setFontStatusMsg(`Added ${entry.label}`);
    } catch {
      setFontStatusMsg('Could not read that font file (.ttf / .otf)');
    } finally {
      e.target.value = '';
    }
  };

  const handleDownload = () => {
    if (!sheet) return;
    const base =
      namesList.length === 1
        ? `keychain-${namesList[0].toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
        : `keychains-batch-${namesList.length}`;
    downloadSvgFile(sheet.illustratorSvg, `${base}.svg`);
  };

  const bundledChoices = BUNDLED_GENERATOR_FONTS.filter((f) => KEYCHAIN_FONT_IDS.includes(f.id));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
      {/* Left Control Panel */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        {/* Names textarea */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Enter Names <span className="font-normal text-zinc-500">(one per line)</span>
            </label>
            <span className="text-[11px] font-semibold text-amber-400">
              {namesList.length} {namesList.length === 1 ? 'tag' : 'tags'}
            </span>
          </div>
          <textarea
            value={namesText}
            onChange={(e) => setNamesText(e.target.value)}
            rows={4}
            placeholder={'Becky\nOwen\nMaya'}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-amber-500 resize-y"
          />
        </div>

        {/* Font grid */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">Font</label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleLoadWindowsFonts}
                disabled={loadingSysFonts}
                className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700"
                title="Load all fonts installed on your Windows PC"
              >
                {loadingSysFonts ? 'Loading...' : 'PC Fonts'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 inline-flex items-center gap-1"
                title="Upload a .ttf or .otf font file"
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

          <div className="grid grid-cols-2 gap-1.5">
            {bundledChoices.map((f) => {
              const active = fontId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFontId(f.id)}
                  style={{ fontFamily: `'${f.family}', sans-serif` }}
                  className={`px-2.5 py-2 rounded-lg text-sm border transition-colors truncate ${
                    active
                      ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {extraFonts.length > 0 && (
            <select
              value={extraFonts.some((f) => f.id === fontId) ? fontId : ''}
              onChange={(e) => {
                if (e.target.value) setFontId(e.target.value);
              }}
              className="mt-2 w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
            >
              <option value="">Or pick from {extraFonts.length} PC / Uploaded fonts...</option>
              {extraFonts.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          )}
          {fontStatusMsg && (
            <p className="text-[11px] text-zinc-400 mt-1">{fontStatusMsg}</p>
          )}
        </div>

        {/* Name Width + Unit */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Name Width <span className="font-normal text-zinc-500">(longest name)</span>
          </label>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stepWidth(-1)}
              className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <NumericInput
              value={displayWidthValue}
              onChange={setWidthFromDisplay}
              min={unit === 'mm' ? 20 : 0.75}
              max={unit === 'mm' ? 420 : 16.5}
              className="flex-1 text-center rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1.5 text-sm font-semibold text-zinc-100 focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={() => stepWidth(1)}
              className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 mt-1.5">
            {(['mm', 'in'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  unit === u
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {u === 'mm' ? 'mm' : 'inches'}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-500 mt-1.5 leading-snug">
            The selected width applies to the longest name. Shorter names scale down naturally to match.
          </p>
        </div>

        {/* Offset */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Cut Offset
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {[3, 4, 5, 6].map((mm) => (
              <button
                key={mm}
                type="button"
                onClick={() => setOffsetMm(mm)}
                className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  offsetMm === mm
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {mm}mm
              </button>
            ))}
          </div>
        </div>

        {/* Letter Spacing */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Letter Spacing
            </label>
            <span className="text-xs text-zinc-400">{letterSpacingPt} pt</span>
          </div>
          <input
            type="range"
            min={-4}
            max={12}
            step={0.5}
            value={letterSpacingPt}
            onChange={(e) => setLetterSpacingPt(Number(e.target.value))}
            className="w-full accent-amber-500"
          />
        </div>

        {/* Hanging Hoop */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Hanging Hoop
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(['none', 'small', 'large'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setHoopSize(sz)}
                className={`py-1.5 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                  hoopSize === sz
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        {/* Hoop Position Nudges */}
        {hoopSize !== 'none' && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Hoop Position
              </label>
              {(hoopNudgeXMm !== 0 || hoopNudgeYMm !== 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setHoopNudgeXMm(0);
                    setHoopNudgeYMm(0);
                  }}
                  className="text-[11px] text-amber-400 hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="block text-[10px] text-zinc-500 mb-1">Up / Down (mm)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setHoopNudgeYMm((v) => Number((v - 1).toFixed(1)))}
                    className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <NumericInput
                    value={hoopNudgeYMm}
                    onChange={setHoopNudgeYMm}
                    min={-30}
                    max={30}
                    className="w-full text-center rounded bg-zinc-950 border border-zinc-700 py-1 text-xs text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => setHoopNudgeYMm((v) => Number((v + 1).toFixed(1)))}
                    className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div>
                <span className="block text-[10px] text-zinc-500 mb-1">Left / Right (mm)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setHoopNudgeXMm((v) => Number((v - 1).toFixed(1)))}
                    className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <NumericInput
                    value={hoopNudgeXMm}
                    onChange={setHoopNudgeXMm}
                    min={-30}
                    max={30}
                    className="w-full text-center rounded bg-zinc-950 border border-zinc-700 py-1 text-xs text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => setHoopNudgeXMm((v) => Number((v + 1).toFixed(1)))}
                    className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Download Button */}
        <button
          type="button"
          onClick={handleDownload}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          Download Illustrator SVG
        </button>
      </div>

      {/* Right Live Preview Board */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[520px]">
        {/* Status bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Batch Name Keychain / Tag Preview</span>
          </div>
          {sheet && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 font-mono">
                {sheet.sheetWidthIn.toFixed(2)}&quot; × {sheet.sheetHeightIn.toFixed(2)}&quot;
                <span className="text-zinc-400 ml-1">
                  ({Math.round(sheet.sheetWidthIn * 25.4)} × {Math.round(sheet.sheetHeightIn * 25.4)} mm)
                </span>
              </span>
              {sheet.exceedsC180Bed ? (
                <span className="px-2.5 py-1 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Exceeds C180 18&quot;×12&quot; bed
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Fits C180 Bed
                </span>
              )}
            </div>
          )}
        </div>

        {/* White artboard preview */}
        <div className="flex-1 rounded-xl bg-white border border-zinc-700 p-6 flex flex-col items-center justify-center relative overflow-auto min-h-[380px]">
          {generating && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-zinc-900/90 text-amber-300 text-xs flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating...
            </div>
          )}

          {errorMsg ? (
            <div className="text-red-600 text-sm font-medium">{errorMsg}</div>
          ) : sheet ? (
            <div
              className="w-full max-w-[760px] max-h-[520px] flex items-center justify-center [&>svg]:max-h-[480px] [&>svg]:w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: sheet.previewSvg }}
            />
          ) : (
            <p className="text-zinc-400 text-sm">Type one or more names on the left to generate keychains.</p>
          )}

          {/* Legend */}
          <div className="mt-5 px-4 py-1.5 rounded-full bg-zinc-100 border border-zinc-200 flex items-center gap-5 text-xs font-semibold text-zinc-700 shadow-sm">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-black inline-block rounded" /> Engrave (#000000)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-red-600 inline-block rounded" /> Cut (#FF0000 · 0.001&quot;)
            </span>
          </div>
        </div>

        <p className="text-[11px] text-zinc-500 mt-3">
          Exports as Adobe Illustrator SVG 1.1 with true outlined Bezier text (no missing font errors!), welded hanging hoop, and exact 0.001&quot; RGB Red cutlines for your GCC C180.
        </p>
      </div>
    </div>
  );
}
