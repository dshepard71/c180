import React, { Suspense, useState, useEffect, useMemo, useRef } from 'react';
import {
  Sparkles,
  Hammer,
  MapPin,
  Send,
  CheckCircle2,
  Camera,
  Lock,
  ArrowLeft,
  X,
  Image as ImageIcon,
  Loader2,
  Trees,
  Calendar,
  CalendarPlus,
  Clock,
  Mail,
  MessageSquare,
  FileCheck2,
  PackageCheck,
  ExternalLink,
  Star,
  Navigation,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  CustomerReview,
  CustomizerSpec,
  PortfolioItem,
  QuoteRequest,
  ShopEvent,
} from '../types/business';
import {
  loadPublicEvents,
  loadPublicPortfolio,
  loadPublicReviews,
  recordPublicSiteVisit,
  submitPublicQuoteRequest,
  submitPublicReview,
  type PublicEventInfo,
} from '../lib/firebaseSync';
import { compressPhotoToDataUrl } from '../lib/imageCompress';
import type { AppliedCustomizerDesign } from '../components/PublicCustomizer';

const PublicCustomizer = React.lazy(() => import('../components/PublicCustomizer'));

function formatEventDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatEventTime(t: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((t || '').trim());
  if (!m) return t;
  const h = Number(m[1]);
  const min = m[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${min} ${suffix}`;
}

function downloadEventIcs(ev: PublicEventInfo): void {
  const cleanDate = (d: string) => (d || '').replace(/-/g, '');
  const startD = cleanDate(ev.startDate);
  if (!startD) return;
  const endD = cleanDate(ev.endDate || ev.startDate);
  const toHhMm = (t: string, fallback: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec((t || '').trim());
    if (!m) return fallback;
    return `${m[1].padStart(2, '0')}${m[2]}00`;
  };
  const dtStart = ev.startTime ? `${startD}T${toHhMm(ev.startTime, '090000')}` : startD;
  const dtEnd = ev.endTime ? `${endD}T${toHhMm(ev.endTime, '170000')}` : endD;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sheps Custom Woodworks//Storefront//EN',
    'BEGIN:VEVENT',
    `UID:${ev.id}@shepscw.web.app`,
    ev.startTime ? `DTSTART:${dtStart}` : `DTSTART;VALUE=DATE:${dtStart}`,
    ev.endTime ? `DTEND:${dtEnd}` : `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${ev.name} — Shep's Custom Woodworks`,
    ev.location ? `LOCATION:${ev.location}` : '',
    "DESCRIPTION:Stop by the Shep's Custom Woodworks booth!",
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ev.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface PublicStorefrontProps {
  /** Optional portfolio passed directly when owner previews the public site while signed in */
  previewPortfolio?: PortfolioItem[];
  /** Optional events passed directly when owner previews the public site while signed in */
  previewEvents?: ShopEvent[];
  /** Optional reviews passed directly when owner previews the public site while signed in */
  previewReviews?: CustomerReview[];
  /** True when the owner is previewing the storefront while already signed in */
  isOwnerPreview?: boolean;
  onOwnerSignIn: () => void;
  onExitOwnerPreview?: () => void;
  authError?: string | null;
  /** Optional local callback so dev/owner preview immediately reflects submitted quote requests */
  onQuoteSubmittedLocal?: (req: QuoteRequest) => void;
}

const PROJECT_TYPES = [
  'Carved / Routed Sign',
  'Laser-Engraved Ornament / Keepsake',
  'Cutting / Charcuterie Board',
  'Turned Wood Bowl',
  'Custom Furniture',
  'Other Custom Piece',
];

const DELIVERY_OPTIONS = [
  'Local Pickup — Brownfield, ME',
  'Craft Fair / Market Pickup (ME / NH)',
  'Shipping',
];

/**
 * Optional Google Apps Script Web App URL for instant email alerts to shepscw@gmail.com.
 * Paste your deployed Apps Script `/exec` URL here to enable hybrid Firestore + Email notifications!
 */
const APPS_SCRIPT_QUOTE_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbzcToNu3jTa9QL_KEQ3A20I2dNZuyA-2fE5KVReVpTaFPLcMSD62oV9rCiv9Zc4poilWw/exec';

/**
 * Google Tag Manager / Google Analytics container ID.
 * Automatically skipped on owner devices so your own visits are never counted.
 */
const GTM_CONTAINER_ID = 'GTM-TB9XDWZ3';

export default function PublicStorefront({
  previewPortfolio,
  previewEvents,
  previewReviews,
  isOwnerPreview = false,
  onOwnerSignIn,
  onExitOwnerPreview,
  authError,
  onQuoteSubmittedLocal,
}: PublicStorefrontProps) {
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>(previewPortfolio ?? []);
  const [reviews, setReviews] = useState<CustomerReview[]>(previewReviews ?? []);
  const [publicEvents, setPublicEvents] = useState<PublicEventInfo[]>(() =>
    (previewEvents ?? [])
      .filter((ev) => ev.name && !/custom\s*order/i.test(ev.name))
      .map((ev) => ({
        id: ev.id,
        name: ev.name,
        startDate: ev.startDate || '',
        endDate: ev.endDate || ev.startDate || '',
        location: ev.location || '',
        startTime: ev.startTime || '',
        endTime: ev.endTime || '',
        state: ev.state || '',
      }))
  );
  const [loadingPortfolio, setLoadingPortfolio] = useState<boolean>(!previewPortfolio);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(false);
  const [showAllPortfolio, setShowAllPortfolio] = useState<boolean>(false);
  const [portfolioPage, setPortfolioPage] = useState<number>(0);
  const [portfolioPaused, setPortfolioPaused] = useState<boolean>(false);
  const [showAllReviews, setShowAllReviews] = useState<boolean>(false);
  const [reviewPage, setReviewPage] = useState<number>(0);
  const [reviewsPaused, setReviewsPaused] = useState<boolean>(false);
  const [lightboxItem, setLightboxItem] = useState<PortfolioItem | null>(null);
  const [reviewLightboxPhoto, setReviewLightboxPhoto] = useState<{ url: string; caption: string } | null>(null);

  // Public Leave-a-Review Form State
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [pubRevAuthor, setPubRevAuthor] = useState('');
  const [pubRevLocation, setPubRevLocation] = useState('');
  const [pubRevItemName, setPubRevItemName] = useState('');
  const [pubRevQuote, setPubRevQuote] = useState('');
  const [pubRevRating, setPubRevRating] = useState<number>(5);
  const [pubRevPhoto, setPubRevPhoto] = useState<string | undefined>(undefined);
  const [pubRevSubmitting, setPubRevSubmitting] = useState(false);
  const [pubRevSubmitted, setPubRevSubmitted] = useState(false);
  const [pubRevError, setPubRevError] = useState<string | null>(null);
  const [pubRevDragActive, setPubRevDragActive] = useState(false);

  // Quote Request Form State
  const [customerName, setCustomerName] = useState('');
  const [contact, setContact] = useState('');
  const [projectType, setProjectType] = useState(PROJECT_TYPES[0]);
  const [dimensions, setDimensions] = useState('');
  const [deliveryPreference, setDeliveryPreference] = useState(DELIVERY_OPTIONS[0]);
  const [details, setDetails] = useState('');
  const [neededBy, setNeededBy] = useState('');
  const [referenceItem, setReferenceItem] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [customizerSpec, setCustomizerSpec] = useState<CustomizerSpec | undefined>(undefined);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [customizerTab, setCustomizerTab] = useState<
    'christmas-tree' | 'crossword-ornament' | 'cow-tag' | 'map-silhouette' | 'custom-sign'
  >('christmas-tree');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  // Record 1 unique session visit for non-owner visitors (skips owner preview & any device you've signed into)
  useEffect(() => {
    if (isOwnerPreview) return;
    try {
      if (localStorage.getItem('shepscw_is_owner') === '1') return;
      if (!sessionStorage.getItem('shepscw_visit_logged')) {
        sessionStorage.setItem('shepscw_visit_logged', '1');
        const fromFb = /facebook\.com|fb\.com|fb\.me/i.test(document.referrer || '');
        void recordPublicSiteVisit(fromFb);
      }
      if (GTM_CONTAINER_ID && !document.getElementById('shepscw-gtm')) {
        const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
        w.dataLayer = w.dataLayer || [];
        w.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
        w.gtag = function (...args: unknown[]) {
          w.dataLayer?.push(args);
        };
        w.gtag('js', new Date());
        const s = document.createElement('script');
        s.id = 'shepscw-gtm';
        s.async = true;
        s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(GTM_CONTAINER_ID)}`;
        document.head.appendChild(s);
      }
    } catch {
      // ignore storage/network errors
    }
  }, [isOwnerPreview]);

  useEffect(() => {
    if (previewPortfolio) {
      setPortfolio(previewPortfolio);
      setLoadingPortfolio(false);
    } else {
      let active = true;
      setLoadingPortfolio(true);
      loadPublicPortfolio()
        .then((items) => {
          if (active) setPortfolio(items);
        })
        .finally(() => {
          if (active) setLoadingPortfolio(false);
        });
      return () => {
        active = false;
      };
    }
  }, [previewPortfolio]);

  // If visitor lands directly on #reviews or #quote-section (e.g. from a QR code or Facebook link),
  // wait for portfolio layout to settle, then scroll smoothly to that section (and open Leave a Review for #reviews).
  const handledInitialHashRef = useRef(false);
  useEffect(() => {
    if (handledInitialHashRef.current || loadingPortfolio) return;
    handledInitialHashRef.current = true;
    const hash = (window.location.hash || '').toLowerCase();
    if (hash === '#reviews' || hash === '#leave-review') {
      setReviewFormOpen(true);
      window.setTimeout(() => {
        document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
    } else if (hash === '#quote-section') {
      window.setTimeout(() => {
        document.getElementById('quote-section')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
    }
  }, [loadingPortfolio]);

  useEffect(() => {
    if (previewEvents) {
      setPublicEvents(
        previewEvents
          .filter((ev) => ev.name && !/custom\s*order/i.test(ev.name))
          .map((ev) => ({
            id: ev.id,
            name: ev.name,
            startDate: ev.startDate || '',
            endDate: ev.endDate || ev.startDate || '',
            location: ev.location || '',
            startTime: ev.startTime || '',
            endTime: ev.endTime || '',
            state: ev.state || '',
          }))
      );
      return;
    }
    let active = true;
    loadPublicEvents().then((evs) => {
      if (active) setPublicEvents(evs);
    });
    return () => {
      active = false;
    };
  }, [previewEvents]);

  useEffect(() => {
    if (previewReviews) {
      setReviews(previewReviews);
      return;
    }
    let active = true;
    loadPublicReviews().then((list) => {
      if (active) setReviews(list);
    });
    return () => {
      active = false;
    };
  }, [previewReviews]);

  const upcomingEvents = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return publicEvents
      .filter((ev) => (ev.endDate || ev.startDate || '') >= today)
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''))
      .slice(0, 6);
  }, [publicEvents]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of portfolio) {
      if (item.category) set.add(item.category);
    }
    return ['All', ...Array.from(set).sort()];
  }, [portfolio]);

  const hasAvailableItems = useMemo(
    () => portfolio.some((p) => p.availability === 'available'),
    [portfolio]
  );

  const filteredPortfolio = useMemo(() => {
    return portfolio.filter((p) => {
      if (onlyAvailable && p.availability !== 'available') return false;
      if (activeCategory !== 'All' && p.category !== activeCategory) return false;
      return true;
    });
  }, [portfolio, activeCategory, onlyAvailable]);

  const PORTFOLIO_PAGE_SIZE = 6;
  const totalPortfolioPages = Math.max(1, Math.ceil(filteredPortfolio.length / PORTFOLIO_PAGE_SIZE));

  useEffect(() => {
    setPortfolioPage(0);
    setShowAllPortfolio(false);
  }, [activeCategory, onlyAvailable]);

  useEffect(() => {
    if (showAllPortfolio || totalPortfolioPages <= 1 || portfolioPaused || lightboxItem || customizerOpen) {
      return;
    }
    const timer = window.setInterval(() => {
      setPortfolioPage((p) => (p + 1) % totalPortfolioPages);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [showAllPortfolio, totalPortfolioPages, portfolioPaused, lightboxItem, customizerOpen]);

  const visiblePortfolio = useMemo(() => {
    if (showAllPortfolio || filteredPortfolio.length <= PORTFOLIO_PAGE_SIZE) {
      return filteredPortfolio;
    }
    const start = (portfolioPage * PORTFOLIO_PAGE_SIZE) % filteredPortfolio.length;
    const result: PortfolioItem[] = [];
    for (let i = 0; i < PORTFOLIO_PAGE_SIZE; i++) {
      result.push(filteredPortfolio[(start + i) % filteredPortfolio.length]);
    }
    return result;
  }, [filteredPortfolio, showAllPortfolio, portfolioPage]);

  const REVIEWS_PAGE_SIZE = 3;
  const totalReviewPages = Math.max(1, Math.ceil(reviews.length / REVIEWS_PAGE_SIZE));

  useEffect(() => {
    if (reviewPage >= totalReviewPages) {
      setReviewPage(0);
    }
  }, [reviewPage, totalReviewPages]);

  useEffect(() => {
    if (
      showAllReviews ||
      totalReviewPages <= 1 ||
      reviewsPaused ||
      reviewLightboxPhoto ||
      reviewFormOpen ||
      customizerOpen
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setReviewPage((p) => (p + 1) % totalReviewPages);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [showAllReviews, totalReviewPages, reviewsPaused, reviewLightboxPhoto, reviewFormOpen, customizerOpen]);

  const visibleReviews = useMemo(() => {
    if (showAllReviews || reviews.length <= REVIEWS_PAGE_SIZE) {
      return reviews;
    }
    const start = reviewPage * REVIEWS_PAGE_SIZE;
    return reviews.slice(start, start + REVIEWS_PAGE_SIZE);
  }, [reviews, showAllReviews, reviewPage]);

  const handleRequestSimilar = (item: PortfolioItem) => {
    setReferenceItem(item.itemName);
    const catLower = (item.category || '').toLowerCase();
    if (catLower.includes('sign')) setProjectType('Carved / Routed Sign');
    else if (catLower.includes('board')) setProjectType('Cutting / Charcuterie Board');
    else if (catLower.includes('bowl')) setProjectType('Turned Wood Bowl');
    else if (catLower.includes('furniture')) setProjectType('Custom Furniture');
    else if (catLower.includes('ornament')) setProjectType('Laser-Engraved Ornament / Keepsake');
    else setProjectType('Other Custom Piece');
    setSubmitted(false);
    setLightboxItem(null);
    const el = document.getElementById('quote-section');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !contact.trim() || !details.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    const req: QuoteRequest = {
      id: `qreq-${Date.now()}`,
      createdAt: new Date().toISOString(),
      customerName: customerName.trim(),
      contact: contact.trim(),
      projectType,
      dimensions: dimensions.trim(),
      details: details.trim(),
      deliveryPreference,
      ...(neededBy ? { neededBy } : {}),
      ...(referenceItem.trim() ? { referenceItem: referenceItem.trim() } : {}),
      ...(photoDataUrl ? { photoDataUrl } : {}),
      ...(customizerSpec ? { customizerSpec } : {}),
    };
    try {
      await submitPublicQuoteRequest(req);
      // Optional hybrid email alert via Google Apps Script Web App (non-blocking)
      if (APPS_SCRIPT_QUOTE_WEBHOOK_URL) {
        fetch(APPS_SCRIPT_QUOTE_WEBHOOK_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            customerName: req.customerName,
            contact: req.contact,
            projectType: req.projectType,
            dimensions: req.dimensions,
            deliveryPreference: req.deliveryPreference,
            neededBy: req.neededBy || '',
            referenceItem: req.referenceItem || '',
            details: req.details,
            hasPhoto: Boolean(req.photoDataUrl),
            hasCustomizerDesign: Boolean(req.customizerSpec),
          }),
        }).catch(() => {
          // Firestore already saved the request; ignore webhook network errors
        });
      }
      onQuoteSubmittedLocal?.(req);
      setSubmitted(true);
      setCustomerName('');
      setContact('');
      setDimensions('');
      setDetails('');
      setNeededBy('');
      setReferenceItem('');
      setPhotoDataUrl(undefined);
      setCustomizerSpec(undefined);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? `Could not send request yet (${err.message}). If testing locally before deploying Firestore rules, sign in as owner to preview.`
          : 'Could not submit quote request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublicReviewPhotoFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setPubRevError('Please select an image file (JPG, PNG, or WEBP).');
      return;
    }
    try {
      setPubRevError(null);
      const dataUrl = await compressPhotoToDataUrl(file);
      setPubRevPhoto(dataUrl);
    } catch {
      setPubRevError('Could not process that photo. Please try a different image.');
    }
  };

  const handleSubmitPublicReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const author = pubRevAuthor.trim();
    const quote = pubRevQuote.trim();
    if (!author) {
      setPubRevError('Please enter your name.');
      return;
    }
    if (quote.length < 5) {
      setPubRevError('Please write a short review (at least 5 characters).');
      return;
    }
    setPubRevSubmitting(true);
    setPubRevError(null);
    const review: CustomerReview = {
      id: `rev-pub-${Date.now()}`,
      author,
      location: pubRevLocation.trim() || undefined,
      rating: Math.max(1, Math.min(5, pubRevRating)),
      quote,
      itemName: pubRevItemName.trim() || undefined,
      source: 'Website',
      date: new Date().toISOString().slice(0, 10),
      ...(pubRevPhoto ? { photoDataUrl: pubRevPhoto } : {}),
    };
    try {
      await submitPublicReview(review);
      if (APPS_SCRIPT_QUOTE_WEBHOOK_URL) {
        fetch(APPS_SCRIPT_QUOTE_WEBHOOK_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            type: 'review',
            customerName: `${review.author}${review.location ? ` (${review.location})` : ''}`,
            contact: 'Website Review — Pending Approval',
            projectType: `★ ${review.rating}/5 New Website Review${review.itemName ? ` — ${review.itemName}` : ''}`,
            dimensions: review.date || '',
            deliveryPreference: 'Open Shop Hub → Business → Reviews to Approve & Publish',
            neededBy: '',
            referenceItem: review.itemName || '',
            details: `"${review.quote}"${review.photoDataUrl ? '\n\n(Includes a customer photo!)' : ''}`,
            hasPhoto: Boolean(review.photoDataUrl),
          }),
        }).catch(() => {
          // Firestore already saved the pending review; ignore webhook network errors
        });
      }
      setPubRevAuthor('');
      setPubRevLocation('');
      setPubRevItemName('');
      setPubRevQuote('');
      setPubRevRating(5);
      setPubRevPhoto(undefined);
      setPubRevSubmitted(true);
    } catch (err) {
      setPubRevError(
        err instanceof Error
          ? `Could not send review yet (${err.message}). If testing before deploying Firestore rules, deploy firestore.rules or sign in as owner.`
          : 'Could not submit review. Please try again.'
      );
    } finally {
      setPubRevSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F2E8] text-[#2B1E16] flex flex-col selection:bg-amber-700/20">
      {/* Owner Preview Banner */}
      {isOwnerPreview && onExitOwnerPreview && (
        <div className="bg-[#231812] text-amber-200 border-b border-amber-900/50 px-4 py-2 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              <strong>Owner Preview Mode</strong> — This is what customers will see when visiting Shep&apos;s Custom Woodworks.
            </span>
          </div>
          <button
            type="button"
            onClick={onExitOwnerPreview}
            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#1F140E] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Shop Hub
          </button>
        </div>
      )}

      {/* Rustic Top Navigation */}
      <header className="sticky top-0 z-30 bg-[#FFFDF8]/95 backdrop-blur border-b border-[#E5D8C5]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-3 group">
            <div className="w-11 h-11 rounded-xl bg-white p-1 border border-[#DFCEB8] shadow-xs shrink-0">
              <img
                src="/shepscw-logo.png"
                alt="Shep's Custom Woodworks"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="text-base sm:text-lg font-extrabold tracking-tight text-[#2B1E16] leading-tight">
                Shep&apos;s Custom Woodworks
              </div>
              <div className="text-[11px] font-medium text-[#7A5E4B] flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#A6511A]" />
                Brownfield, Maine
              </div>
            </div>
          </a>

          <nav className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm font-semibold">
            <a
              href="#portfolio"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg text-[#5B4333] hover:text-[#2B1E16] hover:bg-[#EFE6D6] transition-colors"
            >
              Portfolio
            </a>
            {upcomingEvents.length > 0 && (
              <a
                href="#events"
                className="hidden sm:inline-block px-3 py-1.5 rounded-lg text-[#5B4333] hover:text-[#2B1E16] hover:bg-[#EFE6D6] transition-colors"
              >
                Markets
              </a>
            )}
            {reviews.length > 0 && (
              <a
                href="#reviews"
                className="hidden sm:inline-block px-3 py-1.5 rounded-lg text-[#5B4333] hover:text-[#2B1E16] hover:bg-[#EFE6D6] transition-colors"
              >
                Reviews
              </a>
            )}
            <a
              href="https://www.facebook.com/shepscw"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#5B4333] hover:text-[#2B1E16] hover:bg-[#EFE6D6] transition-colors"
            >
              Facebook
              <ExternalLink className="w-3 h-3 opacity-60" />
            </a>
            <a
              href="#quote-section"
              className="px-3.5 py-1.5 rounded-lg bg-[#9A4A12] hover:bg-[#7F3B0D] text-[#FFFDF8] shadow-xs transition-colors"
            >
              Request a Quote
            </a>
          </nav>
        </div>
      </header>

      {/* Warm Timber Hero Section */}
      <section
        id="top"
        className="relative overflow-hidden bg-gradient-to-br from-[#2B1D14] via-[#3B281B] to-[#231710] text-[#FAF5EC] border-b-4 border-[#9A4A12]"
      >
        {/* Subtle warm wood-grain inspired radial glow */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, #D97706 0%, transparent 45%), radial-gradient(circle at 80% 75%, #92400E 0%, transparent 50%)',
          }}
        />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-8 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs font-semibold">
              <Trees className="w-3.5 h-3.5" />
              Handcrafted in the Western Maine Foothills
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.12]">
              Custom Woodwork, Carved Signs &amp; Laser Keepsakes
            </h1>
            <p className="text-sm sm:text-base text-[#E6D8C7] max-w-2xl leading-relaxed">
              From hand-routed cabin signs and custom-engraved family ornaments to hardwood cutting boards, turned
              bowls, and heirloom furniture — every piece is made to order in our Brownfield, Maine woodshop.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCustomizerTab('christmas-tree');
                  setCustomizerOpen(true);
                }}
                className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#1F140E] font-bold text-sm shadow-lg shadow-black/25 transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Try Live Customizer
              </button>
              <a
                href="#quote-section"
                className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-semibold text-sm transition-colors"
              >
                Request a Free Quote
              </a>
              <a
                href="#portfolio"
                className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-semibold text-sm transition-colors"
              >
                Browse Recent Work
              </a>
            </div>
          </div>

          <div className="md:col-span-4 flex justify-center">
            <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-3xl bg-[#FFFDF8] p-4 shadow-2xl border-4 border-[#9A4A12]/60 flex items-center justify-center">
              <img
                src="/shepscw-logo.png"
                alt="Shep's Custom Woodworks Logo"
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>

        {/* Craft Highlights Strip */}
        <div className="relative bg-black/25 border-t border-white/10">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-[#E8DAC8]">
            <div className="flex items-center gap-2">
              <Hammer className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Small-batch craftsmanship &amp; real hardwoods</span>
            </div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Personalized laser engraving &amp; custom carving</span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Local pickup in Brownfield, ME &amp; ME/NH fairs</span>
            </div>
          </div>
        </div>
      </section>

      {/* Portfolio Gallery Section */}
      <section id="portfolio" className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-14 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#9A4A12]">Our Work</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#2B1E16] mt-1">Shop Portfolio</h2>
            <p className="text-sm text-[#6B5444] mt-1">
              Click any piece to view up close or request a custom version made just for you.
            </p>
          </div>

          {(categories.length > 1 || hasAvailableItems) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {hasAvailableItems && (
                <button
                  type="button"
                  onClick={() => setOnlyAvailable((v) => !v)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                    onlyAvailable
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                  }`}
                >
                  Available Now
                </button>
              )}
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    activeCategory === cat
                      ? 'bg-[#2B1E16] text-[#FAF5EC] border-[#2B1E16]'
                      : 'bg-[#FFFDF8] text-[#5B4333] border-[#DFCEB8] hover:border-[#9A4A12]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {loadingPortfolio ? (
          <div className="py-16 text-center text-[#7A5E4B] flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#9A4A12]" />
            <span className="text-sm">Loading shop portfolio...</span>
          </div>
        ) : filteredPortfolio.length === 0 ? (
          <div className="rounded-2xl bg-[#FFFDF8] border border-[#E5D8C5] p-10 text-center space-y-2">
            <ImageIcon className="w-8 h-8 text-[#B59E88] mx-auto" />
            <h3 className="text-base font-bold text-[#2B1E16]">Portfolio Gallery Coming Soon</h3>
            <p className="text-sm text-[#6B5444] max-w-md mx-auto">
              We&apos;re adding fresh photos from the shop! In the meantime, tell us what you have in mind using the
              quote form below.
            </p>
          </div>
        ) : (
          <div
            onMouseEnter={() => setPortfolioPaused(true)}
            onMouseLeave={() => setPortfolioPaused(false)}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {visiblePortfolio.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl bg-[#FFFDF8] border border-[#E5D8C5] overflow-hidden shadow-xs hover:shadow-md hover:border-[#C9A882] transition-all flex flex-col"
                >
                  {item.photoDataUrl ? (
                    <button
                      type="button"
                      onClick={() => setLightboxItem(item)}
                      className="aspect-[4/3] w-full bg-[#EFE6D6] overflow-hidden relative group cursor-pointer"
                    >
                      <img
                        src={item.photoDataUrl}
                        alt={item.itemName}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>
                  ) : (
                    <div className="aspect-[4/3] w-full bg-[#EFE6D6] flex items-center justify-center text-[#A9927D]">
                      <ImageIcon className="w-10 h-10" />
                    </div>
                  )}

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F3E8D6] text-[#8A4212]">
                            {item.category || 'Custom'}
                          </span>
                          {item.availability === 'available' && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                              Available Now
                            </span>
                          )}
                          {item.availability === 'sold' && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EFE6D6] text-[#8A7562]">
                              Sold
                            </span>
                          )}
                        </div>
                        {item.startingPrice > 0 && (
                          <span className="text-xs font-bold text-[#2B1E16] font-mono shrink-0">
                            {item.availability === 'available'
                              ? `$${item.startingPrice.toFixed(0)}`
                              : `From $${item.startingPrice.toFixed(0)}`}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-extrabold text-[#2B1E16]">{item.itemName}</h3>
                      {item.description && (
                        <p className="text-xs text-[#6B5444] leading-relaxed line-clamp-3">{item.description}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRequestSimilar(item)}
                      className={`w-full py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
                        item.availability === 'available'
                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                          : 'bg-[#F5EBDC] hover:bg-[#9A4A12] text-[#7A380D] hover:text-white'
                      }`}
                    >
                      {item.availability === 'available' ? 'Inquire / Claim This Piece' : 'Request Something Similar'}
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {filteredPortfolio.length > PORTFOLIO_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {!showAllPortfolio ? (
                  <>
                    <div className="inline-flex items-center gap-1.5 bg-[#FFFDF8] border border-[#E5D8C5] rounded-full px-2 py-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPortfolioPage((p) => (p - 1 + totalPortfolioPages) % totalPortfolioPages)
                        }
                        aria-label="Previous portfolio set"
                        className="p-1 rounded-full hover:bg-[#EFE6D6] text-[#5B4333] cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <div className="flex items-center gap-1.5 px-1">
                        {Array.from({ length: totalPortfolioPages }).map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setPortfolioPage(idx)}
                            aria-label={`Portfolio view ${idx + 1}`}
                            className={`h-2 rounded-full transition-all cursor-pointer ${
                              portfolioPage === idx
                                ? 'w-5 bg-[#9A4A12]'
                                : 'w-2 bg-[#D6C3AC] hover:bg-[#B29778]'
                            }`}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setPortfolioPage((p) => (p + 1) % totalPortfolioPages)}
                        aria-label="Next portfolio set"
                        className="p-1 rounded-full hover:bg-[#EFE6D6] text-[#5B4333] cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAllPortfolio(true)}
                      className="px-4 py-2 rounded-full bg-[#2B1E16] hover:bg-[#3F2C20] text-[#FAF5EC] text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      Show All {filteredPortfolio.length} Pieces
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAllPortfolio(false);
                      setPortfolioPage(0);
                      const el = document.getElementById('portfolio');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="px-4 py-2 rounded-full bg-[#FFFDF8] hover:bg-[#EFE6D6] border border-[#DFCEB8] text-[#5B4333] text-xs font-bold transition-colors cursor-pointer"
                  >
                    Show Less (Back to 6 Rotating)
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Upcoming Craft Fairs & Markets (auto-pulled from Events, no booth fees) */}
      {upcomingEvents.length > 0 && (
        <section id="events" className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-14 space-y-5">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#9A4A12]">In Person</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#2B1E16] mt-1">Where to Find Us Next</h2>
            <p className="text-sm text-[#6B5444] mt-1">
              Stop by our booth at upcoming Maine &amp; New Hampshire craft fairs and farmers markets.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {upcomingEvents.map((ev) => (
              <div
                key={ev.id}
                className="rounded-2xl bg-[#FFFDF8] border border-[#E5D8C5] p-4 shadow-xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[#2B1E16]">{ev.name}</h3>
                  {ev.state && (
                    <span className="px-2 py-0.5 rounded-full bg-[#F3E8D6] text-[#8A4212] text-[10px] font-bold shrink-0">
                      {ev.state}
                    </span>
                  )}
                </div>
                <div className="space-y-1.5 text-xs text-[#6B5444]">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#9A4A12] shrink-0" />
                    <span>
                      {formatEventDate(ev.startDate)}
                      {ev.endDate && ev.endDate !== ev.startDate ? ` – ${formatEventDate(ev.endDate)}` : ''}
                    </span>
                  </div>
                  {(ev.startTime || ev.endTime) && (
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#9A4A12] shrink-0" />
                      <span>
                        {formatEventTime(ev.startTime)}
                        {ev.endTime ? ` – ${formatEventTime(ev.endTime)}` : ''}
                      </span>
                    </div>
                  )}
                  {ev.location && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#9A4A12] shrink-0" />
                      <span>{ev.location}</span>
                    </div>
                  )}
                </div>
                <div className="pt-2 border-t border-[#EFE6D6] flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  {ev.location && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.location)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF6EE] hover:bg-[#EFE6D6] border border-[#DFCEB8] text-[#7A380D]"
                    >
                      <Navigation className="w-3 h-3" />
                      Directions
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadEventIcs(ev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF6EE] hover:bg-[#EFE6D6] border border-[#DFCEB8] text-[#5B4333] cursor-pointer"
                  >
                    <CalendarPlus className="w-3 h-3" />
                    Add to Calendar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Customer Reviews Strip + Leave a Review */}
      <section id="reviews" className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-14 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#9A4A12]">
              Customer Reviews
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#2B1E16] mt-1">
              What Neighbors &amp; Shoppers Say
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setReviewFormOpen((prev) => !prev);
                setPubRevSubmitted(false);
                setPubRevError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#9A4A12] hover:bg-[#7F3B0D] text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
            >
              <Star className="w-3.5 h-3.5 fill-current" />
              {reviewFormOpen ? 'Close Review Form' : 'Leave a Review'}
            </button>
            <a
              href="https://www.facebook.com/shepscw/reviews"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9A4A12] hover:underline"
            >
              Read &amp; Leave Reviews on Facebook
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {reviewFormOpen && (
          <div className="rounded-2xl bg-[#FFFDF8] border border-[#DFCEB8] p-5 sm:p-6 shadow-xs">
            {pubRevSubmitted ? (
              <div className="text-center py-4 space-y-3">
                <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-[#2B1E16]">Thank you for sharing your review!</h3>
                  <p className="text-xs sm:text-sm text-[#6B5444] max-w-md mx-auto">
                    Your review has been sent for quick approval and will appear here shortly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReviewFormOpen(false);
                    setPubRevSubmitted(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#EFE6D6] hover:bg-[#E2D4BF] text-[#2B1E16] text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitPublicReview} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-[#2B1E16]">Share Your Experience</h3>
                    <p className="text-xs text-[#6B5444]">
                      Bought a custom piece or visited us at a market? Tell neighbors how it turned out!
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((starVal) => (
                      <button
                        key={starVal}
                        type="button"
                        onClick={() => setPubRevRating(starVal)}
                        className="p-1 cursor-pointer transition-transform hover:scale-110"
                        title={`${starVal} star${starVal > 1 ? 's' : ''}`}
                      >
                        <Star
                          className={`w-5 h-5 ${
                            starVal <= pubRevRating
                              ? 'text-amber-500 fill-amber-500'
                              : 'text-[#D6C5AF]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#4A3628] mb-1">Your Name *</label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={pubRevAuthor}
                      onChange={(e) => setPubRevAuthor(e.target.value)}
                      placeholder="e.g. Sarah M."
                      className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] px-3 py-2 text-sm text-[#2B1E16] focus:outline-none focus:border-[#9A4A12]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#4A3628] mb-1">Town / State</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={pubRevLocation}
                      onChange={(e) => setPubRevLocation(e.target.value)}
                      placeholder="e.g. Fryeburg, ME"
                      className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] px-3 py-2 text-sm text-[#2B1E16] focus:outline-none focus:border-[#9A4A12]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#4A3628] mb-1">Piece Purchased</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={pubRevItemName}
                      onChange={(e) => setPubRevItemName(e.target.value)}
                      placeholder="e.g. Carved Camp Sign"
                      className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] px-3 py-2 text-sm text-[#2B1E16] focus:outline-none focus:border-[#9A4A12]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A3628] mb-1">Your Review *</label>
                  <textarea
                    required
                    rows={3}
                    minLength={5}
                    maxLength={1000}
                    value={pubRevQuote}
                    onChange={(e) => setPubRevQuote(e.target.value)}
                    placeholder="What did you love about your piece?"
                    className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] px-3 py-2 text-sm text-[#2B1E16] focus:outline-none focus:border-[#9A4A12]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#4A3628] mb-1">
                    Add a Photo of Your Piece <span className="font-normal text-[#8A715D]">(optional)</span>
                  </label>
                  {pubRevPhoto ? (
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#FAF6EE] border border-[#DFCEB8]">
                      <img
                        src={pubRevPhoto}
                        alt="Review upload preview"
                        className="w-16 h-16 rounded-lg object-cover border border-[#DFCEB8] shrink-0"
                      />
                      <div className="flex-1 text-xs text-[#4A3628]">
                        <div className="font-bold">Photo attached</div>
                        <div className="text-[#7A5E4B]">Will appear with your review once approved.</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPubRevPhoto(undefined)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setPubRevDragActive(true);
                      }}
                      onDragLeave={() => setPubRevDragActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setPubRevDragActive(false);
                        const file = Array.from(e.dataTransfer.files || []).find((f) => f.type.startsWith('image/'));
                        if (file) void handlePublicReviewPhotoFile(file);
                      }}
                      className={`flex flex-col sm:flex-row items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed cursor-pointer transition-colors text-xs ${
                        pubRevDragActive
                          ? 'border-[#9A4A12] bg-[#F3E8D6]/70 text-[#2B1E16]'
                          : 'border-[#DFCEB8] bg-[#FAF6EE] text-[#6B5444] hover:border-[#9A4A12]/60'
                      }`}
                    >
                      <Camera className="w-4 h-4 text-[#9A4A12] shrink-0" />
                      <span>
                        <strong className="text-[#2B1E16]">Click to upload / take a photo</strong> or drag &amp; drop an image here
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handlePublicReviewPhotoFile(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>

                {pubRevError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                    {pubRevError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewFormOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[#EFE6D6] hover:bg-[#E2D4BF] text-[#2B1E16] text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={pubRevSubmitting}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#9A4A12] hover:bg-[#7F3B0D] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                  >
                    {pubRevSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Sending...
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" /> Submit Review
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {reviews.length > 0 ? (
          <div className="space-y-4">
            <div
              className="grid grid-cols-1 md:grid-cols-3 gap-4"
              onMouseEnter={() => setReviewsPaused(true)}
              onMouseLeave={() => setReviewsPaused(false)}
            >
              {visibleReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-2xl bg-[#FFFDF8] border border-[#E5D8C5] p-5 shadow-xs flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-0.5 text-amber-500">
                        {Array.from({ length: Math.max(1, Math.min(5, rev.rating || 5)) }).map((_, i) => (
                          <Star key={i} className="w-3.5 h-3.5 fill-amber-500" />
                        ))}
                      </div>
                      {rev.source && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F3E8D6] text-[#8A4212]">
                          {rev.source}
                        </span>
                      )}
                    </div>
                    {rev.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setReviewLightboxPhoto({
                            url: rev.photoDataUrl!,
                            caption: `${rev.author}${rev.itemName ? ` — ${rev.itemName}` : ''}`,
                          })
                        }
                        className="w-full overflow-hidden rounded-xl border border-[#EFE6D6] cursor-pointer group block"
                        title="Click to enlarge review photo"
                      >
                        <img
                          src={rev.photoDataUrl}
                          alt={rev.itemName ? `${rev.itemName} shared by ${rev.author}` : `Review photo by ${rev.author}`}
                          className="h-40 w-full object-cover group-hover:scale-[1.02] transition-transform"
                        />
                      </button>
                    )}
                    <p className="text-xs sm:text-sm text-[#4A3628] leading-relaxed">
                      &ldquo;{rev.quote}&rdquo;
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#EFE6D6] text-xs">
                    <div className="font-extrabold text-[#2B1E16]">
                      {rev.author}
                      {rev.location ? ` · ${rev.location}` : ''}
                    </div>
                    {rev.itemName && <div className="text-[11px] text-[#7A5E4B]">{rev.itemName}</div>}
                  </div>
                </div>
              ))}
            </div>

            {reviews.length > REVIEWS_PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {!showAllReviews ? (
                  <>
                    <div className="inline-flex items-center gap-1.5 bg-[#FFFDF8] border border-[#E5D8C5] rounded-full px-2 py-1">
                      <button
                        type="button"
                        onClick={() =>
                          setReviewPage((p) => (p - 1 + totalReviewPages) % totalReviewPages)
                        }
                        aria-label="Previous reviews set"
                        className="p-1 rounded-full hover:bg-[#EFE6D6] text-[#5B4333] cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <div className="flex items-center gap-1.5 px-1">
                        {Array.from({ length: totalReviewPages }).map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setReviewPage(idx)}
                            aria-label={`Reviews view ${idx + 1}`}
                            className={`h-2 rounded-full transition-all cursor-pointer ${
                              reviewPage === idx
                                ? 'w-5 bg-[#9A4A12]'
                                : 'w-2 bg-[#D6C3AC] hover:bg-[#B29778]'
                            }`}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setReviewPage((p) => (p + 1) % totalReviewPages)}
                        aria-label="Next reviews set"
                        className="p-1 rounded-full hover:bg-[#EFE6D6] text-[#5B4333] cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowAllReviews(true)}
                      className="px-4 py-2 rounded-full bg-[#2B1E16] hover:bg-[#3F2C20] text-[#FAF5EC] text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      Show All {reviews.length} Reviews
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAllReviews(false);
                      setReviewPage(0);
                    }}
                    className="px-4 py-2 rounded-full bg-[#EFE6D6] hover:bg-[#E2D4BF] text-[#2B1E16] text-xs font-bold transition-colors cursor-pointer"
                  >
                    Show 3 Rotating Reviews
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          !reviewFormOpen && (
            <div className="rounded-2xl bg-[#FFFDF8] border border-[#E5D8C5] p-6 text-center text-xs sm:text-sm text-[#6B5444]">
              Have a piece from Shep&apos;s Custom Woodworks? Click <strong>Leave a Review</strong> above to share a photo and be the first featured review!
            </div>
          )
        )}
      </section>

      {/* How Custom Orders Work (3-step strip) */}
      <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-14">
        <div className="rounded-2xl bg-[#FFFDF8] border border-[#E5D8C5] p-6 sm:p-8 shadow-xs space-y-6">
          <div className="text-center">
            <span className="text-xs font-bold uppercase tracking-widest text-[#9A4A12]">Simple Process</span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#2B1E16] mt-1">How Custom Orders Work</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-center">
            <div className="space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-[#F3E8D6] text-[#9A4A12] flex items-center justify-center mx-auto">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-extrabold text-[#2B1E16]">1. Share Your Idea</h3>
              <p className="text-xs text-[#6B5444] leading-relaxed">
                Send your wording, rough size, or an inspiration photo using the quick quote form below.
              </p>
            </div>
            <div className="space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-[#F3E8D6] text-[#9A4A12] flex items-center justify-center mx-auto">
                <FileCheck2 className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-extrabold text-[#2B1E16]">2. Approve Proof &amp; Quote</h3>
              <p className="text-xs text-[#6B5444] leading-relaxed">
                We&apos;ll reply with wood options, a clear price quote, and a design proof before we cut or carve.
              </p>
            </div>
            <div className="space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-[#F3E8D6] text-[#9A4A12] flex items-center justify-center mx-auto">
                <PackageCheck className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-extrabold text-[#2B1E16]">3. Handcrafted &amp; Ready</h3>
              <p className="text-xs text-[#6B5444] leading-relaxed">
                Built and finished in our Brownfield, Maine shop — ready for local pickup, market pickup, or shipping.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Live Customizer Promo Strip */}
      <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-14">
        <div className="rounded-2xl bg-gradient-to-br from-[#2B1D14] to-[#3E2A1C] text-[#FAF5EC] p-6 sm:p-8 border border-[#9A4A12]/50 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-amber-300">
              <Sparkles className="w-3.5 h-3.5" /> Interactive Previewer
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              Design &amp; Preview Your Own Custom Piece
            </h2>
            <p className="text-xs sm:text-sm text-[#E6D8C7]">
              Try out family names, dog &amp; cat paws, cow tag stocking ornaments, state map pins, or custom signs
              live — then send your exact preview straight to us for a free quote.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['christmas-tree', 'Name Tree'],
                ['crossword-ornament', 'Crossword'],
                ['cow-tag', 'Cow Tags'],
                ['map-silhouette', 'State Map'],
                ['custom-sign', 'Custom Sign'],
              ] as const
            ).map(([tId, label]) => (
              <button
                key={tId}
                type="button"
                onClick={() => {
                  setCustomizerTab(tId);
                  setCustomizerOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#1F140E] font-bold text-xs shadow-sm transition-colors cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Request a Custom Quote Section */}
      <section id="quote-section" className="bg-[#EFE6D6]/70 border-y border-[#E2D4BF] py-14">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="text-center space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest text-[#9A4A12]">Custom Orders</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#2B1E16]">Request a Free Quote</h2>
            <p className="text-sm text-[#6B5444]">
              Tell us what you&apos;d like made — we&apos;ll get back to you with pricing, wood options, and turnaround
              time.
            </p>
            <div className="pt-1">
              <a
                href="https://m.me/shepscw?text=Hi!%20I%27d%20like%20to%20ask%20about%20a%20custom%20woodwork%20piece."
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFFDF8] hover:bg-[#F5EBDC] border border-[#DFCEB8] text-xs font-bold text-[#7A380D] shadow-2xs transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#9A4A12]" />
                Prefer to chat? Message us on Facebook Messenger
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            </div>
          </div>

          {submitted ? (
            <div className="rounded-2xl bg-[#FFFDF8] border border-emerald-700/30 p-8 text-center space-y-3 shadow-sm">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <h3 className="text-lg font-extrabold text-[#2B1E16]">Quote Request Received!</h3>
              <p className="text-sm text-[#5B4333] max-w-md mx-auto">
                Thank you for reaching out to Shep&apos;s Custom Woodworks. We&apos;ll review your project details and
                follow up soon.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="mt-2 px-4 py-2 rounded-xl bg-[#2B1E16] hover:bg-[#3F2C20] text-[#FAF5EC] text-xs font-bold cursor-pointer"
              >
                Submit Another Request
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmitQuote}
              className="rounded-2xl bg-[#FFFDF8] border border-[#E2D4BF] p-5 sm:p-7 shadow-sm space-y-4 text-sm"
            >
              {customizerSpec && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                  <span className="font-semibold">
                    Live Customizer Design Attached ({customizerSpec.generator})
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomizerSpec(undefined)}
                    className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
                    title="Clear customizer design"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {referenceItem && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  <span>
                    Inspired by: <strong>{referenceItem}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReferenceItem('')}
                    className="text-amber-700 hover:text-amber-950 cursor-pointer"
                    title="Clear reference item"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#4A3628] mb-1">Your Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Jane Smith"
                    className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] focus:border-[#9A4A12] focus:outline-none px-3.5 py-2.5 text-[#2B1E16]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4A3628] mb-1">Email or Phone *</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="jane@email.com or (207) 555-0123"
                    className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] focus:border-[#9A4A12] focus:outline-none px-3.5 py-2.5 text-[#2B1E16]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#4A3628] mb-1">Project Type</label>
                  <select
                    value={projectType}
                    onChange={(e) => setProjectType(e.target.value)}
                    className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] focus:border-[#9A4A12] focus:outline-none px-3.5 py-2.5 text-[#2B1E16]"
                  >
                    {PROJECT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4A3628] mb-1">Approximate Size (Optional)</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={dimensions}
                    onChange={(e) => setDimensions(e.target.value)}
                    placeholder='e.g. 24" × 10" sign or 4" ornament'
                    className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] focus:border-[#9A4A12] focus:outline-none px-3.5 py-2.5 text-[#2B1E16]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#4A3628] mb-1">Pickup / Delivery Preference</label>
                  <select
                    value={deliveryPreference}
                    onChange={(e) => setDeliveryPreference(e.target.value)}
                    className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] focus:border-[#9A4A12] focus:outline-none px-3.5 py-2.5 text-[#2B1E16]"
                  >
                    {DELIVERY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4A3628] mb-1">
                    Needed By Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={neededBy}
                    onChange={(e) => setNeededBy(e.target.value)}
                    className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] focus:border-[#9A4A12] focus:outline-none px-3.5 py-2.5 text-[#2B1E16]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4A3628] mb-1">
                  Project Details &amp; Personalization *
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={1500}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Tell us the wording, wood preference, deadline, or any custom ideas you have in mind..."
                  className="w-full rounded-xl bg-[#FAF6EE] border border-[#DFCEB8] focus:border-[#9A4A12] focus:outline-none px-3.5 py-2.5 text-[#2B1E16]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF6EE] hover:bg-[#F1E6D4] border border-[#DFCEB8] text-xs font-semibold text-[#5B4333] cursor-pointer transition-colors">
                    <Camera className="w-4 h-4 text-[#9A4A12]" />
                    <span>Take Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) {
                          const compressed = await compressPhotoToDataUrl(f, 900, 0.72);
                          setPhotoDataUrl(compressed);
                        }
                      }}
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF6EE] hover:bg-[#F1E6D4] border border-[#DFCEB8] text-xs font-semibold text-[#5B4333] cursor-pointer transition-colors">
                    <ImageIcon className="w-4 h-4 text-[#9A4A12]" />
                    <span>{photoDataUrl ? 'Replace from Gallery' : 'Choose from Gallery'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) {
                          const compressed = await compressPhotoToDataUrl(f, 900, 0.72);
                          setPhotoDataUrl(compressed);
                        }
                      }}
                    />
                  </label>
                </div>

                {photoDataUrl && (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setReviewLightboxPhoto({
                          url: photoDataUrl,
                          caption: 'Attached Design / Reference Preview',
                        })
                      }
                      className="p-1 rounded-lg bg-[#FAF6EE] border border-[#DFCEB8] hover:border-[#9A4A12] cursor-pointer transition-colors"
                      title="Click to view full image"
                    >
                      <img
                        src={photoDataUrl}
                        alt="Reference preview"
                        className="h-14 max-w-[140px] object-contain"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl(undefined)}
                      className="text-xs text-red-700 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              {submitError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{submitError}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#9A4A12] hover:bg-[#7F3B0D] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sending Request...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Send Custom Quote Request
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Footer with Contact, Facebook & discreet Owner Login */}
      <footer className="mt-auto bg-[#231812] text-[#CBB8A2] border-t border-[#3E2C20]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
          <div className="text-center md:text-left space-y-1">
            <div>
              <strong className="text-[#FAF5EC]">Shep&apos;s Custom Woodworks</strong> &bull; Brownfield, Maine
            </div>
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 text-[#D8C7B4]">
              <a
                href="mailto:shepscw@gmail.com"
                className="inline-flex items-center gap-1.5 hover:text-amber-300 transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-amber-400" />
                shepscw@gmail.com
              </a>
              <a
                href="https://www.facebook.com/shepscw"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-amber-300 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                facebook.com/shepscw
              </a>
              <a
                href="https://m.me/shepscw?text=Hi!%20I%27d%20like%20to%20ask%20about%20a%20custom%20woodwork%20piece."
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-amber-300 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                Messenger
              </a>
              <a
                href="https://www.facebook.com/shepscw/reviews"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-amber-300 transition-colors"
              >
                <Star className="w-3.5 h-3.5 text-amber-400" />
                Reviews
              </a>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {authError && <span className="text-red-400">{authError}</span>}
            {isOwnerPreview && onExitOwnerPreview ? (
              <button
                type="button"
                onClick={onExitOwnerPreview}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Shop Hub
              </button>
            ) : (
              <button
                type="button"
                onClick={onOwnerSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[#D8C7B4] hover:text-white transition-colors cursor-pointer"
                title="Sign in to private ShepsCW Shop Hub"
              >
                <Lock className="w-3 h-3" />
                Owner Login
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Lazy-Loaded Live Public Customizer Modal */}
      {customizerOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center text-white text-sm gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
              Loading live customizer...
            </div>
          }
        >
          <PublicCustomizer
            initialTab={customizerTab}
            onClose={() => setCustomizerOpen(false)}
            onApplyDesign={(payload: AppliedCustomizerDesign) => {
              setProjectType(payload.projectType);
              setDimensions(payload.dimensions);
              setDetails(payload.details);
              setPhotoDataUrl(payload.photoDataUrl);
              setCustomizerSpec(payload.customizerSpec);
              setSubmitted(false);
              setCustomizerOpen(false);
              const el = document.getElementById('quote-section');
              if (el) el.scrollIntoView({ behavior: 'smooth' });
            }}
          />
        </Suspense>
      )}

      {/* Portfolio Photo Lightbox */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="max-w-3xl w-full rounded-2xl bg-[#FFFDF8] overflow-hidden shadow-2xl border border-[#DFCEB8]"
            onClick={(e) => e.stopPropagation()}
          >
            {lightboxItem.photoDataUrl && (
              <div className="bg-[#1F140E] max-h-[65vh] flex items-center justify-center overflow-hidden">
                <img
                  src={lightboxItem.photoDataUrl}
                  alt={lightboxItem.itemName}
                  className="max-h-[65vh] w-auto object-contain"
                />
              </div>
            )}
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#9A4A12]">{lightboxItem.category}</div>
                <h3 className="text-lg font-extrabold text-[#2B1E16]">{lightboxItem.itemName}</h3>
                {lightboxItem.description && (
                  <p className="text-sm text-[#6B5444] mt-1">{lightboxItem.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRequestSimilar(lightboxItem)}
                  className="px-4 py-2 rounded-xl bg-[#9A4A12] hover:bg-[#7F3B0D] text-white text-xs font-bold cursor-pointer"
                >
                  Request Similar
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  className="p-2 rounded-xl bg-[#EFE6D6] hover:bg-[#E2D4BF] text-[#2B1E16] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Review Photo Lightbox */}
      {reviewLightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReviewLightboxPhoto(null)}
        >
          <div
            className="max-w-2xl w-full rounded-2xl bg-[#FFFDF8] overflow-hidden shadow-2xl border border-[#DFCEB8]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1F140E] max-h-[70vh] flex items-center justify-center overflow-hidden">
              <img
                src={reviewLightboxPhoto.url}
                alt={reviewLightboxPhoto.caption}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
            <div className="p-4 flex items-center justify-between gap-4">
              <div className="text-sm font-bold text-[#2B1E16]">{reviewLightboxPhoto.caption}</div>
              <button
                type="button"
                onClick={() => setReviewLightboxPhoto(null)}
                className="p-2 rounded-xl bg-[#EFE6D6] hover:bg-[#E2D4BF] text-[#2B1E16] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
