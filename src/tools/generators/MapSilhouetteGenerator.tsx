import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Download,
  Heart,
  Loader2,
  MapPin,
  Star,
} from 'lucide-react';
import polygonClipping, { type MultiPolygon, type Ring } from 'polygon-clipping';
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
import {
  circleMultiPolygon,
  getMultiPolygonBounds,
  heartMultiPolygon,
  multiPolygonToSvgPathD,
  starMultiPolygon,
} from '../../lib/booleanSvg';
import type { CustomizerSpec } from '../../types/business';

interface StateShapeData {
  code: string;
  name: string;
  width: number;
  height: number;
  topAnchor: { x: number; y: number };
  center: { x: number; y: number };
  rings: [number, number][][];
}

const DEFAULT_CAPTIONS: Record<string, string> = {
  ME: 'Brownfield, ME',
  NH: 'North Conway, NH',
  TX: 'Austin, TX',
  VT: 'Burlington, VT',
  MA: 'Boston, MA',
};

const CAPTION_FONTS = [
  { id: 'bundled:lobster', label: 'Lobster', family: 'GenLobster' },
  { id: 'bundled:pacifico', label: 'Pacifico', family: 'GenPacifico' },
  { id: 'bundled:great-vibes', label: 'Great Vibes', family: 'GenGreatVibes' },
  { id: 'bundled:graduate', label: 'Varsity', family: 'GenGraduate' },
];

type MapInitialParams = Extract<CustomizerSpec, { generator: 'map-silhouette' }>['params'];

interface MapSilhouetteGeneratorProps {
  initialParams?: MapInitialParams | null;
}

