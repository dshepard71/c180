import type {
  AssetRecord,
  AssetStatus,
  BusinessData,
  ExpenseRecord,
  MileageRecord,
  PortfolioItem,
  SaleRecord,
  SavedVenue,
  ShopEvent,
  UsState,
} from '../types/business';

/**
 * RFC-4180 compliant CSV / TSV parser:
 * Auto-detects Tab-Separated paste directly from Google Sheets (Ctrl+A, Ctrl+C) OR standard CSV files!
 */
export function parseCsv(text: string): Record<string, string>[] {
  // Detect delimiter from the first line (Google Sheets clipboard paste uses tabs)
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/\t/g) || []).length >= (firstLine.match(/,/g) || []).length && firstLine.includes('\t')
    ? '\t'
    : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (r[idx] ?? '').trim();
    });
    return obj;
  });
}

function getCol(row: Record<string, string>, ...candidates: string[]): string {
  for (const c of candidates) {
    const key = c.toLowerCase();
    if (row[key] !== undefined && row[key] !== '') return row[key];
  }
  return '';
}

function parseMoney(raw: string): number {
  const cleaned = raw.replace(/[$,\s]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/** Converts "6/30/2026" or "06/27/2026" or "2026-06-30" -> "2026-06-30" */
export function normalizeDate(raw: string): string {
  const s = raw.trim();
  if (!s) return new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (mdy) {
    const m = mdy[1].padStart(2, '0');
    const d = mdy[2].padStart(2, '0');
    const y = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
    return `${y}-${m}-${d}`;
  }
  return s;
}

function normalizeState(raw: string, fallbackText = ''): UsState {
  const s = raw.trim().toUpperCase();
  if (s === 'ME' || s === 'MAINE') return 'ME';
  if (s === 'NH' || s === 'NEW HAMPSHIRE') return 'NH';
  if (/\bNH\b|North Conway/i.test(fallbackText)) return 'NH';
  if (/\bME\b|Fryeburg|Brownfield|Lovell|Sacopee|Sacoppee/i.test(fallbackText)) return 'ME';
  return '';
}

/** Merge arrays deduplicating by id (new items overwrite matching id) */
function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of existing) map.set(item.id, item);
  for (const item of incoming) map.set(item.id, item);
  return Array.from(map.values());
}

export type SheetImportKind = 'events' | 'sales' | 'expenses' | 'mileage' | 'assets' | 'portfolio';

/**
 * Smart importer that cleans AppSheet / Google Sheets exports and auto-fixes common issues:
 * - Cleans $ signs and M/D/YYYY dates
 * - Fixes negative mileage (-195124) when Ending Mileage is blank -> marks In Progress
 * - Auto-extracts Saved Venues from repeated Events
 * - Deduplicates by ID so re-importing never creates duplicate rows
 */
