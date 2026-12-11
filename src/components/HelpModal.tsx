import { useState, useEffect } from 'react';
import { HelpCircle, X, Printer, Keyboard, NotebookPen, Plus, Trash2 } from 'lucide-react';

interface MaterialNote {
  id: string;
  material: string;
  engrave: string;
  cut: string;
  notes: string;
}

const DEFAULT_MATERIAL_NOTES: MaterialNote[] = [
  {
    id: 'm1',
    material: '1/8" Birch Plywood',
    engrave: 'Test: Spd / Pwr',
    cut: 'Test: Spd / Pwr',
    notes: '200-250 DPI, Stucki dither, Gamma 1.45',
  },
  {
    id: 'm2',
    material: 'Basswood / Maple',
    engrave: 'Test: Spd / Pwr',
    cut: 'Test: Spd / Pwr',
    notes: 'Mask with transfer tape to prevent smoke stains',
  },
  {
    id: 'm3',
    material: 'Black Slate Coaster',
    engrave: 'Test: Spd / Pwr',
    cut: 'N/A',
    notes: 'Check INVERT Black/White! 250-300 DPI, Atkinson',
  },
  {
    id: 'm4',
    material: '1/8" Clear Cast Acrylic',
    engrave: 'Test: Spd / Pwr',
    cut: 'Test: Spd / Pwr',
    notes: 'Check MIRROR (Flip Horizontal) to engrave back side',
  },
  {
    id: 'm5',
    material: 'Leatherette / Patch',
    engrave: 'Test: Spd / Pwr',
    cut: 'Test: Spd / Pwr',
    notes: 'Low power, wipe with damp cloth after engraving',
  },
];

const STORAGE_KEY = 'c180_material_notes_v1';

interface HelpModalProps {
  onClose: () => void;
}

