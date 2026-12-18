import { useState, useEffect, useRef } from 'react';
import NumericInput from '../components/NumericInput';
import {
  ClipboardList,
  Plus,
  Trash2,
  Download,
  Upload,
  Palette,
  DollarSign,
  Calendar,
  Search,
  Calculator,
  Printer,
  Copy,
  Sparkles,
  X,
  MessageSquare,
  Check,
} from 'lucide-react';
import {
  ORDER_CATEGORIES,
  ORDER_STATUSES,
  RECIPES_STORAGE_KEY,
  type FinishRecipe,
  type OrderCategory,
  type OrderStatus,
  type ShopOrder,
} from '../types/shop';
import type { CustomizerSpec, QuoteRequest } from '../types/business';

const DEFAULT_RECIPES: FinishRecipe[] = [
  {
    id: 'r1',
    name: 'Classic Warm Farmhouse',
    wood: 'White Oak / Pine',
    steps: 'Sand to 180 grit → Pre-stain conditioner → Early American stain → 3 coats General Finishes Arm-R-Seal Satin',
  },
  {
    id: 'r2',
    name: 'Natural Walnut Oil-Pop',
    wood: 'Black Walnut',
    steps: 'Sand to 220 grit → Rubio Monocoat Pure 2C (or 3 coats Danish Oil + wipe-on poly)',
  },
  {
    id: 'r3',
    name: 'Exterior Carved Sign',
    wood: 'Cedar / Pine',
    steps: 'Black acrylic paint in routed letters → Sand surface clean → 3 coats Spar Urethane Satin (UV protection)',
  },
];

const STATUS_COLORS: Record<OrderStatus, string> = {
  Inquiry: 'bg-zinc-800 text-zinc-300 border-zinc-700',
  'Deposit Paid': 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  'Milling / Build': 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  Finishing: 'bg-purple-500/15 text-purple-300 border-purple-500/40',
  Ready: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  Completed: 'bg-zinc-900 text-zinc-500 border-zinc-800',
};

interface OrderTrackerProps {
  orders: ShopOrder[];
  setOrders: React.Dispatch<React.SetStateAction<ShopOrder[]>>;
  onEditOrderQuote: (order: ShopOrder) => void;
  onLogOrderAsSale?: (order: ShopOrder, state: 'ME' | 'NH' | 'SHIPPED', paymentMethod: string) => void;
  quoteRequests?: QuoteRequest[];
  onConvertQuoteRequest?: (req: QuoteRequest, openInQuoteCalculator?: boolean) => void;
  onDismissQuoteRequest?: (id: string) => void;
  onOpenInGenerator?: (spec: CustomizerSpec) => void;
}

