import { useState, useEffect } from 'react';
import NumericInput from '../components/NumericInput';
import {
  Calculator,
  Plus,
  Trash2,
  Copy,
  Check,
  Send,
  Settings2,
  RotateCcw,
  Printer,
  Mail,
} from 'lucide-react';
import {
  DEFAULT_MATERIAL_PRICES,
  ORDER_CATEGORIES,
  PRICES_STORAGE_KEY,
  type MaterialPrice,
  type OrderCategory,
  type QuoteExtraLine,
  type QuoteLumberLine,
  type ShopOrder,
} from '../types/shop';

const THICKNESS_OPTIONS: { id: string; label: string; roughIn: number }[] = [
  { id: '1/2', label: '1/2" (4/4)', roughIn: 1.0 },
  { id: '3/4', label: '3/4" (4/4)', roughIn: 1.0 },
  { id: '1', label: '1" (5/4)', roughIn: 1.25 },
  { id: '1-1/4', label: '1-1/4" (6/4)', roughIn: 1.5 },
  { id: '1-1/2', label: '1-1/2" (8/4)', roughIn: 2.0 },
  { id: '2', label: '2" (8/4)', roughIn: 2.0 },
  { id: '3', label: '3" (12/4)', roughIn: 3.0 },
];

/** Parses "14", "14.5", "14 1/2", "14-1/2", or "3/4" into decimal inches */
function parseInchInput(raw: string): number {
  const s = raw.trim();
  if (!s) return 0;
  // Mixed fraction like "14-1/2" or "14 1/2"
  const mixed = s.match(/^(\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const den = Number(mixed[3]);
    return den ? Number(mixed[1]) + Number(mixed[2]) / den : Number(mixed[1]);
  }
  // Simple fraction like "3/4"
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const den = Number(frac[2]);
    return den ? Number(frac[1]) / den : 0;
  }
  const num = parseFloat(s);
  return Number.isNaN(num) ? 0 : Math.max(0, num);
}

interface QuoteCalculatorProps {
  editingOrder: ShopOrder | null;
  onCancelEditing: () => void;
  onSendToOrders: (order: Omit<ShopOrder, 'id' | 'createdAt'>, existingOrderId?: string) => void;
}

