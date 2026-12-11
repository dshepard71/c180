import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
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

type EdgeMode = 'flat' | 'tabs-out' | 'slots-in';

/**
 * Generate a single closed SVG path for a rectangular finger-joint panel of outer size (W x H),
 * where each edge can be 'flat', 'tabs-out' (male tabs protruding from inner inset by `t`),
 * or 'slots-in' (female slots recessed by `t`).
 * Kerf widens tabs by +kerf/2 on each side and narrows slots by -kerf/2 for snug press-fit!
 */
function buildFingerPanelPath(
  W: number,
  H: number,
  t: number,
  kerf: number,
  edges: { top: EdgeMode; right: EdgeMode; bottom: EdgeMode; left: EdgeMode },
  targetFingerW: number
): string {
  const pts: [number, number][] = [];
  const push = (x: number, y: number) => {
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(prev[0] - x, prev[1] - y) > 0.05) {
      pts.push([x, y]);
    }
  };

  // Edge walk helper along vector (x0,y0) -> (x1,y1) with outward unit normal (nx, ny)
  const addEdge = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    nx: number,
    ny: number,
    mode: EdgeMode,
    startInset: number,
    endInset: number
  ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;

    // Base line sits at inset `t` from the outer boundary when the edge has fingers,
    // or at the outer boundary (0) when flat.
    const baseDepth = mode === 'flat' ? 0 : -t;

    const pAt = (dist: number, outOffset: number): [number, number] => [
      x0 + ux * dist + nx * outOffset,
      y0 + uy * dist + ny * outOffset,
    ];

    push(...pAt(startInset, baseDepth));

    if (mode === 'flat') {
      push(...pAt(len - endInset, 0));
      return;
    }

    const usable = len - startInset - endInset;
    // Odd number of segments >= 3 so fingers are symmetric
    let count = Math.max(3, Math.round(usable / targetFingerW));
    if (count % 2 === 0) count += 1;
    const segLen = usable / count;
    const halfK = kerf * 0.5;

    // For 'tabs-out': odd indices (1, 3, 5...) protrude out to 0; even indices stay at -t
    // For 'slots-in': even indices (0, 2, 4...) protrude out to 0; odd indices recess to -t
    for (let i = 0; i < count; i++) {
      const isOut = mode === 'tabs-out' ? i % 2 === 1 : i % 2 === 0;
      const dStart = startInset + i * segLen;
      const dEnd = startInset + (i + 1) * segLen;

      if (isOut) {
        const adjStart = i === 0 ? dStart : dStart - halfK;
        const adjEnd = i === count - 1 ? dEnd : dEnd + halfK;
        push(...pAt(adjStart, -t));
        push(...pAt(adjStart, 0));
        push(...pAt(adjEnd, 0));
        push(...pAt(adjEnd, -t));
      } else {
        push(...pAt(dStart, -t));
        push(...pAt(dEnd, -t));
      }
    }
    push(...pAt(len - endInset, baseDepth));
  };

  // Insets so corner tabs never collide
  const topLeftIn = edges.left === 'flat' ? 0 : t;
  const topRightIn = edges.right === 'flat' ? 0 : t;
  const botLeftIn = edges.left === 'flat' ? 0 : t;
  const botRightIn = edges.right === 'flat' ? 0 : t;
  const leftTopIn = edges.top === 'flat' ? 0 : t;
  const leftBotIn = edges.bottom === 'flat' ? 0 : t;
  const rightTopIn = edges.top === 'flat' ? 0 : t;
  const rightBotIn = edges.bottom === 'flat' ? 0 : t;

  // Top: (0,0) -> (W,0), outward normal (0, -1)
  addEdge(0, 0, W, 0, 0, -1, edges.top, topLeftIn, topRightIn);
  // Right: (W,0) -> (W,H), outward normal (1, 0)
  addEdge(W, 0, W, H, 1, 0, edges.right, rightTopIn, rightBotIn);
  // Bottom: (W,H) -> (0,H), outward normal (0, 1)
  addEdge(W, H, 0, H, 0, 1, edges.bottom, botRightIn, botLeftIn);
  // Left: (0,H) -> (0,0), outward normal (-1, 0)
  addEdge(0, H, 0, 0, -1, 0, edges.left, leftBotIn, leftTopIn);

  if (pts.length < 3) return '';
  return (
    `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)} ` +
    pts
      .slice(1)
      .map(([x, y]) => `L ${x.toFixed(2)} ${y.toFixed(2)}`)
      .join(' ') +
    ' Z'
  );
}

