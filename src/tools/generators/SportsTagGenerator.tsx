import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Download,
  Loader2,
  Minus,
  Plus,
  Trophy,
  Upload,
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
import { SPORT_ICONS, getSportIcon, type SportId } from '../../lib/sportsIcons';
import {
  loadSystemFontLibrary,
  loadUploadedFontFile,
  type FontEntry,
} from '../../lib/fontLibrary';

const SPORTS_FONT_IDS = [
  'bundled:graduate',
  'bundled:anton',
  'bundled:luckiest-guy',
  'bundled:lobster',
];

export default function SportsTagGenerator() {
  const [namesText, setNamesText] = useState<string>('M');
  const [sportId, setSportId] = useState<SportId>('soccer');
  const [fontId, setFontId] = useState<string>('bundled:graduate');
  const [extraFonts, setExtraFonts] = useState<FontEntry[]>([]);
  const [loadingSysFonts, setLoadingSysFonts] = useState<boolean>(false);
  const [fontStatusMsg, setFontStatusMsg] = useState<string | null>(null);

  const [unit, setUnit] = useState<'mm' | 'in'>('mm');
  const [ballSizeMm, setBallSizeMm] = useState<number>(30); // 30mm (~1.18") ball icon
  const [fontScalePct, setFontScalePct] = useState<number>(100);
  const [offsetMm, setOffsetMm] = useState<number>(5);
  const [nameGapMm, setNameGapMm] = useState<number>(2);
  const [nameOffsetYMm, setNameOffsetYMm] = useState<number>(0);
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

  const displayBallVal =
    unit === 'mm' ? Number(ballSizeMm.toFixed(1)) : Number((ballSizeMm / 25.4).toFixed(2));

  const setBallFromDisplay = (val: number) => {
    const mm = unit === 'mm' ? val : val * 25.4;
    setBallSizeMm(Math.max(15, Math.min(120, mm)));
  };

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

        const sport = getSportIcon(sportId);
        const iconSizePt = ballSizeMm * PT_PER_MM;
        const iconScale = iconSizePt / 100;
        const targetTextHeightPt = iconSizePt * 0.84 * (fontScalePct / 100);
        const gapPt = nameGapMm * PT_PER_MM;
        const nameNudgeYPt = nameOffsetYMm * PT_PER_MM;

        // Determine uniform fontSizePt based on cap height of reference text
        const refMeasure = buildNormalizedTextOutline(otFont, 'M', 100, 0);
        const fontSizePt = Math.max(
          10,
          (targetTextHeightPt / Math.max(10, refMeasure.heightPt)) * 100
        );

        const items: GeneratedLaserItem[] = [];
        for (const name of namesList) {
          const textOutline = buildNormalizedTextOutline(
            otFont,
            name,
            fontSizePt,
            letterSpacingPt
          );

          const textX = iconSizePt + gapPt;
          const textY = (iconSizePt - textOutline.heightPt) * 0.5 + nameNudgeYPt;

          const minY = Math.min(0, textY);
          const maxY = Math.max(iconSizePt, textY + textOutline.heightPt);
          const minX = Math.min(0, textX);
          const maxX = Math.max(iconSizePt, textX + textOutline.widthPt);

          const artWidthPt = Math.max(1, maxX - minX);
          const artHeightPt = Math.max(1, maxY - minY);

          const iconTx = -minX;
          const iconTy = -minY;
          const textTx = textX - minX;
          const textTy = textY - minY;

          const engraveCombined = `
            <g transform="translate(${iconTx.toFixed(2)}, ${iconTy.toFixed(2)}) scale(${iconScale.toFixed(4)})">${sport.engraveSvgInner}</g>
            ${
              textOutline.pathD
                ? `<g transform="translate(${textTx.toFixed(2)}, ${textTy.toFixed(2)})"><path d="${textOutline.pathD}" fill="#000000"/></g>`
                : ''
            }
          `;

          const silhouetteCombined = `
            <g transform="translate(${iconTx.toFixed(2)}, ${iconTy.toFixed(2)}) scale(${iconScale.toFixed(4)})">${sport.silhouetteSvgInner}</g>
            ${
              textOutline.pathD
                ? `<g transform="translate(${textTx.toFixed(2)}, ${textTy.toFixed(2)})"><path d="${textOutline.pathD}" fill="#000000"/></g>`
                : ''
            }
          `;

          const contour = await generateOffsetCutContour({
            artWidthPt,
            artHeightPt,
            silhouetteSvgInner: silhouetteCombined,
            offsetMm,
            hoopSize,
            hoopNudgeXMm,
            hoopNudgeYMm,
          });
          if (runId !== runCounterRef.current) return;

          const engraveInnerSvg = `<g transform="translate(${contour.artTxPt.toFixed(
            2
          )}, ${contour.artTyPt.toFixed(2)})">${engraveCombined}</g>`;

          const cutParts: string[] = contour.outerCutPathsD.map((d) => `<path d="${d}"/>`);
          if (contour.hoopHole) {
            cutParts.push(
              `<circle cx="${contour.hoopHole.cx.toFixed(2)}" cy="${contour.hoopHole.cy.toFixed(
                2
              )}" r="${contour.hoopHole.r.toFixed(2)}"/>`
            );
          }

          items.push({
            label: `${sport.label} ${name}`,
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
        setErrorMsg(err instanceof Error ? err.message : 'Failed to generate sports tag SVG');
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 160);

    return () => window.clearTimeout(timer);
  }, [
    namesList,
    sportId,
    fontId,
    extraFonts,
    ballSizeMm,
    fontScalePct,
    offsetMm,
    nameGapMm,
    nameOffsetYMm,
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
        ? `sports-${sportId}-${namesList[0].toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
        : `sports-${sportId}-batch-${namesList.length}`;
    downloadSvgFile(sheet.illustratorSvg, `${base}.svg`);
  };

  const bundledChoices = BUNDLED_GENERATOR_FONTS.filter((f) => SPORTS_FONT_IDS.includes(f.id));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
      {/* Left Controls */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        {/* Name / Initial (supports batch!) */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Name or Initial <span className="font-normal text-zinc-500">(1 per line for team batch)</span>
            </label>
            <span className="text-[11px] font-semibold text-amber-400">
              {namesList.length} {namesList.length === 1 ? 'tag' : 'tags'}
            </span>
          </div>
          <textarea
            value={namesText}
            onChange={(e) => setNamesText(e.target.value)}
            rows={2}
            placeholder={'M\nOWEN\nALEX'}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-amber-500 resize-y"
          />
        </div>

        {/* 9 Sports Grid */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Sport
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {SPORT_ICONS.map((s) => {
              const active = sportId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSportId(s.id)}
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  <span
                    className="w-4 h-4 shrink-0 rounded-full bg-white p-0.5 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                    dangerouslySetInnerHTML={{
                      __html: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${s.engraveSvgInner}</svg>`,
                    }}
                  />
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Font */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">Font</label>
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

        {/* Ball Size + Unit */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Sport Icon Size
            </label>
            <div className="flex items-center gap-1">
              {(['mm', 'in'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnit(u)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    unit === u
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBallSizeMm((v) => Math.max(15, v - 2))}
              className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <NumericInput
              value={displayBallVal}
              onChange={setBallFromDisplay}
              min={unit === 'mm' ? 15 : 0.6}
              max={unit === 'mm' ? 120 : 4.7}
              className="flex-1 text-center rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1.5 text-sm font-semibold text-zinc-100"
            />
            <button
              type="button"
              onClick={() => setBallSizeMm((v) => Math.min(120, v + 2))}
              className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Cut Offset */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Cut Offset
          </label>
          <div className="grid grid-cols-5 gap-1">
            {[3, 4, 5, 6, 7].map((mm) => (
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

        {/* Font Size %, Gap, Vertical Nudge, Letter Spacing */}
        <div className="space-y-2.5 pt-1 border-t border-zinc-800">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-bold uppercase tracking-wider text-zinc-400">Font Size</span>
              <span className="text-zinc-300 font-mono">{fontScalePct}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={140}
              step={2}
              value={fontScalePct}
              onChange={(e) => setFontScalePct(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                Name ↔ Gap (mm)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setNameGapMm((v) => Number((v - 1).toFixed(1)))}
                  className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                >
                  <ArrowLeft className="w-3 h-3" />
                </button>
                <NumericInput
                  value={nameGapMm}
                  onChange={setNameGapMm}
                  min={-10}
                  max={25}
                  className="w-full text-center rounded bg-zinc-950 border border-zinc-700 py-1 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => setNameGapMm((v) => Number((v + 1).toFixed(1)))}
                  className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                >
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
            <div>
              <span className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">
                Name ↕ Shift (mm)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setNameOffsetYMm((v) => Number((v - 1).toFixed(1)))}
                  className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <NumericInput
                  value={nameOffsetYMm}
                  onChange={setNameOffsetYMm}
                  min={-20}
                  max={20}
                  className="w-full text-center rounded bg-zinc-950 border border-zinc-700 py-1 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => setNameOffsetYMm((v) => Number((v + 1).toFixed(1)))}
                  className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-bold uppercase tracking-wider text-zinc-400">Letter Spacing</span>
              <span className="text-zinc-300 font-mono">{letterSpacingPt} pt</span>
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
          {hoopSize !== 'none' && (
            <div className="grid grid-cols-2 gap-2 mt-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setHoopNudgeYMm((v) => Number((v - 1).toFixed(1)))}
                  className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  title="Move hoop up"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <NumericInput
                  value={hoopNudgeYMm}
                  onChange={setHoopNudgeYMm}
                  min={-25}
                  max={25}
                  className="w-full text-center rounded bg-zinc-950 border border-zinc-700 py-1 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => setHoopNudgeYMm((v) => Number((v + 1).toFixed(1)))}
                  className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  title="Move hoop down"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setHoopNudgeXMm((v) => Number((v - 1).toFixed(1)))}
                  className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  title="Move hoop left"
                >
                  <ArrowLeft className="w-3 h-3" />
                </button>
                <NumericInput
                  value={hoopNudgeXMm}
                  onChange={setHoopNudgeXMm}
                  min={-25}
                  max={25}
                  className="w-full text-center rounded bg-zinc-950 border border-zinc-700 py-1 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => setHoopNudgeXMm((v) => Number((v + 1).toFixed(1)))}
                  className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  title="Move hoop right"
                >
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Download */}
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

      {/* Right Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[520px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Sports Bag Tag / Keychain Preview</span>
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
            <p className="text-zinc-400 text-sm">Enter a name or initial to generate your sports tag.</p>
          )}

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
          Tip: Enter an entire team roster (one player per line) to lay out a whole sheet of matching sports bag tags at once!
        </p>
      </div>
    </div>
  );
}