export default function HelpModal({ onClose }: HelpModalProps) {
  const [tab, setTab] = useState<'print' | 'workflow' | 'materials'>('print');
  const [notes, setNotes] = useState<MaterialNote[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_MATERIAL_NOTES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // ignore storage errors
    }
  }, [notes]);

  const updateNote = (id: string, field: keyof Omit<MaterialNote, 'id'>, val: string) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, [field]: val } : n)));
  };

  const addRow = () => {
    setNotes((prev) => [
      ...prev,
      { id: `m-${Date.now()}`, material: 'New Material', engrave: '', cut: '', notes: '' },
    ]);
  };

  const removeRow = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-zinc-900 border border-zinc-700 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-bold text-white">GCC C180 Laser Studio — Help &amp; Print Guide</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-zinc-800 flex gap-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('print')}
            className={`pb-2.5 px-2 font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              tab === 'print'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            C180 &amp; Illustrator
          </button>
          <button
            type="button"
            onClick={() => setTab('workflow')}
            className={`pb-2.5 px-2 font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              tab === 'workflow'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            Workflow &amp; Shortcuts
          </button>
          <button
            type="button"
            onClick={() => setTab('materials')}
            className={`pb-2.5 px-2 font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              tab === 'materials'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <NotebookPen className="w-3.5 h-3.5" />
            My C180 Speed/Power Notes
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs text-zinc-300 leading-relaxed overflow-y-auto flex-1">
          {tab === 'print' && (
            <>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                <div className="font-bold text-amber-300">1. Photo Dither: Turn OFF Driver Dithering</div>
                <p>
                  When using <strong>Photo Dither</strong>, this app already converts your photo into crisp 1-bit laser
                  dots. In the <strong>GCC C180 Print Driver</strong>, set Dithering / Halftone to{' '}
                  <strong>Off / Black &amp; White (Clipart)</strong> so the driver doesn&apos;t re-dither the dots and
                  cause moiré patterns.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
                  <div className="font-semibold text-amber-400">Wood (Maple, Birch, Basswood)</div>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px] text-zinc-400">
                    <li>Use <strong>200–250 DPI</strong> (300 DPI can over-char wood)</li>
                    <li><strong>Stucki</strong> or <strong>Atkinson</strong> dither</li>
                    <li><strong>Shadow Lift (Gamma):</strong> 1.40–1.75 (keeps dark jackets/hair detailed)</li>
                    <li><strong>Clean Sky Cutoff:</strong> ~225–240 removes faint sky dots</li>
                  </ul>
                </div>
                <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
                  <div className="font-semibold text-sky-400">Slate, Anodized &amp; Clear Acrylic</div>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px] text-zinc-400">
                    <li><strong>Dark Slate / Anodized:</strong> Check <strong>Invert Black/White</strong> (laser marks light/frosted)</li>
                    <li><strong>Clear Cast Acrylic:</strong> Check <strong>Mirror (Flip Horizontal)</strong> to engrave the back side cleanly</li>
                    <li>Use <strong>250–300 DPI</strong> for crisp detail</li>
                  </ul>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
                <div className="font-bold text-white">Adobe Illustrator Check (Before Ctrl+P)</div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-zinc-400">
                  <li>
                    <strong className="text-red-400">Cut Layer:</strong> Pure RGB Red (<code>#FF0000</code>), Stroke
                    only at <code>0.001in</code> (<code>0.072pt</code>)
                  </li>
                  <li>
                    <strong className="text-zinc-200">Engrave Layer:</strong> Pure RGB Black (<code>#000000</code>)
                  </li>
                  <li>
                    Verify Illustrator is in <strong>RGB Color Mode</strong> (<em>File → Document Color Mode → RGB</em>)
                    so the GCC C180 recognizes pure Red cutlines.
                  </li>
                </ul>
              </div>
            </>
          )}

          {tab === 'workflow' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                  <div className="font-bold text-white">Copy &amp; Paste (Ctrl+V) Magic</div>
                  <ul className="list-disc list-inside space-y-1 text-[11px] text-zinc-400">
                    <li>
                      On the <strong className="text-zinc-200">Photo</strong> tab: <code>Ctrl+V</code> replaces the main
                      base image.
                    </li>
                    <li>
                      On the <strong className="text-amber-300">Design</strong> tab: <code>Ctrl+V</code> pastes online
                      artwork as a <strong className="text-zinc-200">new transparent B&amp;W clipart layer</strong> on
                      top of your sign!
                    </li>
                    <li>
                      Click any layer in <strong>Design → Layers</strong> and drag directly on the artboard.
                    </li>
                  </ul>
                </div>

                <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                  <div className="font-bold text-white">Keyboard Shortcuts</div>
                  <ul className="space-y-1 text-[11px] text-zinc-400">
                    <li>
                      <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 font-mono">Ctrl+A</kbd> — Select
                      all shapes &amp; outlined text
                    </li>
                    <li>
                      <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 font-mono">Shift+X</kbd> — Swap
                      Engrave Fill ↔ Red Cut Stroke
                    </li>
                    <li>
                      <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 font-mono">Shift+M</kbd> — Shape
                      Builder Weld (checked shapes)
                    </li>
                    <li>
                      <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 font-mono">Ctrl+Z</kbd> /{' '}
                      <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 font-mono">Ctrl+Y</kbd> — Undo /
                      Redo
                    </li>
                    <li>
                      <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 font-mono">Arrow Keys</kbd> — Nudge
                      selected item (0.5%)
                    </li>
                    <li>
                      <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200 font-mono">Shift + Arrow</kbd> —
                      Larger nudge (2%)
                    </li>
                    <li>
                      <strong>Center Snap:</strong> Drag near middle to snap to exact 50% X or Y.
                    </li>
                  </ul>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
                <div className="font-bold text-emerald-400">Free AI Artwork Tips (Gemini &amp; Recraft)</div>
                <ul className="list-disc list-inside space-y-1 text-[11px] text-zinc-400">
                  <li>
                    Use the <strong>AI Art</strong> tab to copy a laser-optimized B&amp;W prompt, paste into{' '}
                    <strong>Gemini</strong> or <strong>Recraft.ai</strong>, right-click → <strong>Copy Image</strong>,
                    and press <code>Ctrl+V</code> right back here.
                  </li>
                  <li>
                    <strong>Recraft credit-saver tip:</strong> On Recraft&apos;s free plan (30 credits/day), change the
                    image count next to the Generate button down to <strong>1 or 2</strong> so each prompt doesn&apos;t
                    burn 6 credits at once!
                  </li>
                </ul>
              </div>
            </>
          )}

          {tab === 'materials' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-zinc-400">
                  Record your own tested <strong>GCC C180</strong> Speed/Power settings below — changes save
                  automatically in this browser.
                </p>
                <button
                  type="button"
                  onClick={addRow}
                  className="px-2.5 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  Add Material
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-zinc-950 text-zinc-400 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="p-2 border-b border-zinc-800">Material</th>
                      <th className="p-2 border-b border-zinc-800">Engrave (Spd/Pwr)</th>
                      <th className="p-2 border-b border-zinc-800">Cut (Spd/Pwr)</th>
                      <th className="p-2 border-b border-zinc-800">Notes</th>
                      <th className="p-2 border-b border-zinc-800 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800 bg-zinc-900/40">
                    {notes.map((row) => (
                      <tr key={row.id}>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.material}
                            onChange={(e) => updateNote(row.id, 'material', e.target.value)}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-100 focus:border-amber-500 focus:outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.engrave}
                            onChange={(e) => updateNote(row.id, 'engrave', e.target.value)}
                            placeholder="e.g. 60 / 45"
                            className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200 focus:border-amber-500 focus:outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.cut}
                            onChange={(e) => updateNote(row.id, 'cut', e.target.value)}
                            placeholder="e.g. 8 / 90"
                            className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200 focus:border-amber-500 focus:outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.notes}
                            onChange={(e) => updateNote(row.id, 'notes', e.target.value)}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-400 focus:border-amber-500 focus:outline-none"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            className="p-1 text-zinc-500 hover:text-red-400"
                            title="Delete row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