export default function FingerJointBoxGenerator() {
  const [boxWidthIn, setBoxWidthIn] = useState<number>(4.5);
  const [boxDepthIn, setBoxDepthIn] = useState<number>(3.25);
  const [boxHeightIn, setBoxHeightIn] = useState<number>(2.5);
  const [thicknessIn, setThicknessIn] = useState<number>(0.125); // 1/8" birch ply
  const [kerfIn, setKerfIn] = useState<number>(0.006);
  const [includeLid, setIncludeLid] = useState<boolean>(false);
  const [frontLabel, setFrontLabel] = useState<string>('');

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);

  const runCounterRef = useRef(0);

  useEffect(() => {
    preloadAllBundledFonts();
  }, []);

  useEffect(() => {
    const runId = ++runCounterRef.current;
    const timer = window.setTimeout(async () => {
      setGenerating(true);
      try {
        const font = await loadBundledFont('bundled:graduate');
        if (runId !== runCounterRef.current) return;

        const W = Math.max(1.5, Math.min(12, boxWidthIn)) * PT_PER_INCH;
        const D = Math.max(1.5, Math.min(10, boxDepthIn)) * PT_PER_INCH;
        const H = Math.max(1.0, Math.min(8, boxHeightIn)) * PT_PER_INCH;
        const t = Math.max(0.06, Math.min(0.35, thicknessIn)) * PT_PER_INCH;
        const k = Math.max(0, Math.min(0.02, kerfIn)) * PT_PER_INCH;
        const fingerW = Math.max(t * 2.4, 24);

        const topEdgeSide: EdgeMode = includeLid ? 'tabs-out' : 'flat';

        // 1. Bottom panel (W x D): tabs-out on all 4 sides
        const bottomPath = buildFingerPanelPath(
          W,
          D,
          t,
          k,
          { top: 'tabs-out', right: 'tabs-out', bottom: 'tabs-out', left: 'tabs-out' },
          fingerW
        );

        // 2. Front & Back panels (W x H): slots-in on bottom, tabs-out on left & right
        const frontBackPath = buildFingerPanelPath(
          W,
          H,
          t,
          k,
          { top: topEdgeSide, right: 'tabs-out', bottom: 'slots-in', left: 'tabs-out' },
          fingerW
        );

        // 3. Left & Right panels (D x H): slots-in on bottom, slots-in on left & right
        const sidePath = buildFingerPanelPath(
          D,
          H,
          t,
          k,
          { top: topEdgeSide, right: 'slots-in', bottom: 'slots-in', left: 'slots-in' },
          fingerW
        );

        // Optional engraved label centered on the Front panel
        let frontEngrave = '';
        if (frontLabel.trim()) {
          let fs = Math.min(H * 0.34, W * 0.18);
          let out = buildNormalizedTextOutline(font, frontLabel.trim().toUpperCase(), fs, 1.0);
          if (out.widthPt > W * 0.72) {
            fs *= (W * 0.72) / out.widthPt;
            out = buildNormalizedTextOutline(font, frontLabel.trim().toUpperCase(), fs, 0.8);
          }
          const tx = (W - out.widthPt) * 0.5;
          const ty = (H - out.heightPt) * 0.5;
          frontEngrave = `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`;
        }

        const items: GeneratedLaserItem[] = [
          { label: 'Bottom', widthPt: W, heightPt: D, engraveInnerSvg: '', cutInnerSvg: `<path d="${bottomPath}"/>` },
          { label: 'Front', widthPt: W, heightPt: H, engraveInnerSvg: frontEngrave, cutInnerSvg: `<path d="${frontBackPath}"/>` },
          { label: 'Back', widthPt: W, heightPt: H, engraveInnerSvg: '', cutInnerSvg: `<path d="${frontBackPath}"/>` },
          { label: 'Left', widthPt: D, heightPt: H, engraveInnerSvg: '', cutInnerSvg: `<path d="${sidePath}"/>` },
          { label: 'Right', widthPt: D, heightPt: H, engraveInnerSvg: '', cutInnerSvg: `<path d="${sidePath}"/>` },
        ];

        if (includeLid) {
          // Lid panel (W x D): slots-in on all 4 sides to snap onto top tabs
          const lidPath = buildFingerPanelPath(
            W,
            D,
            t,
            k,
            { top: 'slots-in', right: 'slots-in', bottom: 'slots-in', left: 'slots-in' },
            fingerW
          );
          items.push({
            label: 'Top Lid',
            widthPt: W,
            heightPt: D,
            engraveInnerSvg: '',
            cutInnerSvg: `<path d="${lidPath}"/>`,
          });
        }

        const packed = buildC180SheetSvg(items, 0.2, 0.15);
        if (runId !== runCounterRef.current) return;
        setSheet(packed);
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [boxWidthIn, boxDepthIn, boxHeightIn, thicknessIn, kerfIn, includeLid, frontLabel]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">Width (in)</label>
            <NumericInput
              value={boxWidthIn}
              onChange={setBoxWidthIn}
              min={1.5}
              max={12}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">Depth (in)</label>
            <NumericInput
              value={boxDepthIn}
              onChange={setBoxDepthIn}
              min={1.5}
              max={10}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">Height (in)</label>
            <NumericInput
              value={boxHeightIn}
              onChange={setBoxHeightIn}
              min={1.0}
              max={8}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>
        </div>

        {/* Material thickness presets */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Material Thickness (in)
            </label>
            <div className="flex items-center gap-1">
              {[
                { label: '3mm', val: 0.118 },
                { label: '1/8"', val: 0.125 },
                { label: '1/4"', val: 0.25 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setThicknessIn(p.val)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                    Math.abs(thicknessIn - p.val) < 0.003
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <NumericInput
            value={thicknessIn}
            onChange={setThicknessIn}
            min={0.06}
            max={0.35}
            className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Laser Kerf Compensation (in)
            </label>
            <span className="text-[11px] text-zinc-500">C180 wood ≈ 0.006&quot;</span>
          </div>
          <NumericInput
            value={kerfIn}
            onChange={setKerfIn}
            min={0}
            max={0.02}
            className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Box Style
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setIncludeLid(false)}
              className={`py-2 px-2 rounded-lg text-xs font-semibold border ${
                !includeLid
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              Open Top Tray
              <span className="block text-[10px] font-normal opacity-80">5 Panels (Card/Gift Box)</span>
            </button>
            <button
              type="button"
              onClick={() => setIncludeLid(true)}
              className={`py-2 px-2 rounded-lg text-xs font-semibold border ${
                includeLid
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-400'
              }`}
            >
              Closed 6-Side Box
              <span className="block text-[10px] font-normal opacity-80">6 Panels w/ Top</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Front Panel Engraving <span className="font-normal text-zinc-500">(optional)</span>
          </label>
          <input
            type="text"
            value={frontLabel}
            onChange={(e) => setFrontLabel(e.target.value)}
            placeholder="SHEP'S WOODWORKS"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm text-zinc-100"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(
              sheet.illustratorSvg,
              `finger-box-${boxWidthIn}x${boxDepthIn}x${boxHeightIn}.svg`
            );
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Box Panels SVG
        </button>
      </div>

      {/* Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[520px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Box className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Finger-Joint Box Layout Preview</span>
          </div>
          {sheet && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-200 font-mono">
                {sheet.sheetWidthIn.toFixed(2)}&quot; × {sheet.sheetHeightIn.toFixed(2)}&quot;
              </span>
              {sheet.exceedsC180Bed ? (
                <span className="px-2 py-1 rounded-full bg-red-500/20 text-red-300 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Exceeds C180
                </span>
              ) : (
                <span className="px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-300 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Fits C180
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 rounded-xl bg-white border border-zinc-700 p-6 flex items-center justify-center overflow-auto min-h-[400px]">
          {sheet && (
            <div
              className="w-full max-w-[760px] max-h-[460px] flex items-center justify-center [&>svg]:max-h-[440px] [&>svg]:w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: sheet.previewSvg }}
            />
          )}
        </div>
        <p className="text-[11px] text-zinc-500 mt-3">
          Tip: Measure your 1/8&quot; plywood with calipers (often 0.118&quot;–0.125&quot;) and enter it above for dead-on press-fit joints on your C180!
        </p>
      </div>
    </div>
  );
}