export default function MapSilhouetteGenerator({ initialParams }: MapSilhouetteGeneratorProps) {
  const [states, setStates] = useState<StateShapeData[]>([]);
  const [loadingStates, setLoadingStates] = useState<boolean>(true);
  const [selectedCode, setSelectedCode] = useState<string>('ME');

  const [caption, setCaption] = useState<string>('Brownfield, ME');
  const [captionFontId, setCaptionFontId] = useState<string>('bundled:pacifico');
  const [captionSizePct, setCaptionSizePct] = useState<number>(11);
  const [captionXPct, setCaptionXPct] = useState<number>(50);
  const [captionYPct, setCaptionYPct] = useState<number>(46);

  const [pinType, setPinType] = useState<'heart' | 'star' | 'circle' | 'none'>('heart');
  const [pinSizePct, setPinSizePct] = useState<number>(10);
  const [pinXPct, setPinXPct] = useState<number>(38);
  const [pinYPct, setPinYPct] = useState<number>(72);
  const [clickTarget, setClickTarget] = useState<'pin' | 'caption'>('pin');

  const [includeHoop, setIncludeHoop] = useState<boolean>(true);
  const [holeDiameterMm, setHoleDiameterMm] = useState<number>(3);
  const [hoopNudgeXPct, setHoopNudgeXPct] = useState<number>(0);
  const [hoopNudgeYPct, setHoopNudgeYPct] = useState<number>(0);

  const [maxDimIn, setMaxDimIn] = useState<number>(4.0);
  const [previewStyle, setPreviewStyle] = useState<'wood' | 'cutlines'>('wood');

  const [generating, setGenerating] = useState<boolean>(false);
  const [sheet, setSheet] = useState<PackedSheetResult | null>(null);
  const [woodPreviewSvg, setWoodPreviewSvg] = useState<string>('');
  const [previewMeta, setPreviewMeta] = useState<{
    vbMinX: number;
    vbMinY: number;
    vbW: number;
    vbH: number;
    stateOffsetX: number;
    stateOffsetY: number;
    stateWpt: number;
    stateHpt: number;
  } | null>(null);

  const runCounterRef = useRef(0);
  const svgContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!initialParams) return;
    setSelectedCode(initialParams.selectedCode);
    setCaption(initialParams.caption);
    setCaptionFontId(initialParams.captionFontId);
    setCaptionXPct(initialParams.captionXPct);
    setCaptionYPct(initialParams.captionYPct);
    setPinType(initialParams.pinType);
    setPinXPct(initialParams.pinXPct);
    setPinYPct(initialParams.pinYPct);
    setMaxDimIn(initialParams.maxDimIn);
  }, [initialParams]);

  useEffect(() => {
    preloadAllBundledFonts();
    let cancelled = false;
    fetch('/data/us-states.json')
      .then((r) => r.json())
      .then((data: StateShapeData[]) => {
        if (!cancelled) {
          setStates(data);
          setLoadingStates(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingStates(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentState = useMemo(
    () => states.find((s) => s.code === selectedCode) || states[0] || null,
    [states, selectedCode]
  );

  const handleStateChange = (code: string) => {
    setSelectedCode(code);
    const st = states.find((s) => s.code === code);
    if (st) {
      setCaption(DEFAULT_CAPTIONS[code] || `${st.name}`);
      const cxPct = Math.round((st.center.x / st.width) * 100);
      const cyPct = Math.round((st.center.y / st.height) * 100);
      setCaptionXPct(cxPct);
      setCaptionYPct(Math.max(25, cyPct - 8));
      setPinXPct(cxPct);
      setPinYPct(Math.min(78, cyPct + 12));
      setHoopNudgeXPct(0);
      setHoopNudgeYPct(0);
    }
  };

  useEffect(() => {
    if (!currentState) return;
    const runId = ++runCounterRef.current;

    const timer = window.setTimeout(async () => {
      setGenerating(true);
      try {
        const capFont = await loadBundledFont(captionFontId);
        if (runId !== runCounterRef.current) return;

        // Scale state coordinates to exact physical points (max dimension = maxDimIn)
        const targetMaxPt = Math.max(1.5, Math.min(16, maxDimIn)) * PT_PER_INCH;
        const scale = targetMaxPt / Math.max(currentState.width, currentState.height);
        const stateWpt = currentState.width * scale;
        const stateHpt = currentState.height * scale;

        let stateMp: MultiPolygon = currentState.rings.map((ring) => {
          const scaledRing: Ring = ring.map(([x, y]) => [x * scale, y * scale]);
          if (
            scaledRing.length > 0 &&
            (scaledRing[0][0] !== scaledRing[scaledRing.length - 1][0] ||
              scaledRing[0][1] !== scaledRing[scaledRing.length - 1][1])
          ) {
            scaledRing.push(scaledRing[0]);
          }
          return [scaledRing];
        });

        // Weld optional top hanging hoop cleanly onto the highest anchor point of the state
        let hoopHolePt: { cx: number; cy: number; r: number } | null = null;
        if (includeHoop) {
          const holeR = holeDiameterMm * 0.5 * PT_PER_MM;
          const wallPt = 2.75 * PT_PER_MM;
          const outerR = holeR + wallPt;
          const hx =
            currentState.topAnchor.x * scale + (hoopNudgeXPct / 100) * stateWpt;
          const hy =
            currentState.topAnchor.y * scale -
            outerR * 0.42 +
            (hoopNudgeYPct / 100) * stateHpt;

          const hoopBoss = circleMultiPolygon(hx, hy, outerR, 40);
          stateMp = polygonClipping.union(stateMp, hoopBoss);
          hoopHolePt = { cx: hx, cy: hy, r: holeR };
        }

        // Compute bounds after hoop weld so item starts cleanly at (0, 0)
        const bounds = getMultiPolygonBounds(stateMp);
        const tx = -bounds.minX;
        const ty = -bounds.minY;

        const outerCutPathD = multiPolygonToSvgPathD(stateMp, tx, ty);

        // Pin cutout path (inside <g id="Cut">)
        let pinCutSvg = '';
        let pinPreviewSvg = '';
        if (pinType !== 'none') {
          const px = (pinXPct / 100) * stateWpt + tx;
          const py = (pinYPct / 100) * stateHpt + ty;
          const pSize = (pinSizePct / 100) * Math.min(stateWpt, stateHpt);

          let pinMp: MultiPolygon;
          if (pinType === 'heart') {
            pinMp = heartMultiPolygon(px, py, pSize, pSize * 0.92, 64);
          } else if (pinType === 'star') {
            pinMp = starMultiPolygon(px, py, pSize * 0.55, pSize * 0.24);
          } else {
            pinMp = circleMultiPolygon(px, py, pSize * 0.42, 48);
          }
          const pinD = multiPolygonToSvgPathD(pinMp);
          pinCutSvg = `<path d="${pinD}"/>`;
          pinPreviewSvg = `<path d="${pinD}" fill="#18181b" stroke="#6b3d17" stroke-width="1.2"/>`;
        }

        // Engraved caption (supports multiple centered lines inside <g id="Engrave">)
        let captionEngraveSvg = '';
        const capLines = caption
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0);
        if (capLines.length > 0) {
          const fontSizePt = Math.max(8, (captionSizePct / 100) * Math.min(stateWpt, stateHpt));
          const lineStep = fontSizePt * 1.18;
          const outlines = capLines.map((line) =>
            buildNormalizedTextOutline(capFont, line, fontSizePt, 0.3)
          );
          const totalBlockH =
            outlines.length === 1
              ? outlines[0].heightPt
              : (outlines.length - 1) * lineStep + outlines[outlines.length - 1].heightPt;
          const centerX = (captionXPct / 100) * stateWpt + tx;
          const startY = (captionYPct / 100) * stateHpt + ty - totalBlockH * 0.5;

          const lineSvgs: string[] = [];
          for (let i = 0; i < outlines.length; i++) {
            const o = outlines[i];
            if (!o.pathD) continue;
            const lx = centerX - o.widthPt * 0.5;
            const ly = startY + i * lineStep;
            lineSvgs.push(
              `<g transform="translate(${lx.toFixed(2)}, ${ly.toFixed(2)})"><path d="${o.pathD}" fill="#000000"/></g>`
            );
          }
          captionEngraveSvg = lineSvgs.join('');
        }

        const hoopHoleSvg = hoopHolePt
          ? `<circle cx="${(hoopHolePt.cx + tx).toFixed(2)}" cy="${(hoopHolePt.cy + ty).toFixed(
              2
            )}" r="${hoopHolePt.r.toFixed(2)}"/>`
          : '';

        const packed = buildC180SheetSvg(
          [
            {
              label: currentState.name,
              widthPt: bounds.width,
              heightPt: bounds.height,
              engraveInnerSvg: captionEngraveSvg,
              cutInnerSvg: `<path d="${outerCutPathD}"/>${hoopHoleSvg}${pinCutSvg}`,
            },
          ],
          0.2,
          0.15
        );

        const pad = 16;
        const vbW = bounds.width + pad * 2;
        const vbH = bounds.height + pad * 2;

        const woodSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${vbW.toFixed(
          2
        )} ${vbH.toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="stateWood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#e9c896"/>
              <stop offset="55%" stop-color="#d7ab70"/>
              <stop offset="100%" stop-color="#c08d50"/>
            </linearGradient>
          </defs>
          <path d="${outerCutPathD}" fill="url(#stateWood)" stroke="#5c3312" stroke-width="${Math.max(
          1.2,
          bounds.width * 0.004
        ).toFixed(2)}" stroke-linejoin="round"/>
          ${
            hoopHolePt
              ? `<circle cx="${(hoopHolePt.cx + tx).toFixed(2)}" cy="${(hoopHolePt.cy + ty).toFixed(
                  2
                )}" r="${hoopHolePt.r.toFixed(2)}" fill="#18181b" stroke="#5c3312" stroke-width="1"/>`
              : ''
          }
          ${pinPreviewSvg}
          <g fill="#231206">${captionEngraveSvg}</g>
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setWoodPreviewSvg(woodSvg);
        setPreviewMeta({
          vbMinX: -pad,
          vbMinY: -pad,
          vbW,
          vbH,
          stateOffsetX: tx,
          stateOffsetY: ty,
          stateWpt,
          stateHpt,
        });
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 140);

    return () => window.clearTimeout(timer);
  }, [
    currentState,
    caption,
    captionFontId,
    captionSizePct,
    captionXPct,
    captionYPct,
    pinType,
    pinSizePct,
    pinXPct,
    pinYPct,
    includeHoop,
    holeDiameterMm,
    hoopNudgeXPct,
    hoopNudgeYPct,
    maxDimIn,
  ]);

  // Interactive click directly on the state SVG to place the Heart Pin or Caption!
  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!previewMeta || !svgContainerRef.current) return;
    const svgEl = svgContainerRef.current.querySelector('svg');
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    // Account for preserveAspectRatio="xMidYMid meet"
    const scale = Math.min(rect.width / previewMeta.vbW, rect.height / previewMeta.vbH);
    const renderedW = previewMeta.vbW * scale;
    const renderedH = previewMeta.vbH * scale;
    const offsetX = (rect.width - renderedW) * 0.5;
    const offsetY = (rect.height - renderedH) * 0.5;

    const svgX = previewMeta.vbMinX + (e.clientX - rect.left - offsetX) / scale;
    const svgY = previewMeta.vbMinY + (e.clientY - rect.top - offsetY) / scale;

    const pctX = Math.max(
      5,
      Math.min(95, Math.round(((svgX - previewMeta.stateOffsetX) / previewMeta.stateWpt) * 100))
    );
    const pctY = Math.max(
      5,
      Math.min(95, Math.round(((svgY - previewMeta.stateOffsetY) / previewMeta.stateHpt) * 100))
    );

    if (clickTarget === 'pin') {
      setPinXPct(pctX);
      setPinYPct(pctY);
    } else {
      setCaptionXPct(pctX);
      setCaptionYPct(pctY);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      {/* Left Controls */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        {/* State Selector */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            US State Silhouette
          </label>
          {loadingStates ? (
            <div className="text-xs text-zinc-400 py-2">Loading 50 US states...</div>
          ) : (
            <select
              value={selectedCode}
              onChange={(e) => handleStateChange(e.target.value)}
              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm font-semibold text-zinc-100 focus:outline-none focus:border-amber-500"
            >
              {states.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          )}
          <div className="flex flex-wrap gap-1 mt-1.5">
            {['ME', 'NH', 'VT', 'MA', 'TX', 'FL'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => handleStateChange(code)}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  selectedCode === code
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        {/* Click-to-place mode */}
        <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold text-amber-300 uppercase">
              Click on State to Move:
            </span>
            <div className="inline-flex rounded-md bg-zinc-950 border border-zinc-800 p-0.5">
              <button
                type="button"
                onClick={() => setClickTarget('pin')}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                  clickTarget === 'pin' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Heart Pin
              </button>
              <button
                type="button"
                onClick={() => setClickTarget('caption')}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                  clickTarget === 'caption' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Caption
              </button>
            </div>
          </div>
          <p className="text-[11px] text-zinc-400">
            Click anywhere on the state preview to drop the {clickTarget === 'pin' ? 'cutout pin' : 'engraved caption'} right where you want it.
          </p>
        </div>

        {/* Map Pin Cutout */}
        <div className="space-y-2 pt-1 border-t border-zinc-800">
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
            Map Pin Cutout
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                ['heart', 'Heart', Heart],
                ['star', 'Star', Star],
                ['circle', 'Dot', MapPin],
                ['none', 'None', null],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPinType(id)}
                className={`py-1.5 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1 ${
                  pinType === id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                {Icon && <Icon className="w-3 h-3" />}
                {label}
              </button>
            ))}
          </div>
          {pinType !== 'none' && (
            <div>
              <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                <span>Pin Size</span>
                <span>{pinSizePct}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={22}
                step={1}
                value={pinSizePct}
                onChange={(e) => setPinSizePct(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          )}
        </div>

        {/* Engraved Caption */}
        <div className="space-y-2 pt-1 border-t border-zinc-800">
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
            Engraved Caption <span className="font-normal text-zinc-500">(multi-line supported)</span>
          </label>
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={2}
            placeholder={'Home\nBrownfield, ME'}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm text-zinc-100 focus:outline-none focus:border-amber-500 resize-y"
          />
          <div className="grid grid-cols-4 gap-1">
            {CAPTION_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCaptionFontId(f.id)}
                style={{ fontFamily: `'${f.family}', sans-serif` }}
                className={`py-1.5 px-1 rounded-lg text-[11px] border truncate ${
                  captionFontId === f.id
                    ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
              <span>Caption Size</span>
              <span>{captionSizePct}%</span>
            </div>
            <input
              type="range"
              min={6}
              max={24}
              step={1}
              value={captionSizePct}
              onChange={(e) => setCaptionSizePct(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>
        </div>

        {/* Size & Hanging Hoop */}
        <div className="space-y-2.5 pt-1 border-t border-zinc-800">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
              Max Width / Height (inches)
            </label>
            <NumericInput
              value={maxDimIn}
              onChange={setMaxDimIn}
              min={2}
              max={16}
              className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
            />
          </div>

          <div>
            <HangingHoleSlider
              enabled={includeHoop}
              onEnabledChange={setIncludeHoop}
              holeDiameterMm={holeDiameterMm}
              onHoleDiameterMmChange={setHoleDiameterMm}
              checkboxLabel="Top Hanging Hoop"
            />
            {includeHoop && (
              <div className="flex items-center justify-between gap-2 mt-2">
                <span className="text-[11px] text-zinc-500">Nudge Hoop:</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setHoopNudgeXPct((v) => v - 3)}
                    className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  >
                    <ArrowLeft className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHoopNudgeXPct((v) => v + 3)}
                    className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  >
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHoopNudgeYPct((v) => v - 2)}
                    className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHoopNudgeYPct((v) => v + 2)}
                    className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Download */}
        <button
          type="button"
          onClick={() => {
            if (!sheet || !currentState) return;
            downloadSvgFile(
              sheet.illustratorSvg,
              `map-silhouette-${currentState.code.toLowerCase()}.svg`
            );
          }}
          disabled={!sheet || generating}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
        >
          {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download Illustrator SVG
        </button>
      </div>

      {/* Right Interactive Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col min-h-[540px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">
              {currentState ? `${currentState.name} Silhouette Preview` : 'Map Silhouette Preview'}
            </span>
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
                onClick={() => setPreviewStyle('cutlines')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  previewStyle === 'cutlines' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Laser Cutlines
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
          className={`flex-1 rounded-xl border p-6 flex flex-col items-center justify-center relative overflow-auto min-h-[420px] ${
            previewStyle === 'wood'
              ? 'bg-zinc-950 border-zinc-800'
              : 'bg-white border-zinc-700'
          }`}
        >
          {generating && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-zinc-900/90 text-amber-300 text-xs flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Updating...
            </div>
          )}

          {sheet ? (
            <div
              ref={svgContainerRef}
              onClick={handlePreviewClick}
              title={`Click anywhere on the state to move the ${clickTarget === 'pin' ? 'Heart Pin' : 'Caption'}`}
              className="w-full max-w-[540px] h-[440px] cursor-crosshair flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
              dangerouslySetInnerHTML={{
                __html: previewStyle === 'wood' ? woodPreviewSvg : sheet.previewSvg,
              }}
            />
          ) : (
            <p className="text-zinc-500 text-sm">Loading map data...</p>
          )}
        </div>

        <p className="text-[11px] text-zinc-500 mt-3">
          Tip: Click directly on the state to place your cutout heart pin (or switch to Caption mode to reposition the text). Great for rearview mirror charms, ornaments, and Maine/NH home signs!
        </p>
      </div>
    </div>
  );
}
