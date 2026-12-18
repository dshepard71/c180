import React, { useState, useMemo, useEffect, useRef } from 'react';
import NumericInput from '../components/NumericInput';
import { PhotoPickerButtons, PhotoPickerTrigger } from '../components/PhotoPicker';
import TaxCenterPanel from '../components/TaxCenterPanel';
import {
  DollarSign,
  Receipt,
  Car,
  Calendar,
  Wrench,
  Images,
  Upload,
  Download,
  Plus,
  Trash2,
  Zap,
  Check,
  Camera,
  FileText,
  Star,
  X,
} from 'lucide-react';
import type {
  AssetStatus,
  BusinessData,
  CustomerReview,
  SavedVenue,
  ShopEvent,
  UsState,
  PortfolioAvailability,
} from '../types/business';
import { importSheetCsv, type SheetImportKind } from '../lib/csvImporter';
import {
  exportCleanAssetsCsv,
  exportCleanExpensesCsv,
  exportCleanMileageCsv,
  exportCleanSalesTaxCsv,
  openPrintableTaxReport,
} from '../lib/taxReports';
import { compressPhotoToDataUrl } from '../lib/imageCompress';
import { deletePendingReview, loadPendingReviews } from '../lib/firebaseSync';

export type BusinessSubTab =
  | 'sales'
  | 'expenses'
  | 'mileage'
  | 'events'
  | 'assets'
  | 'portfolio'
  | 'reviews'
  | 'import';

interface BusinessTrackerProps {
  data: BusinessData;
  setData: React.Dispatch<React.SetStateAction<BusinessData>>;
  initialTab?: BusinessSubTab;
}

const todayStr = () => new Date().toISOString().slice(0, 10);

