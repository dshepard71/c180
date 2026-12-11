export const SCRABBLE_POINTS: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8,
  K: 5, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1,
  U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};

export interface CrosswordCell {
  col: number;
  row: number;
  letter: string;
  points: number;
}

export interface CrosswordPlacement {
  word: string;
  col: number;
  row: number;
  dir: 'H' | 'V';
}

export interface CrosswordSolution {
  cells: CrosswordCell[];
  placements: CrosswordPlacement[];
  unplacedWords: string[];
  cols: number;
  rows: number;
}

interface InternalGrid {
  map: Map<string, string>;
  placements: CrosswordPlacement[];
  unplaced: string[];
}

function key(c: number, r: number): string {
  return `${c},${r}`;
}

function canPlaceWord(
  grid: Map<string, string>,
  word: string,
  startCol: number,
  startRow: number,
  dir: 'H' | 'V'
): { valid: boolean; intersections: number } {
  const dc = dir === 'H' ? 1 : 0;
  const dr = dir === 'V' ? 1 : 0;
  const pc = dir === 'H' ? 0 : 1; // perpendicular step
  const pr = dir === 'V' ? 0 : 1;

  // Cell immediately before start and after end must be empty
  if (grid.has(key(startCol - dc, startRow - dr))) return { valid: false, intersections: 0 };
  if (grid.has(key(startCol + dc * word.length, startRow + dr * word.length))) {
    return { valid: false, intersections: 0 };
  }

  let intersections = 0;
  for (let i = 0; i < word.length; i++) {
    const c = startCol + dc * i;
    const r = startRow + dr * i;
    const existing = grid.get(key(c, r));
    if (existing) {
      if (existing !== word[i]) return { valid: false, intersections: 0 };
      intersections++;
    } else {
      // Non-intersecting cell cannot touch parallel neighbors (avoids accidental side-by-side words)
      if (grid.has(key(c + pc, r + pr)) || grid.has(key(c - pc, r - pr))) {
        return { valid: false, intersections: 0 };
      }
    }
  }

  return { valid: intersections > 0, intersections };
}

function gridBounds(grid: Map<string, string>) {
  let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
  for (const k of grid.keys()) {
    const [c, r] = k.split(',').map(Number);
    if (c < minC) minC = c;
    if (c > maxC) maxC = c;
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
  }
  if (!Number.isFinite(minC)) return { minC: 0, maxC: 0, minR: 0, maxR: 0, cols: 0, rows: 0 };
  return {
    minC,
    maxC,
    minR,
    maxR,
    cols: maxC - minC + 1,
    rows: maxR - minR + 1,
  };
}

