import { useState, useMemo, useEffect } from 'react';
import {
  LayoutDashboard,
  DollarSign,
  TrendingUp,
  Receipt,
  Car,
  ClipboardList,
  Calendar,
  Scissors,
  Image as ImageIcon,
  Calculator,
  Upload,
  Plus,
  Store,
  Eye,
  QrCode,
  Bell,
} from 'lucide-react';
import BoothQrModal from '../components/BoothQrModal';
import { computeMaineSalesTax, getNextDueMaineReminder, loadTaxPrefs, type TaxPrefs } from '../lib/taxReports';
import type { BusinessData, ShopEvent } from '../types/business';
import type { ShopOrder } from '../types/shop';
import type { DailySiteAnalytics } from '../lib/firebaseSync';

interface BusinessDashboardProps {
  data: BusinessData;
  orders: ShopOrder[];
  siteAnalytics?: DailySiteAnalytics[];
  onNavigate: (tool: 'dashboard' | 'business' | 'orders' | 'quote' | 'laser' | 'stager', subTab?: string) => void;
}

export default function BusinessDashboard({
  data,
  orders,
  siteAnalytics = [],
  onNavigate,
}: BusinessDashboardProps) {
  // Available years from Sales / Expenses / Events
  const years = useMemo(() => {
    const set = new Set<string>();
    const currYear = String(new Date().getFullYear());
    set.add(currYear);
    data.sales.forEach((s) => s.date && set.add(s.date.slice(0, 4)));
    data.expenses.forEach((e) => e.date && set.add(e.date.slice(0, 4)));
    data.events.forEach((ev) => ev.startDate && set.add(ev.startDate.slice(0, 4)));
    return ['All', ...Array.from(set).sort((a, b) => b.localeCompare(a))];
  }, [data]);

  const [selectedYear, setSelectedYear] = useState<string>('All');
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [taxPrefs, setTaxPrefs] = useState<TaxPrefs>(() => loadTaxPrefs());

  useEffect(() => {
    const syncPrefs = () => setTaxPrefs(loadTaxPrefs());
    window.addEventListener('shepscw-tax-prefs-changed', syncPrefs);
    return () => window.removeEventListener('shepscw-tax-prefs-changed', syncPrefs);
  }, []);

  const maineReminder = useMemo(() => getNextDueMaineReminder(data, taxPrefs), [data, taxPrefs]);

  const eventMap = useMemo(() => {
    const m = new Map<string, ShopEvent>();
    for (const ev of data.events) m.set(ev.id, ev);
    return m;
  }, [data.events]);

  const matchesYear = (dateStr: string) => selectedYear === 'All' || (dateStr || '').startsWith(selectedYear);

  const filteredSales = useMemo(() => data.sales.filter((s) => matchesYear(s.date)), [data.sales, selectedYear]);
  const filteredExpenses = useMemo(() => data.expenses.filter((e) => matchesYear(e.date)), [data.expenses, selectedYear]);
  const filteredMileage = useMemo(() => data.mileage.filter((m) => matchesYear(m.date)), [data.mileage, selectedYear]);

  // Financial Totals + ME vs NH Sales Tax Split + Cash vs Venmo Split
  const totalSales = filteredSales.reduce((s, r) => s + r.price, 0);
  const totalExpenses = filteredExpenses.reduce((s, r) => s + r.amount, 0);
  const netProfit = totalSales - totalExpenses;
  const totalMiles = filteredMileage.reduce((s, m) => s + (m.inProgress ? 0 : m.miles), 0);
  const mileageDeduction = totalMiles * (data.irsMileageRate || 0.7);
  const totalAssetsValue = data.assets.filter((a) => a.status !== 'Sold').reduce((s, a) => s + a.purchasePrice, 0);

  // Public Storefront Visitor Stats (excludes owner devices)
  const visitorStats = useMemo(() => {
    const now = new Date();
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayId = fmt(now);
    const d7 = new Date(now.getTime() - 6 * 86400000);
    const d30 = new Date(now.getTime() - 29 * 86400000);
    const cut7 = fmt(d7);
    const cut30 = fmt(d30);

    let today = 0;
    let last7 = 0;
    let last30 = 0;
    let allTime = 0;
    let fromFacebook = 0;

    for (const row of siteAnalytics) {
      allTime += row.visits;
      fromFacebook += row.fromFacebook;
      if (row.date === todayId) today += row.visits;
      if (row.date >= cut7) last7 += row.visits;
      if (row.date >= cut30) last30 += row.visits;
    }
    return { today, last7, last30, allTime, fromFacebook };
  }, [siteAnalytics]);

  let meSales = 0;
  let nhSales = 0;
  let shippedSales = 0;
  let cashSales = 0;
  let venmoSales = 0;
  for (const s of filteredSales) {
    const ev = eventMap.get(s.eventId);
    const label = `${s.marketLocation} ${s.eventId}`;
    const isShipped = !ev?.state && /out-of-state|shipped/i.test(label);
    const state =
      ev?.state ||
      (isShipped
        ? 'SHIPPED'
        : /\bNH\b|North Conway/i.test(label)
        ? 'NH'
        : /\bME\b|Fryeburg|Brownfield|Lovell|Sacopee|Sacoppee/i.test(label)
        ? 'ME'
        : '');
    if (state === 'ME') meSales += s.price;
    else if (state === 'NH') nhSales += s.price;
    else if (state === 'SHIPPED') shippedSales += s.price;

    if (/venmo/i.test(s.paymentMethod)) venmoSales += s.price;
    else if (/cash/i.test(s.paymentMethod)) cashSales += s.price;
  }

  // Expense breakdown by Expense Type (matching user's AppSheet summary!)
  const expenseByType = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of filteredExpenses) {
      const k = e.expenseType || 'Other';
      map.set(k, (map.get(k) || 0) + e.amount);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredExpenses]);

  // Venue Performance Roll-Up (groups recurring events like Fryeburg Farmers Market across all dates!)
  const venueLeaderboard = useMemo(() => {
    const map = new Map<string, { name: string; state: string; days: Set<string>; sales: number; fees: number }>();
    for (const s of filteredSales) {
      const ev = eventMap.get(s.eventId);
      const name = ev?.name || s.marketLocation || 'Other / Direct';
      const entry = map.get(name) || {
        name,
        state: ev?.state || '',
        days: new Set<string>(),
        sales: 0,
        fees: 0,
      };
      entry.sales += s.price;
      entry.days.add(ev?.startDate || s.date);
      map.set(name, entry);
    }
    for (const e of filteredExpenses) {
      if (e.expenseType === 'Booth Fee' && e.eventId) {
        const ev = eventMap.get(e.eventId);
        if (ev) {
          const entry = map.get(ev.name);
          if (entry) entry.fees += e.amount;
        }
      }
    }
    return Array.from(map.values())
      .map((v) => ({
        ...v,
        dayCount: Math.max(1, v.days.size),
        avgPerDay: v.sales / Math.max(1, v.days.size),
        net: v.sales - v.fees,
      }))
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 6);
  }, [filteredSales, filteredExpenses, eventMap]);

  const activeOrders = orders.filter((o) => o.status !== 'Completed');
  const inProgressTrips = data.mileage.filter((m) => m.inProgress);

  return (
    <div className="flex-1 bg-zinc-950 text-zinc-100 p-4 md:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Welcome & Year Filter Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-white flex items-center gap-2">
              <LayoutDashboard className="w-5 h-5 text-amber-400" />
              Shep&apos;s Custom Woodworks — Shop Dashboard
            </h1>
            <p className="text-xs text-zinc-400">
              Brownfield, Maine • Sales, Expenses, Mileage, Events, Orders &amp; Shop Tools
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-lg bg-zinc-900 border border-zinc-800 text-xs">
              {years.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYear(yr)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    selectedYear === yr ? 'bg-zinc-800 text-amber-400 shadow' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-300 flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              Booth QR Signs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('business', 'import')}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Google Sheets CSV
            </button>
          </div>
        </div>

        {/* Public Site Visitor Stats Strip (excludes owner devices) */}
        <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300">
              <Eye className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">Public Site Visitors</div>
              <div className="text-[10px] text-zinc-400">shepscw.web.app &bull; Your own devices excluded</div>
            </div>
          </div>
          <div className="grid grid-cols-5 gap-3 sm:gap-5 text-center">
            <div>
              <div className="text-[10px] text-zinc-400">Today</div>
              <div className="text-sm font-extrabold font-mono text-white">{visitorStats.today}</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-400">7 Days</div>
              <div className="text-sm font-extrabold font-mono text-sky-300">{visitorStats.last7}</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-400">30 Days</div>
              <div className="text-sm font-extrabold font-mono text-amber-300">{visitorStats.last30}</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-400">All-Time</div>
              <div className="text-sm font-extrabold font-mono text-emerald-300">{visitorStats.allTime}</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-400">From FB</div>
              <div className="text-sm font-extrabold font-mono text-indigo-300">{visitorStats.fromFacebook}</div>
            </div>
          </div>
        </div>

        {/* Maine Sales Tax Due / Reminder Strip */}
        {maineReminder && (
          <div
            className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
              maineReminder.status === 'overdue'
                ? 'bg-red-500/10 border-red-500/40 text-red-200'
                : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 shrink-0" />
              <span>
                <strong>
                  {maineReminder.status === 'overdue' ? 'Overdue Maine Sales Tax:' : 'Maine Sales Tax Due Soon:'}{' '}
                  {maineReminder.label}
                </strong>{' '}
                (Due {maineReminder.dueDate}) &bull; Est. due:{' '}
                <strong className="font-mono">${maineReminder.meTaxDue.toFixed(2)}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('business', 'import')}
              className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold cursor-pointer"
            >
              Open Tax Center
            </button>
          </div>
        )}

        {/* 1-Tap Mobile Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('business', 'sales')}
            className="p-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-left transition-colors"
          >
            <Plus className="w-4 h-4 text-amber-400 mb-1" />
            <div className="text-xs font-bold text-amber-200">Quick Sale</div>
            <div className="text-[10px] text-zinc-400">Market / Custom</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('business', 'expenses')}
            className="p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-left transition-colors"
          >
            <Receipt className="w-4 h-4 text-red-400 mb-1" />
            <div className="text-xs font-bold text-zinc-100">Log Expense</div>
            <div className="text-[10px] text-zinc-400">Lumber / Tools</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('business', 'events')}
            className="p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-left transition-colors"
          >
            <Calendar className="w-4 h-4 text-sky-400 mb-1" />
            <div className="text-xs font-bold text-zinc-100">Market Day</div>
            <div className="text-[10px] text-zinc-400">1-Tap Venue Start</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('quote')}
            className="p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-left transition-colors"
          >
            <Calculator className="w-4 h-4 text-emerald-400 mb-1" />
            <div className="text-xs font-bold text-zinc-100">Quote Builder</div>
            <div className="text-[10px] text-zinc-400">Board Feet &amp; Pricing</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('laser')}
            className="p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-left transition-colors"
          >
            <Scissors className="w-4 h-4 text-amber-400 mb-1" />
            <div className="text-xs font-bold text-zinc-100">Design Studio</div>
            <div className="text-[10px] text-zinc-400">Signs, Ornaments &amp; SVG</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('stager')}
            className="p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-left transition-colors"
          >
            <ImageIcon className="w-4 h-4 text-purple-400 mb-1" />
            <div className="text-xs font-bold text-zinc-100">Photo Stager</div>
            <div className="text-[10px] text-zinc-400">AI Cutout + Logo</div>
          </button>
        </div>

        {/* Alert if an Odometer Trip is still In Progress */}
        {inProgressTrips.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
            <span>
              You have <strong>{inProgressTrips.length}</strong> mileage trip(s) waiting for an Ending Odometer reading.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('business', 'mileage')}
              className="px-2.5 py-1 rounded-md bg-amber-500 text-zinc-950 font-bold text-[11px]"
            >
              Finish Trip
            </button>
          </div>
        )}

        {/* Executive KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Total Sales ({filteredSales.length})</span>
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-extrabold font-mono text-emerald-400">
              ${totalSales.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-zinc-400 flex flex-wrap gap-x-3 gap-y-0.5 pt-1 border-t border-zinc-800/80">
              <span>
                ME (5.5%): <strong className="text-zinc-200">${meSales.toFixed(0)}</strong>
              </span>
              <span>
                NH (0%): <strong className="text-zinc-200">${nhSales.toFixed(0)}</strong>
              </span>
              {shippedSales > 0 && (
                <span>
                  Shipped (0%): <strong className="text-zinc-200">${shippedSales.toFixed(0)}</strong>
                </span>
              )}
            </div>
            <div className="text-[10px] text-zinc-500">
              Cash: ${cashSales.toFixed(0)} • Venmo: ${venmoSales.toFixed(0)}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Total Expenses ({filteredExpenses.length})</span>
              <Receipt className="w-4 h-4 text-red-400" />
            </div>
            <div className="text-2xl font-extrabold font-mono text-red-400">
              ${totalExpenses.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-zinc-400 space-y-0.5 pt-1 border-t border-zinc-800/80">
              {expenseByType.slice(0, 3).map(([type, amt]) => (
                <div key={type} className="flex justify-between">
                  <span>{type}</span>
                  <span className="font-mono text-zinc-200">${amt.toFixed(2)}</span>
                </div>
              ))}
              {expenseByType.length === 0 && <span className="text-zinc-500">No expenses logged yet</span>}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Net Profit</span>
              <TrendingUp className="w-4 h-4 text-amber-400" />
            </div>
            <div
              className={`text-2xl font-extrabold font-mono ${
                netProfit >= 0 ? 'text-amber-400' : 'text-red-400'
              }`}
            >
              {netProfit < 0 ? '-' : ''}$
              {Math.abs(netProfit).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/80 space-y-0.5">
              <div className="flex justify-between">
                <span>Est. ME Sales Tax ({taxPrefs.meTaxIncluded ? 'incl.' : '5.5%'})</span>
                <span className="font-mono text-zinc-200">
                  ${computeMaineSalesTax(meSales, taxPrefs.meTaxIncluded).taxDue.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Shop Assets ({data.assets.length})</span>
                <span className="font-mono text-zinc-200">${totalAssetsValue.toLocaleString()}</span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Business Mileage</span>
              <Car className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-2xl font-extrabold font-mono text-sky-400">{totalMiles.toFixed(1)} mi</div>
            <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/80 space-y-0.5">
              <div className="flex justify-between">
                <span>IRS Deduction (${data.irsMileageRate.toFixed(2)}/mi)</span>
                <span className="font-mono text-emerald-400 font-semibold">${mileageDeduction.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Active Custom Orders</span>
                <span className="font-mono text-zinc-200">{activeOrders.length}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 2-Column Insights: Venue Performance + Active Orders */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Venue Performance Roll-Up */}
          <div className="lg:col-span-7 p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Store className="w-4 h-4" />
                Top Markets &amp; Venues (Rolled Up Across Dates)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('business', 'events')}
                className="text-[11px] text-zinc-400 hover:text-amber-300"
              >
                View All Events →
              </button>
            </div>

            {venueLeaderboard.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-xl">
                Import your <strong>Events</strong> and <strong>Sales</strong> CSVs (or log a sale) to see which
                markets and shows earn the most per day!
              </div>
            ) : (
              <div className="space-y-2">
                {venueLeaderboard.map((v) => (
                  <div
                    key={v.name}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-100 truncate flex items-center gap-1.5">
                        {v.name}
                        {v.state && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-300">{v.state}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {v.dayCount} {v.dayCount === 1 ? 'day' : 'days'} • Avg ${v.avgPerDay.toFixed(0)}/day
                        {v.fees > 0 ? ` • Booth fees: $${v.fees.toFixed(0)}` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="font-bold text-emerald-400">${v.sales.toFixed(2)}</div>
                      {v.fees > 0 && <div className="text-[10px] text-zinc-400">Net ${v.net.toFixed(0)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Orders Quick View */}
          <div className="lg:col-span-5 p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <ClipboardList className="w-4 h-4" />
                Active Custom Orders ({activeOrders.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="text-[11px] text-zinc-400 hover:text-amber-300"
              >
                Open Tracker →
              </button>
            </div>

            {activeOrders.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-xl">
                No active custom orders yet. Create a quote in <strong>Quote &amp; BF Calc</strong> or add an order in{' '}
                <strong>Order Tracker</strong>.
              </div>
            ) : (
              <div className="space-y-2">
                {activeOrders.slice(0, 5).map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-100 truncate">{o.title}</div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {o.customerName} • {o.status}
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="font-bold text-amber-300">${(o.totalPrice || 0).toLocaleString()}</div>
                      <div className="text-[10px] text-zinc-500">
                        Bal ${Math.max(0, (o.totalPrice || 0) - (o.depositPaid || 0)).toLocaleString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {qrModalOpen && <BoothQrModal onClose={() => setQrModalOpen(false)} />}
    </div>
  );
}