export default function OrderTracker({
  orders,
  setOrders,
  onEditOrderQuote,
  onLogOrderAsSale,
  quoteRequests = [],
  onConvertQuoteRequest,
  onDismissQuoteRequest,
  onOpenInGenerator,
}: OrderTrackerProps) {
  const [subTab, setSubTab] = useState<'orders' | 'finishes'>('orders');
  const [statusFilter, setStatusFilter] = useState<string>('Active');
  const [search, setSearch] = useState<string>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [orderPayMethods, setOrderPayMethods] = useState<Record<string, string>>({});
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; title: string; subtitle?: string } | null>(null);
  const [copiedReplyId, setCopiedReplyId] = useState<string | null>(null);

  const [recipes, setRecipes] = useState<FinishRecipe[]>(() => {
    try {
      const saved = localStorage.getItem(RECIPES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_RECIPES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(RECIPES_STORAGE_KEY, JSON.stringify(recipes));
    } catch {
      // ignore
    }
  }, [recipes]);

  const backupInputRef = useRef<HTMLInputElement>(null);

  const addNewOrder = () => {
    const id = `ord-${Date.now()}`;
    const newOrder: ShopOrder = {
      id,
      customerName: 'New Customer',
      contact: '',
      title: 'Custom Project',
      category: 'Furniture Build',
      status: 'Inquiry',
      woodMaterial: 'White Oak',
      finishRecipe: '',
      dimensions: '',
      dueDate: '',
      totalPrice: 0,
      depositPaid: 0,
      notes: '',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setOrders((prev) => [newOrder, ...prev]);
    setEditingId(id);
  };

  const updateOrder = (id: string, patch: Partial<ShopOrder>) => {
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  };

  const deleteOrder = (id: string) => {
    setOrders((prev) => prev.filter((o) => o.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const duplicateOrder = (o: ShopOrder) => {
    const copy: ShopOrder = {
      ...o,
      id: `ord-${Date.now()}`,
      customerName: `${o.customerName} (Copy)`,
      status: 'Inquiry',
      depositPaid: 0,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setOrders((prev) => [copy, ...prev]);
    setEditingId(copy.id);
  };

  const handleCopyReply = (o: ShopOrder) => {
    const firstName = (o.customerName || 'there').trim().split(/\s+/)[0];
    const itemDesc = `${o.title}${o.dimensions ? ` (${o.dimensions})` : ''}`;
    const total = o.totalPrice || 0;
    const paid = o.depositPaid || 0;
    const bal = Math.max(0, total - paid);
    const depositSuggested = o.quoteSnapshot?.depositPct
      ? Math.round((total * o.quoteSnapshot.depositPct) / 100)
      : Math.round(total * 0.5);

    let msg = '';
    if (o.status === 'Ready') {
      msg = `Hi ${firstName}! Good news — your ${itemDesc} is finished and ready!${
        bal > 0 ? ` Remaining balance due is $${bal.toLocaleString()}.` : ''
      } Let me know what day/time works best to pick it up in Brownfield (or let's coordinate shipping). Thanks! — Shep's Custom Woodworks`;
    } else if (o.status === 'Completed') {
      msg = `Hi ${firstName}! Thank you again for supporting Shep's Custom Woodworks with your ${itemDesc}. If you get a moment, we'd love a quick review (or even a photo of it in place!) at https://shepscw.web.app/#reviews — thanks so much!`;
    } else {
      const pricePart =
        total > 0
          ? ` Total comes to $${total.toLocaleString()}${
              paid === 0 && depositSuggested > 0
                ? ` ($${depositSuggested.toLocaleString()} deposit to get started)`
                : bal > 0
                ? ` ($${bal.toLocaleString()} balance)`
                : ' (paid in full)'
            }.`
          : '';
      const duePart = o.dueDate ? ` Looking at having it ready by ${o.dueDate}.` : '';
      msg = `Hi ${firstName}! Thanks for reaching out to Shep's Custom Woodworks about your ${itemDesc}.${pricePart}${duePart} Let me know if that sounds good and if you'd like any changes!`;
    }

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(msg).catch(() => {});
    }
    setCopiedReplyId(o.id);
    window.setTimeout(() => {
      setCopiedReplyId((cur) => (cur === o.id ? null : cur));
    }, 2000);
  };

  const handlePrintInvoice = (o: ShopOrder) => {
    const win = window.open('', '_blank', 'width=820,height=960');
    if (!win) return;
    const balance = Math.max(0, (o.totalPrice || 0) - (o.depositPaid || 0));
    const isPaidInFull = balance === 0 && (o.totalPrice || 0) > 0;
    const invNum = `SCW-${o.id.slice(-6).toUpperCase()}`;
    const esc = (s: string) =>
      String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    win.document.write(`<!doctype html>
<html>
<head>
  <title>${isPaidInFull ? 'Receipt' : 'Invoice'} ${invNum} — Shep's Custom Woodworks</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #18181b; margin: 40px; line-height: 1.5; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #18181b; padding-bottom: 16px; margin-bottom: 28px; }
    .brand { display: flex; align-items: center; gap: 16px; }
    .brand img { width: 76px; height: 76px; object-fit: contain; }
    .brand h1 { margin: 0; font-size: 22px; }
    .brand p { margin: 2px 0 0; font-size: 13px; color: #52525b; }
    .meta { text-align: right; font-size: 12px; color: #52525b; }
    .badge { display: inline-block; background: ${isPaidInFull ? '#059669' : '#18181b'}; color: #fff; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; padding: 4px 10px; border-radius: 4px; margin-bottom: 6px; }
    .box { border: 1px solid #d4d4d8; border-radius: 10px; padding: 18px 22px; background: #fafafa; margin-bottom: 22px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; font-size: 13px; }
    .lbl { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #71717a; font-weight: 700; }
    .val { font-size: 14px; font-weight: 600; color: #18181b; margin-top: 2px; }
    .totals { width: 320px; margin-left: auto; border-collapse: collapse; font-size: 14px; margin-top: 10px; }
    .totals td { padding: 8px 6px; border-bottom: 1px solid #e4e4e7; }
    .totals .num { text-align: right; font-family: Consolas, monospace; font-weight: 600; }
    .totals .paid td { color: #059669; }
    .totals .grand td { font-size: 18px; font-weight: 800; border-top: 2px solid #18181b; border-bottom: 2px solid #18181b; padding: 10px 6px; color: ${isPaidInFull ? '#059669' : '#18181b'}; }
    .footer { margin-top: 44px; padding-top: 14px; border-top: 1px solid #e4e4e7; font-size: 12px; color: #52525b; }
    .btn { padding: 8px 16px; background: #18181b; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 12px; }
    @media print { .no-print { display: none; } body { margin: 20px; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <img src="${window.location.origin}/shepscw-logo.png" alt="Shep's Custom Woodworks" />
      <div>
        <h1>Shep's Custom Woodworks</h1>
        <p>Handcrafted Furniture, Signs &amp; Laser Work • Brownfield, Maine</p>
      </div>
    </div>
    <div class="meta">
      <div class="badge">${isPaidInFull ? 'PAID RECEIPT' : 'INVOICE'}</div>
      <div><strong>Invoice #:</strong> ${invNum}</div>
      <div><strong>Date:</strong> ${new Date().toLocaleDateString()}</div>
      <div class="no-print" style="margin-top:8px">
        <button class="btn" onclick="window.print()">Print / Save as PDF</button>
      </div>
    </div>
  </div>

  <div class="box">
    <div class="grid">
      <div><div class="lbl">Bill To</div><div class="val">${esc(o.customerName)}</div>${o.contact ? `<div style="font-size:12px;color:#52525b;">${esc(o.contact)}</div>` : ''}</div>
      <div><div class="lbl">Category</div><div class="val">${esc(o.category)}</div></div>
      <div><div class="lbl">Project / Item</div><div class="val">${esc(o.title)}</div></div>
      <div><div class="lbl">Dimensions</div><div class="val">${esc(o.dimensions || '—')}</div></div>
      <div><div class="lbl">Wood / Material</div><div class="val">${esc(o.woodMaterial || '—')}</div></div>
      <div><div class="lbl">Finish</div><div class="val">${esc(o.finishRecipe || '—')}</div></div>
    </div>
  </div>

  <table class="totals">
    <tr><td>Project Total</td><td class="num">$${(o.totalPrice || 0).toLocaleString()}</td></tr>
    <tr class="paid"><td>Deposit / Payments Received</td><td class="num">-$${(o.depositPaid || 0).toLocaleString()}</td></tr>
    <tr class="grand"><td>${isPaidInFull ? 'Balance Due (PAID)' : 'Balance Due'}</td><td class="num">$${balance.toLocaleString()}</td></tr>
  </table>

  <div class="footer">
    <p><strong>Payment Methods:</strong> Cash, Venmo, or Check payable to Shep's Custom Woodworks.</p>
    <p style="margin-top:10px;">Thank you for your business and for supporting handmade Maine woodworking! — <strong>Shep's Custom Woodworks</strong></p>
  </div>
</body>
</html>`);
    win.document.close();
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify({ orders, recipes }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shepscw-orders-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (Array.isArray(parsed.orders)) setOrders(parsed.orders);
        if (Array.isArray(parsed.recipes)) setRecipes(parsed.recipes);
      } catch {
        // ignore invalid json
      }
    };
    reader.readAsText(file);
  };

  const activeOrders = orders.filter((o) => o.status !== 'Completed');
  const totalPipeline = activeOrders.reduce((s, o) => s + (o.totalPrice || 0), 0);
  const totalDeposits = activeOrders.reduce((s, o) => s + (o.depositPaid || 0), 0);
  const totalBalance = Math.max(0, totalPipeline - totalDeposits);

  const filteredOrders = orders.filter((o) => {
    if (statusFilter === 'Active' && o.status === 'Completed') return false;
    if (statusFilter !== 'Active' && statusFilter !== 'All' && o.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        o.customerName.toLowerCase().includes(q) ||
        o.title.toLowerCase().includes(q) ||
        o.woodMaterial.toLowerCase().includes(q) ||
        o.notes.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="flex-1 bg-zinc-950 text-zinc-100 p-4 md:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-amber-400" />
              Shop Order Tracker &amp; Finish Recipes
            </h2>
            <p className="text-xs text-zinc-400">
              Track custom furniture builds, carved signs, laser orders, deposits, and wood finish recipes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-lg bg-zinc-900 border border-zinc-800 text-xs">
              <button
                type="button"
                onClick={() => setSubTab('orders')}
                className={`px-3 py-1 rounded-md font-medium ${subTab === 'orders' ? 'bg-zinc-800 text-amber-400 shadow' : 'text-zinc-400 hover:text-white'
                  }`}
              >
                Orders ({activeOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('finishes')}
                className={`px-3 py-1 rounded-md font-medium flex items-center gap-1 ${subTab === 'finishes' ? 'bg-zinc-800 text-amber-400 shadow' : 'text-zinc-400 hover:text-white'
                  }`}
              >
                <Palette className="w-3.5 h-3.5" />
                Finish Recipes ({recipes.length})
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportBackup}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-1"
              title="Export Orders & Recipes Backup JSON"
            >
              <Download className="w-3.5 h-3.5" /> Backup
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-1"
              title="Restore Backup JSON"
            >
              <Upload className="w-3.5 h-3.5" /> Restore
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportBackup(f);
                e.target.value = '';
              }}
            />

            {subTab === 'orders' && (
              <button
                type="button"
                onClick={addNewOrder}
                className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center gap-1 shadow-md shadow-amber-500/20"
              >
                <Plus className="w-4 h-4" /> New Order
              </button>
            )}
          </div>
        </div>

        {subTab === 'orders' ? (
          <>
            {/* Incoming Public Storefront Quote Requests */}
            {quoteRequests.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Incoming Quote Requests from Public Site ({quoteRequests.length})
                  </div>
                </div>
                <div className="space-y-2.5">
                  {quoteRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-3.5 rounded-xl bg-zinc-950/90 border border-zinc-800 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                    >
                      <div className="flex gap-3 min-w-0">
                        {req.photoDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxPhoto({
                                url: req.photoDataUrl!,
                                title: `${req.customerName} — ${req.projectType}`,
                                subtitle: req.dimensions || undefined,
                              })
                            }
                            className="w-24 h-20 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-amber-400 p-1 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                            title="Click to view full uncropped design image"
                          >
                            <img
                              src={req.photoDataUrl}
                              alt="Customer reference"
                              className="max-w-full max-h-full object-contain"
                            />
                          </button>
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-white text-sm">{req.customerName}</span>
                            <span className="text-amber-300 font-medium">{req.contact}</span>
                            <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 text-[10px]">
                              {req.projectType}
                            </span>
                            {req.dimensions && (
                              <span className="text-zinc-400 text-[11px]">{req.dimensions}</span>
                            )}
                            {req.neededBy && (
                              <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px]">
                                Needed by {req.neededBy}
                              </span>
                            )}
                            {req.customizerSpec && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-semibold">
                                Customizer Design
                              </span>
                            )}
                          </div>
                          {req.referenceItem && (
                            <div className="text-[11px] text-amber-200/80">
                              Inspired by portfolio item: <strong>{req.referenceItem}</strong>
                            </div>
                          )}
                          <p className="text-zinc-300 whitespace-pre-wrap leading-relaxed">{req.details}</p>
                          <div className="text-[10px] text-zinc-500">
                            {req.deliveryPreference} &bull; Received {req.createdAt.slice(0, 10)}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {req.customizerSpec && req.customizerSpec.generator !== 'custom-sign' && onOpenInGenerator && (
                          <button
                            type="button"
                            onClick={() => onOpenInGenerator(req.customizerSpec!)}
                            className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-bold flex items-center gap-1 cursor-pointer"
                            title="Open this customer's exact customizer design inside the Laser Generator"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Open in Laser Generator
                          </button>
                        )}
                        {onConvertQuoteRequest && (
                          <>
                            <button
                              type="button"
                              onClick={() => onConvertQuoteRequest(req, true)}
                              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold flex items-center gap-1 cursor-pointer"
                              title="Create an Inquiry order and open it directly in the Quote Calculator"
                            >
                              <Calculator className="w-3.5 h-3.5" />
                              Create Quote
                            </button>
                            <button
                              type="button"
                              onClick={() => onConvertQuoteRequest(req, false)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold cursor-pointer"
                            >
                              + Order Only
                            </button>
                          </>
                        )}
                        {onDismissQuoteRequest && (
                          <button
                            type="button"
                            onClick={() => onDismissQuoteRequest(req.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-red-300 cursor-pointer"
                          >
                            Dismiss
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
                <div className="text-[11px] text-zinc-400">Active Orders</div>
                <div className="text-xl font-extrabold text-white mt-0.5">{activeOrders.length}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
                <div className="text-[11px] text-zinc-400">Active Pipeline</div>
                <div className="text-xl font-extrabold font-mono text-amber-400 mt-0.5">
                  ${totalPipeline.toLocaleString()}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
                <div className="text-[11px] text-zinc-400">Deposits Collected</div>
                <div className="text-xl font-extrabold font-mono text-emerald-400 mt-0.5">
                  ${totalDeposits.toLocaleString()}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
                <div className="text-[11px] text-zinc-400">Balance Due</div>
                <div className="text-xl font-extrabold font-mono text-sky-400 mt-0.5">
                  ${totalBalance.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(['Active', 'All', ...ORDER_STATUSES] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${statusFilter === st
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search orders..."
                  className="pl-8 pr-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Orders List */}
            {filteredOrders.length === 0 ? (
              <div className="p-10 rounded-2xl bg-zinc-900/40 border border-zinc-800 text-center space-y-2">
                <ClipboardList className="w-8 h-8 text-zinc-600 mx-auto" />
                <p className="text-sm font-medium text-zinc-300">No orders in this view yet</p>
                <p className="text-xs text-zinc-500">
                  Click <strong>+ New Order</strong> above or send an estimate directly from the{' '}
                  <strong>Quote Calculator</strong>!
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredOrders.map((o) => {
                  const isEditing = editingId === o.id;
                  const balance = Math.max(0, (o.totalPrice || 0) - (o.depositPaid || 0));
                  return (
                    <div
                      key={o.id}
                      className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 transition-colors space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          {o.photoDataUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxPhoto({
                                  url: o.photoDataUrl!,
                                  title: `${o.customerName} — ${o.title}`,
                                  subtitle: o.dimensions || undefined,
                                })
                              }
                              className="w-20 h-16 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-amber-400 p-1 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                              title="Click to view full uncropped design image"
                            >
                              <img
                                src={o.photoDataUrl}
                                alt={`${o.title} reference`}
                                className="max-w-full max-h-full object-contain"
                              />
                            </button>
                          )}
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-white">{o.title}</span>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
                                {o.category}
                              </span>
                              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${STATUS_COLORS[o.status]}`}>
                                {o.status}
                              </span>
                            </div>
                            <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-3">
                              <span>
                                Customer: <strong className="text-zinc-200">{o.customerName}</strong>
                                {o.contact ? ` (${o.contact})` : ''}
                              </span>
                              {o.woodMaterial && <span>• {o.woodMaterial}</span>}
                              {o.dimensions && <span>• {o.dimensions}</span>}
                              {o.dueDate && (
                                <span className="inline-flex items-center gap-1 text-amber-300">
                                  <Calendar className="w-3 h-3" /> Due {o.dueDate}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-right mr-2">
                            <div className="text-sm font-bold font-mono text-white flex items-center justify-end">
                              <DollarSign className="w-3.5 h-3.5 text-amber-400" />
                              {(o.totalPrice || 0).toLocaleString()}
                            </div>
                            <div className="text-[10px] text-zinc-400 font-mono">
                              Dep: ${(o.depositPaid || 0).toLocaleString()} • Bal: ${balance.toLocaleString()}
                            </div>
                          </div>

                          <select
                            value={o.status}
                            onChange={(e) => updateOrder(o.id, { status: e.target.value as OrderStatus })}
                            className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-zinc-200"
                          >
                            {ORDER_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>

                          {balance > 0 && (o.totalPrice || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => updateOrder(o.id, { depositPaid: o.totalPrice })}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs text-emerald-300 font-semibold"
                              title="Mark this order Paid in Full ($0 balance due)"
                            >
                              Mark Paid
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handlePrintInvoice(o)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs text-zinc-100 font-medium flex items-center gap-1"
                            title="Print or Save PDF Invoice / Paid Receipt with logo"
                          >
                            <Printer className="w-3.5 h-3.5 text-sky-400" />
                            {balance === 0 && (o.totalPrice || 0) > 0 ? 'Paid Receipt' : 'Invoice'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyReply(o)}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                              copiedReplyId === o.id
                                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-100'
                            }`}
                            title="Copy a ready-to-paste Messenger / text reply for this customer"
                          >
                            {copiedReplyId === o.id ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                Copied!
                              </>
                            ) : (
                              <>
                                <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                                Copy Reply
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onEditOrderQuote(o)}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs text-amber-300 font-medium flex items-center gap-1"
                            title="Reopen and edit this order's lumber & quote breakdown"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                            Edit Quote
                          </button>

                          {o.customizerSpec && o.customizerSpec.generator !== 'custom-sign' && onOpenInGenerator && (
                            <button
                              type="button"
                              onClick={() => onOpenInGenerator(o.customizerSpec!)}
                              className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-xs text-sky-200 font-semibold flex items-center gap-1 cursor-pointer"
                              title="Open this order's exact customizer design inside the Laser Generator"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              Open in Generator
                            </button>
                          )}

                          {onLogOrderAsSale && o.totalPrice > 0 && (
                            <div className="inline-flex items-center rounded-lg border border-emerald-500/40 overflow-hidden bg-emerald-500/15">
                              <select
                                value={orderPayMethods[o.id] || 'Cash'}
                                onChange={(e) =>
                                  setOrderPayMethods((prev) => ({ ...prev, [o.id]: e.target.value }))
                                }
                                className="bg-zinc-950/90 text-xs text-zinc-200 px-1.5 py-1 border-r border-emerald-500/40 focus:outline-none cursor-pointer"
                                title="Payment method when logging this order as a sale"
                              >
                                <option value="Cash">Cash</option>
                                <option value="Venmo">Venmo</option>
                                <option value="Card">Card</option>
                                <option value="Check">Check</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => onLogOrderAsSale(o, 'ME', orderPayMethods[o.id] || 'Cash')}
                                className="px-2 py-1 hover:bg-emerald-500/25 text-xs text-emerald-300 font-medium cursor-pointer"
                                title="Log this order into Sales as Maine taxable (Custom Orders - ME, 5.5% tax)"
                              >
                                + Sale (ME)
                              </button>
                              <button
                                type="button"
                                onClick={() => onLogOrderAsSale(o, 'NH', orderPayMethods[o.id] || 'Cash')}
                                className="px-2 py-1 hover:bg-emerald-500/25 border-l border-emerald-500/40 text-xs text-sky-300 font-medium cursor-pointer"
                                title="Log this order into Sales as New Hampshire non-taxable (Custom Orders - NH, $0 tax)"
                              >
                                + Sale (NH)
                              </button>
                              <button
                                type="button"
                                onClick={() => onLogOrderAsSale(o, 'SHIPPED', orderPayMethods[o.id] || 'Cash')}
                                className="px-2 py-1 hover:bg-emerald-500/25 border-l border-emerald-500/40 text-xs text-amber-300 font-medium cursor-pointer"
                                title="Log this order into Sales as Out-of-State Shipped ($0 ME tax)"
                              >
                                + Shipped
                              </button>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => setEditingId(isEditing ? null : o.id)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 font-medium"
                          >
                            {isEditing ? 'Done' : 'Edit'}
                          </button>

                          <button
                            type="button"
                            onClick={() => duplicateOrder(o)}
                            className="p-1.5 text-zinc-400 hover:text-amber-300"
                            title="Duplicate this order (for a repeat customer or similar build)"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteOrder(o.id)}
                            className="p-1.5 text-zinc-500 hover:text-red-400"
                            title="Delete order"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {!isEditing && (o.finishRecipe || o.notes || o.quoteSnapshot) && (
                        <div className="text-xs text-zinc-400 bg-zinc-950/70 rounded-lg px-3 py-2 border border-zinc-800/80 space-y-1.5">
                          {o.quoteSnapshot && o.quoteSnapshot.lumberLines.length > 0 && (
                            <div className="space-y-0.5">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400/90">
                                Lumber &amp; Parts Breakdown
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {o.quoteSnapshot.lumberLines.map((l) => (
                                  <span
                                    key={l.id}
                                    className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-200"
                                  >
                                    {l.qty}× {l.label} ({l.widthStr}&quot;×{l.lengthStr}&quot;×{l.thicknessOption}&quot;)
                                  </span>
                                ))}
                                {o.quoteSnapshot.extraLines.map((e) => (
                                  <span
                                    key={e.id}
                                    className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300"
                                  >
                                    {e.qty}× {e.label}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {o.finishRecipe && (
                            <div>
                              <strong className="text-zinc-300">Finish:</strong> {o.finishRecipe}
                            </div>
                          )}
                          {o.notes && (
                            <div>
                              <strong className="text-zinc-300">Notes:</strong> {o.notes}
                            </div>
                          )}
                        </div>
                      )}

                      {isEditing && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-zinc-800 text-xs">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Project Title</label>
                            <input
                              type="text"
                              value={o.title}
                              onChange={(e) => updateOrder(o.id, { title: e.target.value })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Customer Name</label>
                            <input
                              type="text"
                              value={o.customerName}
                              onChange={(e) => updateOrder(o.id, { customerName: e.target.value })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Phone / Email</label>
                            <input
                              type="text"
                              value={o.contact}
                              onChange={(e) => updateOrder(o.id, { contact: e.target.value })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Category</label>
                            <select
                              value={o.category}
                              onChange={(e) => updateOrder(o.id, { category: e.target.value as OrderCategory })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            >
                              {ORDER_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Wood / Material</label>
                            <input
                              type="text"
                              value={o.woodMaterial}
                              onChange={(e) => updateOrder(o.id, { woodMaterial: e.target.value })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Dimensions</label>
                            <input
                              type="text"
                              value={o.dimensions}
                              onChange={(e) => updateOrder(o.id, { dimensions: e.target.value })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Due Date</label>
                            <input
                              type="date"
                              value={o.dueDate}
                              onChange={(e) => updateOrder(o.id, { dueDate: e.target.value })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Total Price ($)</label>
                            <NumericInput
                              min={0}
                              decimals={2}
                              value={o.totalPrice}
                              onChange={(val) => updateOrder(o.id, { totalPrice: val })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1 font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Deposit Paid ($)</label>
                            <NumericInput
                              min={0}
                              decimals={2}
                              value={o.depositPaid}
                              onChange={(val) => updateOrder(o.id, { depositPaid: val })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1 font-mono"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Finish / Stain Recipe</label>
                            <input
                              type="text"
                              value={o.finishRecipe}
                              onChange={(e) => updateOrder(o.id, { finishRecipe: e.target.value })}
                              placeholder="e.g. Early American + 3 coats Arm-R-Seal Satin"
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Personalization &amp; Shop Notes</label>
                            <textarea
                              rows={2}
                              value={o.notes}
                              onChange={(e) => updateOrder(o.id, { notes: e.target.value })}
                              className="w-full rounded bg-zinc-950 border border-zinc-800 px-2 py-1"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          /* Finish & Stain Recipe Log */
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-zinc-400">
                Save your go-to wood stain &amp; topcoat formulas so you can match a customer&apos;s piece a year later.
              </p>
              <button
                type="button"
                onClick={() =>
                  setRecipes((prev) => [
                    ...prev,
                    { id: `r-${Date.now()}`, name: 'New Finish Recipe', wood: '', steps: '' },
                  ])
                }
                className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Recipe
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {recipes.map((r) => (
                <div key={r.id} className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={r.name}
                      onChange={(e) =>
                        setRecipes((prev) => prev.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)))
                      }
                      className="font-bold text-sm text-amber-300 bg-transparent border-b border-transparent focus:border-amber-500 focus:outline-none flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => setRecipes((prev) => prev.filter((x) => x.id !== r.id))}
                      className="text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={r.wood}
                    onChange={(e) =>
                      setRecipes((prev) => prev.map((x) => (x.id === r.id ? { ...x, wood: e.target.value } : x)))
                    }
                    placeholder="Wood species (e.g. Black Walnut)"
                    className="w-full rounded bg-zinc-950 border border-zinc-800 px-2.5 py-1 text-zinc-200"
                  />
                  <textarea
                    rows={3}
                    value={r.steps}
                    onChange={(e) =>
                      setRecipes((prev) => prev.map((x) => (x.id === r.id ? { ...x, steps: e.target.value } : x)))
                    }
                    placeholder="Sanding grit, stain, topcoat steps..."
                    className="w-full rounded bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-zinc-300"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-4xl w-full rounded-2xl bg-zinc-900 border border-zinc-700 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-zinc-950 max-h-[78vh] p-4 flex items-center justify-center overflow-hidden">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.title}
                className="max-h-[74vh] w-auto max-w-full object-contain"
              />
            </div>
            <div className="px-5 py-3.5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-white">{lightboxPhoto.title}</div>
                {lightboxPhoto.subtitle && (
                  <div className="text-xs text-zinc-400">{lightboxPhoto.subtitle}</div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightboxPhoto.url}
                  download="quote-design.png"
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxPhoto(null)}
                  className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                  title="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
