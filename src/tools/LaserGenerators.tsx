import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  Briefcase,
  Cake,
  CircleDot,
  Gamepad2,
  GraduationCap,
  Grid3x3,
  Home,
  MapPin,
  PawPrint,
  Puzzle,
  Sparkles,
  Sprout,
  Tag,
  Trees,
  Trophy,
  Type,
} from 'lucide-react';
import NameKeychainGenerator from './generators/NameKeychainGenerator';
import SportsTagGenerator from './generators/SportsTagGenerator';
import ChristmasNameTreeGenerator from './generators/ChristmasNameTreeGenerator';
import CrosswordOrnamentGenerator from './generators/CrosswordOrnamentGenerator';
import GradSignGenerator from './generators/GradSignGenerator';
import MapSilhouetteGenerator from './generators/MapSilhouetteGenerator';
import SplitMonogramGenerator from './generators/SplitMonogramGenerator';
import CoasterSetGenerator from './generators/CoasterSetGenerator';
import PetTagGenerator from './generators/PetTagGenerator';
import TicTacToeGenerator from './generators/TicTacToeGenerator';
import PlantStakeGenerator from './generators/PlantStakeGenerator';
import BookmarkGenerator from './generators/BookmarkGenerator';
import LuggageTagGenerator from './generators/LuggageTagGenerator';
import FingerJointBoxGenerator from './generators/FingerJointBoxGenerator';
import DoorHangerGenerator from './generators/DoorHangerGenerator';
import CakeTopperGenerator from './generators/CakeTopperGenerator';
import JigsawPuzzleGenerator from './generators/JigsawPuzzleGenerator';
import CowTagGenerator from './generators/CowTagGenerator';
import type { CustomizerSpec } from '../types/business';

type ActiveGenerator =
  | 'gallery'
  | 'name-keychain'
  | 'sports-tag'
  | 'christmas-tree'
  | 'crossword-ornament'
  | 'cow-tag'
  | 'grad-sign'
  | 'map-silhouette'
  | 'split-monogram'
  | 'coaster-set'
  | 'pet-tag'
  | 'tic-tac-toe'
  | 'plant-stakes'
  | 'bookmark'
  | 'luggage-tag'
  | 'finger-box'
  | 'door-hanger'
  | 'cake-topper'
  | 'jigsaw-puzzle';

const NAV_TABS: { id: Exclude<ActiveGenerator, 'gallery'>; label: string }[] = [
  { id: 'name-keychain', label: 'Keychains' },
  { id: 'sports-tag', label: 'Sports Tags' },
  { id: 'christmas-tree', label: 'Name Tree' },
  { id: 'crossword-ornament', label: 'Crossword' },
  { id: 'cow-tag', label: 'Cow Tags' },
  { id: 'grad-sign', label: 'Grad Sign' },
  { id: 'map-silhouette', label: 'State Maps' },
  { id: 'split-monogram', label: 'Monogram' },
  { id: 'coaster-set', label: 'Coasters' },
  { id: 'pet-tag', label: 'Pet Tags' },
  { id: 'tic-tac-toe', label: 'Tic-Tac-Toe' },
  { id: 'plant-stakes', label: 'Plant Stakes' },
  { id: 'bookmark', label: 'Bookmark' },
  { id: 'luggage-tag', label: 'Luggage Tag' },
  { id: 'finger-box', label: 'Finger Box' },
  { id: 'door-hanger', label: 'Door Hanger' },
  { id: 'cake-topper', label: 'Cake Topper' },
  { id: 'jigsaw-puzzle', label: 'Jigsaw Puzzle' },
];

interface LaserGeneratorsProps {
  pendingSpec?: CustomizerSpec | null;
  onConsumePendingSpec?: () => void;
}