export function importSheetCsv(
  kind: SheetImportKind,
  csvText: string,
  current: BusinessData
): { next: BusinessData; importedCount: number; notes: string } {
  const rows = parseCsv(csvText);
  if (rows.length === 0) {
    return { next: current, importedCount: 0, notes: 'No rows found in CSV.' };
  }

  if (kind === 'events') {
    const imported: ShopEvent[] = rows.map((r, idx) => {
      const name = getCol(r, 'event name', 'name') || 'Untitled Event';
      const loc = getCol(r, 'location / address', 'location', 'address');
      const state = normalizeState(getCol(r, 'state'), `${name} ${loc}`);
      return {
        id: getCol(r, 'event id', 'id') || `evt-imp-${Date.now()}-${idx}`,
        name,
        startDate: normalizeDate(getCol(r, 'start date', 'date')),
        endDate: normalizeDate(getCol(r, 'end date', 'start date', 'date')),
        location: loc,
        boothFee: parseMoney(getCol(r, 'booth fee', 'fee')),
        startTime: getCol(r, 'start time'),
        endTime: getCol(r, 'end time'),
        state,
      };
    });

    // Auto-extract unique recurring venues into Saved Venues
    const venueMap = new Map<string, SavedVenue>();
    for (const v of current.venues) venueMap.set(v.name.toLowerCase(), v);
    for (const e of imported) {
      const k = e.name.toLowerCase();
      if (!venueMap.has(k) && e.name !== 'Untitled Event') {
        venueMap.set(k, {
          id: `v-${k.replace(/[^a-z0-9]+/g, '-')}`,
          name: e.name,
          location: e.location,
          state: e.state,
          defaultBoothFee: e.boothFee,
          defaultMiles: 0,
          defaultStartTime: e.startTime,
          defaultEndTime: e.endTime,
        });
      }
    }

    const nextEvents = mergeById(current.events, imported).sort((a, b) =>
      b.startDate.localeCompare(a.startDate)
    );
    return {
      next: { ...current, events: nextEvents, venues: Array.from(venueMap.values()) },
      importedCount: imported.length,
      notes: `Imported ${imported.length} events and updated Saved Venues.`,
    };
  }

  if (kind === 'sales') {
    const imported: SaleRecord[] = rows.map((r, idx) => {
      const rawCat = getCol(r, 'category') || 'Other';
      const normalizedCat = rawCat === 'Cutting Board' ? 'Cutting Boards' : rawCat;
      return {
        id: getCol(r, 'id') || `sale-imp-${Date.now()}-${idx}`,
        date: normalizeDate(getCol(r, 'date')),
        eventId: getCol(r, 'event name', 'event id', 'event'),
        marketLocation: getCol(r, 'market location', 'location'),
        itemDescription: getCol(r, 'item description', 'description', 'item') || 'Item',
        category: normalizedCat,
        price: parseMoney(getCol(r, 'price', 'amount')),
        paymentMethod: getCol(r, 'payment method', 'payment') || 'Cash',
      };
    });
    const nextSales = mergeById(current.sales, imported).sort((a, b) => b.date.localeCompare(a.date));
    return {
      next: { ...current, sales: nextSales },
      importedCount: imported.length,
      notes: `Imported ${imported.length} sales (normalized Cutting Board/Boards & linked Event IDs).`,
    };
  }

  if (kind === 'expenses') {
    const imported: ExpenseRecord[] = rows.map((r, idx) => ({
      id: getCol(r, 'id') || `exp-imp-${Date.now()}-${idx}`,
      date: normalizeDate(getCol(r, 'date')),
      expenseType: getCol(r, 'expense type', 'type', 'category') || 'Materials',
      description: getCol(r, 'description', 'item') || 'Expense',
      amount: parseMoney(getCol(r, 'amount', 'price', 'cost')),
      eventId: getCol(r, 'event id', 'event'),
    }));
    const nextExpenses = mergeById(current.expenses, imported).sort((a, b) => b.date.localeCompare(a.date));
    return {
      next: { ...current, expenses: nextExpenses },
      importedCount: imported.length,
      notes: `Imported ${imported.length} expenses.`,
    };
  }

  if (kind === 'mileage') {
    let fixedCount = 0;
    const imported: MileageRecord[] = rows.map((r, idx) => {
      const startRaw = getCol(r, 'starting mileage', 'start mileage', 'start');
      const endRaw = getCol(r, 'ending mileage', 'end mileage', 'end');
      const totalRaw = getCol(r, 'total miles', 'miles');
      const startNum = startRaw ? parseFloat(startRaw.replace(/,/g, '')) : undefined;
      const endNum = endRaw ? parseFloat(endRaw.replace(/,/g, '')) : undefined;
      let totalNum = totalRaw ? parseFloat(totalRaw.replace(/,/g, '')) : 0;
      let inProgress = false;

      // Auto-fix AppSheet negative mileage bug (e.g., -195124 when Ending Mileage was blank!)
      if ((endNum === undefined || Number.isNaN(endNum)) && startNum !== undefined && !Number.isNaN(startNum)) {
        totalNum = 0;
        inProgress = true;
        fixedCount++;
      } else if (startNum !== undefined && endNum !== undefined && endNum >= startNum) {
        totalNum = Math.round((endNum - startNum) * 10) / 10;
      } else if (!Number.isFinite(totalNum) || totalNum < 0) {
        totalNum = 0;
        inProgress = true;
        fixedCount++;
      }

      const rawDest = getCol(r, 'event/destination', 'event/destinatio', 'event', 'destination');
      return {
        id: getCol(r, 'id') || `mi-imp-${Date.now()}-${idx}`,
        date: normalizeDate(getCol(r, 'date')),
        eventId: rawDest,
        destination: rawDest,
        startOdometer: startNum && Number.isFinite(startNum) ? startNum : undefined,
        endOdometer: endNum && Number.isFinite(endNum) ? endNum : undefined,
        miles: totalNum,
        inProgress,
      };
    });
    const nextMileage = mergeById(current.mileage, imported).sort((a, b) => b.date.localeCompare(a.date));
    return {
      next: { ...current, mileage: nextMileage },
      importedCount: imported.length,
      notes: `Imported ${imported.length} mileage trips${
        fixedCount > 0 ? ` (auto-fixed ${fixedCount} incomplete negative-mile row${fixedCount > 1 ? 's' : ''}!)` : ''
      }.`,
    };
  }

  if (kind === 'assets') {
    const imported: AssetRecord[] = rows.map((r, idx) => {
      const st = getCol(r, 'status');
      const status: AssetStatus = st === 'Needs Repair' || st === 'Sold' ? st : 'Good';
      return {
        id: getCol(r, 'id') || `ast-imp-${Date.now()}-${idx}`,
        datePurchased: normalizeDate(getCol(r, 'date purchased', 'date')),
        toolName: getCol(r, 'tool name', 'name', 'tool') || 'Tool',
        brandModel: getCol(r, 'brand/model', 'brand', 'model'),
        serialNumber: getCol(r, 'serial number', 'serial'),
        purchasePrice: parseMoney(getCol(r, 'purchase price', 'price', 'cost')),
        status,
      };
    });
    const nextAssets = mergeById(current.assets, imported);
    return {
      next: { ...current, assets: nextAssets },
      importedCount: imported.length,
      notes: `Imported ${imported.length} shop assets.`,
    };
  }

  // portfolio
  const imported: PortfolioItem[] = rows.map((r, idx) => ({
    id: getCol(r, 'id') || `port-imp-${Date.now()}-${idx}`,
    itemName: getCol(r, 'item name', 'name', 'title') || 'Custom Piece',
    category: getCol(r, 'category') || 'Custom Furniture',
    startingPrice: parseMoney(getCol(r, 'starting price', 'price')),
    description: getCol(r, 'description'),
  }));
  const nextPortfolio = mergeById(current.portfolio, imported);
  return {
    next: { ...current, portfolio: nextPortfolio },
    importedCount: imported.length,
    notes: `Imported ${imported.length} portfolio items.`,
  };
}

/**
 * Helper to download any array of objects as a clean tax-ready CSV.
 */
export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
