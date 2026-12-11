import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Gamepad2,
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

type PieceTheme = 'xo' | 'hearts-stars' | 'pines-paws';

function pieceSvgIcon(theme: PieceTheme, side: 'A' | 'B', size: number): string {
  const s = size / 100;
  if (theme === 'xo') {
    if (side === 'A') {
      return `<g transform="scale(${s.toFixed(4)})"><path d="M22 22 L78 78 M78 22 L22 78" fill="none" stroke="#000000" stroke-width="14" stroke-linecap="round"/></g>`;
    }
    return `<g transform="scale(${s.toFixed(4)})"><circle cx="50" cy="50" r="30" fill="none" stroke="#000000" stroke-width="13"/></g>`;
  }
  if (theme === 'hearts-stars') {
    if (side === 'A') {
      return `<g transform="scale(${s.toFixed(4)})"><path d="M50 82 C20 62 12 42 20 28 C27 16 42 18 50 30 C58 18 73 16 80 28 C88 42 80 62 50 82 Z" fill="#000000"/></g>`;
    }
    return `<g transform="scale(${s.toFixed(4)})"><polygon points="50,12 61,38 89,40 67,58 74,86 50,71 26,86 33,58 11,40 39,38" fill="#000000"/></g>`;
  }
  // pines-paws
  if (side === 'A') {
    return `<g transform="scale(${s.toFixed(4)})"><path d="M50 10 L74 42 L62 42 L80 68 L64 68 L84 86 L56 86 L56 94 L44 94 L44 86 L16 86 L36 68 L20 68 L38 42 L26 42 Z" fill="#000000"/></g>`;
  }
  return `<g transform="scale(${s.toFixed(4)})">
    <ellipse cx="50" cy="64" rx="22" ry="17" fill="#000000"/>
    <ellipse cx="26" cy="42" rx="9" ry="12" transform="rotate(-18 26 42)" fill="#000000"/>
    <ellipse cx="42" cy="30" rx="9" ry="13" transform="rotate(-6 42 30)" fill="#000000"/>
    <ellipse cx="58" cy="30" rx="9" ry="13" transform="rotate(6 58 30)" fill="#000000"/>
    <ellipse cx="74" cy="42" rx="9" ry="12" transform="rotate(18 74 42)" fill="#000000"/>
  </g>`;
}

