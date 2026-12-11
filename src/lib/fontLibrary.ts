import * as opentype from 'opentype.js';

export interface FontEntry {
  id: string;
  label: string;
  family: string;
  weight: string;
  source: 'builtin' | 'local' | 'uploaded';
  /** Raw FontData handle from window.queryLocalFonts() (lazy-loaded on demand) */
  localHandle?: LocalFontData;
}

/** Browser Local Font Access API (Chrome / Edge on Windows & macOS) */
export interface LocalFontData {
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
  blob: () => Promise<Blob>;
}

declare global {
  interface Window {
    queryLocalFonts?: () => Promise<LocalFontData[]>;
  }
}

export const BUILTIN_FONTS: FontEntry[] = [
  { id: 'serif', label: 'Rustic Serif (Georgia)', family: "Georgia, 'Times New Roman', serif", weight: '900', source: 'builtin' },
  { id: 'block', label: 'Bold Block (Impact)', family: "Impact, 'Arial Black', sans-serif", weight: '700', source: 'builtin' },
  { id: 'sans', label: 'Clean Sans (Segoe UI)', family: "'Segoe UI', Arial, sans-serif", weight: '800', source: 'builtin' },
  { id: 'script', label: 'Cabin Script (Brush Script)', family: "'Brush Script MT', 'Segoe Script', cursive", weight: '400', source: 'builtin' },
];

// Cache of parsed opentype.Font instances keyed by FontEntry.id
const parsedFontCache = new Map<string, opentype.Font>();

export function getCachedOpentypeFont(fontId: string): opentype.Font | undefined {
  return parsedFontCache.get(fontId);
}

/**
 * Query all installed fonts on the user's Windows/Mac PC (Chrome & Edge).
 */
export async function loadSystemFontLibrary(): Promise<FontEntry[]> {
  if (typeof window.queryLocalFonts !== 'function') {
    throw new Error(
      'Your browser does not support the Local Font Access API. Use Chrome or Edge, or click "+ Upload .ttf/.otf" to add custom fonts.'
    );
  }

  const rawFonts = await window.queryLocalFonts();
  const seen = new Set<string>();
  const entries: FontEntry[] = [];

  for (const f of rawFonts) {
    const key = f.fullName || `${f.family} ${f.style}`.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const isBold = /bold|black|heavy|extra/i.test(f.style);
    entries.push({
      id: `local:${f.postscriptName || key}`,
      label: key,
      family: `'${f.family.replace(/'/g, "\\'")}', sans-serif`,
      weight: isBold ? '700' : '400',
      source: 'local',
      localHandle: f,
    });
  }

  entries.sort((a, b) => a.label.localeCompare(b.label));
  return entries;
}

/**
 * Load & parse the raw .ttf/.otf bytes of a local system font into opentype.Font for exact Bezier outlines.
 */
export async function ensureOpentypeFontLoaded(entry: FontEntry): Promise<opentype.Font | null> {
  const existing = parsedFontCache.get(entry.id);
  if (existing) return existing;

  if (entry.localHandle) {
    try {
      const blob = await entry.localHandle.blob();
      const buffer = await blob.arrayBuffer();
      const font = opentype.parse(buffer);
      parsedFontCache.set(entry.id, font);
      return font;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Upload a custom .ttf / .otf / .woff font file:
 * 1. Registers it live in document.fonts so it previews immediately.
 * 2. Parses it with opentype.js so "Export Text as Outlines" produces exact Bezier paths.
 */
export async function loadUploadedFontFile(file: File): Promise<FontEntry> {
  const buffer = await file.arrayBuffer();
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const uniqueFamily = `C180Custom_${Date.now()}_${baseName.replace(/[^a-zA-Z0-9]/g, '')}`;
  const id = `upload:${uniqueFamily}`;

  // Register in browser for live rendering
  const fontFace = new FontFace(uniqueFamily, buffer.slice(0));
  await fontFace.load();
  document.fonts.add(fontFace);

  // Parse with opentype.js for true vector outlines
  try {
    const parsed = opentype.parse(buffer);
    parsedFontCache.set(id, parsed);
  } catch {
    // Some woff2 files aren't supported by opentype.js; live text + trace fallback still works
  }

  return {
    id,
    label: `${baseName} (Uploaded)`,
    family: `'${uniqueFamily}', sans-serif`,
    weight: '400',
    source: 'uploaded',
  };
}

/**
 * Convert text string into an exact centered SVG <path d="..."> using opentype.js Bezier curves.
 */
export function buildOpentypeOutlinePathD(
  font: opentype.Font,
  text: string,
  cx: number,
  cy: number,
  fontSizePt: number,
  letterSpacingPt: number
): string {
  if (!text) return '';

  const scale = fontSizePt / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(text);

  // First pass: measure total width including letterSpacing & kerning
  let totalWidth = 0;
  const advances: number[] = [];
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    let adv = (g.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
    if (i < glyphs.length - 1) {
      adv += font.getKerningValue(g, glyphs[i + 1]) * scale;
      adv += letterSpacingPt;
    }
    advances.push(adv);
    totalWidth += adv;
  }

  // Build combined opentype Path centered horizontally & vertically at (cx, cy)
  const combined = new opentype.Path();
  let cursorX = cx - totalWidth * 0.5;
  const baselineY = cy + fontSizePt * 0.35; // Visually centered baseline

  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    const gPath = g.getPath(cursorX, baselineY, fontSizePt);
    for (const cmd of gPath.commands) {
      combined.commands.push(cmd);
    }
    cursorX += advances[i];
  }

  // Re-center vertically using exact bounding box so every font sits dead-center at cy
  const bbox = combined.getBoundingBox();
  const actualCy = (bbox.y1 + bbox.y2) * 0.5;
  const dy = cy - actualCy;
  if (Math.abs(dy) > 0.1 && Number.isFinite(dy)) {
    for (const cmd of combined.commands) {
      if ('y' in cmd && typeof cmd.y === 'number') cmd.y += dy;
      if ('y1' in cmd && typeof cmd.y1 === 'number') cmd.y1 += dy;
      if ('y2' in cmd && typeof cmd.y2 === 'number') cmd.y2 += dy;
    }
  }

  return combined.toPathData(2);
}
