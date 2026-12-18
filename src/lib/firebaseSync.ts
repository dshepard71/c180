import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  deleteDoc,
  writeBatch,
  increment,
} from 'firebase/firestore';
import {
  EMPTY_BUSINESS_DATA,
  type BusinessData,
  type CustomerReview,
  type PortfolioItem,
  type QuoteRequest,
} from '../types/business';
import type { ShopOrder } from '../types/shop';

export const ALLOWED_OWNER_EMAIL = 'djdshep@gmail.com';

const firebaseConfig = {
  projectId: 'shepscw',
  appId: '1:1090243056217:web:ee627f7f0722f138319748',
  storageBucket: 'shepscw.firebasestorage.app',
  apiKey: 'AIzaSyDjBUG8xjh5PyOpxeq-URbcyEJ_5m0n_KU',
  authDomain: 'shepscw.firebaseapp.com',
  messagingSenderId: '1090243056217',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function subscribeToAuth(cb: (user: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogleOwner(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const email = (result.user.email || '').toLowerCase();
  if (email !== ALLOWED_OWNER_EMAIL) {
    await signOut(auth);
    throw new Error(`Access restricted to ${ALLOWED_OWNER_EMAIL}. Signed out of ${email}.`);
  }
  return result.user;
}

export async function signOutOwner(): Promise<void> {
  await signOut(auth);
}

/** Strip undefined fields recursively so Firestore setDoc never throws on undefined properties */
function cleanForFirestore<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

/**
 * Load all collections from Cloud Firestore.
 * Returns null if Firestore has never been initialized yet (allowing automatic 1st-login migration from localStorage!).
 */
export async function loadAllFromFirestore(): Promise<{
  business: BusinessData;
  orders: ShopOrder[];
  isEmptyCloud: boolean;
}> {
  const [settingsSnap, eventsSnap, salesSnap, expSnap, miSnap, astSnap, portSnap, ordSnap, revSnap] = await Promise.all([
    getDoc(doc(db, 'settings', 'config')),
    getDocs(collection(db, 'events')),
    getDocs(collection(db, 'sales')),
    getDocs(collection(db, 'expenses')),
    getDocs(collection(db, 'mileage')),
    getDocs(collection(db, 'assets')),
    getDocs(collection(db, 'portfolio')),
    getDocs(collection(db, 'orders')),
    getDocs(collection(db, 'reviews')).catch(() => null),
  ]);

  const events = eventsSnap.docs.map((d) => d.data() as BusinessData['events'][number]);
  const sales = salesSnap.docs.map((d) => d.data() as BusinessData['sales'][number]);
  const expenses = expSnap.docs.map((d) => d.data() as BusinessData['expenses'][number]);
  const mileage = miSnap.docs.map((d) => d.data() as BusinessData['mileage'][number]);
  const assets = astSnap.docs.map((d) => d.data() as BusinessData['assets'][number]);
  const portfolio = portSnap.docs.map((d) => d.data() as BusinessData['portfolio'][number]);
  const orders = ordSnap.docs.map((d) => d.data() as ShopOrder);
  const reviews = revSnap ? revSnap.docs.map((d) => d.data() as CustomerReview) : [];

  events.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  sales.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  expenses.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  mileage.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  orders.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  reviews.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const isEmptyCloud =
    !settingsSnap.exists() &&
    events.length === 0 &&
    sales.length === 0 &&
    expenses.length === 0 &&
    mileage.length === 0 &&
    assets.length === 0 &&
    portfolio.length === 0 &&
    orders.length === 0 &&
    reviews.length === 0;

  const cfg = settingsSnap.exists() ? (settingsSnap.data() as Partial<BusinessData>) : {};

  return {
    isEmptyCloud,
    business: {
      ...EMPTY_BUSINESS_DATA,
      venues: cfg.venues ?? EMPTY_BUSINESS_DATA.venues,
      quickSales: cfg.quickSales ?? EMPTY_BUSINESS_DATA.quickSales,
      irsMileageRate: cfg.irsMileageRate ?? EMPTY_BUSINESS_DATA.irsMileageRate,
      events,
      sales,
      expenses,
      mileage,
      assets,
      portfolio,
      reviews,
    },
    orders,
  };
}

/**
 * Diff-sync a single Firestore collection (only writes changed/new docs and deletes removed docs).
 */
async function syncCollection<T extends { id: string }>(
  colName: string,
  prevItems: T[],
  nextItems: T[]
): Promise<void> {
  const prevMap = new Map(prevItems.map((i) => [i.id, JSON.stringify(i)]));
  const nextIds = new Set(nextItems.map((i) => i.id));

  const toWrite: T[] = [];
  for (const item of nextItems) {
    const serialized = JSON.stringify(item);
    if (prevMap.get(item.id) !== serialized) {
      toWrite.push(item);
    }
  }

  const toDelete: string[] = [];
  for (const prev of prevItems) {
    if (!nextIds.has(prev.id)) toDelete.push(prev.id);
  }

  if (toWrite.length === 0 && toDelete.length === 0) return;

  // Firestore batches support up to 500 ops; chunk safely at 200 (also respects payload size with photos)
  const ops: (() => Promise<void>)[] = [];
  for (let i = 0; i < toWrite.length; i += 25) {
    const slice = toWrite.slice(i, i + 25);
    ops.push(async () => {
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.set(doc(db, colName, item.id), cleanForFirestore(item));
      }
      await batch.commit();
    });
  }
  for (const id of toDelete) {
    ops.push(() => deleteDoc(doc(db, colName, id)));
  }

  for (const fn of ops) {
    await fn();
  }
}

/**
 * Syncs all changed BusinessData + Orders to Cloud Firestore.
 */
export async function syncStateToFirestore(
  prevBusiness: BusinessData | null,
  nextBusiness: BusinessData,
  prevOrders: ShopOrder[] | null,
  nextOrders: ShopOrder[]
): Promise<void> {
  const basePrev = prevBusiness ?? {
    ...EMPTY_BUSINESS_DATA,
    venues: [],
    quickSales: [],
    events: [],
    sales: [],
    expenses: [],
    mileage: [],
    assets: [],
    portfolio: [],
    reviews: [],
  };

  // Sync settings doc if venues, quickSales, or mileageRate changed
  const prevCfg = JSON.stringify({
    venues: basePrev.venues,
    quickSales: basePrev.quickSales,
    irsMileageRate: basePrev.irsMileageRate,
  });
  const nextCfg = JSON.stringify({
    venues: nextBusiness.venues,
    quickSales: nextBusiness.quickSales,
    irsMileageRate: nextBusiness.irsMileageRate,
  });
  if (!prevBusiness || prevCfg !== nextCfg) {
    await setDoc(
      doc(db, 'settings', 'config'),
      cleanForFirestore({
        venues: nextBusiness.venues,
        quickSales: nextBusiness.quickSales,
        irsMileageRate: nextBusiness.irsMileageRate,
      })
    );
  }

  await Promise.all([
    syncCollection('events', basePrev.events, nextBusiness.events),
    syncCollection('publicEvents', toPublicEvents(basePrev.events), toPublicEvents(nextBusiness.events)),
    syncCollection('sales', basePrev.sales, nextBusiness.sales),
    syncCollection('expenses', basePrev.expenses, nextBusiness.expenses),
    syncCollection('mileage', basePrev.mileage, nextBusiness.mileage),
    syncCollection('assets', basePrev.assets, nextBusiness.assets),
    syncCollection('portfolio', basePrev.portfolio, nextBusiness.portfolio),
    syncCollection('reviews', basePrev.reviews ?? [], nextBusiness.reviews ?? []),
    syncCollection('orders', prevOrders ?? [], nextOrders),
  ]);
}

export interface PublicEventInfo {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  location: string;
  startTime: string;
  endTime: string;
  state: string;
}

function toPublicEvents(events: BusinessData['events']): PublicEventInfo[] {
  return events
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
    }));
}

