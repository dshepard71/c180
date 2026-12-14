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

type PieceIconId =
  | 'pine'
  | 'moose'
  | 'loon'
  | 'canoe'
  | 'paw'
  | 'lobster'
  | 'lighthouse'
  | 'campfire'
  | 'tent'
  | 'fish'
  | 'anchor'
  | 'snowflake'
  | 'x'
  | 'o'
  | 'heart'
  | 'star'
  | 'pumpkin'
  | 'bone'
  | 'sun'
  | 'moon';

interface PieceIconDef {
  id: PieceIconId;
  label: string;
  svg100: string;
}

const PIECE_ICONS: PieceIconDef[] = [
  {
    id: 'pine',
    label: 'Pine Tree',
    svg100: '<path d="M50 8 L74 40 L62 40 L80 66 L64 66 L84 85 L56 85 L56 94 L44 94 L44 85 L16 85 L36 66 L20 66 L38 40 L26 40 Z" fill="#000000"/>',
  },
  {
    id: 'moose',
    label: 'Moose',
    svg100:
      '<path d="M18 24 C10 18 12 10 19 14 C21 15 22 18 24 18 C25 14 28 11 31 15 C32 17 31 21 34 24 C38 28 41 33 43 37 L57 37 C59 33 62 28 66 24 C69 21 68 17 69 15 C72 11 75 14 76 18 C78 18 79 15 81 14 C88 10 90 18 82 24 C86 24 91 27 87 32 C82 37 74 37 68 38 C64 42 62 46 61 52 L64 66 C65 73 61 81 55 86 L50 90 L45 86 C39 81 35 73 36 66 L39 52 C38 46 36 42 32 38 C26 37 18 37 13 32 C9 27 14 24 18 24 Z" fill="#000000"/>',
  },
  {
    id: 'loon',
    label: 'Loon',
    svg100:
      '<path d="M12 68 C22 65 34 64 48 64 C60 64 72 60 80 56 C78 52 72 48 64 47 C54 46 42 48 36 44 C33 41 34 32 38 27 C42 22 50 22 54 26 L67 28 L55 32 C53 36 52 40 56 42 C68 43 82 48 88 57 C86 65 78 72 64 74 C44 77 24 75 12 68 Z M14 82 Q32 76 50 82 T86 82" fill="#000000"/>' +
      '<path d="M14 82 Q32 77 50 82 T86 82" fill="none" stroke="#000000" stroke-width="5" stroke-linecap="round"/>',
  },
  {
    id: 'canoe',
    label: 'Canoe',
    svg100:
      '<path d="M10 52 C14 68 28 76 50 76 C72 76 86 68 90 52 C84 58 70 61 50 61 C30 61 16 58 10 52 Z" fill="#000000"/>' +
      '<path d="M22 46 L74 22" fill="none" stroke="#000000" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M70 16 L84 18 L79 30 L67 25 Z" fill="#000000"/>',
  },
  {
    id: 'paw',
    label: 'Bear Paw',
    svg100:
      '<ellipse cx="50" cy="64" rx="22" ry="17" fill="#000000"/>' +
      '<ellipse cx="26" cy="42" rx="9" ry="12" transform="rotate(-18 26 42)" fill="#000000"/>' +
      '<ellipse cx="42" cy="30" rx="9" ry="13" transform="rotate(-6 42 30)" fill="#000000"/>' +
      '<ellipse cx="58" cy="30" rx="9" ry="13" transform="rotate(6 58 30)" fill="#000000"/>' +
      '<ellipse cx="74" cy="42" rx="9" ry="12" transform="rotate(18 74 42)" fill="#000000"/>',
  },
  {
    id: 'lobster',
    label: 'Lobster',
    svg100:
      '<ellipse cx="50" cy="54" rx="13" ry="22" fill="#000000"/>' +
      '<path d="M40 72 L34 86 L50 82 L66 86 L60 72 Z" fill="#000000"/>' +
      '<path d="M40 36 C26 30 18 20 24 12 C28 8 34 14 33 22 C37 16 42 18 39 27 L44 34 Z" fill="#000000"/>' +
      '<path d="M60 36 C74 30 82 20 76 12 C72 8 66 14 67 22 C63 16 58 18 61 27 L56 34 Z" fill="#000000"/>' +
      '<path d="M37 46 L18 42 M37 54 L17 56 M38 62 L20 68 M63 46 L82 42 M63 54 L83 56 M62 62 L80 68" fill="none" stroke="#000000" stroke-width="4.5" stroke-linecap="round"/>',
  },
  {
    id: 'lighthouse',
    label: 'Lighthouse',
    svg100:
      '<path d="M38 88 L43 34 L57 34 L62 88 Z M30 88 L70 88 L72 94 L28 94 Z M39 30 L61 30 L61 35 L39 35 Z M42 20 L58 20 L58 30 L42 30 Z M38 20 L50 10 L62 20 Z" fill="#000000"/>' +
      '<path d="M16 20 L34 24 L16 28 M84 20 L66 24 L84 28" fill="none" stroke="#000000" stroke-width="4" stroke-linecap="round"/>',
  },
  {
    id: 'campfire',
    label: 'Campfire',
    svg100:
      '<path d="M50 12 C62 26 70 38 68 52 C66 64 58 70 50 70 C42 70 34 64 32 52 C30 40 38 30 44 24 C42 32 45 36 48 34 C46 26 48 18 50 12 Z" fill="#000000"/>' +
      '<path d="M22 72 L78 88 M78 72 L22 88" fill="none" stroke="#000000" stroke-width="9" stroke-linecap="round"/>',
  },
  {
    id: 'tent',
    label: 'Tent',
    svg100:
      '<path d="M50 16 L88 84 L62 84 L50 56 L38 84 L12 84 Z" fill="#000000"/>' +
      '<path d="M44 10 L56 22 M56 10 L44 22" fill="none" stroke="#000000" stroke-width="4" stroke-linecap="round"/>',
  },
  {
    id: 'fish',
    label: 'Fish',
    svg100:
      '<path d="M12 50 C24 28 50 24 72 42 L88 28 L84 50 L88 72 L72 58 C50 76 24 72 12 50 Z" fill="#000000"/>',
  },
  {
    id: 'anchor',
    label: 'Anchor',
    svg100:
      '<circle cx="50" cy="20" r="9" fill="none" stroke="#000000" stroke-width="6"/>' +
      '<path d="M50 29 L50 84 M34 40 L66 40 M20 58 C22 76 34 86 50 86 C66 86 78 76 80 58" fill="none" stroke="#000000" stroke-width="7" stroke-linecap="round"/>' +
      '<polygon points="14,62 20,50 28,60" fill="#000000"/>' +
      '<polygon points="86,62 80,50 72,60" fill="#000000"/>',
  },
  {
    id: 'snowflake',
    label: 'Snowflake',
    svg100:
      '<g fill="none" stroke="#000000" stroke-width="6" stroke-linecap="round">' +
      '<path d="M50 12 L50 88 M17 31 L83 69 M83 31 L17 69"/>' +
      '<path d="M42 22 L50 30 L58 22 M42 78 L50 70 L58 78 M24 44 L34 41 L31 31 M76 56 L66 59 L69 69 M76 44 L66 41 L69 31 M24 56 L34 59 L31 69"/>' +
      '</g>',
  },
  {
    id: 'x',
    label: 'Classic X',
    svg100: '<path d="M22 22 L78 78 M78 22 L22 78" fill="none" stroke="#000000" stroke-width="14" stroke-linecap="round"/>',
  },
  {
    id: 'o',
    label: 'Classic O',
    svg100: '<circle cx="50" cy="50" r="30" fill="none" stroke="#000000" stroke-width="13"/>',
  },
  {
    id: 'heart',
    label: 'Heart',
    svg100: '<path d="M50 82 C20 62 12 42 20 28 C27 16 42 18 50 30 C58 18 73 16 80 28 C88 42 80 62 50 82 Z" fill="#000000"/>',
  },
  {
    id: 'star',
    label: 'Star',
    svg100: '<polygon points="50,12 61,38 89,40 67,58 74,86 50,71 26,86 33,58 11,40 39,38" fill="#000000"/>',
  },
  {
    id: 'pumpkin',
    label: 'Pumpkin',
    svg100:
      '<path d="M47 16 C48 12 53 10 56 14 L53 26 L46 26 Z" fill="#000000"/>' +
      '<ellipse cx="32" cy="56" rx="18" ry="24" fill="#000000"/>' +
      '<ellipse cx="68" cy="56" rx="18" ry="24" fill="#000000"/>' +
      '<ellipse cx="50" cy="56" rx="18" ry="27" fill="#000000"/>',
  },
  {
    id: 'bone',
    label: 'Dog Bone',
    svg100:
      '<rect x="26" y="40" width="48" height="20" rx="4" fill="#000000"/>' +
      '<circle cx="24" cy="38" r="12" fill="#000000"/>' +
      '<circle cx="24" cy="62" r="12" fill="#000000"/>' +
      '<circle cx="76" cy="38" r="12" fill="#000000"/>' +
      '<circle cx="76" cy="62" r="12" fill="#000000"/>',
  },
  {
    id: 'sun',
    label: 'Sun',
    svg100:
      '<circle cx="50" cy="50" r="20" fill="#000000"/>' +
      '<g stroke="#000000" stroke-width="6" stroke-linecap="round">' +
      '<path d="M50 12 L50 22 M50 78 L50 88 M12 50 L22 50 M78 50 L88 50 M23 23 L30 30 M70 70 L77 77 M77 23 L70 30 M30 70 L23 77"/>' +
      '</g>',
  },
  {
    id: 'moon',
    label: 'Moon',
    svg100:
      '<path d="M62 16 C40 18 24 34 24 54 C24 74 40 88 60 88 C70 88 79 84 85 77 C72 80 58 72 54 58 C50 42 56 26 62 16 Z" fill="#000000"/>',
  },
];