export default function QuoteCalculator({
  editingOrder,
  onCancelEditing,
  onSendToOrders,
}: QuoteCalculatorProps) {
  // Editable material price list (auto-saved to localStorage)
  const [prices, setPrices] = useState<MaterialPrice[]>(() => {
    try {
      const saved = localStorage.getItem(PRICES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_MATERIAL_PRICES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(PRICES_STORAGE_KEY, JSON.stringify(prices));
    } catch {
      // ignore
    }
  }, [prices]);

  const [showPriceEditor, setShowPriceEditor] = useState(false);
  const [newMatName, setNewMatName] = useState('');
  const [newMatUnit, setNewMatUnit] = useState<'bf' | 'sheet' | 'each'>('bf');
  const [newMatPrice, setNewMatPrice] = useState('');

  const handleAddCustomMaterial = () => {
    const p = parseFloat(newMatPrice);
    if (!newMatName.trim() || Number.isNaN(p)) return;
    const group =
      newMatUnit === 'bf' ? 'Hardwood' : newMatUnit === 'sheet' ? 'Sheet Goods' : 'Laser / Small';
    setPrices((prev) => [
      ...prev,
      {
        id: `mat-${Date.now()}`,
        name: newMatName.trim(),
        unit: newMatUnit,
        price: Math.max(0, p),
        group,
      },
    ]);
    setNewMatName('');
    setNewMatPrice('');
  };

  const handleNewBlankQuote = () => {
    onCancelEditing();
    setCustomerName('');
    setProjectTitle('');
    setCategory('Furniture Build');
    setDimensionsText('');
    setQuoteNotes('');
    setLumberLines([
      {
        id: `l-${Date.now()}`,
        label: 'Main Part',
        materialId: prices.find((p) => p.unit === 'bf')?.id || 'red-oak',
        thicknessOption: '3/4',
        widthStr: '12',
        lengthStr: '24',
        qty: 1,
      },
    ]);
    setExtraLines([]);
    setShopHours(2);
    setDiscountValue(0);
    setProjectQty(1);
  };

  // Project Info
  const [customerName, setCustomerName] = useState('');
  const [projectTitle, setProjectTitle] = useState('Custom Farmhouse Dining Table');
  const [category, setCategory] = useState<OrderCategory>('Furniture Build');
  const [dimensionsText, setDimensionsText] = useState('72" L × 36" W × 30" H');
  const [quoteNotes, setQuoteNotes] = useState('');

  // Lumber Parts (just enter piece sizes — Board Feet calculated automatically!)
  const [lumberLines, setLumberLines] = useState<QuoteLumberLine[]>([
    { id: 'l1', label: 'Nightstand Sides / Legs', materialId: 'red-oak', thicknessOption: '3/4', widthStr: '14', lengthStr: '30', qty: 2 },
    { id: 'l2', label: 'Top Panel', materialId: 'red-oak', thicknessOption: '3/4', widthStr: '16', lengthStr: '20', qty: 1 },
  ]);

  // Sheet goods / Laser blanks / Hardware / Finish
  const [extraLines, setExtraLines] = useState<QuoteExtraLine[]>([
    { id: 'e1', label: 'Finish, Glue & Sandpaper', materialId: 'custom', qty: 1, customUnitCost: 45 },
  ]);

  // Shop rates & factors
  const [wastePct, setWastePct] = useState<number>(20);
  const [shopHours, setShopHours] = useState<number>(10);
  const [hourlyRate, setHourlyRate] = useState<number>(55);
  const [profitMarginPct, setProfitMarginPct] = useState<number>(15);
  const [discountType, setDiscountType] = useState<'pct' | 'flat'>('pct');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [depositPct, setDepositPct] = useState<number>(50);
  const [projectQty, setProjectQty] = useState<number>(1);

  // When an existing order is opened for quote editing, load all its saved quote lines & rates!
  useEffect(() => {
    if (!editingOrder) return;
    setCustomerName(editingOrder.customerName === 'New Customer' ? '' : editingOrder.customerName);
    const emailMatch = (editingOrder.contact || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    setCustomerEmail(emailMatch ? emailMatch[0] : '');
    setProjectTitle(editingOrder.title);
    setCategory(editingOrder.category);
    setDimensionsText(editingOrder.dimensions);
    const snap = editingOrder.quoteSnapshot;
    if (snap) {
      setLumberLines(snap.lumberLines);
      setExtraLines(snap.extraLines);
      setWastePct(snap.wastePct);
      setShopHours(snap.shopHours);
      setHourlyRate(snap.hourlyRate);
      setProfitMarginPct(snap.profitMarginPct);
      setDiscountType(snap.discountType);
      setDiscountValue(snap.discountValue);
      setDepositPct(snap.depositPct);
      setProjectQty(snap.projectQty ?? 1);
      setQuoteNotes(snap.notes ?? editingOrder.notes ?? '');
    } else {
      setQuoteNotes(editingOrder.notes ?? '');
    }
  }, [editingOrder]);

  const [customerEmail, setCustomerEmail] = useState<string>('');
  const [copiedQuote, setCopiedQuote] = useState(false);
  const [sendingDirect, setSendingDirect] = useState(false);
  const [directSendStatus, setDirectSendStatus] = useState<string | null>(null);
  const [sentToOrders, setSentToOrders] = useState(false);

  const hardwoods = prices.filter((p) => p.unit === 'bf');
  const otherMaterials = prices.filter((p) => p.unit !== 'bf');

  // Calculations
  const lumberTotals = lumberLines.map((line) => {
    const thickObj = THICKNESS_OPTIONS.find((t) => t.id === line.thicknessOption) ?? THICKNESS_OPTIONS[1];
    const wIn = parseInchInput(line.widthStr);
    const lIn = parseInchInput(line.lengthStr);
    const rawBf = (thickObj.roughIn * wIn * lIn * line.qty) / 144;
    const billedBf = rawBf * (1 + wastePct / 100);
    const mat = prices.find((p) => p.id === line.materialId);
    const unitPrice = mat?.price ?? 0;
    const cost = billedBf * unitPrice;
    return { ...line, rawBf, billedBf, unitPrice, matName: mat?.name ?? 'Wood', cost };
  });

  const totalRawBf = lumberTotals.reduce((s, l) => s + l.rawBf, 0);
  const totalBilledBf = lumberTotals.reduce((s, l) => s + l.billedBf, 0);
  const lumberCost = lumberTotals.reduce((s, l) => s + l.cost, 0);

  const extrasCost = extraLines.reduce((s, line) => {
    const mat = prices.find((p) => p.id === line.materialId);
    const unit = line.materialId === 'custom' ? line.customUnitCost : mat?.price ?? 0;
    return s + unit * line.qty;
  }, 0);

  const materialsSubtotal = lumberCost + extrasCost;
  const laborSubtotal = shopHours * hourlyRate;
  const baseSubtotal = materialsSubtotal + laborSubtotal;
  const profitAmount = baseSubtotal * (profitMarginPct / 100);
  const unitPriceRounded = Math.round((baseSubtotal + profitAmount) / 5) * 5; // Clean $5 rounding per piece
  const preDiscountTotal = unitPriceRounded * Math.max(1, projectQty);
  const discountAmount =
    discountValue > 0
      ? Math.min(
        preDiscountTotal,
        discountType === 'pct' ? Math.round(preDiscountTotal * (discountValue / 100)) : discountValue
      )
      : 0;
  const grandTotal = Math.max(0, preDiscountTotal - discountAmount);
  const depositAmount = Math.round((grandTotal * (depositPct / 100)) / 5) * 5;

  const primaryWood =
    lumberTotals[0]?.matName ||
    prices.find((p) => p.id === extraLines[0]?.materialId)?.name ||
    'Custom Material';

  const buildCustomerQuoteText = () =>
    [
      `SHEP'S CUSTOM WOODWORKS — ESTIMATE`,
      `Brownfield, Maine`,
      `----------------------------------------`,
      customerName ? `Prepared for: ${customerName}` : null,
      `Project: ${projectTitle || 'Custom Woodwork'}${projectQty > 1 ? ` (Qty: ${projectQty})` : ''}`,
      dimensionsText ? `Dimensions: ${dimensionsText}` : null,
      `Primary Material: ${primaryWood}`,
      quoteNotes.trim() ? `Notes: ${quoteNotes.trim()}` : null,
      ``,
      projectQty > 1 ? `Unit Price: $${unitPriceRounded.toLocaleString()} each × ${projectQty}` : null,
      discountAmount > 0 ? `Subtotal: $${preDiscountTotal.toLocaleString()}` : null,
      discountAmount > 0
        ? `Discount${discountType === 'pct' ? ` (${discountValue}%)` : ''}: -$${discountAmount.toLocaleString()}`
        : null,
      `Estimated Total: $${grandTotal.toLocaleString()}`,
      `Deposit to Start (${depositPct}%): $${depositAmount.toLocaleString()}`,
      `Balance Due on Completion: $${(grandTotal - depositAmount).toLocaleString()}`,
      ``,
      `Quote valid for 30 days. Thank you for supporting handmade Maine woodworking!`,
    ]
      .filter(Boolean)
      .join('\n');

  const handleCopyQuote = async () => {
    await navigator.clipboard.writeText(buildCustomerQuoteText());
    setCopiedQuote(true);
    window.setTimeout(() => setCopiedQuote(false), 2200);
  };

  const APPS_SCRIPT_EMAIL_URL =
    'https://script.google.com/macros/s/AKfycbzcToNu3jTa9QL_KEQ3A20I2dNZuyA-2fE5KVReVpTaFPLcMSD62oV9rCiv9Zc4poilWw/exec';

  const handleEmailQuoteGmail = () => {
    const subject = encodeURIComponent(`Estimate from Shep's Custom Woodworks — ${projectTitle || 'Custom Project'}`);
    const body = encodeURIComponent(buildCustomerQuoteText());
    const to = encodeURIComponent(customerEmail.trim());
    window.open(
      `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${subject}&body=${body}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleSendDirectEmail = async () => {
    const targetEmail = (
      window.prompt('Customer email address to send this quote to:', customerEmail.trim()) || ''
    ).trim();
    if (!targetEmail || !targetEmail.includes('@')) return;
    setCustomerEmail(targetEmail);
    setSendingDirect(true);
    setDirectSendStatus(null);
    const subject = `Estimate from Shep's Custom Woodworks — ${projectTitle || 'Custom Project'}`;
    const body = buildCustomerQuoteText();
    const today = new Date();
    const validUntil = new Date(today.getTime() + 30 * 86400000).toLocaleDateString();
    try {
      await fetch(APPS_SCRIPT_EMAIL_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'sendQuote',
          to: targetEmail,
          subject,
          body,
          quote: {
            date: today.toLocaleDateString(),
            validUntil,
            customerName: customerName.trim(),
            projectTitle: projectTitle || 'Custom Woodwork',
            projectQty,
            dimensions: dimensionsText.trim(),
            primaryWood,
            notes: quoteNotes.trim(),
            unitPrice: unitPriceRounded,
            preDiscountTotal,
            discountAmount,
            grandTotal,
            depositPct,
            depositAmount,
            balanceDue: grandTotal - depositAmount,
          },
        }),
      });
      setDirectSendStatus(`Branded HTML + PDF estimate sent to ${targetEmail}!`);
      window.setTimeout(() => setDirectSendStatus(null), 5000);
    } catch {
      setDirectSendStatus('Could not send — try Gmail Draft.');
    } finally {
      setSendingDirect(false);
    }
  };

  const handlePrintPdfQuote = () => {
    const win = window.open('', '_blank', 'width=820,height=960');
    if (!win) return;
    const today = new Date();
    const validUntil = new Date(today.getTime() + 30 * 86400000);
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    win.document.write(`<!doctype html>
<html>
<head>
  <title>Estimate — ${esc(projectTitle || "Shep's Custom Woodworks")}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #18181b; margin: 40px; line-height: 1.5; }
    .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #18181b; padding-bottom: 16px; margin-bottom: 28px; }
    .brand { display: flex; align-items: center; gap: 16px; }
    .brand img { width: 76px; height: 76px; object-fit: contain; }
    .brand h1 { margin: 0; font-size: 22px; letter-spacing: -0.01em; }
    .brand p { margin: 2px 0 0; font-size: 13px; color: #52525b; }
    .meta { text-align: right; font-size: 12px; color: #52525b; }
    .badge { display: inline-block; background: #18181b; color: #fff; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; padding: 4px 10px; border-radius: 4px; margin-bottom: 6px; }
    .box { border: 1px solid #d4d4d8; border-radius: 10px; padding: 18px 22px; background: #fafafa; margin-bottom: 22px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; font-size: 13px; }
    .lbl { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #71717a; font-weight: 700; }
    .val { font-size: 14px; font-weight: 600; color: #18181b; margin-top: 2px; }
    .totals { width: 320px; margin-left: auto; border-collapse: collapse; font-size: 14px; margin-top: 10px; }
    .totals td { padding: 7px 6px; border-bottom: 1px solid #e4e4e7; }
    .totals .num { text-align: right; font-family: Consolas, monospace; font-weight: 600; }
    .totals .grand td { font-size: 18px; font-weight: 800; border-top: 2px solid #18181b; border-bottom: 2px solid #18181b; padding: 10px 6px; }
    .totals .dep td { color: #047857; font-weight: 700; border-bottom: none; padding-top: 10px; }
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
      <div class="badge">CUSTOMER ESTIMATE</div>
      <div><strong>Date:</strong> ${today.toLocaleDateString()}</div>
      <div><strong>Valid Until:</strong> ${validUntil.toLocaleDateString()}</div>
      <div class="no-print" style="margin-top:8px">
        <button class="btn" onclick="window.print()">Print / Save as PDF</button>
      </div>
    </div>
  </div>

  <div class="box">
    <div class="grid">
      <div><div class="lbl">Prepared For</div><div class="val">${esc(customerName || 'Valued Customer')}</div></div>
      <div><div class="lbl">Project Category</div><div class="val">${esc(category)}</div></div>
      <div><div class="lbl">Project Description</div><div class="val">${esc(projectTitle || 'Custom Woodwork')}</div></div>
      <div><div class="lbl">Approximate Dimensions</div><div class="val">${esc(dimensionsText || 'Per discussion')}</div></div>
      <div><div class="lbl">Primary Material</div><div class="val">${esc(primaryWood)}</div></div>
      ${quoteNotes.trim() ? `<div style="grid-column: 1 / -1;"><div class="lbl">Details &amp; Notes</div><div class="val" style="font-weight:400; white-space:pre-wrap;">${esc(quoteNotes.trim())}</div></div>` : ''}
    </div>
  </div>

  <table class="totals">
    ${projectQty > 1 ? `<tr><td>Unit Price (× ${projectQty})</td><td class="num">$${unitPriceRounded.toLocaleString()} ea</td></tr>` : ''}
    ${discountAmount > 0 ? `<tr><td>Subtotal</td><td class="num">$${preDiscountTotal.toLocaleString()}</td></tr>` : ''}
    ${discountAmount > 0 ? `<tr><td>Discount ${discountType === 'pct' ? `(${discountValue}%)` : ''}</td><td class="num">-$${discountAmount.toLocaleString()}</td></tr>` : ''}
    <tr class="grand"><td>Estimated Total</td><td class="num">$${grandTotal.toLocaleString()}</td></tr>
    <tr class="dep"><td>Deposit to Start (${depositPct}%)</td><td class="num">$${depositAmount.toLocaleString()}</td></tr>
    <tr><td style="border:none; color:#52525b;">Balance Due at Pickup / Delivery</td><td class="num" style="border:none; color:#52525b;">$${(grandTotal - depositAmount).toLocaleString()}</td></tr>
  </table>

  <div class="footer">
    <p><strong>Terms:</strong> This estimate is valid for 30 days. A ${depositPct}% deposit secures your spot in the build schedule and covers initial material procurement. Because every piece is handcrafted from real wood, natural grain and color variations make your piece one-of-a-kind.</p>
    <p style="margin-top:12px;">Thank you for supporting local Maine craftsmanship — <strong>Shep's Custom Woodworks</strong></p>
  </div>
</body>
</html>`);
    win.document.close();
  };

  const handleSendToOrderTracker = () => {
    const quoteSnapshot = {
      lumberLines,
      extraLines,
      wastePct,
      shopHours,
      hourlyRate,
      profitMarginPct,
      discountType,
      discountValue,
      depositPct,
      projectQty,
      notes: quoteNotes.trim(),
    };
    const autoSummary = `Est. ${totalBilledBf.toFixed(1)} BF (incl. ${wastePct}% waste), ${shopHours}h shop time${discountAmount > 0 ? `, -$${discountAmount} discount` : ''
      }.`;
    onSendToOrders(
      {
        customerName: customerName.trim() || 'New Customer',
        contact: editingOrder?.contact ?? '',
        title: projectTitle.trim() || 'Custom Project',
        category,
        status: editingOrder?.status ?? 'Inquiry',
        woodMaterial: primaryWood,
        finishRecipe: editingOrder?.finishRecipe ?? '',
        dimensions: dimensionsText,
        dueDate: editingOrder?.dueDate ?? '',
        totalPrice: grandTotal,
        depositPaid: editingOrder?.depositPaid ?? 0,
        notes: quoteNotes.trim() ? `${quoteNotes.trim()} (${autoSummary})` : autoSummary,
        quoteSnapshot,
      },
      editingOrder?.id
    );
    setSentToOrders(true);
    window.setTimeout(() => setSentToOrders(false), 2500);
  };

  return (
    <div className="flex-1 bg-zinc-950 text-zinc-100 p-4 md:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Top Title Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Calculator className="w-5 h-5 text-amber-400" />
              Quote &amp; Board-Foot Calculator
            </h2>
            <p className="text-xs text-zinc-400">
              Calculate exact board feet, waste allowance, sheet goods, hardware, and shop time—then copy a clean
              quote or send straight to your Order Tracker.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNewBlankQuote}
              className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-300 flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              New Blank Quote
            </button>
            <button
              type="button"
              onClick={() => setShowPriceEditor((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1.5"
            >
              <Settings2 className="w-3.5 h-3.5 text-amber-400" />
              {showPriceEditor ? 'Hide Material Price List' : 'Edit / Add Lumber Prices'}
            </button>
          </div>
        </div>

        {/* Editing Existing Order Banner */}
        {editingOrder && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
            <span>
              Editing saved quote for <strong>{editingOrder.title}</strong> ({editingOrder.customerName})
            </span>
            <button
              type="button"
              onClick={onCancelEditing}
              className="px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-medium"
            >
              Start New Quote Instead
            </button>
          </div>
        )}

        {/* Collapsible Editable Price List */}
        {showPriceEditor && (
          <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-700 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  My Local Lumberyard &amp; Material Prices (Auto-Saved)
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Adjust any price below to match your local mill or supplier.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPrices(DEFAULT_MATERIAL_PRICES)}
                className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Reset Defaults
              </button>
            </div>

            {/* Add Custom Wood Species / Material */}
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-zinc-950 border border-amber-500/30 text-xs">
              <input
                type="text"
                value={newMatName}
                onChange={(e) => setNewMatName(e.target.value)}
                placeholder="New wood or material (e.g. Curly Maple, Epoxy, Steel Legs)"
                className="flex-1 min-w-[180px] rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1 text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
              <select
                value={newMatUnit}
                onChange={(e) => setNewMatUnit(e.target.value as 'bf' | 'sheet' | 'each')}
                className="rounded-lg bg-zinc-900 border border-zinc-800 px-2 py-1 text-zinc-200"
              >
                <option value="bf">per Board Foot (/bf)</option>
                <option value="sheet">per 4x8 Sheet (/sheet)</option>
                <option value="each">per Piece (/each)</option>
              </select>
              <div className="flex items-center gap-1">
                <span className="text-zinc-500">$</span>
                <input
                  type="number"
                  step={0.25}
                  min={0}
                  value={newMatPrice}
                  onChange={(e) => setNewMatPrice(e.target.value)}
                  placeholder="9.50"
                  className="w-20 rounded-lg bg-zinc-900 border border-zinc-800 px-2 py-1 font-mono text-amber-300"
                />
              </div>
              <button
                type="button"
                onClick={handleAddCustomMaterial}
                className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Material
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {prices.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs"
                >
                  <span className="truncate text-zinc-200">{p.name}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-zinc-500">$</span>
                    <NumericInput
                      min={0}
                      decimals={2}
                      value={p.price}
                      onChange={(val) =>
                        setPrices((prev) => prev.map((x) => (x.id === p.id ? { ...x, price: val } : x)))
                      }
                      className="w-16 text-right font-mono bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-amber-300 focus:border-amber-500 focus:outline-none"
                    />
                    <span className="text-[10px] text-zinc-500 w-9">/{p.unit}</span>
                    <button
                      type="button"
                      onClick={() => setPrices((prev) => prev.filter((x) => x.id !== p.id))}
                      className="text-zinc-600 hover:text-red-400"
                      title="Remove material"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* LEFT 8 COLS: Project, Lumber BF, Extras & Labor */}
          <div className="lg:col-span-8 space-y-5">
            {/* Project Details */}
            <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Customer Name (Optional)</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Sarah Johnson"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Project Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as OrderCategory)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-1.5 text-xs text-white"
                >
                  {ORDER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Project Title</label>
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Finished Dimensions</label>
                <input
                  type="text"
                  value={dimensionsText}
                  onChange={(e) => setDimensionsText(e.target.value)}
                  placeholder='e.g. 72" L × 36" W × 30" H'
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-zinc-400 mb-1">Quote Notes / Customer Details</label>
                <textarea
                  rows={2}
                  value={quoteNotes}
                  onChange={(e) => setQuoteNotes(e.target.value)}
                  placeholder="e.g. Early American stain, satin finish, matching wooden drawer pulls, delivery to Fryeburg..."
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Lumber Parts List (Enter Piece Dimensions — Auto Board Feet) */}
            <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    1. Lumber Parts (Enter Piece Dimensions — Auto Board Feet)
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Just enter finished sizes (like <strong>14 × 30 × 3/4&quot;</strong>, Qty <strong>2</strong>) — Auto
                    Total: <strong>{totalRawBf.toFixed(1)} BF</strong> • With {wastePct}% waste:{' '}
                    <strong className="text-amber-300">{totalBilledBf.toFixed(1)} BF</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setLumberLines((prev) => [
                      ...prev,
                      {
                        id: `l-${Date.now()}`,
                        label: 'Wood Part',
                        materialId: 'red-oak',
                        thicknessOption: '3/4',
                        widthStr: '12',
                        lengthStr: '24',
                        qty: 1,
                      },
                    ])
                  }
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Part
                </button>
              </div>

              <div className="space-y-2">
                <div className="hidden sm:grid grid-cols-12 gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  <div className="col-span-3">Part Name</div>
                  <div className="col-span-2">Wood</div>
                  <div className="col-span-2">Thick</div>
                  <div className="col-span-1 text-center">Width&quot;</div>
                  <div className="col-span-1 text-center">Length&quot;</div>
                  <div className="col-span-1 text-center">Qty</div>
                  <div className="col-span-1 text-right">Cost</div>
                  <div className="col-span-1"></div>
                </div>
                {lumberTotals.map((line) => (
                  <div
                    key={line.id}
                    className="grid grid-cols-12 gap-1.5 items-center p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs"
                  >
                    <input
                      type="text"
                      value={line.label}
                      onChange={(e) =>
                        setLumberLines((prev) =>
                          prev.map((x) => (x.id === line.id ? { ...x, label: e.target.value } : x))
                        )
                      }
                      className="col-span-12 sm:col-span-3 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-zinc-100"
                    />
                    <select
                      value={line.materialId}
                      onChange={(e) =>
                        setLumberLines((prev) =>
                          prev.map((x) => (x.id === line.id ? { ...x, materialId: e.target.value } : x))
                        )
                      }
                      className="col-span-6 sm:col-span-2 bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-zinc-200"
                    >
                      {hardwoods.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} (${h.price}/bf)
                        </option>
                      ))}
                    </select>
                    <select
                      value={line.thicknessOption}
                      onChange={(e) =>
                        setLumberLines((prev) =>
                          prev.map((x) => (x.id === line.id ? { ...x, thicknessOption: e.target.value } : x))
                        )
                      }
                      title="Finished thickness (automatically billed at rough lumber quarter thickness)"
                      className="col-span-6 sm:col-span-2 bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-zinc-200"
                    >
                      {THICKNESS_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={line.widthStr}
                      onChange={(e) =>
                        setLumberLines((prev) =>
                          prev.map((x) => (x.id === line.id ? { ...x, widthStr: e.target.value } : x))
                        )
                      }
                      placeholder='14"'
                      title='Width in inches (supports fractions like 14-1/2)'
                      className="col-span-3 sm:col-span-1 bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-center font-mono"
                    />
                    <input
                      type="text"
                      value={line.lengthStr}
                      onChange={(e) =>
                        setLumberLines((prev) =>
                          prev.map((x) => (x.id === line.id ? { ...x, lengthStr: e.target.value } : x))
                        )
                      }
                      placeholder='30"'
                      title='Length in inches (supports fractions like 29-3/4)'
                      className="col-span-3 sm:col-span-1 bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-center font-mono"
                    />
                    <NumericInput
                      min={1}
                      allowDecimal={false}
                      value={line.qty}
                      onChange={(val) =>
                        setLumberLines((prev) => prev.map((x) => (x.id === line.id ? { ...x, qty: val } : x)))
                      }
                      title="Quantity"
                      className="col-span-3 sm:col-span-1 bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-center font-mono"
                    />
                    <div className="col-span-2 sm:col-span-1 text-right font-mono leading-tight">
                      <div className="text-amber-300 font-semibold">${line.cost.toFixed(0)}</div>
                      <div className="text-[9px] text-zinc-500">{line.billedBf.toFixed(1)}bf</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLumberLines((prev) => prev.filter((x) => x.id !== line.id))}
                      className="col-span-1 text-zinc-500 hover:text-red-400 flex justify-end"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <p className="text-[10px] text-zinc-500 px-1">
                  Tip: Fractions work too (e.g. <code>14-1/2</code> or <code>29 3/4</code>). 3/4&quot; finished stock is
                  automatically billed as 4/4 rough lumber.
                </p>
              </div>
            </div>

            {/* Sheet Goods, Laser Blanks, Hardware & Finish */}
            <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  2. Sheet Goods, Laser Blanks, Hardware &amp; Finish
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setExtraLines((prev) => [
                      ...prev,
                      { id: `e-${Date.now()}`, label: 'Hardware / Sheet', materialId: 'custom', qty: 1, customUnitCost: 25 },
                    ])
                  }
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </button>
              </div>

              <div className="space-y-2">
                <div className="hidden sm:grid grid-cols-12 gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  <div className="col-span-4">Item Description</div>
                  <div className="col-span-3">Material / Preset</div>
                  <div className="col-span-2 text-right">Unit $</div>
                  <div className="col-span-1 text-center">Qty</div>
                  <div className="col-span-1 text-right">Total</div>
                  <div className="col-span-1"></div>
                </div>
                {extraLines.map((line) => {
                  const mat = prices.find((p) => p.id === line.materialId);
                  const unitCost = line.materialId === 'custom' ? line.customUnitCost : mat?.price ?? 0;
                  return (
                    <div
                      key={line.id}
                      className="grid grid-cols-12 gap-1.5 items-center p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs"
                    >
                      <input
                        type="text"
                        value={line.label}
                        onChange={(e) =>
                          setExtraLines((prev) =>
                            prev.map((x) => (x.id === line.id ? { ...x, label: e.target.value } : x))
                          )
                        }
                        className="col-span-12 sm:col-span-4 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-zinc-100"
                      />
                      <select
                        value={line.materialId}
                        onChange={(e) =>
                          setExtraLines((prev) =>
                            prev.map((x) => (x.id === line.id ? { ...x, materialId: e.target.value } : x))
                          )
                        }
                        className="col-span-6 sm:col-span-3 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-zinc-200"
                      >
                        <option value="custom">Custom Cost ($)</option>
                        {otherMaterials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} (${m.price}/{m.unit})
                          </option>
                        ))}
                      </select>
                      <NumericInput
                        min={0}
                        decimals={2}
                        disabled={line.materialId !== 'custom'}
                        value={unitCost}
                        onChange={(val) =>
                          setExtraLines((prev) =>
                            prev.map((x) => (x.id === line.id ? { ...x, customUnitCost: val } : x))
                          )
                        }
                        className="col-span-3 sm:col-span-2 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-right font-mono disabled:opacity-50"
                      />
                      <NumericInput
                        min={1}
                        allowDecimal={false}
                        value={line.qty}
                        onChange={(val) =>
                          setExtraLines((prev) => prev.map((x) => (x.id === line.id ? { ...x, qty: val } : x)))
                        }
                        title="Quantity"
                        className="col-span-2 sm:col-span-1 bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-center font-mono"
                      />
                      <div className="col-span-1 text-right font-mono text-amber-300">
                        ${(unitCost * line.qty).toFixed(0)}
                      </div>
                      <button
                        type="button"
                        onClick={() => setExtraLines((prev) => prev.filter((x) => x.id !== line.id))}
                        className="col-span-12 sm:col-span-1 text-zinc-500 hover:text-red-400 flex justify-end"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT 4 COLS: Shop Rates & Final Quote Card */}
          <div className="lg:col-span-4 space-y-4">
            <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                3. Shop Time &amp; Margins
              </h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Lumber Waste %</label>
                  <NumericInput
                    min={0}
                    max={50}
                    value={wastePct}
                    onChange={setWastePct}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Shop Hours</label>
                  <NumericInput
                    min={0}
                    decimals={2}
                    value={shopHours}
                    onChange={setShopHours}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Hourly Rate ($/hr)</label>
                  <NumericInput
                    min={0}
                    decimals={2}
                    value={hourlyRate}
                    onChange={setHourlyRate}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Shop Profit %</label>
                  <NumericInput
                    min={0}
                    max={100}
                    value={profitMarginPct}
                    onChange={setProfitMarginPct}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Project Qty</label>
                  <NumericInput
                    min={1}
                    max={99}
                    allowDecimal={false}
                    value={projectQty}
                    onChange={setProjectQty}
                    title="Multiply entire build quote (e.g. 2 matching nightstands)"
                    className="w-full rounded-lg bg-zinc-950 border border-amber-500/40 px-2 py-1.5 font-mono text-amber-300"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Deposit %</label>
                  <NumericInput
                    min={0}
                    max={100}
                    value={depositPct}
                    onChange={setDepositPct}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] text-zinc-400">Discount</label>
                    <div className="inline-flex rounded border border-zinc-700 overflow-hidden text-[10px]">
                      <button
                        type="button"
                        onClick={() => setDiscountType('pct')}
                        className={`px-1 py-0.5 ${discountType === 'pct' ? 'bg-amber-500 text-zinc-950 font-bold' : 'bg-zinc-950 text-zinc-400'
                          }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscountType('flat')}
                        className={`px-1 py-0.5 ${discountType === 'flat' ? 'bg-amber-500 text-zinc-950 font-bold' : 'bg-zinc-950 text-zinc-400'
                          }`}
                      >
                        $
                      </button>
                    </div>
                  </div>
                  <NumericInput
                    min={0}
                    max={discountType === 'pct' ? 100 : 99999}
                    decimals={2}
                    value={discountValue}
                    onChange={setDiscountValue}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Final Quote Summary Card */}
            <div className="p-5 rounded-2xl bg-gradient-to-b from-zinc-900 to-zinc-950 border border-amber-500/40 space-y-3 shadow-xl">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">Customer Quote Summary</div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-400">
                  <span>Materials ({totalBilledBf.toFixed(1)} BF + Extras)</span>
                  <span className="font-mono text-zinc-200">${materialsSubtotal.toFixed(0)}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Shop Labor ({shopHours}h × ${hourlyRate}/hr)</span>
                  <span className="font-mono text-zinc-200">${laborSubtotal.toFixed(0)}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Profit / Overhead ({profitMarginPct}%)</span>
                  <span className="font-mono text-zinc-200">${profitAmount.toFixed(0)}</span>
                </div>
                {projectQty > 1 && (
                  <div className="flex justify-between text-amber-300 font-semibold">
                    <span>Unit Price × {projectQty}</span>
                    <span className="font-mono">
                      ${unitPriceRounded.toLocaleString()} × {projectQty}
                    </span>
                  </div>
                )}
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Discount {discountType === 'pct' ? `(${discountValue}%)` : '(Flat)'}</span>
                    <span className="font-mono">-${discountAmount.toLocaleString()}</span>
                  </div>
                )}
              </div>

              <hr className="border-zinc-800" />

              <div className="flex items-baseline justify-between">
                <span className="text-sm font-bold text-white">Quoted Total</span>
                <span className="text-2xl font-extrabold font-mono text-amber-400">
                  ${grandTotal.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between text-xs text-zinc-400">
                <span>{depositPct}% Deposit to Start</span>
                <span className="font-mono text-emerald-400 font-semibold">${depositAmount.toLocaleString()}</span>
              </div>

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  onClick={handlePrintPdfQuote}
                  className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  Print / Save PDF Quote (w/ Logo)
                </button>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={handleEmailQuoteGmail}
                    className="py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    title="Open pre-filled quote draft in Gmail (great for attaching the PDF)"
                  >
                    <Mail className="w-3.5 h-3.5 text-sky-400" />
                    Gmail Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendDirectEmail()}
                    disabled={sendingDirect}
                    className="py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                    title="Send this quote directly to the customer via Google Apps Script"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingDirect ? 'Sending...' : 'Send Direct'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyQuote}
                    className="py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    {copiedQuote ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-amber-400" />}
                    {copiedQuote ? 'Copied!' : 'Copy'}
                  </button>
                </div>
                {directSendStatus && (
                  <p className="text-[11px] text-center text-emerald-300 font-medium">{directSendStatus}</p>
                )}
                <button
                  type="button"
                  onClick={handleSendToOrderTracker}
                  className="w-full py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  {sentToOrders ? <Check className="w-4 h-4 text-emerald-400" /> : <Send className="w-3.5 h-3.5" />}
                  {sentToOrders
                    ? editingOrder
                      ? 'Updated Order in Tracker!'
                      : 'Added to Order Tracker!'
                    : editingOrder
                      ? 'Update Order in Tracker'
                      : 'Send to Order Tracker'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