/**
 * Public storefront: load read-only Portfolio gallery from Firestore.
 * Falls back gracefully if Firestore rules haven't been deployed yet.
 */
export async function loadPublicPortfolio(): Promise<PortfolioItem[]> {
  try {
    const snap = await getDocs(collection(db, 'portfolio'));
    return snap.docs.map((d) => d.data() as PortfolioItem);
  } catch {
    return [];
  }
}

/**
 * Public storefront: load read-only Customer Reviews from Firestore.
 */
export async function loadPublicReviews(): Promise<CustomerReview[]> {
  try {
    const snap = await getDocs(collection(db, 'reviews'));
    const list = snap.docs.map((d) => d.data() as CustomerReview);
    list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return list;
  } catch {
    return [];
  }
}

/**
 * Public storefront: submit a moderated customer review into `pendingReviews`.
 */
export async function submitPublicReview(review: CustomerReview): Promise<void> {
  await setDoc(doc(db, 'pendingReviews', review.id), cleanForFirestore(review));
}

/**
 * Owner-only: load pending customer review submissions awaiting approval.
 */
export async function loadPendingReviews(): Promise<CustomerReview[]> {
  try {
    const snap = await getDocs(collection(db, 'pendingReviews'));
    const list = snap.docs.map((d) => d.data() as CustomerReview);
    list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
    return list;
  } catch {
    return [];
  }
}