export default function TicTacToeGenerator() {
  const [title, setTitle] = useState<string>('TIC-TAC-TOE');
  const [subtitle, setSubtitle] = useState<string>('CAMP SHEPARD · MAINE');
  const [theme, setTheme] = useState<PieceTheme>('pines-paws');
  const [boardSizeIn, setBoardSizeIn] = useState<number>(5.5);
  const [includePieces, setIncludePieces] = useState<boolean>(true);
  const [previewStyle, setPreviewStyle] = useState<'wood' | 'sheet'>('wood');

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
        const font = await loadBundledFont('bundled:anton');
        if (runId !== runCounterRef.current) return;

        const W = Math.max(4.0, Math.min(10.0, boardSizeIn)) * PT_PER_INCH;
        const hasTitle = title.trim().length > 0;
        const hasSub = subtitle.trim().length > 0;
        const headerH = hasTitle || hasSub ? W * 0.2 : 0;
        const H = W + headerH;
        const cornerR = W * 0.08;

        // Board outer cut + engraved border
        const boardCut = `<rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(
          2
        )}" rx="${cornerR.toFixed(2)}" ry="${cornerR.toFixed(2)}"/>`;

        const inset = W * 0.045;
        const boardEngraveParts: string[] = [
          `<rect x="${inset.toFixed(2)}" y="${inset.toFixed(2)}" width="${(
            W -
            inset * 2
          ).toFixed(2)}" height="${(H - inset * 2).toFixed(2)}" rx="${(
            cornerR * 0.72
          ).toFixed(2)}" ry="${(cornerR * 0.72).toFixed(
            2
          )}" fill="none" stroke="#000000" stroke-width="2.2"/>`,
        ];

        // Title & subtitle
        if (hasTitle) {
          let fs = W * 0.085;
          let out = buildNormalizedTextOutline(font, title.trim().toUpperCase(), fs, 1.4);
          if (out.widthPt > W * 0.78) {
            fs *= (W * 0.78) / out.widthPt;
            out = buildNormalizedTextOutline(font, title.trim().toUpperCase(), fs, 1.0);
          }
          const tx = (W - out.widthPt) * 0.5;
          const ty = inset + (hasSub ? headerH * 0.28 : headerH * 0.48) - out.heightPt * 0.5;
          boardEngraveParts.push(
            `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
          );
        }
        if (hasSub) {
          let fs = W * 0.042;
          let out = buildNormalizedTextOutline(font, subtitle.trim().toUpperCase(), fs, 1.2);
          if (out.widthPt > W * 0.78) {
            fs *= (W * 0.78) / out.widthPt;
            out = buildNormalizedTextOutline(font, subtitle.trim().toUpperCase(), fs, 0.9);
          }
          const tx = (W - out.widthPt) * 0.5;
          const ty = inset + headerH * 0.72 - out.heightPt * 0.5;
          boardEngraveParts.push(
            `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)})"><path d="${out.pathD}" fill="#000000"/></g>`
          );
        }

        // 3x3 Grid
        const gridPad = W * 0.11;
        const gridSize = W - gridPad * 2;
        const gridX = gridPad;
        const gridY = headerH + gridPad;
        const cell = gridSize / 3;
        const strokeW = Math.max(2.6, W * 0.01);

        boardEngraveParts.push(
          `<line x1="${(gridX + cell).toFixed(2)}" y1="${gridY.toFixed(2)}" x2="${(
            gridX + cell
          ).toFixed(2)}" y2="${(gridY + gridSize).toFixed(
            2
          )}" stroke="#000000" stroke-width="${strokeW.toFixed(2)}" stroke-linecap="round"/>`,
          `<line x1="${(gridX + cell * 2).toFixed(2)}" y1="${gridY.toFixed(2)}" x2="${(
            gridX +
            cell * 2
          ).toFixed(2)}" y2="${(gridY + gridSize).toFixed(
            2
          )}" stroke="#000000" stroke-width="${strokeW.toFixed(2)}" stroke-linecap="round"/>`,
          `<line x1="${gridX.toFixed(2)}" y1="${(gridY + cell).toFixed(2)}" x2="${(
            gridX + gridSize
          ).toFixed(2)}" y2="${(gridY + cell).toFixed(
            2
          )}" stroke="#000000" stroke-width="${strokeW.toFixed(2)}" stroke-linecap="round"/>`,
          `<line x1="${gridX.toFixed(2)}" y1="${(gridY + cell * 2).toFixed(2)}" x2="${(
            gridX + gridSize
          ).toFixed(2)}" y2="${(gridY + cell * 2).toFixed(
            2
          )}" stroke="#000000" stroke-width="${strokeW.toFixed(2)}" stroke-linecap="round"/>`
        );

        const items: GeneratedLaserItem[] = [
          {
            label: 'Tic-Tac-Toe Board',
            widthPt: W,
            heightPt: H,
            engraveInnerSvg: boardEngraveParts.join(''),
            cutInnerSvg: boardCut,
          },
        ];

        // 10 Round Wooden Game Tokens (5 Side A + 5 Side B) sized cleanly to fit inside each cell!
        const tokenD = cell * 0.78;
        const tokenR = tokenD * 0.5;
        const iconSize = tokenD * 0.68;
        const iconOff = (tokenD - iconSize) * 0.5;

        if (includePieces) {
          const pieceGap = 6;
          const cols = 2;
          const rows = 5;
          const trayW = cols * tokenD + (cols - 1) * pieceGap;
          const trayH = rows * tokenD + (rows - 1) * pieceGap;
          const pEngrave: string[] = [];
          const pCut: string[] = [];

          for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 2; c++) {
              const px = c * (tokenD + pieceGap);
              const py = r * (tokenD + pieceGap);
              const side: 'A' | 'B' = c === 0 ? 'A' : 'B';
              pCut.push(
                `<circle cx="${(px + tokenR).toFixed(2)}" cy="${(py + tokenR).toFixed(
                  2
                )}" r="${tokenR.toFixed(2)}"/>`
              );
              pEngrave.push(
                `<g transform="translate(${(px + iconOff).toFixed(2)}, ${(py + iconOff).toFixed(
                  2
                )})">${pieceSvgIcon(theme, side, iconSize)}</g>`
              );
            }
          }

          items.push({
            label: '10 Game Pieces',
            widthPt: trayW,
            heightPt: trayH,
            engraveInnerSvg: pEngrave.join(''),
            cutInnerSvg: pCut.join(''),
          });
        }

        const packed = buildC180SheetSvg(items, 0.25, 0.15);

        // Realistic assembled wood preview (board with sample tokens placed in cells!)
        const pad = 14;
        const samplePlacements: [number, number, 'A' | 'B'][] = [
          [0, 0, 'A'],
          [1, 1, 'B'],
          [2, 0, 'A'],
          [0, 2, 'B'],
          [2, 2, 'A'],
        ];
        const sampleTokensSvg = samplePlacements
          .map(([col, row, side]) => {
            const cx = gridX + col * cell + cell * 0.5;
            const cy = gridY + row * cell + cell * 0.5;
            return `<g>
              <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${tokenR.toFixed(
              2
            )}" fill="#f5e3c6" stroke="#78350f" stroke-width="1.4"/>
              <g transform="translate(${(cx - iconSize * 0.5).toFixed(2)}, ${(
              cy -
              iconSize * 0.5
            ).toFixed(2)})">${pieceSvgIcon(theme, side, iconSize).replace(/#000000/g, '#291507')}</g>
            </g>`;
          })
          .join('');

        const woodSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${(
          W +
          pad * 2
        ).toFixed(2)} ${(H + pad * 2).toFixed(2)}" width="100%" height="100%">
          <defs>
            <linearGradient id="tttWood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#d7ab70"/>
              <stop offset="100%" stop-color="#b98345"/>
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="${W.toFixed(2)}" height="${H.toFixed(2)}" rx="${cornerR.toFixed(
          2
        )}" ry="${cornerR.toFixed(2)}" fill="url(#tttWood)" stroke="#5c3312" stroke-width="2"/>
          <g>${boardEngraveParts.join('').replace(/#000000/g, '#291507')}</g>
          ${sampleTokensSvg}
        </svg>`;

        if (runId !== runCounterRef.current) return;
        setSheet(packed);
        setWoodPreviewSvg(woodSvg);
      } finally {
        if (runId === runCounterRef.current) setGenerating(false);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [title, subtitle, theme, boardSizeIn, includePieces]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[370px_1fr] gap-4 items-start">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Board Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="TIC-TAC-TOE"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm font-bold text-zinc-100"
          />
        </div>
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
            Subtitle <span className="font-normal text-zinc-500">(optional)</span>
          </label>
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="CAMP SHEPARD · MAINE"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-1.5 text-sm text-zinc-100"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
            Game Pieces Theme
          </label>
          <div className="grid grid-cols-1 gap-1.5">
            {(
              [
                ['pines-paws', 'Pine Trees vs. Paw Prints (Cabin / Maine)'],
                ['xo', 'Classic X vs. O'],
                ['hearts-stars', 'Hearts vs. Stars'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTheme(id)}
                className={`py-2 px-3 rounded-lg text-xs font-semibold text-left border ${
                  theme === id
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
            Board Width (inches)
          </label>
          <NumericInput
            value={boardSizeIn}
            onChange={setBoardSizeIn}
            min={4.0}
            max={9.5}
            className="w-full text-center rounded-lg bg-zinc-950 border border-zinc-700 py-1.5 text-sm font-semibold text-zinc-100"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includePieces}
            onChange={(e) => setIncludePieces(e.target.checked)}
            className="accent-amber-500"
          />
          Include 10 matching cutout tokens (5 + 5) on sheet
        </label>

        <button
          type="button"
          onClick={() => {
            if (!sheet) return;
            downloadSvgFile(sheet.illustratorSvg, `tic-tac-toe-${theme}.svg`);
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
            <Gamepad2 className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-zinc-100">Tic-Tac-Toe Board Preview</span>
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
                Board Look
              </button>
              <button
                type="button"
                onClick={() => setPreviewStyle('sheet')}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  previewStyle === 'sheet' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Full Cut Sheet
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
            previewStyle === 'wood' ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-zinc-700'
          }`}
        >
          {sheet && (
            <div
              className="w-full max-w-[680px] max-h-[460px] flex items-center justify-center [&>svg]:max-h-[440px] [&>svg]:w-auto [&>svg]:h-full"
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
