import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Tag,
  Upload,
} from 'lucide-react';
import NumericInput from '../../components/NumericInput';
import HangingHoleSlider from '../../components/HangingHoleSlider';
import {
  BUNDLED_GENERATOR_FONTS,
  PT_PER_INCH,
  PT_PER_MM,
  buildC180SheetSvg,
  downloadSvgFile,
  preloadAllBundledFonts,
  resolveGeneratorFont,
  type GeneratedLaserItem,
  type PackedSheetResult,
} from '../../lib/generatorEngine';
import {
  cowTagMultiPolygon,
  getCowTagHoleCenter,
  getMultiPolygonBounds,
  multiPolygonToSvgPathD,
  rotateMultiPolygon90CW,
  weldedTextToMultiPolygonPt,
} from '../../lib/booleanSvg';
import {
  loadSystemFontLibrary,
  loadUploadedFontFile,
  type FontEntry,
} from '../../lib/fontLibrary';
import type { CustomizerSpec } from '../../types/business';

const COWTAG_FONT_IDS = [
  'bundled:pacifico',
  'bundled:lobster',
  'bundled:great-vibes',
  'bundled:luckiest-guy',
];

type CowTagInitialParams = Extract<CustomizerSpec, { generator: 'cow-tag' }>['params'];

interface CowTagGeneratorProps {
  initialParams?: CowTagInitialParams | null;
}

