import { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  Briefcase,
  Scissors,
  Image as ImageIcon,
  Calculator,
  ClipboardList,
  Grid2x2,
  Lock,
  Cloud,
  CloudOff,
  LogOut,
  Loader2,
  Sparkles,
  MoreHorizontal,
  X,
  Globe,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import BusinessDashboard from './tools/BusinessDashboard';
import BusinessTracker, { type BusinessSubTab } from './tools/BusinessTracker';
import LaserStudio from './tools/LaserStudio';
import LaserGenerators from './tools/LaserGenerators';
import PhotoStager from './tools/PhotoStager';
import QuoteCalculator from './tools/QuoteCalculator';
import OrderTracker from './tools/OrderTracker';
import CutListOptimizer from './tools/CutListOptimizer';
import PublicStorefront from './tools/PublicStorefront';
import { ORDERS_STORAGE_KEY, type ShopOrder } from './types/shop';
import {
  BUSINESS_STORAGE_KEY,
  EMPTY_BUSINESS_DATA,
  type BusinessData,
  type CustomizerSpec,
  type QuoteRequest,
} from './types/business';
import {
  ALLOWED_OWNER_EMAIL,
  deleteQuoteRequest,
  loadAllFromFirestore,
  loadQuoteRequests,
  loadSiteAnalytics,
  signInWithGoogleOwner,
  signOutOwner,
  subscribeToAuth,
  syncStateToFirestore,
  type DailySiteAnalytics,
} from './lib/firebaseSync';

type HubTool = 'dashboard' | 'business' | 'orders' | 'quote' | 'cutlist' | 'laser' | 'stager';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<'idle' | 'loading' | 'syncing' | 'synced' | 'error'>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeTool, setActiveTool] = useState<HubTool>('dashboard');
  const [previewPublicSite, setPreviewPublicSite] = useState<boolean>(false);
  const [quoteRequests, setQuoteRequests] = useState<QuoteRequest[]>([]);
  const [siteAnalytics, setSiteAnalytics] = useState<DailySiteAnalytics[]>([]);
  const [laserSubView, setLaserSubView] = useState<'studio' | 'generators'>('studio');
  const [businessSubTab, setBusinessSubTab] = useState<BusinessSubTab>('sales');
  const [editingOrderForQuote, setEditingOrderForQuote] = useState<ShopOrder | null>(null);
  const [pendingGeneratorSpec, setPendingGeneratorSpec] = useState<CustomizerSpec | null>(null);
  const [mobileMoreOpen, setMobileMoreOpen] = useState<boolean>(false);

  const [orders, setOrders] = useState<ShopOrder[]>(() => {
    try {
      const saved = localStorage.getItem(ORDERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [businessData, setBusinessData] = useState<BusinessData>(() => {
    try {
      const saved = localStorage.getItem(BUSINESS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return { ...EMPTY_BUSINESS_DATA, ...parsed };
        }
      }
    } catch {
      // ignore
    }
    return EMPTY_BUSINESS_DATA;
  });

  // Track last-synced cloud snapshots so we only push diffs
  const cloudLoadedRef = useRef<boolean>(false);
  const lastCloudBusinessRef = useRef<BusinessData | null>(null);
  const lastCloudOrdersRef = useRef<ShopOrder[] | null>(null);

  // Subscribe to Firebase Google Auth
  useEffect(() => {
    return subscribeToAuth((u) => {
      if (u && (u.email || '').toLowerCase() !== ALLOWED_OWNER_EMAIL) {
        void signOutOwner();
        setUser(null);
        setAuthError(`Access is restricted to ${ALLOWED_OWNER_EMAIL}.`);
      } else {
        setUser(u);
      }
      setAuthReady(true);
    });
  }, []);

  // Load from Cloud Firestore on sign-in (with automatic 1st-login migration of any local imported data!)
  useEffect(() => {
    if (!user) {
      cloudLoadedRef.current = false;
      return;
    }
    let cancelled = false;
    (async () => {
      setSyncState('loading');
      setSyncError(null);
      try {
        const cloud = await loadAllFromFirestore();
        if (cancelled) return;

        const hasLocalData =
          businessData.sales.length > 0 ||
          businessData.events.length > 0 ||
          businessData.expenses.length > 0 ||
          businessData.assets.length > 0 ||
          businessData.portfolio.length > 0 ||
          orders.length > 0;

        if (cloud.isEmptyCloud && hasLocalData) {
          // Automatic first-login migration: upload local imported data & photos to Firestore!
          setSyncState('syncing');
          await syncStateToFirestore(null, businessData, null, orders);
          lastCloudBusinessRef.current = businessData;
          lastCloudOrdersRef.current = orders;
        } else {
          setBusinessData(cloud.business);
          setOrders(cloud.orders);
          lastCloudBusinessRef.current = cloud.business;
          lastCloudOrdersRef.current = cloud.orders;
        }
        cloudLoadedRef.current = true;
        setSyncState('synced');
        // Mark this browser/device as owner so public storefront visits from it are never counted
        try {
          localStorage.setItem('shepscw_is_owner', '1');
        } catch {
          // ignore
        }
        // Load incoming customer quote requests & public site visitor stats
        const [reqs, stats] = await Promise.all([loadQuoteRequests(), loadSiteAnalytics()]);
        if (!cancelled) {
          setQuoteRequests(reqs);
          setSiteAnalytics(stats);
        }
      } catch (err) {
        if (!cancelled) {
          setSyncState('error');
          setSyncError(err instanceof Error ? err.message : 'Cloud sync failed.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Save to localStorage as instant local cache
  useEffect(() => {
    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // ignore quota errors when many photos are stored (Firestore holds full data!)
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(BUSINESS_STORAGE_KEY, JSON.stringify(businessData));
    } catch {
      // ignore quota errors
    }
  }, [businessData]);

  // Debounced auto-sync to Cloud Firestore whenever signed-in user makes any change
  useEffect(() => {
    if (!user || !cloudLoadedRef.current) return;
    const timer = window.setTimeout(async () => {
      setSyncState('syncing');
      try {
        await syncStateToFirestore(
          lastCloudBusinessRef.current,
          businessData,
          lastCloudOrdersRef.current,
          orders
        );
        lastCloudBusinessRef.current = businessData;
        lastCloudOrdersRef.current = orders;
        setSyncState('synced');
        setSyncError(null);
      } catch (err) {
        setSyncState('error');
        setSyncError(err instanceof Error ? err.message : 'Sync error');
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [user, businessData, orders]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogleOwner();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  const handleSendQuoteToOrders = (draft: Omit<ShopOrder, 'id' | 'createdAt'>, existingOrderId?: string) => {
    if (existingOrderId) {
      setOrders((prev) => prev.map((o) => (o.id === existingOrderId ? { ...o, ...draft } : o)));
      setEditingOrderForQuote(null);
    } else {
      const newOrder: ShopOrder = {
        ...draft,
        id: `ord-${Date.now()}`,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setOrders((prev) => [newOrder, ...prev]);
    }
  };

  const handleEditOrderQuote = (order: ShopOrder) => {
    setEditingOrderForQuote(order);
    setActiveTool('quote');
  };

  const handleLogOrderAsSale = (order: ShopOrder, state: 'ME' | 'NH' | 'SHIPPED', paymentMethod = 'Cash') => {
    const today = new Date().toISOString().slice(0, 10);
    setBusinessData((prev) => ({
      ...prev,
      sales: [
        {
          id: `sale-ord-${Date.now()}`,
          date: today,
          eventId: '',
          marketLocation:
            state === 'SHIPPED' ? 'Custom Orders - Out-of-State (Shipped)' : `Custom Orders - ${state}`,
          itemDescription: `${order.title} (${order.customerName})`,
          category:
            order.category === 'Furniture Build'
              ? 'Custom Furniture'
              : order.category === 'Carved Sign'
              ? 'Signs'
              : 'Other',
          price: order.totalPrice,
          paymentMethod,
        },
        ...prev.sales,
      ],
    }));
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: 'Completed' } : o)));
    setBusinessSubTab('sales');
    setActiveTool('business');
  };

  const handleNavigate = (tool: HubTool, subTab?: string) => {
    if (tool === 'business' && subTab) {
      setBusinessSubTab(subTab as BusinessSubTab);
    }
    setActiveTool(tool);
  };

  const handleConvertQuoteRequest = async (req: QuoteRequest, openInQuoteCalculator = false) => {
    const newOrder: ShopOrder = {
      id: `ord-${Date.now()}`,
      customerName: req.customerName,
      contact: req.contact,
      title: req.referenceItem ? `${req.projectType} (like ${req.referenceItem})` : req.projectType,
      category: req.projectType.toLowerCase().includes('sign')
        ? 'Carved Sign'
        : req.projectType.toLowerCase().includes('furniture')
        ? 'Furniture Build'
        : req.projectType.toLowerCase().includes('ornament') || req.projectType.toLowerCase().includes('laser')
        ? 'Laser / Ornaments'
        : 'Custom',
      woodMaterial: '',
      dimensions: req.dimensions || '',
      finishRecipe: '',
      notes: `${req.details}${req.deliveryPreference ? `\nDelivery: ${req.deliveryPreference}` : ''}${
        req.neededBy ? `\nNeeded by: ${req.neededBy}` : ''
      }`,
      status: 'Inquiry',
      dueDate: req.neededBy || '',
      totalPrice: 0,
      depositPaid: 0,
      createdAt: new Date().toISOString().slice(0, 10),
      ...(req.photoDataUrl ? { photoDataUrl: req.photoDataUrl } : {}),
      ...(req.customizerSpec ? { customizerSpec: req.customizerSpec } : {}),
    };
    setOrders((prev) => [newOrder, ...prev]);
    setQuoteRequests((prev) => prev.filter((q) => q.id !== req.id));
    if (openInQuoteCalculator) {
      setEditingOrderForQuote(newOrder);
      setActiveTool('quote');
    }
    try {
      await deleteQuoteRequest(req.id);
    } catch {
      // ignore if offline
    }
  };

  const handleDismissQuoteRequest = async (id: string) => {
    setQuoteRequests((prev) => prev.filter((q) => q.id !== id));
    try {
      await deleteQuoteRequest(id);
    } catch {
      // ignore
    }
  };

  const handleOpenInGenerator = (spec: CustomizerSpec) => {
    setPendingGeneratorSpec(spec);
    setLaserSubView('generators');
    setActiveTool('laser');
  };

  // --- PUBLIC STOREFRONT (when not signed in) & OWNER PREVIEW ---
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F2E8] text-[#6B5444] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#9A4A12]" />
      </div>
    );
  }

  if (!user) {
    return (
      <PublicStorefront
        onOwnerSignIn={() => void handleSignIn()}
        authError={authError}
      />
    );
  }

  if (previewPublicSite) {
    return (
      <PublicStorefront
        previewPortfolio={businessData.portfolio}
        previewEvents={businessData.events}
        previewReviews={businessData.reviews}
        isOwnerPreview
        onOwnerSignIn={() => {}}
        onExitOwnerPreview={() => setPreviewPublicSite(false)}
        onQuoteSubmittedLocal={(req) => setQuoteRequests((prev) => [req, ...prev])}
      />
    );
  }

  const activeOrderCount = orders.filter((o) => o.status !== 'Completed').length + quoteRequests.length;

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100 pb-16 md:pb-0">
      {/* Unified Shep's Custom Woodworks Navigation Bar (Slim single-row on mobile, full nav on desktop) */}
      <header className="border-b border-zinc-800 bg-zinc-900/95 backdrop-blur px-3 md:px-4 py-2 flex items-center justify-between gap-2 sticky top-0 z-30">
        <button
          type="button"
          onClick={() => setActiveTool('dashboard')}
          className="flex items-center gap-2 text-left cursor-pointer min-w-0"
        >
          <div className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-white p-0.5 flex items-center justify-center shadow-md border border-zinc-700 overflow-hidden shrink-0">
            <img
              src="/shepscw-logo.png"
              alt="Shep's Custom Woodworks"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="truncate">
            <div className="text-xs md:text-sm font-extrabold tracking-tight text-white leading-tight truncate">
              Shep&apos;s <span className="text-amber-400 font-semibold">Custom Woodworks</span>
            </div>
            <div className="hidden sm:block text-[10px] text-zinc-400 leading-tight">Brownfield, Maine • Shop Hub</div>
          </div>
        </button>

        {/* Desktop Nav */}
        <nav className="hidden md:flex flex-wrap items-center gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
          <button
            type="button"
            onClick={() => setActiveTool('dashboard')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTool === 'dashboard'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            Home
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('business')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTool === 'business'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            Business
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('orders')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTool === 'orders'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Orders
            {activeOrderCount > 0 && (
              <span className="ml-0.5 px-1.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-bold">
                {activeOrderCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('quote')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTool === 'quote'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            Quotes
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('cutlist')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTool === 'cutlist'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Grid2x2 className="w-3.5 h-3.5" />
            Cut List
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('laser')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTool === 'laser'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            Designer
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('stager')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTool === 'stager'
                ? 'bg-zinc-800 text-amber-400 shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Stager
          </button>
        </nav>

        {/* Cloud Sync Status, Public Preview & Sign Out */}
        <div className="flex items-center gap-1.5 text-[11px] shrink-0">
          <button
            type="button"
            onClick={() => setPreviewPublicSite(true)}
            className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 hover:text-amber-300 flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Preview the public Shep's Custom Woodworks storefront"
          >
            <Globe className="w-3 h-3" />
            <span className="hidden lg:inline">Public Site</span>
          </button>
          <span
            title={syncError || 'Synced privately to Firebase Cloud Firestore'}
            className={`px-2 py-1 rounded-lg border flex items-center gap-1.5 ${
              syncState === 'error'
                ? 'bg-red-500/15 border-red-500/40 text-red-300'
                : syncState === 'syncing' || syncState === 'loading'
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {syncState === 'syncing' || syncState === 'loading' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : syncState === 'error' ? (
              <CloudOff className="w-3 h-3" />
            ) : (
              <Cloud className="w-3 h-3" />
            )}
            <span className="hidden sm:inline">
              {syncState === 'loading'
                ? 'Loading...'
                : syncState === 'syncing'
                ? 'Syncing...'
                : syncState === 'error'
                ? 'Sync Error'
                : 'Synced'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void signOutOwner()}
            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-400 hover:text-white"
            title={`Signed in as ${user.email} — Click to Sign Out`}
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Active View (Laser Studio stays mounted so artwork isn't lost when switching tabs) */}
      {activeTool === 'dashboard' && (
        <BusinessDashboard
          data={businessData}
          orders={orders}
          siteAnalytics={siteAnalytics}
          onNavigate={handleNavigate}
        />
      )}
      {activeTool === 'business' && (
        <BusinessTracker data={businessData} setData={setBusinessData} initialTab={businessSubTab} />
      )}
      <div className={activeTool === 'laser' ? 'flex-1 flex flex-col min-h-0' : 'hidden'}>
        {/* Laser Sub-Switcher: Laser Studio | Quick Generators */}
        <div className="bg-zinc-900/95 border-b border-zinc-800 px-3 sm:px-4 py-1.5 flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setLaserSubView('studio')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                laserSubView === 'studio'
                  ? 'bg-amber-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              Design Studio
            </button>
            <button
              type="button"
              onClick={() => setLaserSubView('generators')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                laserSubView === 'generators'
                  ? 'bg-amber-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Generators
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  laserSubView === 'generators'
                    ? 'bg-zinc-950/20 text-zinc-950'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                17
              </span>
            </button>
          </div>
          <span className="hidden sm:inline text-[11px] text-zinc-500">
            {laserSubView === 'studio'
              ? 'Trace images, photo dither, shape builder & custom layouts'
              : 'One-click keychains, sports tags & parametric C180 SVGs'}
          </span>
        </div>

        <div className={laserSubView === 'studio' ? 'flex-1 flex flex-col min-h-0' : 'hidden'}>
          <LaserStudio />
        </div>
        {laserSubView === 'generators' && (
          <LaserGenerators
            pendingSpec={pendingGeneratorSpec}
            onConsumePendingSpec={() => setPendingGeneratorSpec(null)}
          />
        )}
      </div>
      {activeTool === 'stager' && <PhotoStager />}
      {activeTool === 'cutlist' && <CutListOptimizer />}
      {activeTool === 'quote' && (
        <QuoteCalculator
          editingOrder={editingOrderForQuote}
          onCancelEditing={() => setEditingOrderForQuote(null)}
          onSendToOrders={handleSendQuoteToOrders}
        />
      )}
      {activeTool === 'orders' && (
        <OrderTracker
          orders={orders}
          setOrders={setOrders}
          onEditOrderQuote={handleEditOrderQuote}
          onLogOrderAsSale={handleLogOrderAsSale}
          quoteRequests={quoteRequests}
          onConvertQuoteRequest={handleConvertQuoteRequest}
          onDismissQuoteRequest={handleDismissQuoteRequest}
          onOpenInGenerator={handleOpenInGenerator}
        />
      )}

      {/* Mobile "More Tools" Popover Sheet (Quotes, Cut List, Stager) */}
      {mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full bg-zinc-900 border-t border-zinc-800 rounded-t-2xl p-4 pb-20 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">More Shop Tools</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTool('quote');
                  setMobileMoreOpen(false);
                }}
                className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 text-xs font-semibold ${
                  activeTool === 'quote'
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                }`}
              >
                <Calculator className="w-5 h-5" />
                Quotes
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTool('cutlist');
                  setMobileMoreOpen(false);
                }}
                className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 text-xs font-semibold ${
                  activeTool === 'cutlist'
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                }`}
              >
                <Grid2x2 className="w-5 h-5" />
                Cut List
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTool('stager');
                  setMobileMoreOpen(false);
                }}
                className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 text-xs font-semibold ${
                  activeTool === 'stager'
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                }`}
              >
                <ImageIcon className="w-5 h-5" />
                Stager
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Business-first + Designer) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-zinc-900/95 backdrop-blur border-t border-zinc-800 px-1 py-1.5 grid grid-cols-5 gap-0.5">
        <button
          type="button"
          onClick={() => {
            setActiveTool('dashboard');
            setMobileMoreOpen(false);
          }}
          className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold gap-0.5 ${
            activeTool === 'dashboard' ? 'text-amber-400 bg-zinc-800/80' : 'text-zinc-400'
          }`}
        >
          <LayoutDashboard className="w-4 h-4" />
          Home
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTool('business');
            setMobileMoreOpen(false);
          }}
          className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold gap-0.5 ${
            activeTool === 'business' ? 'text-amber-400 bg-zinc-800/80' : 'text-zinc-400'
          }`}
        >
          <Briefcase className="w-4 h-4" />
          Business
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTool('orders');
            setMobileMoreOpen(false);
          }}
          className={`relative flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold gap-0.5 ${
            activeTool === 'orders' ? 'text-amber-400 bg-zinc-800/80' : 'text-zinc-400'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          Orders
          {activeOrderCount > 0 && (
            <span className="absolute top-0.5 right-2.5 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-500 text-zinc-950 text-[9px] font-bold flex items-center justify-center">
              {activeOrderCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTool('laser');
            setMobileMoreOpen(false);
          }}
          className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold gap-0.5 ${
            activeTool === 'laser' ? 'text-amber-400 bg-zinc-800/80' : 'text-zinc-400'
          }`}
        >
          <Scissors className="w-4 h-4" />
          Designer
        </button>
        <button
          type="button"
          onClick={() => setMobileMoreOpen((v) => !v)}
          className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold gap-0.5 ${
            mobileMoreOpen || activeTool === 'quote' || activeTool === 'cutlist' || activeTool === 'stager'
              ? 'text-amber-400 bg-zinc-800/80'
              : 'text-zinc-400'
          }`}
        >
          <MoreHorizontal className="w-4 h-4" />
          More
        </button>
      </nav>
    </div>
  );
}
