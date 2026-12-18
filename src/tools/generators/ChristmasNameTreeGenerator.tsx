import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cat,
  CheckCircle2,
  Dog,
  Download,
  Loader2,
  Plus,
  Trash2,
  Trees,
  Upload,
} from 'lucide-react';
import type { MultiPolygon } from 'polygon-clipping';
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
  type PackedSheetResult,
} from '../../lib/generatorEngine';
import {
  catPawCutoutMultiPolygon,
  circleMultiPolygon,
  getMultiPolygonBounds,
  hollowStarMultiPolygon,
  multiPolygonToSvgPathD,
  pawPrintCutoutMultiPolygon,
  rectMultiPolygon,
  starMultiPolygon,
  textToMultiPolygonPt,
  unionAllMultiPolygons,
} from '../../lib/booleanSvg';
import {
  loadSystemFontLibrary,
  loadUploadedFontFile,
  type FontEntry,
} from '../../lib/fontLibrary';
import type { CustomizerSpec } from '../../types/business';

type PetPawType = 'none' | 'dog' | 'cat';
type StarStyle = 'hollow' | 'solid' | 'none';

interface TreeNameRow {
  id: string;
  name: string;
  petType: PetPawType;
}

const TREE_FONT_IDS = [
  'bundled:anton',
  'bundled:graduate',
  'bundled:luckiest-guy',
];

const INITIAL_ROWS: TreeNameRow[] = [
  { id: '1', name: 'AVA', petType: 'none' },
  { id: '2', name: 'MIKE', petType: 'none' },
  { id: '3', name: 'TEDDY', petType: 'none' },
  { id: '4', name: 'MATILDA', petType: 'none' },
  { id: '5', name: 'SHARKY', petType: 'dog' },
  { id: '6', name: 'FRANKIE', petType: 'cat' },
];

type TreeInitialParams = Extract<CustomizerSpec, { generator: 'christmas-tree' }>['params'];

interface ChristmasNameTreeGeneratorProps {
  initialParams?: TreeInitialParams | null;
}