function runSingleAttempt(orderedWords: string[], rng: () => number): InternalGrid {
  const grid = new Map<string, string>();
  const placements: CrosswordPlacement[] = [];
  const remaining = [...orderedWords];

  if (remaining.length === 0) return { map: grid, placements, unplaced: [] };

  // Place first word horizontally at (0, 0)
  const first = remaining.shift()!;
  for (let i = 0; i < first.length; i++) {
    grid.set(key(i, 0), first[i]);
  }
  placements.push({ word: first, col: 0, row: 0, dir: 'H' });

  // Iteratively try to place remaining words (multiple passes so newly added letters unlock others)
  let progress = true;
  while (progress && remaining.length > 0) {
    progress = false;
    for (let wi = 0; wi < remaining.length; wi++) {
      const word = remaining[wi];
      let best: { col: number; row: number; dir: 'H' | 'V'; score: number } | null = null;

      // Scan every existing cell on the grid for matching letters
      for (const [k, letter] of grid.entries()) {
        const [gc, gr] = k.split(',').map(Number);
        for (let i = 0; i < word.length; i++) {
          if (word[i] !== letter) continue;
          for (const dir of ['H', 'V'] as const) {
            const sc = dir === 'H' ? gc - i : gc;
            const sr = dir === 'V' ? gr - i : gr;
            const check = canPlaceWord(grid, word, sc, sr, dir);
            if (!check.valid) continue;

            // Compute resulting bounding box compactness
            const b = gridBounds(grid);
            const endC = dir === 'H' ? sc + word.length - 1 : sc;
            const endR = dir === 'V' ? sr + word.length - 1 : sr;
            const newCols = Math.max(b.maxC, endC) - Math.min(b.minC, sc) + 1;
            const newRows = Math.max(b.maxR, endR) - Math.min(b.minR, sr) + 1;
            const maxDim = Math.max(newCols, newRows);
            const aspectPenalty = Math.abs(newCols - newRows) * 1.4;
            const areaPenalty = newCols * newRows * 0.08;
            const score =
              check.intersections * 18 - maxDim * 4.2 - aspectPenalty - areaPenalty + rng() * 2.5;

            if (!best || score > best.score) {
              best = { col: sc, row: sr, dir, score };
            }
          }
        }
      }

      if (best) {
        const dc = best.dir === 'H' ? 1 : 0;
        const dr = best.dir === 'V' ? 1 : 0;
        for (let i = 0; i < word.length; i++) {
          grid.set(key(best.col + dc * i, best.row + dr * i), word[i]);
        }
        placements.push({ word, col: best.col, row: best.row, dir: best.dir });
        remaining.splice(wi, 1);
        wi--;
        progress = true;
      }
    }
  }

  return { map: grid, placements, unplaced: remaining };
}

/**
 * Deterministic seeded PRNG (Mulberry32) so "Shuffle Layout" cycles cleanly through compact solutions.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Solve an interlocking Scrabble-style crossword layout from a list of names.
 * Runs multiple candidate orderings and picks the most compact, square-friendly grid with maximum words placed.
 */
export function solveCrosswordLayout(rawWords: string[], layoutSeed = 1): CrosswordSolution {
  const cleaned = rawWords
    .map((w) => w.toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .filter((w) => w.length > 0);

  if (cleaned.length === 0) {
    return { cells: [], placements: [], unplacedWords: [], cols: 0, rows: 0 };
  }

  const rng = mulberry32(layoutSeed * 2654435761 + 17);
  const byLength = [...cleaned].sort((a, b) => b.length - a.length);

  let bestAttempt: InternalGrid | null = null;
  let bestScore = -Infinity;

  const attempts = 24;
  for (let a = 0; a < attempts; a++) {
    let order: string[];
    if (a === 0) {
      order = byLength;
    } else {
      order = [...byLength];
      // Randomly shuffle secondary words (and sometimes pick a different anchor word)
      const startIdx = a < 8 ? 1 : 0;
      for (let i = order.length - 1; i > startIdx; i--) {
        const j = startIdx + Math.floor(rng() * (i - startIdx + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }

    const res = runSingleAttempt(order, rng);
    const b = gridBounds(res.map);
    const placedCount = res.placements.length;
    const maxDim = Math.max(b.cols, b.rows);
    const aspectDiff = Math.abs(b.cols - b.rows);
    // Strongly prioritize placing all words, then minimizing outer diameter (ideal for circular/square ornaments!)
    const score = placedCount * 1000 - maxDim * 18 - aspectDiff * 8 - b.cols * b.rows * 0.4;

    if (score > bestScore) {
      bestScore = score;
      bestAttempt = res;
    }
  }

  const winner = bestAttempt!;
  const b = gridBounds(winner.map);
  const cells: CrosswordCell[] = [];
  for (const [k, letter] of winner.map.entries()) {
    const [c, r] = k.split(',').map(Number);
    cells.push({
      col: c - b.minC,
      row: r - b.minR,
      letter,
      points: SCRABBLE_POINTS[letter] ?? 1,
    });
  }

  const normalizedPlacements = winner.placements.map((p) => ({
    ...p,
    col: p.col - b.minC,
    row: p.row - b.minR,
  }));

  return {
    cells,
    placements: normalizedPlacements,
    unplacedWords: winner.unplaced,
    cols: b.cols,
    rows: b.rows,
  };
}
