import { useState, useMemo } from 'react';
import { Grid2x2, Plus, Trash2, Printer, RotateCw } from 'lucide-react';
import NumericInput from '../components/NumericInput';

interface CutPart {
  id: string;
  label: string;
  widthStr: string;
  lengthStr: string;
  qty: number;
  allowRotate: boolean;
}

interface PlacedRect {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  color: string;
}

interface PackedSheet {
  index: number;
  rects: PlacedRect[];
  usedArea: number;
}

const PART_COLORS = [
  '#f59e0b',
  '#38bdf8',
  '#34d399',
  '#a78bfa',
  '#fb7185',
  '#f97316',
  '#2dd4bf',
  '#60a5fa',
];

function parseInches(raw: string): number {
  const s = raw.trim();
  if (!s) return 0;
  const mixed = s.match(/^(\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const den = Number(mixed[3]);
    return den ? Number(mixed[1]) + Number(mixed[2]) / den : Number(mixed[1]);
  }
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const den = Number(frac[2]);
    return den ? Number(frac[1]) / den : 0;
  }
  const n = parseFloat(s);
  return Number.isNaN(n) ? 0 : Math.max(0, n);
}

/**
 * 2D Guillotine / Free-Rectangle Bin Packer for Plywood Sheets (respects blade kerf & optional grain rotation).
 */
function packPartsOntoSheets(
  parts: CutPart[],
  sheetW: number,
  sheetH: number,
  kerf: number
): { sheets: PackedSheet[]; unplaced: string[] } {
  interface Instance {
    label: string;
    w: number;
    h: number;
    allowRotate: boolean;
    color: string;
  }

  const instances: Instance[] = [];
  parts.forEach((p, idx) => {
    const w = parseInches(p.widthStr);
    const h = parseInches(p.lengthStr);
    if (w <= 0 || h <= 0) return;
    const color = PART_COLORS[idx % PART_COLORS.length];
    for (let q = 0; q < Math.max(1, p.qty); q++) {
      instances.push({ label: p.label || `Part ${idx + 1}`, w, h, allowRotate: p.allowRotate, color });
    }
  });

  // Sort largest area / longest edge first (Best-Area-Fit heuristic)
  instances.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);

  interface FreeRect {
    x: number;
    y: number;
    w: number;
    h: number;
  }

  const sheets: { rects: PlacedRect[]; free: FreeRect[]; usedArea: number }[] = [];
  const unplaced: string[] = [];

  const tryPlace = (sheet: { rects: PlacedRect[]; free: FreeRect[]; usedArea: number }, inst: Instance): boolean => {
    let bestIdx = -1;
    let bestScore = Infinity;
    let bestRot = false;

    for (let i = 0; i < sheet.free.length; i++) {
      const f = sheet.free[i];
      // Normal orientation
      if (inst.w <= f.w + 0.001 && inst.h <= f.h + 0.001) {
        const leftover = Math.min(f.w - inst.w, f.h - inst.h);
        if (leftover < bestScore) {
          bestScore = leftover;
          bestIdx = i;
          bestRot = false;
        }
      }
      // Rotated 90 deg (if grain rotation allowed)
      if (inst.allowRotate && inst.h <= f.w + 0.001 && inst.w <= f.h + 0.001) {
        const leftover = Math.min(f.w - inst.h, f.h - inst.w);
        if (leftover < bestScore) {
          bestScore = leftover;
          bestIdx = i;
          bestRot = true;
        }
      }
    }

    if (bestIdx === -1) return false;

    const f = sheet.free.splice(bestIdx, 1)[0];
    const pw = bestRot ? inst.h : inst.w;
    const ph = bestRot ? inst.w : inst.h;

    sheet.rects.push({
      label: inst.label,
      x: f.x,
      y: f.y,
      w: pw,
      h: ph,
      rotated: bestRot,
      color: inst.color,
    });
    sheet.usedArea += pw * ph;

    // Guillotine split remaining space (accounting for saw blade kerf)
    const remRightW = f.w - pw - kerf;
    const remBottomH = f.h - ph - kerf;

    // Split along the axis that leaves the largest usable offcut
    if (remRightW * f.h >= f.w * remBottomH) {
      if (remRightW > 0.25) {
        sheet.free.push({ x: f.x + pw + kerf, y: f.y, w: remRightW, h: f.h });
      }
      if (remBottomH > 0.25) {
        sheet.free.push({ x: f.x, y: f.y + ph + kerf, w: pw, h: remBottomH });
      }
    } else {
      if (remBottomH > 0.25) {
        sheet.free.push({ x: f.x, y: f.y + ph + kerf, w: f.w, h: remBottomH });
      }
      if (remRightW > 0.25) {
        sheet.free.push({ x: f.x + pw + kerf, y: f.y, w: remRightW, h: ph });
      }
    }

    return true;
  };

  for (const inst of instances) {
    let placed = false;
    for (const s of sheets) {
      if (tryPlace(s, inst)) {
        placed = true;
        break;
      }
    }
    if (!placed) {
      const fresh = { rects: [] as PlacedRect[], free: [{ x: 0, y: 0, w: sheetW, h: sheetH }], usedArea: 0 };
      if (tryPlace(fresh, inst)) {
        sheets.push(fresh);
      } else {
        unplaced.push(`${inst.label} (${inst.w}"×${inst.h}")`);
      }
    }
  }

  return {
    sheets: sheets.map((s, idx) => ({ index: idx + 1, rects: s.rects, usedArea: s.usedArea })),
    unplaced,
  };
}

