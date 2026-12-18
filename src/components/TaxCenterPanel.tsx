import { useMemo, useState } from 'react';
import { Bell, Calculator, Check, ExternalLink, Info, ShieldAlert } from 'lucide-react';
import type { BusinessData } from '../types/business';
import {
  buildMaineSalesTaxPeriods,
  buildYearTaxSummary,
  getNextDueMaineReminder,
  loadTaxPrefs,
  saveTaxPrefs,
  type MaineFilingFrequency,
  type TaxPrefs,
} from '../lib/taxReports';

interface TaxCenterPanelProps {
  data: BusinessData;
  taxYear: string;
}

const fmt = (n: number) =>
  `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function TaxCenterPanel({ data, taxYear }: TaxCenterPanelProps) {
  const [prefs, setPrefs] = useState<TaxPrefs>(() => loadTaxPrefs());

  const updatePrefs = (patch: Partial<TaxPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveTaxPrefs(next);
      return next;
    });
  };

  const togglePeriodFiled = (periodId: string) => {
    setPrefs((prev) => {
      const exists = prev.filedPeriods.includes(periodId);
      const nextFiled = exists
        ? prev.filedPeriods.filter((id) => id !== periodId)
        : [...prev.filedPeriods, periodId];
      const next = { ...prev, filedPeriods: nextFiled };
      saveTaxPrefs(next);
      return next;
    });
  };

  const summary = useMemo(() => buildYearTaxSummary(data, taxYear, prefs), [data, taxYear, prefs]);
  const periodYear = /^\d{4}$/.test(taxYear) ? taxYear : String(new Date().getFullYear());
  const periods = useMemo(
    () => buildMaineSalesTaxPeriods(data, periodYear, prefs),
    [data, periodYear, prefs]
  );
  const nextReminder = useMemo(() => getNextDueMaineReminder(data, prefs), [data, prefs]);

  const unfiledTaxTotal = periods
    .filter((p) => !p.filed)
    .reduce((sum, p) => sum + p.meTaxDue, 0);

  return (
    <div className="space-y-5">
      {/* ==================== 1. MAINE SALES TAX FILING & REMINDERS ==================== */}
      <div className="p-5 rounded-2xl bg-zinc-900/80 border border-amber-500/35 space-y-4 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
              <Bell className="w-4 h-4" />
              Maine Sales Tax Calculator, Setup &amp; Reminders ({periodYear})
            </h3>
            <p className="text-zinc-400 mt-0.5">
              Tracks your round/tax-included Maine prices, exempt NH &amp; out-of-state shipped orders, and quarterly due dates.
            </p>
          </div>
          <a
            href="https://revenue.maine.gov"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold inline-flex items-center gap-1.5 shrink-0"
          >
            Open Maine Tax Portal
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Settings Bar */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-xl bg-zinc-950/90 border border-zinc-800">
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              How You Price in Maine
            </div>
            <div className="flex rounded-lg border border-zinc-800 overflow-hidden">
              <button
                type="button"
                onClick={() => updatePrefs({ meTaxIncluded: true })}
                className={`flex-1 py-1.5 px-2 font-semibold cursor-pointer ${
                  prefs.meTaxIncluded ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Round / Tax Included
              </button>
              <button
                type="button"
                onClick={() => updatePrefs({ meTaxIncluded: false })}
                className={`flex-1 py-1.5 px-2 font-semibold cursor-pointer ${
                  !prefs.meTaxIncluded ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                +5.5% Added on Top
              </button>
            </div>
            <div className="text-[10px] text-zinc-500">
              {prefs.meTaxIncluded
                ? 'Backs tax out of round prices: $20.00 ÷ 1.055 = $18.96 sale + $1.04 ME tax.'
                : 'Treats logged ME price as pre-tax and multiplies by 5.5%.'}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Filing Frequency (Maine MRS)
            </div>
            <select
              value={prefs.meFilingFreq}
              onChange={(e) => updatePrefs({ meFilingFreq: e.target.value as MaineFilingFrequency })}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1.5 text-zinc-100"
            >
              <option value="quarterly">Quarterly (Apr 15, Jul 15, Oct 15, Jan 15)</option>
              <option value="semiannual">Semi-Annual (Jul 15, Jan 15)</option>
              <option value="annual">Annual (Jan 15)</option>
              <option value="monthly">Monthly (15th of next month)</option>
            </select>
            <div className="text-[10px] text-zinc-500">
              Most small craft/woodworking shops start Quarterly or Semi-Annual.
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Maine Seller&apos;s Account
            </div>
            <div className="flex rounded-lg border border-zinc-800 overflow-hidden">
              <button
                type="button"
                onClick={() => updatePrefs({ meRegistered: false })}
                className={`flex-1 py-1.5 px-2 font-semibold cursor-pointer ${
                  !prefs.meRegistered ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Not Set Up Yet
              </button>
              <button
                type="button"
                onClick={() => updatePrefs({ meRegistered: true })}
                className={`flex-1 py-1.5 px-2 font-semibold cursor-pointer ${
                  prefs.meRegistered ? 'bg-emerald-500 text-zinc-950' : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Registered ✓
              </button>
            </div>
            <div className="text-[10px] text-zinc-500">
              Shows dashboard reminders when a filing period is due or past due.
            </div>
          </div>
        </div>

        {/* Next Due Banner */}
        {nextReminder && (
          <div
            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
              nextReminder.status === 'overdue'
                ? 'bg-red-500/10 border-red-500/40 text-red-200'
                : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
            }`}
          >
            <div>
              <strong>
                {nextReminder.status === 'overdue' ? 'Overdue Maine Return:' : 'Upcoming Maine Return:'}{' '}
                {nextReminder.label}
              </strong>{' '}
              (Due <strong>{nextReminder.dueDate}</strong>) &bull; Est. ME Tax:{' '}
              <strong className="font-mono">{fmt(nextReminder.meTaxDue)}</strong>
            </div>
            <button
              type="button"
              onClick={() => togglePeriodFiled(nextReminder.id)}
              className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold cursor-pointer"
            >
              Mark {nextReminder.id} Paid ✓
            </button>
          </div>
        )}

        {/* Quick Setup Guide when Not Registered Yet */}
        {!prefs.meRegistered && (
          <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/35 space-y-2 text-sky-100">
            <div className="font-bold flex items-center gap-1.5 text-sky-300">
              <Info className="w-4 h-4 shrink-0" />
              Haven&apos;t set up a Maine Sales Tax account yet? Here&apos;s how:
            </div>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-zinc-200 leading-relaxed">
              <li>
                Go to <strong>revenue.maine.gov</strong> (Maine Tax Portal) → choose <strong>Register a Business / Sales &amp; Use Tax</strong> (free, takes ~10 minutes as a Sole Proprietor with your SSN or EIN).
              </li>
              <li>
                Already sold taxable items in Maine before registering? You can enter your business start date during registration or call <strong>Maine Revenue Services (207-624-9693)</strong> — small craft shops catching up early on voluntary disclosure are usually straightforward to get square.
              </li>
              <li>
                When filing, enter <strong>Gross Sales</strong>, subtract your <strong>Exempt / Out-of-State Sales</strong> (NH craft fairs + shipped orders like Colorado), and pay 5.5% on the Maine Taxable amount above via free bank ACH.
              </li>
            </ol>
          </div>
        )}

        {/* Period Breakdown Table */}
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                <th className="p-2.5">Period</th>
                <th className="p-2.5">Due Date</th>
                <th className="p-2.5 text-right">Gross Sales</th>
                <th className="p-2.5 text-right">Exempt (NH/Ship)</th>
                <th className="p-2.5 text-right">ME Net Taxable</th>
                <th className="p-2.5 text-right">ME Tax to Pay</th>
                <th className="p-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {periods.map((p) => (
                <tr key={p.id} className="hover:bg-zinc-950/60">
                  <td className="p-2.5 font-semibold text-white">{p.label}</td>
                  <td className="p-2.5 font-mono text-zinc-400">{p.dueDate}</td>
                  <td className="p-2.5 text-right font-mono text-zinc-300">{fmt(p.grossSales)}</td>
                  <td className="p-2.5 text-right font-mono text-zinc-400">{fmt(p.exemptSales)}</td>
                  <td className="p-2.5 text-right font-mono text-zinc-200">{fmt(p.meTaxableSales)}</td>
                  <td className="p-2.5 text-right font-mono font-bold text-amber-300">{fmt(p.meTaxDue)}</td>
                  <td className="p-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => togglePeriodFiled(p.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        p.filed
                          ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                          : prefs.meRegistered && p.status === 'overdue'
                          ? 'bg-red-500/20 border border-red-500/40 text-red-300 hover:bg-red-500/30'
                          : prefs.meRegistered && p.status === 'due-soon'
                          ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30'
                          : 'bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700'
                      }`}
                    >
                      {p.filed && <Check className="w-3 h-3" />}
                      {p.filed
                        ? 'Paid'
                        : prefs.meRegistered && p.status === 'overdue'
                        ? 'Overdue • Mark Paid'
                        : 'Mark Paid'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-zinc-950 border-t border-zinc-800 font-bold">
                <td colSpan={5} className="p-2.5 text-zinc-300">
                  Unpaid Estimated ME Sales Tax ({periodYear})
                </td>
                <td className="p-2.5 text-right font-mono text-amber-300">{fmt(unfiledTaxTotal)}</td>
                <td className="p-2.5" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ==================== 2. SCHEDULE C ESTIMATED INCOME TAX ==================== */}
      <div className="p-5 rounded-2xl bg-zinc-900/80 border border-sky-500/35 space-y-4 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-sky-300 flex items-center gap-1.5">
              <Calculator className="w-4 h-4" />
              Estimated Schedule C &amp; Income Tax Set-Aside ({taxYear})
            </h3>
            <p className="text-zinc-400 mt-0.5">
              Automatically subtracts your business expenses, IRS mileage deduction, and optional tool purchases before estimating taxes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5">
              <span className="text-zinc-400">Fed Bracket:</span>
              <select
                value={prefs.fedBracketPct}
                onChange={(e) => updatePrefs({ fedBracketPct: Number(e.target.value) })}
                className="bg-transparent font-bold text-sky-300 focus:outline-none"
              >
                {[10, 12, 22, 24, 32].map((b) => (
                  <option key={b} value={b} className="bg-zinc-900">
                    {b}%
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5">
              <span className="text-zinc-400">ME Rate:</span>
              <select
                value={prefs.meIncomeTaxPct}
                onChange={(e) => updatePrefs({ meIncomeTaxPct: Number(e.target.value) })}
                className="bg-transparent font-bold text-sky-300 focus:outline-none"
              >
                {[5.8, 6.75, 7.15].map((r) => (
                  <option key={r} value={r} className="bg-zinc-900">
                    {r}%
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.includeAssets179}
                onChange={(e) => updatePrefs({ includeAssets179: e.target.checked })}
                className="accent-sky-400"
              />
              <span className="text-zinc-300">Deduct Tools/Assets ({fmt(summary.totalAssets)})</span>
            </label>
          </div>
        </div>

        {/* How Schedule C Net Profit Works */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 p-3.5 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-2">
            <div className="font-bold text-zinc-200">How Your Taxable Profit Is Calculated (Schedule C)</div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-zinc-300">
                <span>Gross Sales ({summary.sales.length} sales)</span>
                <span className="font-mono">{fmt(summary.grossSales)}</span>
              </div>
              {summary.incomeEstimate.salesTaxRemitted > 0 && (
                <div className="flex justify-between text-zinc-400">
                  <span>− Maine Sales Tax Remitted (not your income)</span>
                  <span className="font-mono text-red-300">−{fmt(summary.incomeEstimate.salesTaxRemitted)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-400">
                <span>− Business Expenses ({summary.expenses.length} items)</span>
                <span className="font-mono text-red-300">−{fmt(summary.totalExpenses)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>
                  − IRS Mileage ({summary.totalMiles.toFixed(1)} mi × ${summary.irsRate.toFixed(2)}/mi)
                </span>
                <span className="font-mono text-emerald-300">−{fmt(summary.mileageDeduction)}</span>
              </div>
              {summary.incomeEstimate.assetDeduction > 0 && (
                <div className="flex justify-between text-zinc-400">
                  <span>− Shop Equipment / Assets (Section 179 est.)</span>
                  <span className="font-mono text-emerald-300">−{fmt(summary.incomeEstimate.assetDeduction)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-zinc-800 font-bold text-sm">
                <span className="text-white">= Estimated Schedule C Net Profit</span>
                <span
                  className={`font-mono ${
                    summary.incomeEstimate.scheduleCNetProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {summary.incomeEstimate.scheduleCNetProfit < 0 ? '−' : ''}
                  {fmt(Math.abs(summary.incomeEstimate.scheduleCNetProfit))}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 p-3.5 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-2">
            <div className="font-bold text-zinc-200">Estimated Income &amp; Self-Employment Tax</div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-zinc-400">
                <span>Self-Employment Tax (15.3% on 92.35% if profit ≥ $400)</span>
                <span className="font-mono text-zinc-200">{fmt(summary.incomeEstimate.seTax)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>
                  Est. Federal Tax ({prefs.fedBracketPct}% after ½ SE + 20% QBI deduction)
                </span>
                <span className="font-mono text-zinc-200">{fmt(summary.incomeEstimate.fedTax)}</span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Est. Maine Income Tax ({prefs.meIncomeTaxPct}%)</span>
                <span className="font-mono text-zinc-200">{fmt(summary.incomeEstimate.meIncomeTax)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-zinc-800 font-bold text-sm">
                <span className="text-sky-300">Suggested Total Tax Set-Aside</span>
                <span className="font-mono text-sky-300">{fmt(summary.incomeEstimate.totalEstimatedTax)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-zinc-400">
                <span>Rough Quarterly Set-Aside (÷ 4)</span>
                <span className="font-mono text-zinc-200">{fmt(summary.incomeEstimate.quarterlyEstimate)} / qtr</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2 text-[11px] text-zinc-400 bg-zinc-950/70 border border-zinc-800 rounded-xl p-2.5">
          <ShieldAlert className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
          <span>
            <strong>Budgeting estimate only:</strong> Assumes you take the IRS standard mileage deduction (instead of actual gas/repairs) and reflects marginal rates on top of any day-job / W-2 income. Confirm exact quarterly estimated payments &amp; Section 179 tool write-offs with your CPA or tax software.
          </span>
        </div>
      </div>
    </div>
  );
}