export default function BusinessTracker({ data, setData, initialTab = 'sales' }: BusinessTrackerProps) {
  const [subTab, setSubTab] = useState<BusinessSubTab>(initialTab);

  // Sync if navigated from Dashboard quick action
  React.useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  const eventMap = useMemo(() => {
    const m = new Map<string, ShopEvent>();
    for (const ev of data.events) m.set(ev.id, ev);
    return m;
  }, [data.events]);

  const resolveEventLabel = (eventId: string, fallback = '') => {
    const ev = eventMap.get(eventId);
    if (ev) return `${ev.name}${ev.state ? ` (${ev.state})` : ''} • ${ev.startDate}`;
    return fallback || eventId || 'Direct / Unassigned';
  };

  // --- SALES STATE ---
  const [activeSaleEventId, setActiveSaleEventId] = useState<string>(() => data.events[0]?.id || '');
  const userPickedEventRef = useRef(false);

  // Auto-select whichever event matches today's date (startDate <= today <= endDate) as events load
  useEffect(() => {
    if (userPickedEventRef.current || data.events.length === 0) return;
    const today = todayStr();
    const todaysEvent = data.events.find((ev) => {
      const start = ev.startDate || '';
      const end = ev.endDate || start;
      return start !== '' && start <= today && today <= end;
    });
    if (todaysEvent) {
      setActiveSaleEventId(todaysEvent.id);
    } else if (!activeSaleEventId) {
      setActiveSaleEventId(data.events[0]?.id || '');
    }
  }, [data.events, activeSaleEventId]);

  const resolveSaleTarget = (selectedId: string) => {
    if (selectedId === 'direct-me') return { eventId: '', marketLocation: 'Custom Orders - ME' };
    if (selectedId === 'direct-nh') return { eventId: '', marketLocation: 'Custom Orders - NH' };
    if (selectedId === 'direct-shipped')
      return { eventId: '', marketLocation: 'Custom Orders - Out-of-State (Shipped)' };
    const ev = eventMap.get(selectedId);
    return { eventId: selectedId, marketLocation: ev?.name || 'Direct Sale' };
  };

  const [quickPayMethod, setQuickPayMethod] = useState<string>('Cash');
  const [saleDesc, setSaleDesc] = useState('');
  const [saleCat, setSaleCat] = useState('Signs');
  const [salePrice, setSalePrice] = useState('');
  const [saleDate, setSaleDate] = useState(todayStr());
  const [salePhoto, setSalePhoto] = useState<string | undefined>(undefined);
  const [quickFlash, setQuickFlash] = useState<string | null>(null);
  const [editingQuickSales, setEditingQuickSales] = useState<boolean>(false);

  const handleQuickSale = (label: string, category: string, price: number) => {
    const target = resolveSaleTarget(activeSaleEventId);
    const id = `sale-${Date.now()}`;
    setData((prev) => ({
      ...prev,
      sales: [
        {
          id,
          date: todayStr(),
          eventId: target.eventId,
          marketLocation: target.marketLocation,
          itemDescription: label,
          category,
          price,
          paymentMethod: quickPayMethod,
        },
        ...prev.sales,
      ],
    }));
    setQuickFlash(`Logged ${label} ($${price} ${quickPayMethod})!`);
    window.setTimeout(() => setQuickFlash(null), 1800);
  };

  const handleAddSale = (e: React.FormEvent) => {
    e.preventDefault();
    const p = parseFloat(salePrice);
    if (!saleDesc.trim() || Number.isNaN(p)) return;
    const target = resolveSaleTarget(activeSaleEventId);
    setData((prev) => ({
      ...prev,
      sales: [
        {
          id: `sale-${Date.now()}`,
          date: saleDate || todayStr(),
          eventId: target.eventId,
          marketLocation: target.marketLocation,
          itemDescription: saleDesc.trim(),
          category: saleCat,
          price: p,
          paymentMethod: quickPayMethod,
          photoDataUrl: salePhoto,
        },
        ...prev.sales,
      ],
    }));
    setSaleDesc('');
    setSalePrice('');
    setSalePhoto(undefined);
  };

  // --- EXPENSES STATE (with Tools -> Assets sync!) ---
  const [expDate, setExpDate] = useState(todayStr());
  const [expType, setExpType] = useState('Materials');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expEventId, setExpEventId] = useState('');
  const [expReceipt, setExpReceipt] = useState<string | undefined>(undefined);
  const [alsoAddAsset, setAlsoAddAsset] = useState(true);
  const [assetBrand, setAssetBrand] = useState('');
  const [assetSerial, setAssetSerial] = useState('');

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(expAmount);
    if (!expDesc.trim() || Number.isNaN(amt)) return;
    const nowId = Date.now();
    setData((prev) => ({
      ...prev,
      expenses: [
        {
          id: `exp-${nowId}`,
          date: expDate || todayStr(),
          expenseType: expType,
          description: expDesc.trim(),
          amount: amt,
          eventId: expEventId,
          receiptPhotoDataUrl: expReceipt,
        },
        ...prev.expenses,
      ],
      assets:
        expType === 'Tools' && alsoAddAsset
          ? [
              {
                id: `ast-${nowId}`,
                datePurchased: expDate || todayStr(),
                toolName: expDesc.trim(),
                brandModel: assetBrand.trim(),
                serialNumber: assetSerial.trim(),
                purchasePrice: amt,
                status: 'Good',
                photoDataUrl: expReceipt,
              },
              ...prev.assets,
            ]
          : prev.assets,
    }));
    setExpDesc('');
    setExpAmount('');
    setExpReceipt(undefined);
    setAssetBrand('');
    setAssetSerial('');
  };

  // --- MILEAGE STATE ---
  const [miDate, setMiDate] = useState(todayStr());
  const [miDest, setMiDest] = useState('');
  const [miEventId, setMiEventId] = useState('');
  const [miStart, setMiStart] = useState('');
  const [miEnd, setMiEnd] = useState('');
  const [miDirect, setMiDirect] = useState('');
  const [finishEndMap, setFinishEndMap] = useState<Record<string, string>>({});

  const handleAddMileage = (e: React.FormEvent) => {
    e.preventDefault();
    const s = miStart ? parseFloat(miStart) : undefined;
    const en = miEnd ? parseFloat(miEnd) : undefined;
    const dir = miDirect ? parseFloat(miDirect) : undefined;
    let miles = 0;
    let inProgress = false;

    if (dir !== undefined && !Number.isNaN(dir) && dir > 0) {
      miles = dir;
    } else if (s !== undefined && en !== undefined && en >= s) {
      miles = Math.round((en - s) * 10) / 10;
    } else if (s !== undefined && (en === undefined || Number.isNaN(en))) {
      miles = 0;
      inProgress = true;
    } else {
      return;
    }

    const ev = eventMap.get(miEventId);
    setData((prev) => ({
      ...prev,
      mileage: [
        {
          id: `mi-${Date.now()}`,
          date: miDate || todayStr(),
          eventId: miEventId,
          destination: miDest.trim() || ev?.name || 'Business Trip',
          startOdometer: s,
          endOdometer: en,
          miles,
          inProgress,
        },
        ...prev.mileage,
      ],
    }));
    setMiDest('');
    setMiStart('');
    setMiEnd('');
    setMiDirect('');
  };

  const handleQuickSavedTrip = (v: SavedVenue) => {
    if (v.defaultMiles <= 0) return;
    setData((prev) => ({
      ...prev,
      mileage: [
        {
          id: `mi-${Date.now()}`,
          date: todayStr(),
          eventId: '',
          destination: `${v.name} (Round Trip)`,
          miles: v.defaultMiles,
          inProgress: false,
        },
        ...prev.mileage,
      ],
    }));
  };

  const handleFinishTrip = (tripId: string, startOdo: number) => {
    const endVal = parseFloat(finishEndMap[tripId] || '');
    if (Number.isNaN(endVal) || endVal < startOdo) return;
    setData((prev) => ({
      ...prev,
      mileage: prev.mileage.map((m) =>
        m.id === tripId
          ? { ...m, endOdometer: endVal, miles: Math.round((endVal - startOdo) * 10) / 10, inProgress: false }
          : m
      ),
    }));
  };

  // --- EVENTS & SAVED VENUES STATE ---
  const [evName, setEvName] = useState('');
  const [evDate, setEvDate] = useState(todayStr());
  const [evLoc, setEvLoc] = useState('');
  const [evFee, setEvFee] = useState('0');
  const [evState, setEvState] = useState<UsState>('ME');
  const [autoLogFee, setAutoLogFee] = useState(true);
  const [autoLogMiles, setAutoLogMiles] = useState(true);

  // Craft Fair Packing Checklist (auto-saved in localStorage)
  const [packItems, setPackItems] = useState<{ id: string; text: string; done: boolean }[]>(() => {
    try {
      const saved = localStorage.getItem('shepscw_packing_list_v1');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [
      { id: 'pk1', text: '10×10 Canopy & Weights', done: false },
      { id: 'pk2', text: 'Folding Tables & Tablecloths', done: false },
      { id: 'pk3', text: 'Cash Box + Change ($1s, $5s, $10s)', done: false },
      { id: 'pk4', text: 'Venmo QR Code Sign', done: false },
      { id: 'pk5', text: 'Business Cards & Banner', done: false },
      { id: 'pk6', text: 'Price Tags, Tape & Sharpie', done: false },
      { id: 'pk7', text: 'Display Stands & Risers', done: false },
      { id: 'pk8', text: 'Bags / Wrapping Paper & Phone Charger', done: false },
    ];
  });
  const [newPackText, setNewPackText] = useState('');

  React.useEffect(() => {
    try {
      localStorage.setItem('shepscw_packing_list_v1', JSON.stringify(packItems));
    } catch {
      // ignore
    }
  }, [packItems]);

  const startMarketDayFromVenue = (v: SavedVenue) => {
    const nowId = Date.now();
    const newEvtId = `evt-${nowId}`;
    const today = todayStr();
    setData((prev) => ({
      ...prev,
      events: [
        {
          id: newEvtId,
          name: v.name,
          startDate: today,
          endDate: today,
          location: v.location,
          boothFee: v.defaultBoothFee,
          startTime: v.defaultStartTime,
          endTime: v.defaultEndTime,
          state: v.state,
        },
        ...prev.events,
      ],
      expenses:
        autoLogFee && v.defaultBoothFee > 0
          ? [
              {
                id: `exp-fee-${nowId}`,
                date: today,
                expenseType: 'Booth Fee',
                description: `Automatic Booth Fee for ${v.name}`,
                amount: v.defaultBoothFee,
                eventId: newEvtId,
              },
              ...prev.expenses,
            ]
          : prev.expenses,
      mileage:
        autoLogMiles && v.defaultMiles > 0
          ? [
              {
                id: `mi-evt-${nowId}`,
                date: today,
                eventId: newEvtId,
                destination: `${v.name} (Round Trip)`,
                miles: v.defaultMiles,
                inProgress: false,
              },
              ...prev.mileage,
            ]
          : prev.mileage,
    }));
    setActiveSaleEventId(newEvtId);
    setQuickFlash(`Started ${v.name} for today!`);
    window.setTimeout(() => setQuickFlash(null), 2200);
  };

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evName.trim()) return;
    const fee = parseFloat(evFee) || 0;
    const nowId = Date.now();
    const newEvtId = `evt-${nowId}`;
    setData((prev) => ({
      ...prev,
      events: [
        {
          id: newEvtId,
          name: evName.trim(),
          startDate: evDate || todayStr(),
          endDate: evDate || todayStr(),
          location: evLoc.trim(),
          boothFee: fee,
          startTime: '',
          endTime: '',
          state: evState,
        },
        ...prev.events,
      ],
      expenses:
        autoLogFee && fee > 0
          ? [
              {
                id: `exp-fee-${nowId}`,
                date: evDate || todayStr(),
                expenseType: 'Booth Fee',
                description: `Automatic Booth Fee for ${evName.trim()}`,
                amount: fee,
                eventId: newEvtId,
              },
              ...prev.expenses,
            ]
          : prev.expenses,
    }));
    setEvName('');
    setEvLoc('');
    setEvFee('0');
  };

  // --- ASSETS STATE ---
  const [astName, setAstName] = useState('');
  const [astBrand, setAstBrand] = useState('');
  const [astSerial, setAstSerial] = useState('');
  const [astPrice, setAstPrice] = useState('');
  const [astDate, setAstDate] = useState(todayStr());
  const [astPhoto, setAstPhoto] = useState<string | undefined>(undefined);

  const handleAddAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!astName.trim()) return;
    setData((prev) => ({
      ...prev,
      assets: [
        {
          id: `ast-${Date.now()}`,
          datePurchased: astDate || todayStr(),
          toolName: astName.trim(),
          brandModel: astBrand.trim(),
          serialNumber: astSerial.trim(),
          purchasePrice: parseFloat(astPrice) || 0,
          status: 'Good',
          photoDataUrl: astPhoto,
        },
        ...prev.assets,
      ],
    }));
    setAstName('');
    setAstBrand('');
    setAstSerial('');
    setAstPrice('');
    setAstPhoto(undefined);
  };

  // --- PORTFOLIO STATE ---
  const [portName, setPortName] = useState('');
  const [portCat, setPortCat] = useState('Custom Furniture');
  const [portPrice, setPortPrice] = useState('');
  const [portDesc, setPortDesc] = useState('');
  const [portAvail, setPortAvail] = useState<PortfolioAvailability>('made-to-order');
  const [portPhoto, setPortPhoto] = useState<string | undefined>(undefined);
  const [editingPortId, setEditingPortId] = useState<string | null>(null);
  const [portDropActive, setPortDropActive] = useState<boolean>(false);
  const [portDropNotice, setPortDropNotice] = useState<string | null>(null);

  // --- CUSTOMER REVIEWS STATE ---
  const [revAuthor, setRevAuthor] = useState('');
  const [revLocation, setRevLocation] = useState('');
  const [revRating, setRevRating] = useState<number>(5);
  const [revItemName, setRevItemName] = useState('');
  const [revSource, setRevSource] = useState<NonNullable<CustomerReview['source']>>('Facebook');
  const [revDate, setRevDate] = useState(todayStr());
  const [revQuote, setRevQuote] = useState('');
  const [revPhoto, setRevPhoto] = useState<string | undefined>(undefined);
  const [pendingReviews, setPendingReviews] = useState<CustomerReview[]>([]);
  const [loadingPendingReviews, setLoadingPendingReviews] = useState(false);
  const [revDragOverTarget, setRevDragOverTarget] = useState<string | null>(null);
  const [showGalleryPicker, setShowGalleryPicker] = useState(false);
  const [revPhotoNotice, setRevPhotoNotice] = useState<string | null>(null);

  const pendingLoadedRef = useRef(false);
  useEffect(() => {
    if (pendingLoadedRef.current && subTab !== 'reviews') return;
    pendingLoadedRef.current = true;
    let active = true;
    if (subTab === 'reviews') setLoadingPendingReviews(true);
    loadPendingReviews()
      .then((list) => {
        if (active) setPendingReviews(list);
      })
      .finally(() => {
        if (active) setLoadingPendingReviews(false);
      });
    return () => {
      active = false;
    };
  }, [subTab]);

  // Support Ctrl+V image paste while on the Reviews tab
  useEffect(() => {
    if (subTab !== 'reviews') return;
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          try {
            const url = await compressPhotoToDataUrl(blob as File);
            setRevPhoto(url);
            setRevPhotoNotice('Pasted photo attached to the New Review form!');
          } catch {
            setRevPhotoNotice('Could not read pasted image.');
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [subTab]);

  const attachReviewPhotoUrl = (targetId: 'form' | string, url: string) => {
    if (targetId === 'form') {
      setRevPhoto(url);
      setRevPhotoNotice('Photo attached to the New Review form!');
    } else {
      setData((prev) => ({
        ...prev,
        reviews: (prev.reviews ?? []).map((x) => (x.id === targetId ? { ...x, photoDataUrl: url } : x)),
      }));
      setRevPhotoNotice('Photo attached to review!');
    }
  };

  const handleReviewPhotoDrop = async (e: React.DragEvent, targetId: 'form' | string) => {
    e.preventDefault();
    e.stopPropagation();
    setRevDragOverTarget(null);
    setRevPhotoNotice(null);

    // 1. Photo dragged directly from our Portfolio Gallery Tray
    const galleryDataUrl = e.dataTransfer.getData('application/x-shepscw-photo');
    if (galleryDataUrl) {
      attachReviewPhotoUrl(targetId, galleryDataUrl);
      return;
    }

    // 2. Local image file dragged from Explorer / OS gallery
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      try {
        const url = await compressPhotoToDataUrl(files[0]);
        attachReviewPhotoUrl(targetId, url);
      } catch {
        setRevPhotoNotice('Could not read that image file.');
      }
      return;
    }

    // 3. Image dragged from browser tab / Google Photos
    const html = e.dataTransfer.getData('text/html') || '';
    const srcMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    const imgUrl = srcMatch?.[1] || e.dataTransfer.getData('text/uri-list') || '';
    if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
      try {
        const res = await fetch(imgUrl, { mode: 'cors' });
        if (!res.ok) throw new Error('CORS blocked');
        const blob = await res.blob();
        if (!blob.type.startsWith('image/')) throw new Error('Not an image');
        const url = await compressPhotoToDataUrl(blob as File);
        attachReviewPhotoUrl(targetId, url);
        return;
      } catch {
        setRevPhotoNotice(
          'Browser blocked direct image drag (CORS) — right-click the photo → Copy Image, then press Ctrl+V right here!'
        );
        return;
      }
    }

    setRevPhotoNotice('Drop a photo from the Portfolio Gallery tray, a local image file, or paste with Ctrl+V.');
  };

  const handleApprovePendingReview = async (pr: CustomerReview) => {
    const published: CustomerReview = {
      ...pr,
      id: `rev-${Date.now()}`,
      source: pr.source || 'Website',
      date: pr.date || todayStr(),
    };
    setData((prev) => ({
      ...prev,
      reviews: [published, ...(prev.reviews ?? [])],
    }));
    setPendingReviews((prev) => prev.filter((x) => x.id !== pr.id));
    setQuickFlash('Review published to storefront!');
    window.setTimeout(() => setQuickFlash(null), 2200);
    try {
      await deletePendingReview(pr.id);
    } catch {
      // ignore cleanup errors; owner sync publishes the review
    }
  };

  const handleDismissPendingReview = async (id: string) => {
    setPendingReviews((prev) => prev.filter((x) => x.id !== id));
    try {
      await deletePendingReview(id);
    } catch {
      // ignore
    }
  };

  const handleAddReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!revAuthor.trim() || !revQuote.trim()) return;
    const item: CustomerReview = {
      id: `rev-${Date.now()}`,
      author: revAuthor.trim(),
      location: revLocation.trim() || undefined,
      rating: Math.max(1, Math.min(5, revRating)),
      itemName: revItemName.trim() || undefined,
      source: revSource,
      date: revDate || todayStr(),
      quote: revQuote.trim(),
      ...(revPhoto ? { photoDataUrl: revPhoto } : {}),
    };
    setData((prev) => ({
      ...prev,
      reviews: [item, ...(prev.reviews ?? [])],
    }));
    setRevAuthor('');
    setRevLocation('');
    setRevItemName('');
    setRevQuote('');
    setRevPhoto(undefined);
  };

  const attachOrCreatePortfolioImage = async (fileOrBlob: Blob, suggestedName?: string) => {
    const url = await compressPhotoToDataUrl(fileOrBlob as File);
    if (editingPortId) {
      setData((prev) => ({
        ...prev,
        portfolio: prev.portfolio.map((x) => (x.id === editingPortId ? { ...x, photoDataUrl: url } : x)),
      }));
      setPortDropNotice('Updated photo on selected portfolio item!');
      return;
    }
    if (portName.trim()) {
      setPortPhoto(url);
      setPortDropNotice('Photo attached — click + Add to save!');
      return;
    }
    const cleanTitle = (suggestedName || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    const newId = `port-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    setData((prev) => ({
      ...prev,
      portfolio: [
        {
          id: newId,
          itemName: cleanTitle || 'New Shop Piece',
          category: portCat,
          startingPrice: 0,
          description: '',
          photoDataUrl: url,
        },
        ...prev.portfolio,
      ],
    }));
    setEditingPortId(newId);
    setPortDropNotice('Photo added! Give it a name & price below, then click Done.');
  };

  // Support Ctrl+V paste from Google Photos / clipboard directly while on the Portfolio tab
  useEffect(() => {
    if (subTab !== 'portfolio') return;
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          try {
            await attachOrCreatePortfolioImage(blob, 'New Shop Piece');
          } catch {
            setPortDropNotice('Could not read pasted image.');
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, editingPortId, portName, portCat]);

  const handlePortfolioDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setPortDropActive(false);
    setPortDropNotice(null);

    // 1. Local files dragged from Windows Explorer / Desktop
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      for (const f of files) {
        await attachOrCreatePortfolioImage(f, f.name);
      }
      return;
    }

    // 2. Image dragged directly from a browser tab (e.g. Google Photos)
    const html = e.dataTransfer.getData('text/html') || '';
    const srcMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    const imgUrl = srcMatch?.[1] || e.dataTransfer.getData('text/uri-list') || '';
    if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
      try {
        const res = await fetch(imgUrl, { mode: 'cors' });
        if (!res.ok) throw new Error('CORS blocked');
        const blob = await res.blob();
        if (!blob.type.startsWith('image/')) throw new Error('Not an image');
        await attachOrCreatePortfolioImage(blob, 'New Shop Piece');
        return;
      } catch {
        setPortDropNotice(
          'Google Photos blocks direct browser drag — right-click the photo in Google Photos → Copy Image, then press Ctrl+V right here!'
        );
        return;
      }
    }

    setPortDropNotice('Drop an image file here, or Copy Image in Google Photos and press Ctrl+V.');
  };

  const handleAddPortfolio = (e: React.FormEvent) => {
    e.preventDefault();
    if (!portName.trim()) return;
    setData((prev) => ({
      ...prev,
      portfolio: [
        {
          id: `port-${Date.now()}`,
          itemName: portName.trim(),
          category: portCat,
          startingPrice: parseFloat(portPrice) || 0,
          description: portDesc.trim(),
          availability: portAvail,
          photoDataUrl: portPhoto,
        },
        ...prev.portfolio,
      ],
    }));
    setPortName('');
    setPortPrice('');
    setPortDesc('');
    setPortPhoto(undefined);
  };

  // --- CSV / PASTE IMPORT & BULK PHOTO MATCHER STATE ---
  const [importLog, setImportLog] = useState<string[]>([]);
  const [pasteKind, setPasteKind] = useState<SheetImportKind>('events');
  const [pasteText, setPasteText] = useState<string>('');
  const [isMatchingPhotos, setIsMatchingPhotos] = useState<boolean>(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [taxYear, setTaxYear] = useState<string>(() => String(new Date().getFullYear()));

  const taxYears = useMemo(() => {
    const s = new Set<string>([String(new Date().getFullYear())]);
    data.sales.forEach((x) => x.date && s.add(x.date.slice(0, 4)));
    data.expenses.forEach((x) => x.date && s.add(x.date.slice(0, 4)));
    data.mileage.forEach((x) => x.date && s.add(x.date.slice(0, 4)));
    return ['All', ...Array.from(s).sort((a, b) => b.localeCompare(a))];
  }, [data]);

  const handleBulkMatchPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsMatchingPhotos(true);

    // Build lookup maps by exact record ID (AppSheet filenames always start with "<ID>.", e.g. "39b14776.Photo.205310.jpg")
    const saleIds = new Set(data.sales.map((s) => s.id.toLowerCase()));
    const expIds = new Set(data.expenses.map((e) => e.id.toLowerCase()));
    const assetIds = new Set(data.assets.map((a) => a.id.toLowerCase()));
    const portIds = new Set(data.portfolio.map((p) => p.id.toLowerCase()));

    const matchedSales = new Map<string, string>();
    const matchedExp = new Map<string, string>();
    const matchedAssets = new Map<string, string>();
    const matchedPort = new Map<string, string>();
    let unmatched = 0;

    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      // Extract ID prefix before the first dot (e.g., "39b14776.Photo.205310.jpg" -> "39b14776")
      const idPrefix = file.name.split('.')[0].trim().toLowerCase();
      if (!idPrefix) {
        unmatched++;
        continue;
      }

      const targetSale = saleIds.has(idPrefix);
      const targetExp = expIds.has(idPrefix);
      const targetAsset = assetIds.has(idPrefix);
      const targetPort = portIds.has(idPrefix);

      if (!targetSale && !targetExp && !targetAsset && !targetPort) {
        unmatched++;
        continue;
      }

      try {
        const compressed = await compressPhotoToDataUrl(file, 800, 0.72);
        if (targetSale) matchedSales.set(idPrefix, compressed);
        if (targetExp) matchedExp.set(idPrefix, compressed);
        if (targetAsset) matchedAssets.set(idPrefix, compressed);
        if (targetPort) matchedPort.set(idPrefix, compressed);
      } catch {
        unmatched++;
      }
    }

    const totalMatched = matchedSales.size + matchedExp.size + matchedAssets.size + matchedPort.size;

    if (totalMatched > 0) {
      setData((prev) => ({
        ...prev,
        sales: prev.sales.map((s) => {
          const url = matchedSales.get(s.id.toLowerCase());
          return url ? { ...s, photoDataUrl: url } : s;
        }),
        expenses: prev.expenses.map((e) => {
          const url = matchedExp.get(e.id.toLowerCase());
          return url ? { ...e, receiptPhotoDataUrl: url } : e;
        }),
        assets: prev.assets.map((a) => {
          const url = matchedAssets.get(a.id.toLowerCase());
          return url ? { ...a, photoDataUrl: url } : a;
        }),
        portfolio: prev.portfolio.map((p) => {
          const url = matchedPort.get(p.id.toLowerCase());
          return url ? { ...p, photoDataUrl: url } : p;
        }),
      }));
    }

    const parts: string[] = [];
    if (matchedPort.size) parts.push(`${matchedPort.size} Portfolio`);
    if (matchedAssets.size) parts.push(`${matchedAssets.size} Assets`);
    if (matchedSales.size) parts.push(`${matchedSales.size} Sales`);
    if (matchedExp.size) parts.push(`${matchedExp.size} Receipts`);

    setImportLog((logs) => [
      `[PHOTOS] Matched ${totalMatched} photo(s)${parts.length ? ` (${parts.join(', ')})` : ''}${
        unmatched > 0 ? ` • ${unmatched} unmatched` : ''
      }.`,
      ...logs.slice(0, 9),
    ]);
    setIsMatchingPhotos(false);
  };

  const handlePasteImport = () => {
    if (!pasteText.trim()) return;
    setData((prev) => {
      const res = importSheetCsv(pasteKind, pasteText, prev);
      setImportLog((logs) => [`[${pasteKind.toUpperCase()}] ${res.notes}`, ...logs.slice(0, 9)]);
      return res.next;
    });
    setPasteText('');
  };

  const handleCsvFile = (kind: SheetImportKind, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setData((prev) => {
        const res = importSheetCsv(kind, text, prev);
        setImportLog((logs) => [`[${kind.toUpperCase()}] ${res.notes}`, ...logs.slice(0, 9)]);
        return res.next;
      });
    };
    reader.readAsText(file);
  };

  // Expense summary by type
  const expTotalsByType = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data.expenses) m.set(e.expenseType, (m.get(e.expenseType) || 0) + e.amount);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [data.expenses]);

  const TABS: { id: BusinessSubTab; label: string; count?: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'sales', label: 'Sales', count: data.sales.length, icon: DollarSign },
    { id: 'expenses', label: 'Expenses', count: data.expenses.length, icon: Receipt },
    { id: 'mileage', label: 'Mileage', count: data.mileage.length, icon: Car },
    { id: 'events', label: 'Events', count: data.events.length, icon: Calendar },
    { id: 'assets', label: 'Assets', count: data.assets.length, icon: Wrench },
    { id: 'portfolio', label: 'Portfolio', count: data.portfolio.length, icon: Images },
    { id: 'reviews', label: 'Reviews', count: (data.reviews ?? []).length, icon: Star },
    { id: 'import', label: 'Import / Tax CSV', icon: Upload },
  ];

  return (
    <div className="flex-1 bg-zinc-950 text-zinc-100 p-4 md:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Sub-Nav Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div className="flex flex-wrap gap-1.5">
            {TABS.map(({ id, label, count, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                  subTab === id
                    ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
                {typeof count === 'number' && (
                  <span className="text-[10px] px-1.5 rounded-full bg-zinc-800 text-zinc-300">{count}</span>
                )}
                {id === 'reviews' && pendingReviews.length > 0 && (
                  <span className="text-[10px] px-1.5 rounded-full bg-amber-500 text-zinc-950 font-bold">
                    +{pendingReviews.length} pending
                  </span>
                )}
              </button>
            ))}
          </div>
          {quickFlash && (
            <span className="text-xs px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> {quickFlash}
            </span>
          )}
        </div>

        {/* ==================== 1. SALES TAB ==================== */}
        {subTab === 'sales' && (
          <div className="space-y-5">
            {/* Market Day 1-Tap Quick Sale Strip */}
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-amber-500/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Zap className="w-4 h-4" />
                    Market Day 1-Tap Quick Sale
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingQuickSales((v) => !v)}
                    className="px-2 py-0.5 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10px] font-semibold text-zinc-200"
                  >
                    {editingQuickSales ? 'Done Editing' : 'Edit Prices / Buttons'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={activeSaleEventId}
                    onChange={(e) => {
                      userPickedEventRef.current = true;
                      setActiveSaleEventId(e.target.value);
                    }}
                    className="bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs text-zinc-200 max-w-[260px]"
                  >
                    <option value="direct-me">Direct / Custom Order (ME — 5.5% Tax)</option>
                    <option value="direct-nh">Direct / Custom Order (NH — No Tax)</option>
                    <option value="direct-shipped">Direct / Shipped Out-of-State (No ME Tax)</option>
                    <option value="">Direct / Unassigned</option>
                    {data.events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name} ({ev.startDate}) {ev.state ? `[${ev.state}]` : ''}
                      </option>
                    ))}
                  </select>
                  <div className="inline-flex rounded-lg border border-zinc-700 overflow-hidden text-xs">
                    {['Cash', 'Venmo', 'Card'].map((pm) => (
                      <button
                        key={pm}
                        type="button"
                        onClick={() => setQuickPayMethod(pm)}
                        className={`px-2.5 py-1 font-semibold ${
                          quickPayMethod === pm ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-950 text-zinc-400'
                        }`}
                      >
                        {pm}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {editingQuickSales ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                    {data.quickSales.map((qs) => (
                      <div
                        key={qs.id}
                        className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={qs.label}
                          onChange={(e) =>
                            setData((p) => ({
                              ...p,
                              quickSales: p.quickSales.map((x) =>
                                x.id === qs.id ? { ...x, label: e.target.value } : x
                              ),
                            }))
                          }
                          className="flex-1 min-w-0 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-zinc-100"
                        />
                        <div className="flex items-center gap-0.5 shrink-0">
                          <span className="text-zinc-500">$</span>
                          <NumericInput
                            min={0}
                            decimals={2}
                            value={qs.price}
                            onChange={(val) =>
                              setData((p) => ({
                                ...p,
                                quickSales: p.quickSales.map((x) => (x.id === qs.id ? { ...x, price: val } : x)),
                              }))
                            }
                            className="w-14 text-right font-mono bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-emerald-400"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setData((p) => ({
                              ...p,
                              quickSales: p.quickSales.filter((x) => x.id !== qs.id),
                            }))
                          }
                          className="p-1 text-zinc-500 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setData((p) => ({
                        ...p,
                        quickSales: [
                          ...p.quickSales,
                          { id: `qs-${Date.now()}`, label: 'New Item', category: 'Other', price: 20 },
                        ],
                      }))
                    }
                    className="px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Quick-Sale Button
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                  {data.quickSales.map((qs) => (
                    <button
                      key={qs.id}
                      type="button"
                      onClick={() => handleQuickSale(qs.label, qs.category, qs.price)}
                      className="p-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 hover:border-amber-500/60 text-left transition-colors"
                    >
                      <div className="text-xs font-bold text-white truncate">{qs.label}</div>
                      <div className="text-xs font-mono text-emerald-400 font-semibold">${qs.price}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Custom Sale Form */}
            <form
              onSubmit={handleAddSale}
              className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Date</label>
                <input
                  type="date"
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[10px] text-zinc-400 mb-1">Item Description</label>
                <input
                  type="text"
                  required
                  value={saleDesc}
                  onChange={(e) => setSaleDesc(e.target.value)}
                  placeholder="e.g. Custom camping sign"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Category</label>
                <select
                  value={saleCat}
                  onChange={(e) => setSaleCat(e.target.value)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                >
                  {['Signs', 'Bowls', 'Cutting Boards', 'Custom Furniture', 'Other'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Price ($)</label>
                <input
                  type="number"
                  step={0.01}
                  required
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                  placeholder="40.00"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div className="sm:col-span-2 flex gap-1.5">
                <PhotoPickerButtons hasPhoto={Boolean(salePhoto)} onPhoto={setSalePhoto} label="Sale Photo" />
                <button
                  type="submit"
                  className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </div>
            </form>

            {/* Sales Table */}
            <div className="rounded-2xl border border-zinc-800 overflow-hidden bg-zinc-900/40">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400 uppercase text-[10px] border-b border-zinc-800">
                    <tr>
                      <th className="p-3">Date</th>
                      <th className="p-3">Event / Market</th>
                      <th className="p-3">Item</th>
                      <th className="p-3">Category</th>
                      <th className="p-3">Payment</th>
                      <th className="p-3 text-right">Price</th>
                      <th className="p-3 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80">
                    {data.sales.map((s) => {
                      const currentSaleTarget = s.eventId
                        ? s.eventId
                        : s.marketLocation === 'Custom Orders - ME'
                        ? 'direct-me'
                        : s.marketLocation === 'Custom Orders - NH'
                        ? 'direct-nh'
                        : s.marketLocation === 'Custom Orders - Out-of-State (Shipped)'
                        ? 'direct-shipped'
                        : s.marketLocation && s.marketLocation !== 'Direct Sale'
                        ? '__custom__'
                        : '';
                      return (
                      <tr key={s.id} className="hover:bg-zinc-900/60">
                        <td className="p-3 font-mono text-zinc-400 whitespace-nowrap">{s.date}</td>
                        <td className="p-3 text-zinc-300">
                          <select
                            value={currentSaleTarget}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '__custom__') return;
                              const target = resolveSaleTarget(val);
                              setData((p) => ({
                                ...p,
                                sales: p.sales.map((x) =>
                                  x.id === s.id
                                    ? { ...x, eventId: target.eventId, marketLocation: target.marketLocation }
                                    : x
                                ),
                              }));
                            }}
                            className="bg-zinc-950/80 border border-zinc-800 hover:border-zinc-600 rounded px-2 py-1 text-xs text-zinc-200 max-w-[210px]"
                            title="Change event or ME/NH tax state for this sale"
                          >
                            {currentSaleTarget === '__custom__' && (
                              <option value="__custom__">{s.marketLocation}</option>
                            )}
                            <option value="direct-me">Custom Orders - ME (5.5%)</option>
                            <option value="direct-nh">Custom Orders - NH (No Tax)</option>
                            <option value="direct-shipped">Custom Orders - Shipped Out-of-State (No Tax)</option>
                            <option value="">Direct / Unassigned</option>
                            {data.events.map((ev) => (
                              <option key={ev.id} value={ev.id}>
                                {ev.name} ({ev.startDate}) {ev.state ? `[${ev.state}]` : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3 font-medium text-white flex items-center gap-2">
                          {s.photoDataUrl && (
                            <img
                              src={s.photoDataUrl}
                              alt=""
                              onClick={() => setLightboxPhoto(s.photoDataUrl!)}
                              className="w-8 h-8 rounded object-cover border border-zinc-700 cursor-pointer hover:border-amber-400 shrink-0"
                              title="Click to view full photo"
                            />
                          )}
                          {s.itemDescription}
                        </td>
                        <td className="p-3 text-zinc-400">{s.category}</td>
                        <td className="p-3 text-zinc-300">
                          <select
                            value={s.paymentMethod || 'Cash'}
                            onChange={(e) => {
                              const pm = e.target.value;
                              setData((p) => ({
                                ...p,
                                sales: p.sales.map((x) => (x.id === s.id ? { ...x, paymentMethod: pm } : x)),
                              }));
                            }}
                            className="bg-zinc-950/80 border border-zinc-800 hover:border-zinc-600 rounded px-2 py-1 text-xs text-zinc-200 cursor-pointer"
                            title="Change payment method for this sale"
                          >
                            {!['Cash', 'Venmo', 'Card', 'Check', 'Other'].includes(s.paymentMethod || 'Cash') && (
                              <option value={s.paymentMethod}>{s.paymentMethod}</option>
                            )}
                            <option value="Cash">Cash</option>
                            <option value="Venmo">Venmo</option>
                            <option value="Card">Card</option>
                            <option value="Check">Check</option>
                            <option value="Other">Other</option>
                          </select>
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-emerald-400">${s.price.toFixed(2)}</td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => setData((p) => ({ ...p, sales: p.sales.filter((x) => x.id !== s.id) }))}
                            className="text-zinc-500 hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                    {data.sales.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-zinc-500">
                          No sales logged yet—use the 1-Tap Quick Sale buttons above or import your Sales CSV!
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 2. EXPENSES TAB ==================== */}
        {subTab === 'expenses' && (
          <div className="space-y-5">
            {/* Category Breakdown Pills */}
            {expTotalsByType.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {expTotalsByType.map(([type, amt]) => (
                  <div
                    key={type}
                    className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs flex items-center gap-2"
                  >
                    <span className="text-zinc-400">{type}</span>
                    <span className="font-mono font-bold text-red-400">${amt.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleAddExpense}
              className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-zinc-400 mb-1">Date</label>
                  <input
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-zinc-400 mb-1">Expense Type</label>
                  <select
                    value={expType}
                    onChange={(e) => setExpType(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                  >
                    {['Materials', 'Booth Fee', 'Tools', 'Shipping', 'Marketing', 'Other'].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[10px] text-zinc-400 mb-1">Description</label>
                  <input
                    type="text"
                    required
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder="e.g. Spar urethane, Jet drum sander"
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-zinc-400 mb-1">Event (Optional)</label>
                  <select
                    value={expEventId}
                    onChange={(e) => setExpEventId(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                  >
                    <option value="">General Shop</option>
                    {data.events.map((ev) => (
                      <option key={ev.id} value={ev.id}>{ev.name} ({ev.startDate})</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[10px] text-zinc-400 mb-1">Amount $</label>
                  <input
                    type="number"
                    step={0.01}
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono"
                  />
                </div>
                <div className="sm:col-span-2 flex gap-1.5">
                  <PhotoPickerButtons
                    hasPhoto={Boolean(expReceipt)}
                    onPhoto={setExpReceipt}
                    label="Receipt / Tool Photo"
                  />
                  <button
                    type="submit"
                    className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>
              </div>

              {expReceipt && (
                <div className="flex items-center gap-3 p-2 rounded-xl bg-zinc-950/70 border border-emerald-500/30">
                  <img
                    src={expReceipt}
                    alt="Receipt preview"
                    onClick={() => setLightboxPhoto(expReceipt)}
                    className="w-10 h-10 rounded-lg object-cover border border-zinc-700 cursor-pointer hover:border-amber-400 shrink-0"
                    title="Click to view receipt preview"
                  />
                  <span className="text-xs text-emerald-300 font-medium flex-1">Receipt photo attached</span>
                  <button
                    type="button"
                    onClick={() => setExpReceipt(undefined)}
                    className="px-2 py-1 rounded-lg text-[11px] text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/30"
                  >
                    Remove
                  </button>
                </div>
              )}

              {/* Zero Double-Entry: Tools Expense -> Also Add to Assets! */}
              {expType === 'Tools' && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-amber-200 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoAddAsset}
                      onChange={(e) => setAlsoAddAsset(e.target.checked)}
                      className="rounded accent-amber-500"
                    />
                    Also add to Shop Assets (no double entry!)
                  </label>
                  {alsoAddAsset && (
                    <>
                      <input
                        type="text"
                        value={assetBrand}
                        onChange={(e) => setAssetBrand(e.target.value)}
                        placeholder="Brand/Model (e.g. Jet 16/32)"
                        className="rounded bg-zinc-950 border border-zinc-800 px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={assetSerial}
                        onChange={(e) => setAssetSerial(e.target.value)}
                        placeholder="Serial Number"
                        className="rounded bg-zinc-950 border border-zinc-800 px-2 py-1 text-xs font-mono"
                      />
                    </>
                  )}
                </div>
              )}
            </form>

            <div className="rounded-2xl border border-zinc-800 overflow-hidden bg-zinc-900/40">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400 uppercase text-[10px] border-b border-zinc-800">
                    <tr>
                      <th className="p-3">Date</th>
                      <th className="p-3">Type</th>
                      <th className="p-3">Description</th>
                      <th className="p-3">Event</th>
                      <th className="p-3 text-right">Amount</th>
                      <th className="p-3 w-16"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80">
                    {data.expenses.map((ex) => (
                      <tr key={ex.id} className="hover:bg-zinc-900/60">
                        <td className="p-3 font-mono text-zinc-400 whitespace-nowrap">{ex.date}</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-200 text-[11px]">{ex.expenseType}</span>
                        </td>
                        <td className="p-3 text-white flex items-center gap-2">
                          {ex.receiptPhotoDataUrl && (
                            <img
                              src={ex.receiptPhotoDataUrl}
                              alt=""
                              onClick={() => setLightboxPhoto(ex.receiptPhotoDataUrl!)}
                              className="w-8 h-8 rounded object-cover border border-zinc-700 cursor-pointer hover:border-amber-400 shrink-0"
                              title="Click to view receipt"
                            />
                          )}
                          {ex.description}
                        </td>
                        <td className="p-3 text-zinc-400">{ex.eventId ? resolveEventLabel(ex.eventId) : '—'}</td>
                        <td className="p-3 text-right font-mono font-bold text-red-400">${ex.amount.toFixed(2)}</td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <PhotoPickerTrigger
                              title={ex.receiptPhotoDataUrl ? 'Replace receipt photo' : 'Attach receipt photo'}
                              className="p-1 rounded hover:bg-zinc-800 flex items-center justify-center"
                              onPhoto={(url) =>
                                setData((p) => ({
                                  ...p,
                                  expenses: p.expenses.map((x) =>
                                    x.id === ex.id ? { ...x, receiptPhotoDataUrl: url } : x
                                  ),
                                }))
                              }
                            >
                              <Camera
                                className={`w-3.5 h-3.5 ${
                                  ex.receiptPhotoDataUrl ? 'text-emerald-400' : 'text-zinc-500 hover:text-amber-400'
                                }`}
                              />
                            </PhotoPickerTrigger>
                            <button
                              type="button"
                              onClick={() => setData((p) => ({ ...p, expenses: p.expenses.filter((x) => x.id !== ex.id) }))}
                              className="text-zinc-500 hover:text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 3. MILEAGE TAB ==================== */}
        {subTab === 'mileage' && (
          <div className="space-y-5">
            {/* 1-Tap Saved Round-Trips + IRS Rate */}
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
                  1-Tap Saved Round-Trip Destinations
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-zinc-400">IRS Rate ($/mi):</span>
                  <NumericInput
                    min={0}
                    decimals={2}
                    value={data.irsMileageRate}
                    onChange={(val) => setData((p) => ({ ...p, irsMileageRate: val }))}
                    className="w-16 rounded bg-zinc-950 border border-zinc-700 px-2 py-0.5 font-mono text-emerald-400"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {data.venues
                  .filter((v) => v.defaultMiles > 0)
                  .map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleQuickSavedTrip(v)}
                      className="px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
                    >
                      <Car className="w-3.5 h-3.5 text-sky-400" />
                      {v.name} <span className="font-mono text-sky-300">({v.defaultMiles} mi)</span>
                    </button>
                  ))}
              </div>
            </div>

            {/* Log Odometer or Direct Miles */}
            <form
              onSubmit={handleAddMileage}
              className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Date</label>
                <input type="date" value={miDate} onChange={(e) => setMiDate(e.target.value)} className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5" />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-zinc-400 mb-1">Destination / Purpose</label>
                <input type="text" value={miDest} onChange={(e) => setMiDest(e.target.value)} placeholder="e.g. Lumberyard run" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Start Odo</label>
                <input type="number" value={miStart} onChange={(e) => setMiStart(e.target.value)} placeholder="195124" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">End Odo (opt.)</label>
                <input type="number" value={miEnd} onChange={(e) => setMiEnd(e.target.value)} placeholder="Leave blank if out" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[10px] text-zinc-400 mb-1">Or Miles</label>
                <input type="number" step={0.1} value={miDirect} onChange={(e) => setMiDirect(e.target.value)} placeholder="21" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold flex items-center justify-center gap-1">
                  <Plus className="w-4 h-4" /> Log Trip
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-zinc-800 overflow-hidden bg-zinc-900/40">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400 uppercase text-[10px] border-b border-zinc-800">
                    <tr>
                      <th className="p-3">Date</th>
                      <th className="p-3">Event / Destination</th>
                      <th className="p-3">Odometer</th>
                      <th className="p-3 text-right">Miles</th>
                      <th className="p-3 text-right">Deduction</th>
                      <th className="p-3 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80">
                    {data.mileage.map((m) => (
                      <tr key={m.id} className="hover:bg-zinc-900/60">
                        <td className="p-3 font-mono text-zinc-400">{m.date}</td>
                        <td className="p-3 text-zinc-200">{resolveEventLabel(m.eventId, m.destination)}</td>
                        <td className="p-3 font-mono text-zinc-400">
                          {m.inProgress && m.startOdometer ? (
                            <div className="flex items-center gap-1.5">
                              <span>{m.startOdometer} →</span>
                              <input
                                type="number"
                                placeholder="End odo"
                                value={finishEndMap[m.id] || ''}
                                onChange={(e) => setFinishEndMap((prev) => ({ ...prev, [m.id]: e.target.value }))}
                                className="w-24 rounded bg-zinc-950 border border-amber-500/60 px-1.5 py-0.5 text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleFinishTrip(m.id, m.startOdometer!)}
                                className="px-2 py-0.5 rounded bg-amber-500 text-zinc-950 font-bold text-[10px]"
                              >
                                Finish
                              </button>
                            </div>
                          ) : m.startOdometer && m.endOdometer ? (
                            `${m.startOdometer} → ${m.endOdometer}`
                          ) : (
                            'Direct entry'
                          )}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-sky-400">
                          {m.inProgress ? <span className="text-amber-400">In Progress</span> : `${m.miles} mi`}
                        </td>
                        <td className="p-3 text-right font-mono text-emerald-400">
                          {m.inProgress ? '—' : `$${(m.miles * data.irsMileageRate).toFixed(2)}`}
                        </td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => setData((p) => ({ ...p, mileage: p.mileage.filter((x) => x.id !== m.id) }))}
                            className="text-zinc-500 hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 4. EVENTS & SAVED VENUES TAB ==================== */}
        {subTab === 'events' && (
          <div className="space-y-5">
            {/* 1-Tap Start Market Day from Saved Venues */}
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-amber-500/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    1-Tap Start Market Day (Saved Venues)
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Creates today&apos;s event without re-typing recurring markets like Fryeburg Farmers Market!
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-zinc-300">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={autoLogFee} onChange={(e) => setAutoLogFee(e.target.checked)} className="rounded accent-amber-500" />
                    Auto-log Booth Fee
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={autoLogMiles} onChange={(e) => setAutoLogMiles(e.target.checked)} className="rounded accent-amber-500" />
                    Auto-log Round-Trip Miles
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {data.venues.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => startMarketDayFromVenue(v)}
                    className="p-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 hover:border-amber-500/60 text-left transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{v.name}</span>
                      {v.state && <span className="text-[10px] px-1.5 rounded bg-zinc-800 text-amber-300">{v.state}</span>}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Fee: ${v.defaultBoothFee} • {v.defaultMiles > 0 ? `${v.defaultMiles} mi RT` : 'No travel'}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Add One-Off Event */}
            <form
              onSubmit={handleAddEvent}
              className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-zinc-400 mb-1">Event Name</label>
                <input type="text" required value={evName} onChange={(e) => setEvName(e.target.value)} placeholder="e.g. Harvest Hills Craft Show" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Date</label>
                <input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5" />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-zinc-400 mb-1">Location</label>
                <input type="text" value={evLoc} onChange={(e) => setEvLoc(e.target.value)} placeholder="Fryeburg, ME" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[10px] text-zinc-400 mb-1">State</label>
                <select value={evState} onChange={(e) => setEvState(e.target.value as UsState)} className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-1.5 py-1.5">
                  <option value="ME">ME</option>
                  <option value="NH">NH</option>
                  <option value="">—</option>
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[10px] text-zinc-400 mb-1">Fee $</label>
                <input type="number" value={evFee} onChange={(e) => setEvFee(e.target.value)} className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold flex items-center justify-center gap-1">
                  <Plus className="w-4 h-4" /> Add Event
                </button>
              </div>
            </form>

            {/* Craft Fair Packing Checklist */}
            <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold uppercase tracking-wider text-sky-400">
                    Craft Fair Packing Checklist ({packItems.filter((i) => i.done).length}/{packItems.length} packed)
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Check off gear as you load the truck—hit Reset before the next show!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPackItems((prev) => prev.map((x) => ({ ...x, done: false })))}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] text-zinc-200 font-medium"
                >
                  Reset All for Next Show
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {packItems.map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${
                      item.done
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-zinc-400 line-through'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-200'
                    }`}
                  >
                    <label className="flex items-center gap-2 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() =>
                          setPackItems((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x))
                          )
                        }
                        className="rounded accent-emerald-500"
                      />
                      <span>{item.text}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setPackItems((prev) => prev.filter((x) => x.id !== item.id))}
                      className="text-zinc-600 hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newPackText}
                  onChange={(e) => setNewPackText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newPackText.trim()) {
                      e.preventDefault();
                      setPackItems((prev) => [...prev, { id: `pk-${Date.now()}`, text: newPackText.trim(), done: false }]);
                      setNewPackText('');
                    }
                  }}
                  placeholder="Add item (e.g. Extra Keychain Rack)..."
                  className="flex-1 rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1 text-xs focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newPackText.trim()) return;
                    setPackItems((prev) => [...prev, { id: `pk-${Date.now()}`, text: newPackText.trim(), done: false }]);
                    setNewPackText('');
                  }}
                  className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-semibold"
                >
                  + Add
                </button>
              </div>
            </div>

            {/* Events List with Per-Event Profit */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.events.map((ev) => {
                const evSales = data.sales.filter((s) => s.eventId === ev.id).reduce((sum, s) => sum + s.price, 0);
                const net = evSales - (ev.boothFee || 0);
                return (
                  <div key={ev.id} className="p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-white flex items-center gap-2">
                        <span className="truncate">{ev.name}</span>
                        {ev.state && <span className="text-[10px] px-1.5 rounded bg-zinc-800 text-amber-300">{ev.state}</span>}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {ev.startDate} {ev.location ? `• ${ev.location}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono">
                        <div className="text-emerald-400 font-bold">${evSales.toFixed(0)} sales</div>
                        <div className="text-[10px] text-zinc-400">Fee ${ev.boothFee} • Net ${net.toFixed(0)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setData((p) => ({ ...p, events: p.events.filter((x) => x.id !== ev.id) }))}
                        className="text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== 5. ASSETS TAB ==================== */}
        {subTab === 'assets' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddAsset}
              className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-zinc-400 mb-1">Tool Name</label>
                <input type="text" required value={astName} onChange={(e) => setAstName(e.target.value)} placeholder="e.g. Drum sander" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Brand / Model</label>
                <input type="text" value={astBrand} onChange={(e) => setAstBrand(e.target.value)} placeholder="Jet" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Serial #</label>
                <input type="text" value={astSerial} onChange={(e) => setAstSerial(e.target.value)} placeholder="08507" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Date Purchased</label>
                <input type="date" value={astDate} onChange={(e) => setAstDate(e.target.value)} className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5" />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[10px] text-zinc-400 mb-1">Price $</label>
                <input type="number" value={astPrice} onChange={(e) => setAstPrice(e.target.value)} placeholder="600" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-2 flex gap-1.5">
                <PhotoPickerButtons hasPhoto={Boolean(astPhoto)} onPhoto={setAstPhoto} label="Tool Photo" />
                <button type="submit" className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold">
                  + Add
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {data.assets.map((a) => (
                <div key={a.id} className="p-3.5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex gap-3 items-center">
                  <PhotoPickerTrigger
                    title="Add or replace tool photo"
                    className="w-16 h-16 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden flex items-center justify-center shrink-0 cursor-pointer hover:border-amber-500/60"
                    onPhoto={(url) =>
                      setData((p) => ({
                        ...p,
                        assets: p.assets.map((x) => (x.id === a.id ? { ...x, photoDataUrl: url } : x)),
                      }))
                    }
                  >
                    {a.photoDataUrl ? (
                      <img src={a.photoDataUrl} alt={a.toolName} className="w-full h-full object-cover" />
                    ) : (
                      <Camera className="w-5 h-5 text-zinc-600" />
                    )}
                  </PhotoPickerTrigger>
                  <div className="flex-1 min-w-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white truncate">{a.toolName}</span>
                      <span className="font-mono font-bold text-amber-400">${a.purchasePrice.toFixed(2)}</span>
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {a.brandModel || '—'} {a.serialNumber ? `• SN: ${a.serialNumber}` : ''}
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <select
                        value={a.status}
                        onChange={(e) =>
                          setData((p) => ({
                            ...p,
                            assets: p.assets.map((x) =>
                              x.id === a.id ? { ...x, status: e.target.value as AssetStatus } : x
                            ),
                          }))
                        }
                        className="bg-zinc-950 border border-zinc-800 rounded px-1.5 py-0.5 text-[10px] text-zinc-300"
                      >
                        <option value="Good">Good</option>
                        <option value="Needs Repair">Needs Repair</option>
                        <option value="Sold">Sold</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setData((p) => ({ ...p, assets: p.assets.filter((x) => x.id !== a.id) }))}
                        className="text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== 6. PORTFOLIO TAB ==================== */}
        {subTab === 'portfolio' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddPortfolio}
              className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Item Name</label>
                <input type="text" required value={portName} onChange={(e) => setPortName(e.target.value)} placeholder="e.g. Custom Chess Table" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Category</label>
                <select value={portCat} onChange={(e) => setPortCat(e.target.value)} className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5">
                  {['Custom Furniture', 'Custom Signs', 'Cutting Boards', 'Laser / Ornaments', 'Other'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Starting Price $</label>
                <input type="number" value={portPrice} onChange={(e) => setPortPrice(e.target.value)} placeholder="350" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Availability</label>
                <select
                  value={portAvail}
                  onChange={(e) => setPortAvail(e.target.value as PortfolioAvailability)}
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                >
                  <option value="made-to-order">Made to Order</option>
                  <option value="available">Available Now</option>
                  <option value="sold">Sold</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-zinc-400 mb-1">Description</label>
                <input type="text" value={portDesc} onChange={(e) => setPortDesc(e.target.value)} placeholder="Maple and Walnut..." className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-2 flex gap-1.5">
                <PhotoPickerButtons hasPhoto={Boolean(portPhoto)} onPhoto={setPortPhoto} label="Portfolio Photo" />
                <button type="submit" className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold">
                  + Add
                </button>
              </div>
            </form>

            {/* Drag & Drop / Google Photos Paste Bar */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setPortDropActive(true);
              }}
              onDragLeave={() => setPortDropActive(false)}
              onDrop={(e) => void handlePortfolioDrop(e)}
              className={`p-3.5 rounded-2xl border-2 border-dashed text-center text-xs transition-colors ${
                portDropActive
                  ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                  : 'border-zinc-700/80 bg-zinc-900/40 text-zinc-400'
              }`}
            >
              <div className="font-semibold text-zinc-200">
                Drag &amp; drop photos here — or in Google Photos, right-click → <span className="text-amber-300">Copy Image</span> and press <span className="font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-amber-300">Ctrl+V</span>
              </div>
              {portDropNotice && (
                <div className="mt-1.5 text-[11px] text-amber-300 font-medium">{portDropNotice}</div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.portfolio.map((p) => (
                <div key={p.id} className="rounded-2xl bg-zinc-900/70 border border-zinc-800 overflow-hidden flex flex-col">
                  <PhotoPickerTrigger
                    title="Add or replace portfolio photo"
                    className="h-44 w-full bg-zinc-950 flex items-center justify-center cursor-pointer relative group"
                    onPhoto={(url) =>
                      setData((prev) => ({
                        ...prev,
                        portfolio: prev.portfolio.map((x) => (x.id === p.id ? { ...x, photoDataUrl: url } : x)),
                      }))
                    }
                  >
                    {p.photoDataUrl ? (
                      <img src={p.photoDataUrl} alt={p.itemName} className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-center text-zinc-600 text-xs space-y-1">
                        <Camera className="w-6 h-6 mx-auto" />
                        <span>Click to add photo</span>
                      </div>
                    )}
                  </PhotoPickerTrigger>
                  <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between text-xs">
                    {editingPortId === p.id ? (
                      <div className="space-y-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Item Name</label>
                          <input
                            type="text"
                            value={p.itemName}
                            onChange={(e) =>
                              setData((prev) => ({
                                ...prev,
                                portfolio: prev.portfolio.map((x) =>
                                  x.id === p.id ? { ...x, itemName: e.target.value } : x
                                ),
                              }))
                            }
                            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-white"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Category</label>
                            <select
                              value={p.category}
                              onChange={(e) =>
                                setData((prev) => ({
                                  ...prev,
                                  portfolio: prev.portfolio.map((x) =>
                                    x.id === p.id ? { ...x, category: e.target.value } : x
                                  ),
                                }))
                              }
                              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-zinc-200"
                            >
                              {['Custom Furniture', 'Custom Signs', 'Cutting Boards', 'Laser / Ornaments', 'Bowls', 'Other'].map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Starting Price ($ • 0 = Hide)</label>
                            <NumericInput
                              min={0}
                              decimals={0}
                              value={p.startingPrice}
                              onChange={(val) =>
                                setData((prev) => ({
                                  ...prev,
                                  portfolio: prev.portfolio.map((x) =>
                                    x.id === p.id ? { ...x, startingPrice: val } : x
                                  ),
                                }))
                              }
                              className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 font-mono text-amber-400"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Availability</label>
                          <select
                            value={p.availability || 'made-to-order'}
                            onChange={(e) =>
                              setData((prev) => ({
                                ...prev,
                                portfolio: prev.portfolio.map((x) =>
                                  x.id === p.id
                                    ? { ...x, availability: e.target.value as PortfolioAvailability }
                                    : x
                                ),
                              }))
                            }
                            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-zinc-200"
                          >
                            <option value="made-to-order">Made to Order</option>
                            <option value="available">Available Now</option>
                            <option value="sold">Sold</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Description</label>
                          <textarea
                            rows={2}
                            value={p.description}
                            onChange={(e) =>
                              setData((prev) => ({
                                ...prev,
                                portfolio: prev.portfolio.map((x) =>
                                  x.id === p.id ? { ...x, description: e.target.value } : x
                                ),
                              }))
                            }
                            className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-zinc-200"
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-white text-sm">{p.itemName}</span>
                          <span className="font-mono font-bold text-amber-400 shrink-0">
                            {p.startingPrice > 0 ? `From $${p.startingPrice}` : 'Quote Only'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="inline-block text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                            {p.category}
                          </span>
                          {p.availability === 'available' && (
                            <span className="inline-block text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold">
                              Available Now
                            </span>
                          )}
                          {p.availability === 'sold' && (
                            <span className="inline-block text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-500 border border-zinc-700 font-semibold">
                              Sold
                            </span>
                          )}
                        </div>
                        {p.description && <p className="text-zinc-400 mt-1.5 text-[11px]">{p.description}</p>}
                      </div>
                    )}
                    <div className="pt-2 flex items-center justify-between gap-2 border-t border-zinc-800/70">
                      <button
                        type="button"
                        onClick={() => setEditingPortId(editingPortId === p.id ? null : p.id)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-[11px] cursor-pointer"
                      >
                        {editingPortId === p.id ? 'Done' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setData((prev) => ({ ...prev, portfolio: prev.portfolio.filter((x) => x.id !== p.id) }))}
                        className="text-zinc-500 hover:text-red-400 cursor-pointer"
                        title="Delete portfolio item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== 6b. CUSTOMER REVIEWS TAB ==================== */}
        {subTab === 'reviews' && (
          <div className="space-y-5">
            {(loadingPendingReviews || pendingReviews.length > 0) && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                    Pending Customer Submissions ({pendingReviews.length})
                  </h3>
                  <span className="text-[11px] text-amber-200/80">
                    Approve to publish on the public site, or Dismiss to remove.
                  </span>
                </div>
                {loadingPendingReviews && pendingReviews.length === 0 ? (
                  <div className="text-xs text-amber-200/70">Checking for new website review submissions...</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {pendingReviews.map((pr) => (
                      <div
                        key={pr.id}
                        className="p-3.5 rounded-xl bg-zinc-950/90 border border-amber-500/30 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-0.5 text-amber-400">
                              {Array.from({ length: Math.max(1, Math.min(5, pr.rating || 5)) }).map((_, idx) => (
                                <Star key={idx} className="w-3.5 h-3.5 fill-amber-400" />
                              ))}
                            </div>
                            <span className="text-[10px] text-zinc-400">{pr.date || 'Website'}</span>
                          </div>
                          {pr.photoDataUrl && (
                            <img
                              src={pr.photoDataUrl}
                              alt={pr.itemName || `Submitted by ${pr.author}`}
                              onClick={() => setLightboxPhoto(pr.photoDataUrl!)}
                              className="h-32 w-full object-cover rounded-lg border border-zinc-800 cursor-pointer hover:border-amber-400"
                              title="Click to enlarge photo"
                            />
                          )}
                          <p className="text-zinc-200 leading-relaxed">&ldquo;{pr.quote}&rdquo;</p>
                          <div className="text-[11px] text-zinc-400">
                            <strong className="text-white">{pr.author}</strong>
                            {pr.location ? ` · ${pr.location}` : ''}
                            {pr.itemName ? ` — ${pr.itemName}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                          <button
                            type="button"
                            onClick={() => void handleApprovePendingReview(pr)}
                            className="flex-1 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve &amp; Publish
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDismissPendingReview(pr.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-red-500/20 border border-zinc-700 hover:border-red-500/40 text-zinc-300 hover:text-red-300 font-semibold cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={handleAddReview}
              onDragOver={(e) => {
                e.preventDefault();
                setRevDragOverTarget('form');
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setRevDragOverTarget((cur) => (cur === 'form' ? null : cur));
                }
              }}
              onDrop={(e) => void handleReviewPhotoDrop(e, 'form')}
              className={`p-4 rounded-2xl border space-y-3 text-xs transition-colors ${
                revDragOverTarget === 'form'
                  ? 'bg-amber-500/10 border-amber-400'
                  : 'bg-zinc-900/70 border-zinc-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-amber-400" />
                    Add Customer Review for Public Site
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Copy reviews from Facebook, Google, or markets — or drag any photo from your Portfolio Gallery or computer right onto this form or onto any saved review card below (Ctrl+V works too!).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGalleryPicker((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    showGalleryPicker
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-zinc-950 border-zinc-700 text-zinc-300 hover:border-amber-500/50'
                  }`}
                >
                  <Images className="w-3.5 h-3.5" />
                  {showGalleryPicker ? 'Hide Portfolio Gallery' : 'Pick / Drag from Portfolio Gallery'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-3">
                  <label className="block text-[10px] text-zinc-400 mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={revAuthor}
                    onChange={(e) => setRevAuthor(e.target.value)}
                    placeholder="Sarah M."
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-zinc-400 mb-1">Town / State</label>
                  <input
                    type="text"
                    value={revLocation}
                    onChange={(e) => setRevLocation(e.target.value)}
                    placeholder="Fryeburg, ME"
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[10px] text-zinc-400 mb-1">Item Purchased</label>
                  <input
                    type="text"
                    value={revItemName}
                    onChange={(e) => setRevItemName(e.target.value)}
                    placeholder="Carved Cabin Sign"
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-zinc-400 mb-1">Source</label>
                  <select
                    value={revSource}
                    onChange={(e) => setRevSource(e.target.value as NonNullable<CustomerReview['source']>)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                  >
                    <option value="Facebook">Facebook</option>
                    <option value="Google">Google</option>
                    <option value="Market">Craft Fair / Market</option>
                    <option value="Website">Website</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-zinc-400 mb-1">Rating</label>
                  <select
                    value={revRating}
                    onChange={(e) => setRevRating(Number(e.target.value))}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} ★
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-6">
                  <label className="block text-[10px] text-zinc-400 mb-1">Review Quote *</label>
                  <textarea
                    required
                    rows={2}
                    value={revQuote}
                    onChange={(e) => setRevQuote(e.target.value)}
                    placeholder="Paste the customer's review text here..."
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 resize-y"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-zinc-400 mb-1">Date</label>
                  <input
                    type="date"
                    value={revDate}
                    onChange={(e) => setRevDate(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-2 py-1.5"
                  />
                </div>
                <div className="sm:col-span-4 flex items-center gap-1.5">
                  <PhotoPickerButtons hasPhoto={Boolean(revPhoto)} onPhoto={setRevPhoto} label="Review Photo" />
                  <button
                    type="submit"
                    className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Add Review
                  </button>
                </div>
              </div>

              {revPhoto && (
                <div className="flex items-center gap-3 p-2 rounded-xl bg-zinc-950/70 border border-emerald-500/30">
                  <img
                    src={revPhoto}
                    alt="Review photo preview"
                    onClick={() => setLightboxPhoto(revPhoto)}
                    className="w-10 h-10 rounded-lg object-cover border border-zinc-700 cursor-pointer hover:border-amber-400 shrink-0"
                    title="Click to view review photo"
                  />
                  <span className="text-xs text-emerald-300 font-medium flex-1">Customer photo attached</span>
                  <button
                    type="button"
                    onClick={() => setRevPhoto(undefined)}
                    className="px-2 py-1 rounded-lg text-[11px] text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/30"
                  >
                    Remove
                  </button>
                </div>
              )}

              {revPhotoNotice && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                  <span>{revPhotoNotice}</span>
                  <button
                    type="button"
                    onClick={() => setRevPhotoNotice(null)}
                    className="text-amber-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {showGalleryPicker && (
                <div className="p-3 rounded-xl bg-zinc-950/90 border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-zinc-200">
                      Portfolio Gallery Photos — click to attach to new review, or drag onto any review card below
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {data.portfolio.filter((p) => p.photoDataUrl).length} photos
                    </span>
                  </div>
                  {data.portfolio.filter((p) => p.photoDataUrl).length === 0 ? (
                    <div className="text-[11px] text-zinc-500 py-2">
                      No portfolio photos yet. Add photos in the Portfolio tab first.
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-48 overflow-y-auto pr-1">
                      {data.portfolio
                        .filter((p) => p.photoDataUrl)
                        .map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('application/x-shepscw-photo', p.photoDataUrl!);
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            onClick={() => {
                              setRevPhoto(p.photoDataUrl!);
                              setRevPhotoNotice(`Attached "${p.itemName}" photo to New Review form!`);
                            }}
                            title={`Click to attach "${p.itemName}" or drag onto any review card`}
                            className="group relative aspect-square rounded-lg overflow-hidden border border-zinc-800 hover:border-amber-400 cursor-grab active:cursor-grabbing bg-zinc-900"
                          >
                            <img
                              src={p.photoDataUrl}
                              alt={p.itemName}
                              draggable={false}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <span className="absolute inset-x-0 bottom-0 bg-black/70 text-[9px] text-zinc-200 px-1 py-0.5 truncate">
                              {p.itemName}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </form>

            {(data.reviews ?? []).length === 0 ? (
              <div className="p-8 rounded-2xl border border-zinc-800 bg-zinc-900/40 text-center text-xs text-zinc-500">
                No reviews added yet. Add a few Facebook or market reviews above to display them on your public storefront.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {(data.reviews ?? []).map((r) => (
                  <div
                    key={r.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setRevDragOverTarget(r.id);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setRevDragOverTarget((cur) => (cur === r.id ? null : cur));
                      }
                    }}
                    onDrop={(e) => void handleReviewPhotoDrop(e, r.id)}
                    className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 text-xs transition-colors ${
                      revDragOverTarget === r.id
                        ? 'bg-amber-500/15 border-amber-400'
                        : 'bg-zinc-900/70 border-zinc-800'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-0.5 text-amber-400">
                          {Array.from({ length: r.rating }).map((_, idx) => (
                            <Star key={idx} className="w-3.5 h-3.5 fill-amber-400" />
                          ))}
                        </div>
                        {r.source && (
                          <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 text-[10px]">
                            {r.source}
                          </span>
                        )}
                      </div>
                      {r.photoDataUrl && (
                        <div className="relative">
                          <img
                            src={r.photoDataUrl}
                            alt={r.itemName || `Photo from ${r.author}`}
                            onClick={() => setLightboxPhoto(r.photoDataUrl!)}
                            className="h-36 w-full object-cover rounded-xl border border-zinc-800 cursor-pointer hover:border-amber-400/70 transition-colors"
                            title="Click to enlarge photo"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setData((prev) => ({
                                ...prev,
                                reviews: (prev.reviews ?? []).map((x) =>
                                  x.id === r.id ? { ...x, photoDataUrl: undefined } : x
                                ),
                              }))
                            }
                            className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-zinc-950/85 border border-zinc-700 text-[10px] text-zinc-300 hover:text-red-400 cursor-pointer"
                            title="Remove photo from review"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                      <p className="text-zinc-200 leading-relaxed">&ldquo;{r.quote}&rdquo;</p>
                    </div>
                    <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-white">
                          {r.author}
                          {r.location ? ` · ${r.location}` : ''}
                        </div>
                        {r.itemName && <div className="text-[11px] text-zinc-400">{r.itemName}</div>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <PhotoPickerTrigger
                          onPhoto={(url) =>
                            setData((prev) => ({
                              ...prev,
                              reviews: (prev.reviews ?? []).map((x) =>
                                x.id === r.id ? { ...x, photoDataUrl: url } : x
                              ),
                            }))
                          }
                          title={r.photoDataUrl ? 'Replace review photo' : 'Add photo to review'}
                          className="text-zinc-500 hover:text-amber-400 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                        </PhotoPickerTrigger>
                        <button
                          type="button"
                          onClick={() =>
                            setData((prev) => ({
                              ...prev,
                              reviews: (prev.reviews ?? []).filter((x) => x.id !== r.id),
                            }))
                          }
                          className="text-zinc-500 hover:text-red-400 cursor-pointer"
                          title="Delete review"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== 7. IMPORT / EXPORT CSV TAB ==================== */}
        {subTab === 'import' && (
          <div className="space-y-5">
            {/* BULK PHOTO MATCHER FOR APPSHEET IMAGES */}
            <div className="p-5 rounded-2xl bg-zinc-900/80 border border-sky-500/40 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-sky-300 flex items-center gap-2">
                  <Camera className="w-4 h-4" />
                  1-Click Bulk Photo Matcher (AppSheet Drive Folders)
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Because AppSheet names every photo with its exact row ID (like{' '}
                  <code>39b14776.Photo.205310.jpg</code>), just select all photos from your downloaded{' '}
                  <strong>Portfolio_Images</strong>, <strong>Assets_Images</strong>, <strong>Sales_Images</strong>, or{' '}
                  <strong>Expenses_Images</strong> folders—this automatically snaps every photo onto the exact right
                  record!
                </p>
              </div>

              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-bold cursor-pointer transition-colors">
                <Camera className="w-4 h-4" />
                {isMatchingPhotos ? 'Matching & Compressing Photos...' : 'Select AppSheet Photos to Auto-Match (Multi-Select)'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={isMatchingPhotos}
                  className="hidden"
                  onChange={(e) => {
                    void handleBulkMatchPhotos(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {/* FASTEST: Direct Copy & Paste from Google Sheets (Ctrl+A -> Ctrl+C -> Ctrl+V) */}
            <div className="p-5 rounded-2xl bg-zinc-900/80 border border-amber-500/40 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-amber-300">
                  Fastest: Copy &amp; Paste Straight from Google Sheets (No Downloads!)
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  In Google Sheets, click any cell in a tab, press <strong>Ctrl+A</strong> then <strong>Ctrl+C</strong>,
                  pick the matching sheet below, press <strong>Ctrl+V</strong> in the box, and click{' '}
                  <strong>Import Pasted Rows</strong>! <em>(Paste Events first so Sales &amp; Mileage match Event Names!)</em>
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    ['events', '1. Events'],
                    ['sales', '2. Sales'],
                    ['expenses', '3. Expenses'],
                    ['mileage', '4. Mileage'],
                    ['assets', '5. Assets'],
                    ['portfolio', '6. Portfolio'],
                  ] as [SheetImportKind, string][]
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPasteKind(k)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                      pasteKind === k
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={`Click here and press Ctrl+V to paste your ${pasteKind.toUpperCase()} tab from Google Sheets (including Row 1 headers)...`}
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-amber-500 focus:outline-none p-3 text-xs font-mono text-zinc-200 placeholder:text-zinc-500"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500">
                  Auto-detects Google Sheets tabs, cleans $ signs &amp; dates, fixes negative mileage, and avoids duplicates.
                </span>
                <button
                  type="button"
                  disabled={!pasteText.trim()}
                  onClick={handlePasteImport}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 text-xs font-bold shrink-0"
                >
                  Import Pasted {pasteKind.charAt(0).toUpperCase() + pasteKind.slice(1)}
                </button>
              </div>

              {importLog.length > 0 && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1 text-xs text-emerald-300">
                  {importLog.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white">Or Upload Downloaded CSV Files</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Prefer files? Download any sheet via <strong>File → Download → .csv</strong> and pick it below.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {(
                  [
                    ['events', '1. Import Events CSV', 'Resolves Event IDs & builds Saved Venues'],
                    ['sales', '2. Import Sales CSV', 'Cleans $ prices & links ME/NH state'],
                    ['expenses', '3. Import Expenses CSV', 'Materials, Booth Fees & Tools'],
                    ['mileage', '4. Import Mileage CSV', 'Auto-fixes negative/blank end odometer!'],
                    ['assets', '5. Import Assets CSV', 'Shop tools & serial numbers'],
                    ['portfolio', '6. Import Portfolio CSV', 'Item catalog & starting prices'],
                  ] as [SheetImportKind, string, string][]
                ).map(([kind, title, desc]) => (
                  <label
                    key={kind}
                    className="p-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-amber-500/60 cursor-pointer flex items-center gap-3 transition-colors"
                  >
                    <Upload className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <div className="font-bold text-zinc-100">{title}</div>
                      <div className="text-[11px] text-zinc-400">{desc}</div>
                    </div>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleCsvFile(kind, f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                ))}
              </div>

              {importLog.length > 0 && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1 text-xs text-emerald-300">
                  {importLog.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>

            {/* Accountant-Ready Year-End Tax Reports & Clean CSVs */}
            <div className="p-5 rounded-2xl bg-zinc-900/80 border border-emerald-500/35 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-emerald-300 flex items-center gap-1.5">
                    <FileText className="w-4 h-4" />
                    Clean Year-End Tax Reports &amp; CSV Exports
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Year-filtered, chronological, formatted to <code>$0.00</code>, with ME (5.5%) vs. NH (0%) sales tax
                    summaries and Totals rows at the bottom.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-zinc-400">Tax Year:</span>
                  <select
                    value={taxYear}
                    onChange={(e) => setTaxYear(e.target.value)}
                    className="bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 font-semibold text-amber-300"
                  >
                    {taxYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr === 'All' ? 'All Years' : yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => openPrintableTaxReport(data, taxYear)}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold inline-flex items-center gap-2 shadow-md shadow-emerald-500/20"
                >
                  <FileText className="w-4 h-4" />
                  Open Printable / PDF Tax Summary ({taxYear})
                </button>
              </div>

              <div className="flex flex-wrap gap-2 text-xs pt-1">
                <button
                  type="button"
                  onClick={() => exportCleanSalesTaxCsv(data, taxYear)}
                  className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" /> Sales Tax CSV ({taxYear})
                </button>
                <button
                  type="button"
                  onClick={() => exportCleanExpensesCsv(data, taxYear)}
                  className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-red-400" /> Expenses CSV ({taxYear})
                </button>
                <button
                  type="button"
                  onClick={() => exportCleanMileageCsv(data, taxYear)}
                  className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-sky-400" /> Mileage Log CSV ({taxYear})
                </button>
                <button
                  type="button"
                  onClick={() => exportCleanAssetsCsv(data, taxYear)}
                  className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" /> Assets CSV ({taxYear})
                </button>
              </div>
            </div>

            <TaxCenterPanel data={data} taxYear={taxYear} />
          </div>
        )}
      </div>
      {/* Full-Size Photo / Receipt Lightbox Modal */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <img
            src={lightboxPhoto}
            alt="Full preview"
            className="max-w-full max-h-[88vh] rounded-xl shadow-2xl border border-zinc-700"
          />
        </div>
      )}
    </div>
  );
}