function pieceSvgIcon(iconId: PieceIconId, size: number): string {
  const s = size / 100;
  const def = PIECE_ICONS.find((p) => p.id === iconId) ?? PIECE_ICONS[0];
  return `<g transform="scale(${s.toFixed(4)})">${def.svg100}</g>`;
}

export default function TicTacToeGenerator() {
  const [title, setTitle] = useState<string>('TIC-TAC-TOE');
  const [subtitle, setSubtitle] = useState<string>('CAMP SHEPARD · MAINE');
  const [pieceA, setPieceA] = useState<PieceIconId>('pine');
  const [pieceB, setPieceB] = useState<PieceIconId>('moose');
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
                )})">${pieceSvgIcon(side === 'A' ? pieceA : pieceB, iconSize)}</g>`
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
            ).toFixed(2)})">${pieceSvgIcon(side === 'A' ? pieceA : pieceB, iconSize).replace(/#000000/g, '#291507')}</g>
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
  }, [title, subtitle, pieceA, pieceB, boardSizeIn, includePieces]);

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

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Choose Any 2 Game Pieces
            </label>
          </div>
          {/* Quick Maine / Classic Combos */}
          <div className="grid grid-cols-2 gap-1 text-[10px]">
            {(
              [
                ['pine', 'moose', 'Pine & Moose'],
                ['loon', 'canoe', 'Loon & Canoe'],
                ['lobster', 'lighthouse', 'Lobster & Light'],
                ['x', 'o', 'Classic X & O'],
              ] as [PieceIconId, PieceIconId, string][]
            ).map(([a, b, lbl]) => (
              <button
                key={lbl}
                type="button"
                onClick={() => {
                  setPieceA(a);
                  setPieceB(b);
                }}
                className={`py-1 px-2 rounded-lg border font-semibold cursor-pointer transition-colors ${
                  pieceA === a && pieceB === b
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-300 mb-1">
                Player 1 (5 pcs)
              </label>
              <select
                value={pieceA}
                onChange={(e) => setPieceA(e.target.value as PieceIconId)}
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1.5 text-xs text-zinc-100"
              >
                {PIECE_ICONS.map((ic) => (
                  <option key={ic.id} value={ic.id}>
                    {ic.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-sky-300 mb-1">
                Player 2 (5 pcs)
              </label>
              <select
                value={pieceB}
                onChange={(e) => setPieceB(e.target.value as PieceIconId)}
                className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1.5 text-xs text-zinc-100"
              >
                {PIECE_ICONS.map((ic) => (
                  <option key={ic.id} value={ic.id}>
                    {ic.label}
                  </option>
                ))}
              </select>
            </div>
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
            downloadSvgFile(sheet.illustratorSvg, `tic-tac-toe-${pieceA}-${pieceB}.svg`);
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