export default function CutListOptimizer() {
  const [sheetW, setSheetW] = useState<number>(48);
  const [sheetH, setSheetH] = useState<number>(96);
  const [kerf, setKerf] = useState<number>(0.125);

  const [parts, setParts] = useState<CutPart[]>([
    { id: 'p1', label: 'Nightstand Sides', widthStr: '14', lengthStr: '30', qty: 4, allowRotate: true },
    { id: 'p2', label: 'Tops', widthStr: '16', lengthStr: '20', qty: 2, allowRotate: true },
    { id: 'p3', label: 'Drawer Fronts', widthStr: '7-1/2', lengthStr: '15', qty: 4, allowRotate: true },
    { id: 'p4', label: 'Back Panels', widthStr: '16', lengthStr: '18', qty: 2, allowRotate: true },
  ]);

  const packed = useMemo(() => packPartsOntoSheets(parts, sheetW, sheetH, kerf), [parts, sheetW, sheetH, kerf]);

  const totalSheetArea = packed.sheets.length * sheetW * sheetH;
  const totalUsedArea = packed.sheets.reduce((s, sh) => s + sh.usedArea, 0);
  const yieldPct = totalSheetArea > 0 ? (totalUsedArea / totalSheetArea) * 100 : 0;

  return (
    <div className="flex-1 bg-zinc-950 text-zinc-100 p-4 md:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Grid2x2 className="w-5 h-5 text-amber-400" />
              Plywood &amp; Sheet-Goods Cut-List Optimizer
            </h2>
            <p className="text-xs text-zinc-400">
              Enter your panel dimensions &amp; blade kerf to see how many sheets you need and the cleanest cut layout.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Cut Diagram
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT 5 COLS: Sheet Settings & Parts List */}
          <div className="lg:col-span-5 space-y-4">
            {/* Sheet Size & Blade Kerf */}
            <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-amber-400">Sheet Size &amp; Blade Kerf</span>
                <div className="flex gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      setSheetW(48);
                      setSheetH(96);
                    }}
                    className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  >
                    4×8 ft
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSheetW(60);
                      setSheetH(60);
                    }}
                    className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  >
                    5×5 Birch
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Sheet Width&quot;</label>
                  <NumericInput
                    min={6}
                    decimals={2}
                    value={sheetW}
                    onChange={setSheetW}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Sheet Length&quot;</label>
                  <NumericInput
                    min={6}
                    decimals={2}
                    value={sheetH}
                    onChange={setSheetH}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Saw Kerf&quot;</label>
                  <NumericInput
                    min={0}
                    max={0.5}
                    decimals={4}
                    value={kerf}
                    onChange={setKerf}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Parts List */}
            <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-amber-400">Panels / Parts</span>
                <button
                  type="button"
                  onClick={() =>
                    setParts((prev) => [
                      ...prev,
                      { id: `p-${Date.now()}`, label: 'Panel', widthStr: '12', lengthStr: '24', qty: 1, allowRotate: true },
                    ])
                  }
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Part
                </button>
              </div>

              <div className="grid grid-cols-12 gap-1 px-1 text-[10px] font-semibold uppercase text-zinc-400">
                <div className="col-span-4">Part Name</div>
                <div className="col-span-2 text-center">W&quot;</div>
                <div className="col-span-2 text-center">L&quot;</div>
                <div className="col-span-2 text-center">Qty</div>
                <div className="col-span-1 text-center" title="Allow rotating 90 degrees">Rot</div>
                <div className="col-span-1"></div>
              </div>

              <div className="space-y-1.5">
                {parts.map((p, idx) => (
                  <div
                    key={p.id}
                    className="grid grid-cols-12 gap-1 items-center p-1.5 rounded-lg bg-zinc-950 border border-zinc-800"
                  >
                    <div className="col-span-4 flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: PART_COLORS[idx % PART_COLORS.length] }}
                      />
                      <input
                        type="text"
                        value={p.label}
                        onChange={(e) =>
                          setParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, label: e.target.value } : x)))
                        }
                        className="w-full min-w-0 bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-zinc-100"
                      />
                    </div>
                    <input
                      type="text"
                      value={p.widthStr}
                      onChange={(e) =>
                        setParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, widthStr: e.target.value } : x)))
                      }
                      className="col-span-2 bg-zinc-900 border border-zinc-800 rounded px-1 py-1 text-center font-mono"
                    />
                    <input
                      type="text"
                      value={p.lengthStr}
                      onChange={(e) =>
                        setParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, lengthStr: e.target.value } : x)))
                      }
                      className="col-span-2 bg-zinc-900 border border-zinc-800 rounded px-1 py-1 text-center font-mono"
                    />
                    <NumericInput
                      min={1}
                      allowDecimal={false}
                      value={p.qty}
                      onChange={(val) =>
                        setParts((prev) => prev.map((x) => (x.id === p.id ? { ...x, qty: val } : x)))
                      }
                      className="col-span-2 bg-zinc-900 border border-zinc-800 rounded px-1 py-1 text-center font-mono"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setParts((prev) =>
                          prev.map((x) => (x.id === p.id ? { ...x, allowRotate: !x.allowRotate } : x))
                        )
                      }
                      className={`col-span-1 flex justify-center ${p.allowRotate ? 'text-amber-400' : 'text-zinc-600'}`}
                      title={p.allowRotate ? 'Rotation allowed (click to lock grain direction)' : 'Grain locked'}
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setParts((prev) => prev.filter((x) => x.id !== p.id))}
                      className="col-span-1 flex justify-center text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-zinc-500">
                Supports fractions like <code>7-1/2</code>. Click the rotate icon to lock wood grain direction.
              </p>
            </div>
          </div>

          {/* RIGHT 7 COLS: Visual Sheet Diagrams */}
          <div className="lg:col-span-7 space-y-4">
            {/* KPI Bar */}
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800">
                <div className="text-[10px] text-zinc-400 uppercase">Sheets Needed</div>
                <div className="text-xl font-extrabold font-mono text-amber-400">{packed.sheets.length}</div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800">
                <div className="text-[10px] text-zinc-400 uppercase">Material Yield</div>
                <div className="text-xl font-extrabold font-mono text-emerald-400">{yieldPct.toFixed(1)}%</div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800">
                <div className="text-[10px] text-zinc-400 uppercase">Estimated Scrap</div>
                <div className="text-xl font-extrabold font-mono text-zinc-300">
                  {(100 - yieldPct).toFixed(1)}%
                </div>
              </div>
            </div>

            {packed.unplaced.length > 0 && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-300">
                Larger than sheet size: {packed.unplaced.join(', ')}
              </div>
            )}

            {/* SVG Diagrams */}
            <div className="space-y-4">
              {packed.sheets.map((sheet) => {
                const sheetYield = ((sheet.usedArea / (sheetW * sheetH)) * 100).toFixed(1);
                return (
                  <div key={sheet.index} className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">
                        Sheet #{sheet.index} ({sheetW}&quot; × {sheetH}&quot;)
                      </span>
                      <span className="font-mono text-zinc-400">
                        {sheet.rects.length} cuts • {sheetYield}% used
                      </span>
                    </div>
                    <div className="bg-zinc-950 rounded-xl p-3 border border-zinc-800">
                      <svg
                        viewBox={`0 0 ${sheetH} ${sheetW}`}
                        className="w-full h-auto block rounded border border-zinc-700 bg-zinc-900"
                      >
                        {/* Sheet rotated horizontally on screen (Length along X, Width along Y) for easier reading */}
                        {sheet.rects.map((r, i) => (
                          <g key={i}>
                            <rect
                              x={r.y}
                              y={r.x}
                              width={r.h}
                              height={r.w}
                              fill={r.color}
                              fillOpacity={0.28}
                              stroke={r.color}
                              strokeWidth={0.4}
                            />
                            <text
                              x={r.y + r.h / 2}
                              y={r.x + r.w / 2 - 1.2}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill="#ffffff"
                              fontSize={Math.max(1.8, Math.min(3.4, Math.min(r.w, r.h) * 0.24))}
                              fontWeight="700"
                            >
                              {r.label}
                            </text>
                            <text
                              x={r.y + r.h / 2}
                              y={r.x + r.w / 2 + 1.8}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill="#e4e4e7"
                              fontSize={Math.max(1.5, Math.min(2.6, Math.min(r.w, r.h) * 0.2))}
                              fontFamily="monospace"
                            >
                              {r.w.toFixed(1)}&quot;×{r.h.toFixed(1)}&quot;{r.rotated ? ' ↻' : ''}
                            </text>
                          </g>
                        ))}
                      </svg>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