/**
 * Owner-only: delete a pending review after approving or dismissing it.
 */
export async function deletePendingReview(id: string): Promise<void> {
  await deleteDoc(doc(db, 'pendingReviews', id));
}

/**
 * Public storefront: load sanitized upcoming Craft Fairs & Markets (no booth fees).
 */
export async function loadPublicEvents(): Promise<PublicEventInfo[]> {
  try {
    const snap = await getDocs(collection(db, 'publicEvents'));
    const list = snap.docs.map((d) => d.data() as PublicEventInfo);
    list.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
    return list;
  } catch {
    return [];
  }
}

/**
 * Public storefront: submit a customer quote request into Firestore `quoteRequests`.
 */
export async function submitPublicQuoteRequest(req: QuoteRequest): Promise<void> {
  await setDoc(doc(db, 'quoteRequests', req.id), cleanForFirestore(req));
}

/**
 * Owner-only: load incoming customer quote requests from Firestore.
 */
export async function loadQuoteRequests(): Promise<QuoteRequest[]> {
  try {
    const snap = await getDocs(collection(db, 'quoteRequests'));
    const list = snap.docs.map((d) => d.data() as QuoteRequest);
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return list;
  } catch {
    return [];
  }
}

/**
 * Owner-only: remove a quote request after converting to an order or dismissing.
 */
export async function deleteQuoteRequest(id: string): Promise<void> {
  await deleteDoc(doc(db, 'quoteRequests', id));
}

export interface DailySiteAnalytics {
  date: string; // YYYY-MM-DD
  visits: number;
  fromFacebook: number;
}

/**
 * Public storefront: log 1 unique session visit (skipped for owner devices).
 */
export async function recordPublicSiteVisit(isFromFacebook: boolean): Promise<void> {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const dateId = `${y}-${m}-${d}`;
  await setDoc(
    doc(db, 'siteAnalytics', dateId),
    {
      date: dateId,
      visits: increment(1),
      ...(isFromFacebook ? { fromFacebook: increment(1) } : {}),
    },
    { merge: true }
  );
}

/**
 * Owner-only: load daily visitor stats for the Shop Hub Dashboard.
 */
export async function loadSiteAnalytics(): Promise<DailySiteAnalytics[]> {
  try {
    const snap = await getDocs(collection(db, 'siteAnalytics'));
    const list = snap.docs.map((d) => {
      const raw = d.data() as Partial<DailySiteAnalytics>;
      return {
        date: raw.date || d.id,
        visits: Number(raw.visits) || 0,
        fromFacebook: Number(raw.fromFacebook) || 0,
      };
    });
    list.sort((a, b) => b.date.localeCompare(a.date));
    return list;
  } catch {
    return [];
  }
}
