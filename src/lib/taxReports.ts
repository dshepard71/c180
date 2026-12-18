import type { BusinessData, ShopEvent } from '../types/business';
import { downloadCsv } from './csvImporter';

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

export function buildYearTaxSummary(data: BusinessData, year: string) {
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
  const netBeforeMileage = grossSales - totalExpenses;
  const netAfterMileage = grossSales - totalExpenses - mileageDeduction;

  return {
    year,
    eventMap,
    sales,
    expenses,
    mileage,
    assets,
    grossSales,
    meSales,
    nhSales,
    shippedSales,
    otherStateSales,
    estMeTax: meSales * 0.055,
    salesByPayment: Array.from(salesByPayment.entries()).sort((a, b) => b[1] - a[1]),
    totalExpenses,
    expensesByType: Array.from(expensesByType.entries()).sort((a, b) => b[1] - a[1]),
    totalMiles,
    irsRate: data.irsMileageRate || 0.7,
    mileageDeduction,
    totalAssets,
    netBeforeMileage,
    netAfterMileage,
  };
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
  rows.push(['SUMMARY', 'Maine Taxable Sales (ME)', 'ME', '', '', '', sum.meSales.toFixed(2)]);
  rows.push(['SUMMARY', 'Est. Maine Sales Tax (5.5%)', 'ME', '', '', '', sum.estMeTax.toFixed(2)]);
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
          <tr><td>Maine (5.5% Taxable)</td><td class="num">${fmtMoney(sum.meSales)}</td></tr>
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
</body>
</html>`);
  win.document.close();
}
