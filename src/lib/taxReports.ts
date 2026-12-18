import type { BusinessData, ShopEvent } from '../types/business';
import { downloadCsv } from './csvImporter';

export type MaineFilingFrequency = 'quarterly' | 'semiannual' | 'annual' | 'monthly';

export interface TaxPrefs {
  meTaxIncluded: boolean;
  meRegistered: boolean;
  meFilingFreq: MaineFilingFrequency;
  filedPeriods: string[];
  fedBracketPct: number;
  meIncomeTaxPct: number;
  includeAssets179: boolean;
}

export const DEFAULT_TAX_PREFS: TaxPrefs = {
  meTaxIncluded: true,
  meRegistered: false,
  meFilingFreq: 'quarterly',
  filedPeriods: [],
  fedBracketPct: 22,
  meIncomeTaxPct: 7.15,
  includeAssets179: false,
};

const TAX_PREFS_STORAGE_KEY = 'shepscw_tax_prefs_v1';

export function loadTaxPrefs(): TaxPrefs {
  try {
    const raw = localStorage.getItem(TAX_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TaxPrefs>;
      return {
        ...DEFAULT_TAX_PREFS,
        ...parsed,
        filedPeriods: Array.isArray(parsed.filedPeriods) ? parsed.filedPeriods : [],
      };
    }
  } catch {
    // ignore storage read errors
  }
  return DEFAULT_TAX_PREFS;
}

export function saveTaxPrefs(prefs: TaxPrefs): void {
  try {
    localStorage.setItem(TAX_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new Event('shepscw-tax-prefs-changed'));
  } catch {
    // ignore storage write errors
  }
}

export function computeMaineSalesTax(meGross: number, taxIncluded: boolean): { taxableSales: number; taxDue: number } {
  if (meGross <= 0) return { taxableSales: 0, taxDue: 0 };
  if (taxIncluded) {
    const taxableSales = meGross / 1.055;
    return { taxableSales, taxDue: meGross - taxableSales };
  }
  return { taxableSales: meGross, taxDue: meGross * 0.055 };
}