export default function ChristmasNameTreeGenerator({ initialParams }: ChristmasNameTreeGeneratorProps) {
  const [rows, setRows] = useState<TreeNameRow[]>(INITIAL_ROWS);
  const [newName, setNewName] = useState<string>('');
  const [autoSort, setAutoSort] = useState<boolean>(true);
  const [starStyle, setStarStyle] = useState<StarStyle>('hollow');
  const [yearText, setYearText] = useState<string>(String(new Date().getFullYear()));

  const [fontId, setFontId] = useState<string>('bundled:anton');
  const [extraFonts, setExtraFonts] = useState<FontEntry[]>([]);
  const [loadingSysFonts, setLoadingSysFonts] = useState<boolean>(false);
  const [fontStatusMsg, setFontStatusMsg] = useState<string | null>(null);

  const [unit, setUnit] = useState<'in' | 'mm'>('in');
  const [heightIn, setHeightIn] = useState<number>(4.25);
  const [barThicknessMm, setBarThicknessMm] = useState<number>(2.4);
  const [includeLoop, setIncludeLoop] = useState<boolean>(true);
  const [holeDiameterMm, setHoleDiameterMm] = useState<number>(3);
  const [previewStyle, setPreviewStyle] = useState<'wood' | 'cutlines'>('wood');

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);
  const [woodPreviewSvg, setWoodPreviewSvg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    if (!initialParams) return;
    setRows(
      initialParams.rows.map((r, i) => ({
        id: `prefill-${Date.now()}-${i}`,
        name: r.name.toUpperCase(),
        petType: r.petType,
      }))
    );
    setStarStyle(initialParams.starStyle);
    setYearText(initialParams.yearText);
    setFontId(initialParams.fontId);
    setHeightIn(initialParams.heightIn);
  }, [initialParams]);

  const orderedRows = useMemo(() => {
    const valid = rows.filter((r) => r.name.trim().length > 0);
    if (!autoSort) return valid;
    return [...valid].sort((a, b) => {
      const aLen = a.name.trim().length + (a.petType !== 'none' ? 1.5 : 0);
      const bLen = b.name.trim().length + (b.petType !== 'none' ? 1.5 : 0);
      return aLen - bLen;
    });
  }, [rows, autoSort]);

  const addRow = () => {
    const clean = newName.trim().toUpperCase();
    if (!clean) return;
    setRows((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, name: clean, petType: 'none' }]);
    setNewName('');
  };

  const setRowPetType = (id: string, kind: 'dog' | 'cat') => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, petType: r.petType === kind ? 'none' : kind } : r))
    );
  };

  const updateRowName = (id: string, val: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, name: val.toUpperCase() } : r)));
  };

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      if (orderedRows.length === 0) {
        setSheet(null);
        setWoodPreviewSvg('');
        return;
      }

      setGenerating(true);
      setErrorMsg(null);
      try {
        const otFont = await resolveGeneratorFont(fontId, extraFonts);
        if (runId !== runCounterRef.current) return;

        // Build at a normalized working scale (row height = 36pt), then scale to exact target heightIn!
        const rowH = 36;
        const barH = Math.max(2.5, (barThicknessMm / 2.4) * 5.2);
        const overlap = 2.8; // Slight vertical overlap so every letter welds solidly to its bar & neighbors
        const allParts: MultiPolygon[] = [];

        // Reference font size that yields ~rowH tall uppercase letters
        const refMeasure = textToMultiPolygonPt(otFont, 'M', 0, 0, 100, 0);
        const fontSizePt = (rowH / Math.max(10, refMeasure.heightPt)) * 100;
        const yearFontSizePt = fontSizePt * 0.85;

        let cursorY = 0;

        // 1. Optional star at top (thickened laser-safe hollow rim or solid)
        if (starStyle !== 'none') {
          const starOuterR = rowH * 0.72;
          const starCy = starOuterR * 0.9;
          const starMp =
            starStyle === 'solid'
              ? starMultiPolygon(0, starCy, starOuterR, starOuterR * 0.46)
              : hollowStarMultiPolygon(0, starCy, starOuterR, Math.max(4.8, barH * 0.95));
          allParts.push(starMp);
          cursorY = starCy + starOuterR * 0.62;
        }

        // 2. Stacked name rows (each sitting on a full-width horizontal connector bar)
        const rowWidths: number[] = [];
        for (let idx = 0; idx < orderedRows.length; idx++) {
          const row = orderedRows[idx];
          const textStr = row.name.trim().toUpperCase();
          const rowCy = cursorY + rowH * 0.5;
          const nextCursorY = cursorY + rowH + barH * 0.35 - overlap;
          const hasPaw = row.petType !== 'none';

          // Measure text width first so if there's a pet paw we center [TEXT + PAW] together
          const tempText = textToMultiPolygonPt(otFont, textStr, 0, rowCy, fontSizePt, 1.2);
          let rawPaw: MultiPolygon | null = null;
          let pawBounds: { minX: number; minY: number; width: number; height: number } | null = null;
          let pawScale = 1;
          let actualPawW = 0;
          const pawGap = hasPaw ? rowH * 0.14 : 0;
          const pawTopY = cursorY;
          const pawBottomY = nextCursorY + barH * 0.15;

          if (hasPaw) {
            rawPaw =
              row.petType === 'cat'
                ? catPawCutoutMultiPolygon(0, 0, 100)
                : pawPrintCutoutMultiPolygon(0, 0, 100);
            pawBounds = getMultiPolygonBounds(rawPaw);
            pawScale = (pawBottomY - pawTopY) / Math.max(1, pawBounds.height);
            actualPawW = pawBounds.width * pawScale;
          }

          const totalRowW = tempText.widthPt + (hasPaw ? pawGap + actualPawW : 0);
          rowWidths.push(totalRowW);

          const textCx = hasPaw ? -(pawGap + actualPawW) * 0.5 : 0;
          const placedText = textToMultiPolygonPt(otFont, textStr, textCx, rowCy, fontSizePt, 1.2);
          allParts.push(placedText.mp);

          if (rawPaw && pawBounds) {
            const pawLeftX = placedText.maxX + pawGap;
            const pb = pawBounds;
            const placedPaw: MultiPolygon = rawPaw.map((poly) =>
              poly.map((ring) =>
                ring.map(([x, y]): [number, number] => [
                  pawLeftX + (x - pb.minX) * pawScale,
                  pawTopY + (y - pb.minY) * pawScale,
                ])
              )
            );
            allParts.push(placedPaw);
          }

          // Top connector bar under the star or between previous row and current row
          if (idx > 0) {
            const prevW = rowWidths[idx - 1];
            const barW = Math.max(prevW, totalRowW) + 4;
            allParts.push(rectMultiPolygon(-barW * 0.5, cursorY - barH * 0.5, barW, barH));
          } else if (starStyle !== 'none') {
            // Short bar fusing star bottom points to top name
            const starBridgeW = Math.min(totalRowW + 2, rowH * 1.25);
            allParts.push(rectMultiPolygon(-starBridgeW * 0.5, cursorY - barH * 0.4, starBridgeW, barH));
          }

          cursorY = nextCursorY;
        }

        // Bottom base bar under the longest row
        const lastW = rowWidths[rowWidths.length - 1] || rowH * 2;
        allParts.push(rectMultiPolygon(-lastW * 0.5 - 2, cursorY - barH * 0.35, lastW + 4, barH));

        // 3. Optional Year Trunk at the bottom
        const cleanYear = yearText.trim();
        if (cleanYear) {
          const yearCy = cursorY + barH * 0.5 + rowH * 0.42;
          const yearPlaced = textToMultiPolygonPt(otFont, cleanYear, 0, yearCy, yearFontSizePt, 1.0);
          allParts.push(yearPlaced.mp);
          // Fuse top of year into bottom base bar
          allParts.push(
            rectMultiPolygon(
              yearPlaced.minX,
              cursorY - barH * 0.35,
              yearPlaced.widthPt,
              barH * 1.35
            )
          );
        }

        // 4. True Boolean Union of every single polygon into ONE solid cutout!
        const welded = unionAllMultiPolygons(allParts);
        const bounds = getMultiPolygonBounds(welded);

        // Scale welded tree to exact physical heightIn
        const targetHeightPt = Math.max(72, heightIn * PT_PER_INCH);
        const scale = targetHeightPt / Math.max(1, bounds.height);
        const finalWpt = bounds.width * scale;
        const finalHpt = bounds.height * scale;

        // Scale & translate coordinates to start cleanly at (0, 0)
        const scaledMp: MultiPolygon = welded.map((poly) =>
          poly.map((ring) =>
            ring.map(([x, y]): [number, number] => [
              (x - bounds.minX) * scale,
              (y - bounds.minY) * scale,
            ])
          )
        );

        const pathD =
          includeLoop
            ? (() => {
                // Weld hanging eyelet AFTER scaling to physical heightIn so hole diameter is exact!
                let minY = Infinity;
                for (const poly of scaledMp) {
                  for (const ring of poly) {
                    for (const [, y] of ring) {
                      if (y < minY) minY = y;
                    }
                  }
                }
                let sumX = 0;
                let countX = 0;
                for (const poly of scaledMp) {
                  for (const ring of poly) {
                    for (const [x, y] of ring) {
                      if (y <= minY + 1.5) {
                        sumX += x;
                        countX++;
                      }
                    }
                  }
                }
                const topX = countX > 0 ? sumX / countX : finalWpt * 0.5;
                const holeR = holeDiameterMm * 0.5 * PT_PER_MM;
                const wallPt = 2.6 * PT_PER_MM;
                const outerR = holeR + wallPt;
                const loopCx = topX;
                const loopCy = starStyle !== 'none' ? minY - holeR + 1.5 : minY - holeR - 1.0;

                const withLoop = unionAllMultiPolygons([
                  scaledMp,
                  circleMultiPolygon(loopCx, loopCy, outerR, 40),
                ]);
                const finalBounds = getMultiPolygonBounds(withLoop);
                const tx = -finalBounds.minX;
                const ty = -finalBounds.minY;
                return {
                  pathD: multiPolygonToSvgPathD(withLoop, tx, ty),
                  outW: finalBounds.width,
                  outH: finalBounds.height,
                  hole: { cx: loopCx + tx, cy: loopCy + ty, r: holeR },
                };
              })()
            : {
                pathD: multiPolygonToSvgPathD(scaledMp, 0, 0),
                outW: finalWpt,
                outH: finalHpt,
                hole: null,
              };

        const holeCutSvg = pathD.hole
          ? `<circle cx="${pathD.hole.cx.toFixed(2)}" cy="${pathD.hole.cy.toFixed(
              2
            )}" r="${pathD.hole.r.toFixed(2)}"/>`
          : '';
        const cutInnerSvg = `<path d="${pathD.pathD}"/>${holeCutSvg}`;

        const packed = buildC180SheetSvg(
          [
            {
              label: 'Christmas Name Tree',
              widthPt: pathD.outW,
              heightPt: pathD.outH,
              engraveInnerSvg: '',
              cutInnerSvg,
            },
          ],
          0.2,
          0.15
        );

        // Realistic birch/acrylic cutout preview SVG (evenodd fill shows all letter holes & hollow star!)
        const pad = 12;
        const previewStrokeW = Math.max(0.7, pathD.outH * 0.003);
        const woodSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          pathD.outW +
          pad * 2
        ).toFixed(2)} ${(pathD.outH + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="birchWood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#f3dfc1"/>
              <stop offset="50%" stop-color="#e7c89a"/>
              <stop offset="100%" stop-color="#d7b07c"/>
            </linearGradient>
          </defs>
          <path d="${pathD.pathD}" fill="url(#birchWood)" fill-rule="evenodd" stroke="#854d0e" stroke-width="${previewStrokeW.toFixed(
          2
        )}" stroke-linejoin="round"/>
          ${
            pathD.hole
              ? `<circle cx="${pathD.hole.cx.toFixed(2)}" cy="${pathD.hole.cy.toFixed(
                  2
                )}" r="${pathD.hole.r.toFixed(
                  2
                )}" fill="#18181b" stroke="#854d0e" stroke-width="${previewStrokeW.toFixed(2)}"/>`
              : ''
          }
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setWoodPreviewSvg(woodSvg);
      } catch (err) {
        if (runId !== runCounterRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to build Christmas Name Tree');
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [orderedRows, starStyle, yearText, fontId, extraFonts, heightIn, barThicknessMm, includeLoop, holeDiameterMm]);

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

  const displayHeight =
    unit === 'in' ? Number(heightIn.toFixed(2)) : Number((heightIn * 25.4).toFixed(1));

  const setHeightFromDisplay = (val: number) => {
    const inches = unit === 'in' ? val : val / 25.4;
    setHeightIn(Math.max(2, Math.min(11.5, inches)));
  };

  const bundledChoices = BUNDLED_GENERATOR_FONTS.filter((f) => TREE_FONT_IDS.includes(f.id));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      {/* Left Control Panel */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        {/* Family Names List */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Family &amp; Pet Names
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSort}
                onChange={(e) => setAutoSort(e.target.checked)}
                className="accent-amber-500 rounded"
              />
              Auto-sort tree shape
            </label>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={r.name}
                  onChange={(e) => updateRowName(r.id, e.target.value)}
                  className="flex-1 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs font-bold tracking-wide text-zinc-100 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setRowPetType(r.id, 'dog')}
                  title="Dog paw print"
                  className={`px-2 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1 transition-colors ${
                    r.petType === 'dog'
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <Dog className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRowPetType(r.id, 'cat')}
                  title="Cat paw print"
                  className={`px-2 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1 transition-colors ${
                    r.petType === 'cat'
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <Cat className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeRow(r.id)}
                  className="p-1.5 rounded-lg bg-zinc-950 hover:bg-red-500/20 border border-zinc-800 text-zinc-500 hover:text-red-300"
                  title="Remove name"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-1.5 mt-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addRow();
                }
              }}
              placeholder="Add name..."
              className="flex-1 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={addRow}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        </div>

        {/* Star & Year */}
        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Year Trunk
            </label>
            <input
              type="text"
              value={yearText}
              onChange={(e) => setYearText(e.target.value)}
              placeholder="2026 (optional)"
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-xs font-bold text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex flex-col justify-end">
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Top Star
            </label>
            <div className="grid grid-cols-3 gap-1">
              {(['hollow', 'solid', 'none'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStarStyle(st)}
                  className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold capitalize border transition-colors ${
                    starStyle === st
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {st === 'none' ? 'Off' : st}
                </button>
              ))}
            </div>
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
          <div className="grid grid-cols-3 gap-1.5">
            {bundledChoices.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFontId(f.id)}
                style={{ fontFamily: `'${f.family}', sans-serif` }}
                className={`px-2 py-1.5 rounded-lg text-xs border transition-colors truncate ${
                  fontId === f.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600'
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

        {/* Size & Bar Strength */}
        <div className="grid grid-cols-2 gap-3 pt-1 border-t border-zinc-800">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">Height</label>
              <div className="flex items-center gap-1">
                {(['in', 'mm'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnit(u)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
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
            <NumericInput
              value={displayHeight}
              onChange={setHeightFromDisplay}
              min={unit === 'in' ? 2 : 50}
              max={unit === 'in' ? 11.5 : 290}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Weld Bar
              </label>
              <span className="text-[11px] text-zinc-400">{barThicknessMm.toFixed(1)}mm</span>
            </div>
            <input
              type="range"
              min={1.6}
              max={4.0}
              step={0.2}
              value={barThicknessMm}
              onChange={(e) => setBarThicknessMm(Number(e.target.value))}
              className="w-full accent-amber-500 mt-2"
            />
          </div>
        </div>

        <div className="pt-1 border-t border-zinc-800">
          <HangingHoleSlider
            enabled={includeLoop}
            onEnabledChange={setIncludeLoop}
            holeDiameterMm={holeDiameterMm}
            onHoleDiameterMmChange={setHoleDiameterMm}
            checkboxLabel="Top Hanging Loop"
          />
        </div>

        {/* Download */}
        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(
              sheet.illustratorSvg,
              `christmas-name-tree-${yearText.trim() || 'ornament'}.svg`
            );
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Welded Cutout SVG
        </button>
      </div>

      {/* Right Preview Board */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[540px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Trees className="w-4 h-4 text-emerald-400" />
            <span className="text-sm font-bold text-zinc-100">Christmas Name Tree Preview</span>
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
                Wood Cutout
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
          className={`flex-1 rounded-xl border p-6 flex flex-col items-center justify-center relative overflow-auto min-h-[400px] ${
            previewStyle === 'wood'
              ? 'bg-gradient-to-b from-emerald-950 via-zinc-950 to-zinc-950 border-zinc-800'
              : 'bg-white border-zinc-700'
          }`}
        >
          {generating && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-zinc-900/90 text-amber-300 text-xs flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Welding...
            </div>
          )}

          {errorMsg ? (
            <div className="text-red-500 text-sm">{errorMsg}</div>
          ) : sheet ? (
            <div
              className="w-full max-w-[440px] max-h-[480px] flex items-center justify-center [&>svg]:max-h-[460px] [&>svg]:w-auto [&>svg]:h-full"
              dangerouslySetInnerHTML={{
                __html: previewStyle === 'wood' ? woodPreviewSvg : sheet.previewSvg,
              }}
            />
          ) : (
            <p className="text-zinc-500 text-sm">Add at least one name to build your tree ornament.</p>
          )}
        </div>

        <p className="text-[11px] text-zinc-500 mt-3">
          Every letter, pet paw print, star, and year is Boolean-welded into a single zero-overlap <span className="text-red-400 font-semibold">0.001&quot; Red Cut</span> path — ready to cut out of 1/8&quot; birch, maple, or white acrylic.
        </p>
      </div>
    </div>
  );
}