export default function CowTagGenerator({ initialParams }: CowTagGeneratorProps) {
  const [namesText, setNamesText] = useState<string>('Adrienne\nJedwin\nWyatt\nBrady');
  const [fontId, setFontId] = useState<string>('bundled:pacifico');
  const [extraFonts, setExtraFonts] = useState<FontEntry[]>([]);
  const [loadingSysFonts, setLoadingSysFonts] = useState<boolean>(false);
  const [fontStatusMsg, setFontStatusMsg] = useState<string | null>(null);

  const [orientation, setOrientation] = useState<'vertical' | 'horizontal'>('vertical');
  const [layerMode, setLayerMode] = useState<'2-layer' | '1-layer'>('2-layer');
  const [includeGlueGuide, setIncludeGlueGuide] = useState<boolean>(true);
  const [heightIn, setHeightIn] = useState<number>(3.8);
  const [letterSpacingPt, setLetterSpacingPt] = useState<number>(0);
  const [autoConnectLetters, setAutoConnectLetters] = useState<boolean>(true);
  const [dropFloatingDots, setDropFloatingDots] = useState<boolean>(true);
  const [firstLetterNudgePt, setFirstLetterNudgePt] = useState<number>(0);
  const [includeHole, setIncludeHole] = useState<boolean>(true);
  const [holeDiameterMm, setHoleDiameterMm] = useState<number>(4);
  const [previewStyle, setPreviewStyle] = useState<'assembled' | 'sheet'>('assembled');

  const [generating, setGenerating] = useState<boolean>(false);
  const [combinedSheet, setCombinedSheet] = useState<PackedSheetResult | null>(null);
  const [backerSheet, setBackerSheet] = useState<PackedSheetResult | null>(null);
  const [namesSheet, setNamesSheet] = useState<PackedSheetResult | null>(null);
  const [assembledSvg, setAssembledSvg] = useState<string>('');
  const [multiPieceNames, setMultiPieceNames] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    if (!initialParams) return;
    setNamesText(initialParams.namesText);
    setFontId(initialParams.fontId);
    setOrientation(initialParams.orientation);
    setLayerMode(initialParams.layerMode);
    setHeightIn(initialParams.heightIn);
  }, [initialParams]);

  const namesList = useMemo(
    () =>
      namesText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    [namesText]
  );

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      if (namesList.length === 0) {
        setCombinedSheet(null);
        setBackerSheet(null);
        setNamesSheet(null);
        setAssembledSvg('');
        setMultiPieceNames([]);
        return;
      }

      setGenerating(true);
      setErrorMsg(null);
      try {
        const otFont = await resolveGeneratorFont(fontId, extraFonts);
        if (runId !== runCounterRef.current) return;

        const H = Math.max(2.0, Math.min(8.0, heightIn)) * PT_PER_INCH;
        const W = H * 0.68;

        const tagMp = cowTagMultiPolygon(W, H);
        const tagOuterD = multiPolygonToSvgPathD(tagMp);
        const holePt = getCowTagHoleCenter(W);
        const holeR = holeDiameterMm * 0.5 * PT_PER_MM;
        const holeCutSvg = includeHole
          ? `<circle cx="${holePt.cx.toFixed(2)}" cy="${holePt.cy.toFixed(2)}" r="${holeR.toFixed(2)}"/>`
          : '';

        const backerItems: GeneratedLaserItem[] = [];
        const nameItems: GeneratedLaserItem[] = [];
        const oneLayerItems: GeneratedLaserItem[] = [];
        const nonSinglePiece: string[] = [];

        const previewCards: { name: string; namePathD: string; nameCenterY: number }[] = [];

        for (const rawName of namesList) {
          const cleanName = rawName.trim();
          const cx = W * 0.5;
          const cy = orientation === 'vertical' ? H * 0.61 : H * 0.68;
          const maxSpan = orientation === 'vertical' ? H * 0.64 : W * 0.80;
          const maxCross = orientation === 'vertical' ? W * 0.42 : H * 0.30;

          const weldOpts = {
            autoConnectLetters,
            dropFloatingDots,
            firstLetterNudgePt,
          };
          let fs = orientation === 'vertical' ? W * 0.42 : H * 0.25;
          let welded = weldedTextToMultiPolygonPt(otFont, cleanName, cx, cy, fs, letterSpacingPt, weldOpts);
          if (welded.widthPt > maxSpan) {
            fs *= maxSpan / Math.max(1, welded.widthPt);
            welded = weldedTextToMultiPolygonPt(otFont, cleanName, cx, cy, fs, letterSpacingPt, weldOpts);
          }
          if (welded.heightPt > maxCross) {
            fs *= maxCross / Math.max(1, welded.heightPt);
            welded = weldedTextToMultiPolygonPt(otFont, cleanName, cx, cy, fs, letterSpacingPt, weldOpts);
          }

          if (welded.pieceCount > 1) {
            nonSinglePiece.push(`${cleanName} (${welded.pieceCount} pcs)`);
          }

          const orientedMp =
            orientation === 'vertical' ? rotateMultiPolygon90CW(welded.mp, cx, cy) : welded.mp;
          const orientedPathD = multiPolygonToSvgPathD(orientedMp);
          previewCards.push({ name: cleanName, namePathD: orientedPathD, nameCenterY: cy });

          if (layerMode === '2-layer') {
            const glueGuideSvg = includeGlueGuide
              ? `<line x1="${(cx - 5).toFixed(2)}" y1="${cy.toFixed(2)}" x2="${(cx + 5).toFixed(
                  2
                )}" y2="${cy.toFixed(2)}" stroke="#000000" stroke-width="0.9"/><line x1="${cx.toFixed(
                  2
                )}" y1="${(cy - 8).toFixed(2)}" x2="${cx.toFixed(2)}" y2="${(cy + 8).toFixed(
                  2
                )}" stroke="#000000" stroke-width="0.9"/>`
              : '';

            backerItems.push({
              label: `${cleanName} Tag`,
              widthPt: W,
              heightPt: H,
              engraveInnerSvg: glueGuideSvg,
              cutInnerSvg: `<path d="${tagOuterD}"/>${holeCutSvg}`,
            });

            if (orientedMp.length > 0) {
              const nb = getMultiPolygonBounds(orientedMp);
              const localNameD = multiPolygonToSvgPathD(orientedMp, -nb.minX, -nb.minY);
              nameItems.push({
                label: `${cleanName} Script`,
                widthPt: nb.width,
                heightPt: nb.height,
                engraveInnerSvg: '',
                cutInnerSvg: `<path d="${localNameD}"/>`,
              });
            }
          } else {
            oneLayerItems.push({
              label: cleanName,
              widthPt: W,
              heightPt: H,
              engraveInnerSvg: orientedPathD ? `<path d="${orientedPathD}" fill="#000000"/>` : '',
              cutInnerSvg: `<path d="${tagOuterD}"/>${holeCutSvg}`,
            });
          }
        }

        if (runId !== runCounterRef.current) return;

        if (layerMode === '2-layer') {
          const bSheet = buildC180SheetSvg(backerItems, 0.25, 0.15);
          const nSheet = nameItems.length > 0 ? buildC180SheetSvg(nameItems, 0.2, 0.15) : null;
          const cSheet = buildC180SheetSvg([...backerItems, ...nameItems], 0.25, 0.15);
          setBackerSheet(bSheet);
          setNamesSheet(nSheet);
          setCombinedSheet(cSheet);
        } else {
          const oSheet = buildC180SheetSvg(oneLayerItems, 0.25, 0.15);
          setBackerSheet(null);
          setNamesSheet(null);
          setCombinedSheet(oSheet);
        }
        setMultiPieceNames(nonSinglePiece);

        // Realistic assembled mockup SVG
        const cols = Math.min(4, Math.max(1, previewCards.length));
        const rows = Math.ceil(previewCards.length / cols);
        const gap = 22;
        const pad = 14;
        const totalW = cols * W + (cols - 1) * gap;
        const totalH = rows * H + (rows - 1) * gap;

        const cardsMarkup = previewCards
          .map((c, idx) => {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const x0 = col * (W + gap);
            const y0 = row * (H + gap);
            return `<g transform="translate(${x0.toFixed(2)}, ${y0.toFixed(2)})">
              <path d="${tagOuterD}" fill="url(#cowWalnut)" stroke="#241308" stroke-width="1.6"/>
              ${
                includeHole
                  ? `<circle cx="${holePt.cx.toFixed(2)}" cy="${holePt.cy.toFixed(2)}" r="${holeR.toFixed(
                      2
                    )}" fill="#18181b" stroke="#241308" stroke-width="1"/>`
                  : ''
              }
              ${
                layerMode === '2-layer'
                  ? `<path d="${c.namePathD}" fill="#f5e6cf" fill-rule="evenodd" stroke="#6b3d17" stroke-width="1.05" stroke-linejoin="round" filter="url(#tagShadow)"/>`
                  : `<path d="${c.namePathD}" fill="#e9cca0" fill-rule="evenodd"/>`
              }
            </g>`;
          })
          .join('');

        const mockup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          totalW +
          pad * 2
        ).toFixed(2)} ${(totalH + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="cowWalnut" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#7b5336"/>
              <stop offset="100%" stop-color="#4e311d"/>
            </linearGradient>
            <filter id="tagShadow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="1.5" dy="2" stdDeviation="1.5" flood-color="#000000" flood-opacity="0.45"/>
            </filter>
          </defs>
          ${cardsMarkup}
        </svg>`;

        setAssembledSvg(mockup);
      } catch (err) {
        if (runId !== runCounterRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to generate Cow Tag SVG');
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 170);

    return () => window.clearTimeout(timer);
  }, [
    namesList,
    fontId,
    extraFonts,
    orientation,
    layerMode,
    includeGlueGuide,
    heightIn,
    letterSpacingPt,
    autoConnectLetters,
    dropFloatingDots,
    firstLetterNudgePt,
    includeHole,
    holeDiameterMm,
  ]);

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
      setFontId(entry.id);
      setFontStatusMsg(`Added ${entry.label}`);
    } catch {
      setFontStatusMsg('Could not read that font file');
    } finally {
      e.target.value = '';
    }
  };

  const activePreviewSvg =
    previewStyle === 'assembled' ? assembledSvg : combinedSheet?.previewSvg ?? '';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Names <span className="font-normal text-zinc-500">(one per line)</span>
          </label>
          <textarea
            value={namesText}
            onChange={(e) => setNamesText(e.target.value)}
            rows={4}
            placeholder={'Adrienne\nJedwin\nWyatt\nBrady'}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-amber-500 resize-y"
          />
        </div>

        {/* Script / Bold Font */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Script / Font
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
                <Upload className="w-3 h-3" /> TTF/OTF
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
            {BUNDLED_GENERATOR_FONTS.filter((f) => COWTAG_FONT_IDS.includes(f.id)).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFontId(f.id)}
                style={{ fontFamily: `'${f.family}', sans-serif` }}
                className={`py-2 px-2 rounded-lg text-sm border transition-colors truncate ${
                  fontId === f.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                {f.label}
              </button>
            ))}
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

        {/* Construction & Orientation */}
        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800">
          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">
              Build Mode
            </label>
            <div className="grid grid-cols-2 gap-1">
              {(['2-layer', '1-layer'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLayerMode(m)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold border ${
                    layerMode === m
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {m === '2-layer' ? '2-Layer 3D' : '1-Layer'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">
              Name Direction
            </label>
            <div className="grid grid-cols-2 gap-1">
              {(['vertical', 'horizontal'] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOrientation(o)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize border ${
                    orientation === o
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tag Height, Letter Spacing & 1st Letter Nudge */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">
              Tag Height (in)
            </label>
            <NumericInput
              value={heightIn}
              onChange={setHeightIn}
              min={2.0}
              max={8.0}
              decimals={2}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold uppercase text-zinc-400">
                Letter Spacing
              </label>
              <span className="text-[11px] font-mono text-zinc-400">{letterSpacingPt} pt</span>
            </div>
            <input
              type="range"
              min={-6}
              max={6}
              step={0.5}
              value={letterSpacingPt}
              onChange={(e) => setLetterSpacingPt(Number(e.target.value))}
              className="w-full accent-amber-500 mt-2"
            />
          </div>
        </div>

        <div className="space-y-2 pt-1 border-t border-zinc-800">
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoConnectLetters}
                onChange={(e) => setAutoConnectLetters(e.target.checked)}
                className="accent-amber-500"
              />
              Auto-connect disconnected letters (leading capital)
            </label>
            <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={dropFloatingDots}
                onChange={(e) => setDropFloatingDots(e.target.checked)}
                className="accent-amber-500"
              />
              Drop floating i / j dots to connect
            </label>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold uppercase text-zinc-400">
                1st Letter Nudge
              </label>
              <span className="text-[11px] font-mono text-zinc-400">
                {firstLetterNudgePt > 0 ? `+${firstLetterNudgePt}` : firstLetterNudgePt} pt
              </span>
            </div>
            <input
              type="range"
              min={-10}
              max={10}
              step={0.5}
              value={firstLetterNudgePt}
              onChange={(e) => setFirstLetterNudgePt(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>
        </div>

        {layerMode === '2-layer' && (
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeGlueGuide}
              onChange={(e) => setIncludeGlueGuide(e.target.checked)}
              className="accent-amber-500"
            />
            Engrave subtle center glue-alignment mark on backer
          </label>
        )}

        <div className="pt-1 border-t border-zinc-800">
          <HangingHoleSlider
            enabled={includeHole}
            onEnabledChange={setIncludeHole}
            holeDiameterMm={holeDiameterMm}
            onHoleDiameterMmChange={setHoleDiameterMm}
            checkboxLabel="Top Hanging Hole"
          />
        </div>

        {/* Export Buttons */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => {
              if (!combinedSheet) return;
              downloadSvgFile(combinedSheet.illustratorSvg, `cow-tags-${layerMode}.svg`);
            }}
            disabled={!combinedSheet || generating}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {layerMode === '2-layer' ? 'Download Combined SVG' : 'Download Illustrator SVG'}
          </button>

          {layerMode === '2-layer' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!backerSheet) return;
                  downloadSvgFile(backerSheet.illustratorSvg, 'cow-tags-backers.svg');
                }}
                disabled={!backerSheet || generating}
                className="py-2 px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                Backers Only
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!namesSheet) return;
                  downloadSvgFile(namesSheet.illustratorSvg, 'cow-tags-names.svg');
                }}
                disabled={!namesSheet || generating}
                className="py-2 px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                Raised Names Only
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Preview Panel */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[540px]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-white">Cow Tag Preview</span>
            {combinedSheet && (
              <span className="text-xs text-zinc-400">
                {namesList.length} tag{namesList.length === 1 ? '' : 's'} &bull;{' '}
                {combinedSheet.sheetWidthIn.toFixed(2)}&quot; &times;{' '}
                {combinedSheet.sheetHeightIn.toFixed(2)}&quot;
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-zinc-950 border border-zinc-800 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setPreviewStyle('assembled')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  previewStyle === 'assembled'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                3D Assembled
              </button>
              <button
                type="button"
                onClick={() => setPreviewStyle('sheet')}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  previewStyle === 'sheet'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Cut Sheet
              </button>
            </div>

            {combinedSheet && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full border ${
                  combinedSheet.exceedsC180Bed
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                }`}
              >
                {combinedSheet.exceedsC180Bed ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" /> Exceeds 18&times;12&quot; bed
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Fits C180 Bed
                  </>
                )}
              </span>
            )}
          </div>
        </div>

        {layerMode === '2-layer' && namesList.length > 0 && !errorMsg && (
          <div
            className={`mb-2.5 px-3 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
              multiPieceNames.length === 0
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
            }`}
          >
            <span>
              {multiPieceNames.length === 0
                ? 'All script names boolean-welded into 1 solid cutout piece per name.'
                : `Multi-piece names: ${multiPieceNames.join(', ')}. Use 1st Letter Nudge or enable Auto-connect / Drop i-dots if needed.`}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="mb-3 p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <div
          className={`flex-1 rounded-xl border border-zinc-800 flex items-center justify-center p-4 overflow-hidden min-h-[430px] ${
            previewStyle === 'assembled'
              ? 'bg-[radial-gradient(circle_at_top,#1f2937,#09090b)]'
              : 'bg-white'
          }`}
        >
          {activePreviewSvg ? (
            <div
              className="w-full h-full max-h-[500px] flex items-center justify-center [&>svg]:max-h-[480px] [&>svg]:w-auto [&>svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: activePreviewSvg }}
            />
          ) : (
            <div className="text-sm text-zinc-500">Enter one or more names to preview cow tags.</div>
          )}
        </div>
      </div>
    </div>
  );
}