function fmtMoney(n: number): string {
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function resolveState(ev: ShopEvent | undefined, fallbackText: string): 'ME' | 'NH' | 'Out-of-State' | 'Unassigned' {
  if (ev?.state === 'ME') return 'ME';
  if (ev?.state === 'NH') return 'NH';
  if (/out-of-state|shipped/i.test(fallbackText)) return 'Out-of-State';
  if (/\bNH\b|North Conway/i.test(fallbackText)) return 'NH';
  if (/\bME\b|Fryeburg|Brownfield|Lovell|Sacopee|Sacoppee/i.test(fallbackText)) return 'ME';
  return 'Unassigned';
}

export interface IncomeTaxEstimate {
  salesTaxRemitted: number;
  assetDeduction: number;
  scheduleCNetProfit: number;
  seTax: number;
  halfSeDeduction: number;
  qbiDeduction: number;
  fedTaxable: number;
  fedTax: number;
  meIncomeTax: number;
  totalEstimatedTax: number;
  quarterlyEstimate: number;
}

export function computeIncomeTaxEstimate(
  grossSales: number,
  meTaxDue: number,
  totalExpenses: number,
  mileageDeduction: number,
  totalAssets: number,
  prefs: TaxPrefs
): IncomeTaxEstimate {
  const salesTaxRemitted = prefs.meTaxIncluded ? meTaxDue : 0;
  const assetDeduction = prefs.includeAssets179 ? totalAssets : 0;
  const scheduleCNetProfit = grossSales - salesTaxRemitted - totalExpenses - mileageDeduction - assetDeduction;

  if (scheduleCNetProfit <= 0) {
    return {
      salesTaxRemitted,
      assetDeduction,
      scheduleCNetProfit,
      seTax: 0,
      halfSeDeduction: 0,
      qbiDeduction: 0,
      fedTaxable: 0,
      fedTax: 0,
      meIncomeTax: 0,
      totalEstimatedTax: 0,
      quarterlyEstimate: 0,
    };
  }

  const seTax = scheduleCNetProfit >= 400 ? scheduleCNetProfit * 0.9235 * 0.153 : 0;
  const halfSeDeduction = seTax / 2;
  const profitAfterHalfSe = Math.max(0, scheduleCNetProfit - halfSeDeduction);
  const qbiDeduction = profitAfterHalfSe * 0.2;
  const fedTaxable = Math.max(0, profitAfterHalfSe - qbiDeduction);
  const fedTax = fedTaxable * (prefs.fedBracketPct / 100);
  const meIncomeTax = scheduleCNetProfit * (prefs.meIncomeTaxPct / 100);
  const totalEstimatedTax = seTax + fedTax + meIncomeTax;

  return {
    salesTaxRemitted,
    assetDeduction,
    scheduleCNetProfit,
    seTax,
    halfSeDeduction,
    qbiDeduction,
    fedTaxable,
    fedTax,
    meIncomeTax,
    totalEstimatedTax,
    quarterlyEstimate: totalEstimatedTax / 4,
  };
}

export function buildYearTaxSummary(data: BusinessData, year: string, prefs: TaxPrefs = loadTaxPrefs()) {
  const eventMap = new Map<string, ShopEvent>();
  for (const ev of data.events) eventMap.set(ev.id, ev);

  const matchYear = (d: string) => year === 'All' || (d || '').startsWith(year);

  const sales = data.sales
    .filter((s) => matchYear(s.date))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const expenses = data.expenses
    .filter((e) => matchYear(e.date))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const mileage = data.mileage
    .filter((m) => !m.inProgress && matchYear(m.date))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const assets = data.assets
    .filter((a) => matchYear(a.datePurchased))
    .slice()
    .sort((a, b) => a.datePurchased.localeCompare(b.datePurchased));

  let grossSales = 0;
  let meSales = 0;
  let nhSales = 0;
  let shippedSales = 0;
  let otherStateSales = 0;
  const salesByPayment = new Map<string, number>();

  for (const s of sales) {
    grossSales += s.price;
    const st = resolveState(eventMap.get(s.eventId), `${s.marketLocation} ${s.eventId}`);
    if (st === 'ME') meSales += s.price;
    else if (st === 'NH') nhSales += s.price;
    else if (st === 'Out-of-State') shippedSales += s.price;
    else otherStateSales += s.price;

    const pm = s.paymentMethod || 'Other';
    salesByPayment.set(pm, (salesByPayment.get(pm) || 0) + s.price);
  }

  let totalExpenses = 0;
  const expensesByType = new Map<string, number>();
  for (const e of expenses) {
    totalExpenses += e.amount;
    const t = e.expenseType || 'Other';
    expensesByType.set(t, (expensesByType.get(t) || 0) + e.amount);
  }

  const totalMiles = mileage.reduce((s, m) => s + m.miles, 0);
  const mileageDeduction = totalMiles * (data.irsMileageRate || 0.7);
  const totalAssets = assets.reduce((s, a) => s + a.purchasePrice, 0);
  const { taxableSales: meTaxableSales, taxDue: estMeTax } = computeMaineSalesTax(meSales, prefs.meTaxIncluded);
  const netBeforeMileage = grossSales - totalExpenses;
  const netAfterMileage = grossSales - (prefs.meTaxIncluded ? estMeTax : 0) - totalExpenses - mileageDeduction;
  const incomeEstimate = computeIncomeTaxEstimate(
    grossSales,
    estMeTax,
    totalExpenses,
    mileageDeduction,
    totalAssets,
    prefs
  );

  return {
    year,
    eventMap,
    sales,
    expenses,
    mileage,
    assets,
    grossSales,
    meSales,
    meTaxableSales,
    meTaxIncluded: prefs.meTaxIncluded,
    nhSales,
    shippedSales,
    otherStateSales,
    estMeTax,
    salesByPayment: Array.from(salesByPayment.entries()).sort((a, b) => b[1] - a[1]),
    totalExpenses,
    expensesByType: Array.from(expensesByType.entries()).sort((a, b) => b[1] - a[1]),
    totalMiles,
    irsRate: data.irsMileageRate || 0.7,
    mileageDeduction,
    totalAssets,
    netBeforeMileage,
    netAfterMileage,
    incomeEstimate,
    prefs,
  };
}

export interface MaineSalesTaxPeriod {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  dueDate: string;
  grossSales: number;
  meGross: number;
  meTaxableSales: number;
  meTaxDue: number;
  exemptSales: number;
  saleCount: number;
  filed: boolean;
  status: 'filed' | 'overdue' | 'due-soon' | 'open' | 'upcoming';
}

function getPeriodDefinitions(yearNum: number, freq: MaineFilingFrequency) {
  const y = String(yearNum);
  const nextY = String(yearNum + 1);
  if (freq === 'annual') {
    return [{ id: `${y}-ANN`, label: `Full Year ${y}`, startDate: `${y}-01-01`, endDate: `${y}-12-31`, dueDate: `${nextY}-01-15` }];
  }
  if (freq === 'semiannual') {
    return [
      { id: `${y}-H1`, label: `H1 ${y} (Jan–Jun)`, startDate: `${y}-01-01`, endDate: `${y}-06-30`, dueDate: `${y}-07-15` },
      { id: `${y}-H2`, label: `H2 ${y} (Jul–Dec)`, startDate: `${y}-07-01`, endDate: `${y}-12-31`, dueDate: `${nextY}-01-15` },
    ];
  }
  if (freq === 'monthly') {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months.map((name, idx) => {
      const m = idx + 1;
      const mStr = String(m).padStart(2, '0');
      const lastDay = new Date(yearNum, m, 0).getDate();
      const dueYear = m === 12 ? yearNum + 1 : yearNum;
      const dueMonth = m === 12 ? 1 : m + 1;
      return {
        id: `${y}-M${mStr}`,
        label: `${name} ${y}`,
        startDate: `${y}-${mStr}-01`,
        endDate: `${y}-${mStr}-${String(lastDay).padStart(2, '0')}`,
        dueDate: `${dueYear}-${String(dueMonth).padStart(2, '0')}-15`,
      };
    });
  }
  return [
    { id: `${y}-Q1`, label: `Q1 ${y} (Jan–Mar)`, startDate: `${y}-01-01`, endDate: `${y}-03-31`, dueDate: `${y}-04-15` },
    { id: `${y}-Q2`, label: `Q2 ${y} (Apr–Jun)`, startDate: `${y}-04-01`, endDate: `${y}-06-30`, dueDate: `${y}-07-15` },
    { id: `${y}-Q3`, label: `Q3 ${y} (Jul–Sep)`, startDate: `${y}-07-01`, endDate: `${y}-09-30`, dueDate: `${y}-10-15` },
    { id: `${y}-Q4`, label: `Q4 ${y} (Oct–Dec)`, startDate: `${y}-10-01`, endDate: `${y}-12-31`, dueDate: `${nextY}-01-15` },
  ];
}

export function buildMaineSalesTaxPeriods(
  data: BusinessData,
  year: string,
  prefs: TaxPrefs = loadTaxPrefs()
): MaineSalesTaxPeriod[] {
  const yearNum = /^\d{4}$/.test(year) ? Number(year) : new Date().getFullYear();
  const defs = getPeriodDefinitions(yearNum, prefs.meFilingFreq);
  const eventMap = new Map<string, ShopEvent>();
  for (const ev of data.events) eventMap.set(ev.id, ev);

  const todayDate = new Date();
  const todayIso = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(
    todayDate.getDate()
  ).padStart(2, '0')}`;
  const in14 = new Date(todayDate.getTime() + 14 * 86400000);
  const in14Iso = `${in14.getFullYear()}-${String(in14.getMonth() + 1).padStart(2, '0')}-${String(
    in14.getDate()
  ).padStart(2, '0')}`;

  return defs.map((def) => {
    const periodSales = data.sales.filter((s) => s.date >= def.startDate && s.date <= def.endDate);
    let grossSales = 0;
    let meGross = 0;
    let exemptSales = 0;
    for (const s of periodSales) {
      grossSales += s.price;
      const st = resolveState(eventMap.get(s.eventId), `${s.marketLocation} ${s.eventId}`);
      if (st === 'ME') meGross += s.price;
      else exemptSales += s.price;
    }
    const { taxableSales: meTaxableSales, taxDue: meTaxDue } = computeMaineSalesTax(meGross, prefs.meTaxIncluded);
    const filed = prefs.filedPeriods.includes(def.id);
    let status: MaineSalesTaxPeriod['status'] = 'open';
    if (filed) status = 'filed';
    else if (todayIso > def.dueDate) status = 'overdue';
    else if (todayIso > def.endDate || in14Iso >= def.dueDate) status = 'due-soon';
    else if (todayIso < def.startDate) status = 'upcoming';

    return {
      ...def,
      grossSales,
      meGross,
      meTaxableSales,
      meTaxDue,
      exemptSales,
      saleCount: periodSales.length,
      filed,
      status,
    };
  });
}

export function getNextDueMaineReminder(
  data: BusinessData,
  prefs: TaxPrefs = loadTaxPrefs()
): MaineSalesTaxPeriod | null {
  const nowYear = new Date().getFullYear();
  const candidates = [
    ...buildMaineSalesTaxPeriods(data, String(nowYear - 1), prefs),
    ...buildMaineSalesTaxPeriods(data, String(nowYear), prefs),
  ];
  for (const p of candidates) {
    if (p.filed) continue;
    if ((p.status === 'overdue' || p.status === 'due-soon') && (p.meGross > 0 || prefs.meRegistered)) {
      return p;
    }
  }
  return null;
}

export function exportCleanSalesTaxCsv(data: BusinessData, year: string) {
  const sum = buildYearTaxSummary(data, year);
  const rows: (string | number)[][] = sum.sales.map((s) => {
    const ev = sum.eventMap.get(s.eventId);
    const st = resolveState(ev, `${s.marketLocation} ${s.eventId}`);
    return [
      s.date,
      ev?.name || s.marketLocation || 'Direct Sale',
      st,
      s.category,
      s.itemDescription,
      s.paymentMethod,
      s.price.toFixed(2),
    ];
  });
  rows.push([]);
  rows.push([
    'SUMMARY',
    sum.meTaxIncluded ? 'Maine Gross Collected (Tax Included)' : 'Maine Taxable Sales (ME)',
    'ME',
    '',
    '',
    '',
    sum.meSales.toFixed(2),
  ]);
  if (sum.meTaxIncluded) {
    rows.push(['SUMMARY', 'Maine Taxable Net (ME Gross ÷ 1.055)', 'ME', '', '', '', sum.meTaxableSales.toFixed(2)]);
  }
  rows.push(['SUMMARY', 'Est. Maine Sales Tax Due (5.5%)', 'ME', '', '', '', sum.estMeTax.toFixed(2)]);
  rows.push(['SUMMARY', 'New Hampshire Non-Taxable Sales (NH)', 'NH', '', '', '', sum.nhSales.toFixed(2)]);
  if (sum.shippedSales > 0) {
    rows.push(['SUMMARY', 'Out-of-State Shipped Sales (No ME Tax)', 'Out-of-State', '', '', '', sum.shippedSales.toFixed(2)]);
  }
  if (sum.otherStateSales > 0) {
    rows.push(['SUMMARY', 'Unassigned State Sales', '', '', '', '', sum.otherStateSales.toFixed(2)]);
  }
  rows.push(['TOTAL', `GROSS SALES (${year})`, '', '', '', '', sum.grossSales.toFixed(2)]);

  downloadCsv(
    `ShepsCW-Sales-Tax-${year}.csv`,
    ['Date', 'Event / Market', 'State', 'Category', 'Item Description', 'Payment Method', 'Amount ($)'],
    rows
  );
}

export function exportCleanExpensesCsv(data: BusinessData, year: string) {
  const sum = buildYearTaxSummary(data, year);
  const rows: (string | number)[][] = sum.expenses.map((e) => {
    const ev = sum.eventMap.get(e.eventId);
    return [e.date, e.expenseType, e.description, ev?.name || 'General Shop', e.amount.toFixed(2)];
  });
  rows.push([]);
  for (const [type, amt] of sum.expensesByType) {
    rows.push(['SUBTOTAL', type, '', '', amt.toFixed(2)]);
  }
  rows.push(['TOTAL', `TOTAL EXPENSES (${year})`, '', '', sum.totalExpenses.toFixed(2)]);

  downloadCsv(
    `ShepsCW-Expenses-${year}.csv`,
    ['Date', 'Expense Category', 'Description', 'Event / Shop', 'Amount ($)'],
    rows
  );
}

export function exportCleanMileageCsv(data: BusinessData, year: string) {
  const sum = buildYearTaxSummary(data, year);
  const rows: (string | number)[][] = sum.mileage.map((m) => {
    const ev = sum.eventMap.get(m.eventId);
    return [
      m.date,
      ev?.name || m.destination || 'Business Trip',
      m.startOdometer ?? '',
      m.endOdometer ?? '',
      m.miles.toFixed(1),
      sum.irsRate.toFixed(2),
      (m.miles * sum.irsRate).toFixed(2),
    ];
  });
  rows.push([]);
  rows.push([
    'TOTAL',
    `BUSINESS MILEAGE (${year})`,
    '',
    '',
    sum.totalMiles.toFixed(1),
    sum.irsRate.toFixed(2),
    sum.mileageDeduction.toFixed(2),
  ]);

  downloadCsv(
    `ShepsCW-Mileage-${year}.csv`,
    ['Date', 'Destination / Event', 'Start Odometer', 'End Odometer', 'Miles', 'IRS Rate ($/mi)', 'Deduction ($)'],
    rows
  );
}

export function exportCleanAssetsCsv(data: BusinessData, year: string) {
  const sum = buildYearTaxSummary(data, year);
  const rows: (string | number)[][] = sum.assets.map((a) => [
    a.datePurchased,
    a.toolName,
    a.brandModel,
    a.serialNumber,
    a.status,
    a.purchasePrice.toFixed(2),
  ]);
  rows.push([]);
  rows.push(['TOTAL', `SHOP ASSETS (${year})`, '', '', '', sum.totalAssets.toFixed(2)]);

  downloadCsv(
    `ShepsCW-Assets-${year}.csv`,
    ['Date Purchased', 'Tool Name', 'Brand / Model', 'Serial Number', 'Status', 'Purchase Price ($)'],
    rows
  );
}

/**
 * Opens a crisp, branded printable / Save-as-PDF Accountant Tax Summary (Schedule C + ME/NH Sales Tax).
 */
export function openPrintableTaxReport(data: BusinessData, year: string) {
  const sum = buildYearTaxSummary(data, year);
  const win = window.open('', '_blank', 'width=900,height=1000');
  if (!win) return;

  const expRowsHtml = sum.expensesByType
    .map(
      ([type, amt]) =>
        `<tr><td>${type}</td><td class="num">${fmtMoney(amt)}</td></tr>`
    )
    .join('');

  const payRowsHtml = sum.salesByPayment
    .map(([pm, amt]) => `<tr><td>${pm}</td><td class="num">${fmtMoney(amt)}</td></tr>`)
    .join('');

  const assetRowsHtml = sum.assets
    .map(
      (a) =>
        `<tr><td>${a.datePurchased}</td><td>${a.toolName}</td><td>${a.brandModel || '—'}</td><td>${a.serialNumber || '—'}</td><td class="num">${fmtMoney(a.purchasePrice)}</td></tr>`
    )
    .join('');

  win.document.write(`<!doctype html>
<html>
<head>
  <title>Shep's Custom Woodworks — ${year} Tax Summary</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #18181b; margin: 36px; line-height: 1.45; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #18181b; padding-bottom: 14px; margin-bottom: 24px; }
    .brand { display: flex; align-items: center; gap: 14px; }
    .brand img { width: 68px; height: 68px; object-fit: contain; }
    .brand h1 { margin: 0; font-size: 20px; }
    .brand p { margin: 2px 0 0; font-size: 12px; color: #52525b; }
    .meta { text-align: right; font-size: 12px; color: #52525b; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #d4d4d8; border-radius: 8px; padding: 12px; background: #fafafa; }
    .kpi .lbl { font-size: 11px; text-transform: uppercase; color: #52525b; font-weight: 600; }
    .kpi .val { font-size: 20px; font-weight: 800; margin-top: 4px; font-family: Consolas, monospace; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #e4e4e7; padding-bottom: 4px; margin: 22px 0 10px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 7px 8px; border-bottom: 1px solid #e4e4e7; text-align: left; }
    th { background: #f4f4f5; font-size: 11px; text-transform: uppercase; color: #52525b; }
    .num { text-align: right; font-family: Consolas, monospace; }
    .total td { font-weight: 800; border-top: 2px solid #18181b; background: #fafafa; }
    .print-btn { padding: 8px 16px; background: #18181b; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 12px; }
    @media print { .no-print { display: none; } body { margin: 18px; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <img src="${window.location.origin}/shepscw-logo.png" alt="Logo" />
      <div>
        <h1>Shep's Custom Woodworks</h1>
        <p>Brownfield, Maine • Tax &amp; Bookkeeping Summary (${year})</p>
      </div>
    </div>
    <div class="meta">
      <div><strong>Generated:</strong> ${new Date().toLocaleDateString()}</div>
      <div style="margin-top:6px" class="no-print">
        <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
      </div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="lbl">Gross Sales</div><div class="val">${fmtMoney(sum.grossSales)}</div></div>
    <div class="kpi"><div class="lbl">Total Expenses</div><div class="val">${fmtMoney(sum.totalExpenses)}</div></div>
    <div class="kpi"><div class="lbl">Mileage Deduction</div><div class="val">${fmtMoney(sum.mileageDeduction)}</div></div>
    <div class="kpi"><div class="lbl">Est. Net Profit</div><div class="val">${fmtMoney(sum.netAfterMileage)}</div></div>
  </div>

  <div class="grid2">
    <div>
      <h2>Sales Tax Breakdown (ME vs. NH)</h2>
      <table>
        <thead><tr><th>Jurisdiction</th><th class="num">Sales</th></tr></thead>
        <tbody>
          <tr><td>${sum.meTaxIncluded ? 'Maine Collected (Tax Included)' : 'Maine (5.5% Taxable)'}</td><td class="num">${fmtMoney(sum.meSales)}</td></tr>
          ${sum.meTaxIncluded ? `<tr><td>Maine Taxable Net (÷ 1.055)</td><td class="num">${fmtMoney(sum.meTaxableSales)}</td></tr>` : ''}
          <tr><td>Est. Maine Sales Tax Due (5.5%)</td><td class="num">${fmtMoney(sum.estMeTax)}</td></tr>
          <tr><td>New Hampshire (0% Non-Taxable)</td><td class="num">${fmtMoney(sum.nhSales)}</td></tr>
          ${sum.shippedSales > 0 ? `<tr><td>Out-of-State / Shipped (0% Non-Taxable in ME)</td><td class="num">${fmtMoney(sum.shippedSales)}</td></tr>` : ''}
          ${sum.otherStateSales > 0 ? `<tr><td>Unassigned State</td><td class="num">${fmtMoney(sum.otherStateSales)}</td></tr>` : ''}
          <tr class="total"><td>Total Gross Sales (${sum.sales.length} sales)</td><td class="num">${fmtMoney(sum.grossSales)}</td></tr>
        </tbody>
      </table>

      <h2>Sales by Payment Method</h2>
      <table>
        <thead><tr><th>Method</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${payRowsHtml || '<tr><td colspan="2">No sales</td></tr>'}
        </tbody>
      </table>
    </div>

    <div>
      <h2>Expenses by Category (Schedule C)</h2>
      <table>
        <thead><tr><th>Category</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${expRowsHtml || '<tr><td colspan="2">No expenses</td></tr>'}
          <tr class="total"><td>Total Expenses (${sum.expenses.length} items)</td><td class="num">${fmtMoney(sum.totalExpenses)}</td></tr>
        </tbody>
      </table>

      <h2>Business Mileage Deduction</h2>
      <table>
        <tbody>
          <tr><td>Completed Business Trips</td><td class="num">${sum.mileage.length} trips</td></tr>
          <tr><td>Total Business Miles</td><td class="num">${sum.totalMiles.toFixed(1)} mi</td></tr>
          <tr><td>IRS Standard Rate</td><td class="num">$${sum.irsRate.toFixed(2)} / mi</td></tr>
          <tr class="total"><td>Total Mileage Deduction</td><td class="num">${fmtMoney(sum.mileageDeduction)}</td></tr>
        </tbody>
      </table>
    </div>
  </div>

  ${
    sum.assets.length > 0
      ? `<h2>Shop Equipment &amp; Assets (${year})</h2>
         <table>
           <thead><tr><th>Date</th><th>Tool Name</th><th>Brand / Model</th><th>Serial #</th><th class="num">Cost</th></tr></thead>
           <tbody>
             ${assetRowsHtml}
             <tr class="total"><td colspan="4">Total Equipment Purchased</td><td class="num">${fmtMoney(sum.totalAssets)}</td></tr>
           </tbody>
         </table>`
      : ''
  }

  <h2>Estimated Schedule C &amp; Income Tax Set-Aside (Budgeting Only)</h2>
  <table>
    <tbody>
      <tr><td>Gross Sales</td><td class="num">${fmtMoney(sum.grossSales)}</td></tr>
      ${sum.incomeEstimate.salesTaxRemitted > 0 ? `<tr><td>Less: Maine Sales Tax Remitted (Tax-Included Mode)</td><td class="num">-${fmtMoney(sum.incomeEstimate.salesTaxRemitted)}</td></tr>` : ''}
      <tr><td>Less: Schedule C Business Expenses</td><td class="num">-${fmtMoney(sum.totalExpenses)}</td></tr>
      <tr><td>Less: IRS Business Mileage (${sum.totalMiles.toFixed(1)} mi × $${sum.irsRate.toFixed(2)})</td><td class="num">-${fmtMoney(sum.mileageDeduction)}</td></tr>
      ${sum.incomeEstimate.assetDeduction > 0 ? `<tr><td>Less: Shop Equipment / Section 179</td><td class="num">-${fmtMoney(sum.incomeEstimate.assetDeduction)}</td></tr>` : ''}
      <tr class="total"><td>Estimated Schedule C Net Profit</td><td class="num">${fmtMoney(sum.incomeEstimate.scheduleCNetProfit)}</td></tr>
      <tr><td>Est. Federal Self-Employment Tax (15.3% on 92.35% if ≥ $400)</td><td class="num">${fmtMoney(sum.incomeEstimate.seTax)}</td></tr>
      <tr><td>Est. Federal Income Tax (${sum.prefs.fedBracketPct}% bracket, after ½ SE + 20% QBI)</td><td class="num">${fmtMoney(sum.incomeEstimate.fedTax)}</td></tr>
      <tr><td>Est. Maine State Income Tax (${sum.prefs.meIncomeTaxPct}%)</td><td class="num">${fmtMoney(sum.incomeEstimate.meIncomeTax)}</td></tr>
      <tr class="total"><td>Suggested Total Tax Set-Aside (Quarterly: ${fmtMoney(sum.incomeEstimate.quarterlyEstimate)})</td><td class="num">${fmtMoney(sum.incomeEstimate.totalEstimatedTax)}</td></tr>
    </tbody>
  </table>
  <p style="font-size:11px;color:#52525b;margin-top:8px;">
    Planning estimate only — standard deduction, filing status, W-2 withholding, credits, and depreciation rules vary. Confirm final tax returns with your CPA or tax software.
  </p>
</body>
</html>`);
  win.document.close();
}