export default function LaserGenerators({ pendingSpec, onConsumePendingSpec }: LaserGeneratorsProps) {
  const [activeGen, setActiveGen] = useState<ActiveGenerator>('gallery');
  const [loadedSpec, setLoadedSpec] = useState<CustomizerSpec | null>(null);

  useEffect(() => {
    if (!pendingSpec) return;
    setLoadedSpec(pendingSpec);
    if (pendingSpec.generator !== 'custom-sign') {
      setActiveGen(pendingSpec.generator);
    }
    onConsumePendingSpec?.();
  }, [pendingSpec, onConsumePendingSpec]);

  if (activeGen !== 'gallery') {
    return (
      <div className="flex-1 bg-zinc-950 text-zinc-100 p-4 sm:p-6 overflow-y-auto">
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveGen('gallery')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> All Generators
            </button>
            <div className="flex flex-wrap items-center gap-1.5">
              {NAV_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveGen(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    activeGen === t.id
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {activeGen === 'name-keychain' && <NameKeychainGenerator />}
          {activeGen === 'sports-tag' && <SportsTagGenerator />}
          {activeGen === 'christmas-tree' && (
            <ChristmasNameTreeGenerator
              initialParams={loadedSpec?.generator === 'christmas-tree' ? loadedSpec.params : null}
            />
          )}
          {activeGen === 'crossword-ornament' && (
            <CrosswordOrnamentGenerator
              initialParams={loadedSpec?.generator === 'crossword-ornament' ? loadedSpec.params : null}
            />
          )}
          {activeGen === 'cow-tag' && (
            <CowTagGenerator
              initialParams={loadedSpec?.generator === 'cow-tag' ? loadedSpec.params : null}
            />
          )}
          {activeGen === 'grad-sign' && <GradSignGenerator />}
          {activeGen === 'map-silhouette' && (
            <MapSilhouetteGenerator
              initialParams={loadedSpec?.generator === 'map-silhouette' ? loadedSpec.params : null}
            />
          )}
          {activeGen === 'split-monogram' && <SplitMonogramGenerator />}
          {activeGen === 'coaster-set' && <CoasterSetGenerator />}
          {activeGen === 'pet-tag' && <PetTagGenerator />}
          {activeGen === 'tic-tac-toe' && <TicTacToeGenerator />}
          {activeGen === 'plant-stakes' && <PlantStakeGenerator />}
          {activeGen === 'bookmark' && <BookmarkGenerator />}
          {activeGen === 'luggage-tag' && <LuggageTagGenerator />}
          {activeGen === 'finger-box' && <FingerJointBoxGenerator />}
          {activeGen === 'door-hanger' && <DoorHangerGenerator />}
          {activeGen === 'cake-topper' && <CakeTopperGenerator />}
          {activeGen === 'jigsaw-puzzle' && <JigsawPuzzleGenerator />}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-zinc-950 text-zinc-100 p-4 sm:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-zinc-800 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-amber-400 text-xs font-bold uppercase tracking-wider mb-1">
              <Sparkles className="w-3.5 h-3.5" /> GCC C180 Laser Generators
            </div>
            <h1 className="text-2xl font-bold text-white">One-Click SVG Generators</h1>
            <p className="text-sm text-zinc-400 mt-1">
              18 parametric craft-fair &amp; custom-order makers that export straight to Adobe Illustrator with exact{' '}
              <span className="text-red-400 font-semibold">0.001&quot; Red Cut</span> and{' '}
              <span className="text-zinc-200 font-semibold">Black Engrave</span> layers.
            </p>
          </div>
        </div>

        {/* All 6 Live Generator Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Card 1: Batch Name Keychains */}
          <div
            onClick={() => setActiveGen('name-keychain')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-white border border-zinc-700 mb-4 flex items-center justify-center p-4 overflow-hidden">
                <svg viewBox="0 0 260 100" className="w-full h-full">
                  <path
                    d="M35 35 C20 35 12 43 12 52 C12 61 20 69 35 69 L45 78 C65 86 215 86 235 76 C248 69 248 33 235 25 C215 16 65 16 45 25 Z"
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="2.4"
                  />
                  <circle cx="26" cy="52" r="5" fill="none" stroke="#DC2626" strokeWidth="2.4" />
                  <text
                    x="140"
                    y="67"
                    textAnchor="middle"
                    fontSize="44"
                    fontWeight="900"
                    fill="#111111"
                    fontFamily="Impact, Arial Black, sans-serif"
                  >
                    BECKY
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Tag className="w-4 h-4 text-amber-400" /> Batch Name Keychains
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Enter 1 or 50 names at once with smooth 3–6mm Red offset cutlines, welded Small/Large hanging hoops, and auto C180 sheet layout.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 2: Sports Tag Generator */}
          <div
            onClick={() => setActiveGen('sports-tag')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-white border border-zinc-700 mb-4 flex items-center justify-center p-4 overflow-hidden">
                <svg viewBox="0 0 260 110" className="w-full h-full">
                  <path
                    d="M30 43 C17 43 11 49 11 56 C11 63 17 69 30 69 L44 82 C66 96 104 96 122 83 L228 84 C242 84 246 74 246 56 C246 38 242 28 228 28 L122 29 C104 16 66 16 44 30 Z"
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="2.4"
                  />
                  <circle cx="22" cy="56" r="4.5" fill="none" stroke="#DC2626" strokeWidth="2.4" />
                  <circle cx="82" cy="56" r="28" fill="none" stroke="#111111" strokeWidth="4" />
                  <polygon points="82,45 92,52 88,64 76,64 72,52" fill="#111111" />
                  <line x1="82" y1="28" x2="82" y2="45" stroke="#111111" strokeWidth="2.5" />
                  <line x1="92" y1="52" x2="108" y2="48" stroke="#111111" strokeWidth="2.5" />
                  <line x1="72" y1="52" x2="56" y2="48" stroke="#111111" strokeWidth="2.5" />
                  <text
                    x="176"
                    y="76"
                    textAnchor="middle"
                    fontSize="58"
                    fontWeight="900"
                    fill="#111111"
                    fontFamily="Georgia, serif"
                  >
                    M
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400" /> Sports Tag Generator
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Sports bag tags, keychains &amp; team roster sets with 9 crisp vector sports icons (soccer, basketball, football, baseball, hockey &amp; more).
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 3: Christmas Name Tree */}
          <div
            onClick={() => setActiveGen('christmas-tree')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-gradient-to-b from-emerald-950 to-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 180 140" className="w-full h-full">
                  <polygon
                    points="90,6 94,16 105,16 96,22 99,32 90,26 81,32 84,22 75,16 86,16"
                    fill="none"
                    stroke="#f3dfc1"
                    strokeWidth="2.5"
                  />
                  <g fill="#f3dfc1" fontFamily="Impact, sans-serif" textAnchor="middle" fontWeight="900">
                    <text x="90" y="48" fontSize="18">AVA</text>
                    <rect x="64" y="49" width="52" height="3.2" />
                    <text x="90" y="68" fontSize="18">MIKE</text>
                    <rect x="52" y="69" width="76" height="3.2" />
                    <text x="90" y="88" fontSize="18">TEDDY</text>
                    <rect x="38" y="89" width="104" height="3.2" />
                    <text x="90" y="108" fontSize="18">MATILDA</text>
                    <rect x="36" y="109" width="108" height="3.2" />
                    <text x="90" y="128" fontSize="16">2026</text>
                  </g>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Trees className="w-4 h-4 text-emerald-400" /> Christmas Name Tree
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Family names + pet paw prints auto-stacked shortest-to-longest and Boolean-welded into a single tree cutout with hollow star &amp; year trunk.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 4: Crossword Ornament Maker */}
          <div
            onClick={() => setActiveGen('crossword-ornament')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 140 140" className="w-full h-full">
                  <circle cx="70" cy="14" r="7" fill="none" stroke="#e7c89a" strokeWidth="4" />
                  <circle cx="70" cy="74" r="56" fill="#4a2f1d" stroke="#e7c89a" strokeWidth="6" />
                  {[
                    [42, 46, 'B'], [58, 46, 'E'], [74, 46, 'S'], [90, 46, 'T'],
                    [58, 62, 'M'], [58, 78, 'A'], [74, 78, 'N'], [90, 78, 'A'],
                  ].map(([x, y, ch], i) => (
                    <g key={i}>
                      <rect x={Number(x)} y={Number(y)} width="14" height="14" rx="2" fill="#f3dfc1" />
                      <text
                        x={Number(x) + 7}
                        y={Number(y) + 11}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="900"
                        fill="#1f1209"
                      >
                        {String(ch)}
                      </text>
                    </g>
                  ))}
                  <text
                    x="70"
                    y="114"
                    textAnchor="middle"
                    fontSize="14"
                    fontWeight="700"
                    fontStyle="italic"
                    fill="#f3dfc1"
                    fontFamily="Georgia, serif"
                  >
                    Besties 2026
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Grid3x3 className="w-4 h-4 text-amber-400" /> Crossword Ornament
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Auto-solves interlocking Scrabble tiles inside a Circle or Rounded Square ornament — exports 2-layer wood (backer + rim/tiles) or 1-layer fast cut.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 5: Grad Sign / Cake Topper */}
          <div
            onClick={() => setActiveGen('grad-sign')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-gradient-to-b from-stone-900 to-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 220 120" className="w-full h-full">
                  <g fill="#f0d5a8" textAnchor="middle">
                    <text x="92" y="34" fontSize="24" fontStyle="italic" fontWeight="700" fontFamily="Georgia, serif">
                      Congrats
                    </text>
                    <polygon points="145,16 178,10 202,24 168,31" />
                    <rect x="193" y="23" width="3" height="22" />
                    <text x="110" y="84" fontSize="54" fontWeight="900" fontFamily="Impact, sans-serif">
                      ANTON
                    </text>
                    <rect x="28" y="85" width="164" height="4" />
                    <text x="110" y="106" fontSize="18" fontWeight="900" fontFamily="Georgia, serif">
                      CLASS OF 2026
                    </text>
                    <rect x="28" y="108" width="164" height="4" />
                  </g>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-amber-400" /> Grad Sign / Topper
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Welded cutout graduation sign or 1/2-stake cake topper with script &quot;Congrats&quot;, grad cap, bold name, and &quot;CLASS OF 2026&quot; bars.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 6: 50-State Map Silhouette */}
          <div
            onClick={() => setActiveGen('map-silhouette')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 150 140" className="w-full h-full">
                  <circle cx="72" cy="14" r="6" fill="none" stroke="#d7ab70" strokeWidth="4" />
                  <path
                    d="M66 22 L88 22 L102 60 L118 68 L98 92 L78 124 L56 122 L46 84 L56 46 Z"
                    fill="#d7ab70"
                    stroke="#6b3d17"
                    strokeWidth="2"
                  />
                  <path
                    d="M70 84 C70 79 62 79 62 85 C62 91 70 96 70 96 C70 96 78 91 78 85 C78 79 70 79 70 84 Z"
                    fill="#18181b"
                  />
                  <text
                    x="76"
                    y="66"
                    textAnchor="middle"
                    fontSize="11"
                    fontStyle="italic"
                    fontWeight="700"
                    fill="#231206"
                    fontFamily="Georgia, serif"
                  >
                    Maine
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-amber-400" /> 50-State Map Silhouette
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                All 50 US states offline (starts on Maine!) with click-to-place heart/star cutout pin, engraved town caption, and welded top hanging hoop.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 7: Split Monogram Family Sign */}
          <div
            onClick={() => setActiveGen('split-monogram')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 180 130" className="w-full h-full">
                  <text x="90" y="102" textAnchor="middle" fontSize="110" fontWeight="900" fill="#e7c89a" fontFamily="Georgia, serif">
                    S
                  </text>
                  <rect x="24" y="48" width="132" height="28" fill="#09090b" />
                  <rect x="24" y="45" width="132" height="4" fill="#e7c89a" />
                  <rect x="24" y="75" width="132" height="4" fill="#e7c89a" />
                  <text x="90" y="69" textAnchor="middle" fontSize="20" fontWeight="900" fill="#e7c89a" fontFamily="Impact, sans-serif" letterSpacing="2">
                    SHEPARD
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Type className="w-4 h-4 text-amber-400" /> Split Monogram Sign
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Bold initial split horizontally with family name &amp; &quot;EST. 2026&quot; — export as a 1-piece welded cutout or black engrave graphic.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 8: 4-Up Coaster Set */}
          <div
            onClick={() => setActiveGen('coaster-set')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 130 130" className="w-full h-full">
                  <circle cx="65" cy="65" r="54" fill="#27272a" stroke="#52525b" strokeWidth="2" />
                  <circle cx="65" cy="65" r="46" fill="none" stroke="#e4e4e7" strokeWidth="2" />
                  <circle cx="65" cy="65" r="42" fill="none" stroke="#e4e4e7" strokeWidth="0.9" />
                  <text x="65" y="42" textAnchor="middle" fontSize="9" fontWeight="700" fill="#e4e4e7" letterSpacing="1">KEZAR LAKE</text>
                  <text x="65" y="78" textAnchor="middle" fontSize="38" fontWeight="900" fill="#e4e4e7" fontFamily="Georgia, serif">S</text>
                  <text x="65" y="98" textAnchor="middle" fontSize="8" fontWeight="700" fill="#e4e4e7">MAINE · 2026</text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <CircleDot className="w-4 h-4 text-amber-400" /> 4-Up Coaster Set
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Round, square, or hexagon 4&quot; coasters with decorative borders &amp; monogram/lake text — 1-up, 4-up, or 6-up for slate, cork, or walnut.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 9: Pet ID Tag / Bone */}
          <div
            onClick={() => setActiveGen('pet-tag')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 180 110" className="w-full h-full">
                  <circle cx="90" cy="24" r="10" fill="#e7c89a" stroke="#6b3d17" strokeWidth="1.5" />
                  <circle cx="90" cy="24" r="4.5" fill="#09090b" />
                  <circle cx="36" cy="44" r="18" fill="#e7c89a" />
                  <circle cx="36" cy="76" r="18" fill="#e7c89a" />
                  <circle cx="144" cy="44" r="18" fill="#e7c89a" />
                  <circle cx="144" cy="76" r="18" fill="#e7c89a" />
                  <rect x="36" y="42" width="108" height="36" fill="#e7c89a" />
                  <text x="90" y="67" textAnchor="middle" fontSize="22" fontWeight="900" fill="#231206" fontFamily="Impact, sans-serif">
                    SHARKY
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <PawPrint className="w-4 h-4 text-amber-400" /> Pet ID Tag / Bone
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Bone, round, or heart pet tags with welded collar ring, front pet name, and optional back contact phone side.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 10: Tic-Tac-Toe Travel Board */}
          <div
            onClick={() => setActiveGen('tic-tac-toe')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 120 135" className="w-full h-full">
                  <rect x="12" y="6" width="96" height="122" rx="10" fill="#d7ab70" stroke="#5c3312" strokeWidth="2" />
                  <text x="60" y="25" textAnchor="middle" fontSize="11" fontWeight="900" fill="#291507">TIC-TAC-TOE</text>
                  <line x1="44" y1="36" x2="44" y2="116" stroke="#291507" strokeWidth="2.5" />
                  <line x1="76" y1="36" x2="76" y2="116" stroke="#291507" strokeWidth="2.5" />
                  <line x1="20" y1="62" x2="100" y2="62" stroke="#291507" strokeWidth="2.5" />
                  <line x1="20" y1="90" x2="100" y2="90" stroke="#291507" strokeWidth="2.5" />
                  <circle cx="32" cy="49" r="8" fill="#f5e3c6" stroke="#5c3312" strokeWidth="1" />
                  <circle cx="60" cy="76" r="8" fill="#f5e3c6" stroke="#5c3312" strokeWidth="1" />
                  <circle cx="88" cy="103" r="8" fill="#f5e3c6" stroke="#5c3312" strokeWidth="1" />
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4 text-amber-400" /> Tic-Tac-Toe Board
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Travel board with custom title + 10 matching cutout game tokens (Pine Trees vs. Paws, X vs. O, or Hearts vs. Stars).
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 11: Garden Herb / Plant Stakes */}
          <div
            onClick={() => setActiveGen('plant-stakes')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-white border border-zinc-700 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 180 120" className="w-full h-full">
                  {['BASIL', 'MINT', 'THYME'].map((herb, i) => {
                    const x = 32 + i * 48;
                    return (
                      <g key={herb}>
                        <path
                          d={`M ${x} 24 A 14 14 0 0 1 ${x + 28} 24 L ${x + 28} 96 L ${x + 14} 114 L ${x} 96 Z`}
                          fill="#f3dfc1"
                          stroke="#DC2626"
                          strokeWidth="1.5"
                        />
                        <text
                          x={x + 14}
                          y={62}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="900"
                          fill="#111111"
                          transform={`rotate(90 ${x + 14} 62)`}
                        >
                          {herb}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Sprout className="w-4 h-4 text-emerald-400" /> Garden Plant Stakes
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Paste any list of herbs &amp; veggies to generate a whole C180 sheet of pointed wooden garden stakes with herb leaf icons.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 12: Wooden Bookmark */}
          <div
            onClick={() => setActiveGen('bookmark')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 100 130" className="w-full h-full">
                  <rect x="28" y="6" width="44" height="118" rx="8" fill="#e7c89a" stroke="#6b3d17" strokeWidth="2" />
                  <circle cx="50" cy="18" r="4" fill="#09090b" />
                  <rect x="33" y="12" width="34" height="106" rx="5" fill="none" stroke="#291507" strokeWidth="1" />
                  <path d="M38 42 L48 28 L55 37 L60 32 L66 42 Z" fill="none" stroke="#291507" strokeWidth="1.8" />
                  <text x="50" y="84" textAnchor="middle" fontSize="10" fontWeight="800" fill="#291507" transform="rotate(90 50 84)">
                    READ MORE
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-amber-400" /> Wooden Bookmark
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Great use for 1/8&quot; scrap wood — tassel hole, decorative border, mountain/star/heart motif, and custom vertical quote or name.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 13: Luggage / Backpack Tag */}
          <div
            onClick={() => setActiveGen('luggage-tag')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 120 130" className="w-full h-full">
                  <rect x="26" y="8" width="68" height="114" rx="10" fill="#d7ab70" stroke="#5c3312" strokeWidth="2" />
                  <rect x="44" y="18" width="32" height="8" rx="4" fill="#09090b" />
                  <rect x="33" y="34" width="54" height="80" rx="6" fill="none" stroke="#291507" strokeWidth="1.2" />
                  <text x="60" y="72" textAnchor="middle" fontSize="12" fontWeight="900" fill="#291507">SHEPARD</text>
                  <text x="60" y="88" textAnchor="middle" fontSize="7" fontWeight="700" fill="#291507">MAINE</text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-amber-400" /> Luggage / Bag Tag
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Rounded wood luggage tag with top strap slot, custom engraved front, and optional back contact lines (Name, Phone, Email).
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 14: Finger-Joint Box Maker */}
          <div
            onClick={() => setActiveGen('finger-box')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-white border border-zinc-700 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 180 110" className="w-full h-full">
                  <path
                    d="M25 22 L45 22 L45 14 L65 14 L65 22 L85 22 L85 14 L105 14 L105 22 L125 22 L125 14 L145 14 L145 22 L155 22 L155 40 L163 40 L163 58 L155 58 L155 76 L163 76 L163 94 L145 94 L145 102 L125 102 L125 94 L105 94 L105 102 L85 102 L85 94 L65 94 L65 102 L45 102 L45 94 L25 94 L25 76 L17 76 L17 58 L25 58 L25 40 L17 40 L17 22 Z"
                    fill="#f3dfc1"
                    stroke="#DC2626"
                    strokeWidth="1.8"
                  />
                  <text x="90" y="62" textAnchor="middle" fontSize="12" fontWeight="900" fill="#111111">
                    PRESS-FIT BOX
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Box className="w-4 h-4 text-amber-400" /> Finger-Joint Box
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Enter L × W × H, plywood thickness (3mm / 1/8&quot; / 1/4&quot;), and C180 kerf for press-fit open trays or 6-sided gift/card boxes.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 15: Round Door Hanger Sign */}
          <div
            onClick={() => setActiveGen('door-hanger')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 130 130" className="w-full h-full">
                  <circle cx="65" cy="65" r="56" fill="#52321b" stroke="#241308" strokeWidth="2" />
                  <circle cx="65" cy="65" r="50" fill="none" stroke="#e7c89a" strokeWidth="1.4" opacity="0.7" />
                  <circle cx="48" cy="18" r="3.5" fill="#09090b" />
                  <circle cx="82" cy="18" r="3.5" fill="#09090b" />
                  <text x="65" y="68" textAnchor="middle" fontSize="24" fontStyle="italic" fontWeight="700" fill="#faf5ee" fontFamily="Georgia, serif">
                    Welcome
                  </text>
                  <text x="65" y="88" textAnchor="middle" fontSize="8" fontWeight="800" fill="#e7c89a" letterSpacing="1">
                    THE SHEPARD FAMILY
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Home className="w-4 h-4 text-amber-400" /> Round Door Hanger
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Classic round welcome sign with twin twine holes, engraved border, and 3D 2-layer raised cutout script or 1-layer fast engrave.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Card 16: Cake Topper / Anniversary Sign */}
          <div
            onClick={() => setActiveGen('cake-topper')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 180 130" className="w-full h-full">
                  <g fill="#e5be6d" textAnchor="middle">
                    <text x="90" y="42" fontSize="24" fontStyle="italic" fontWeight="700" fontFamily="Georgia, serif">
                      Mr &amp; Mrs
                    </text>
                    <text x="90" y="76" fontSize="30" fontWeight="900" fontFamily="Impact, sans-serif">
                      SHEPARD
                    </text>
                    <rect x="34" y="77" width="112" height="5" />
                    <polygon points="56,82 63,82 61,122 59.5,127 58,122" />
                    <polygon points="117,82 124,82 122,122 120.5,127 119,122" />
                  </g>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Cake className="w-4 h-4 text-amber-400" /> Cake Topper / Event Sign
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Ready
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Welded wedding, birthday, or anniversary cake toppers (Mr &amp; Mrs, Happy Birthday, 50 Years) with 1, 2, or 0 stakes.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 17. Jigsaw Puzzle Generator */}
          <div
            onClick={() => setActiveGen('jigsaw-puzzle')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 180 130" className="w-full h-full">
                  <rect x="20" y="15" width="140" height="100" rx="10" fill="#18181b" stroke="#ef4444" strokeWidth="2" />
                  <path
                    d="M 20 65 L 55 65 C 58 65 56 54 67 54 C 78 54 76 65 79 65 L 105 65 C 108 65 106 76 117 76 C 128 76 126 65 129 65 L 160 65"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="2"
                  />
                  <path
                    d="M 90 15 L 90 36 C 90 39 101 37 101 46 C 101 55 90 53 90 56 L 90 78 C 90 81 79 79 79 88 C 79 97 90 95 90 98 L 90 115"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="2"
                  />
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Puzzle className="w-4 h-4 text-amber-400" /> Photo Jigsaw Puzzle
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  New
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Engrave any photo (Photo Dither or Potrace B&amp;W Vector) and cut single-line interlocking puzzle pieces with an optional matching tray.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {/* 18. Cow Tag Ornament & Stocking Tag Generator */}
          <div
            onClick={() => setActiveGen('cow-tag')}
            className="group cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 rounded-2xl p-5 flex flex-col justify-between transition-all"
          >
            <div>
              <div className="h-36 rounded-xl bg-zinc-950 border border-zinc-800 mb-4 flex items-center justify-center p-3 overflow-hidden">
                <svg viewBox="0 0 140 160" className="w-full h-full">
                  <path
                    d="M52 24 C52 10 88 10 88 24 L88 38 C88 50 112 52 112 68 L112 138 C112 146 106 150 98 150 L42 150 C34 150 28 146 28 138 L28 68 C28 52 52 50 52 38 Z"
                    fill="#6b4428"
                    stroke="#d97706"
                    strokeWidth="2"
                  />
                  <circle cx="70" cy="24" r="5" fill="#09090b" stroke="#d97706" strokeWidth="1.5" />
                  <text
                    x="70"
                    y="102"
                    textAnchor="middle"
                    transform="rotate(90 70 102)"
                    fontSize="24"
                    fontWeight="700"
                    fill="#f5e6cf"
                    fontFamily="Georgia, serif"
                  >
                    Brady
                  </text>
                </svg>
              </div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Tag className="w-4 h-4 text-amber-400" /> Cow Tag Ornaments
                </h2>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  New
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Batch farmhouse cow-tag stocking &amp; tree ornaments with boolean-welded 3D vertical script names and separate backer/name cut sheets.
              </p>
            </div>
            <button
              type="button"
              className="mt-4 w-full py-2.5 px-3 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              Use Generator <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
