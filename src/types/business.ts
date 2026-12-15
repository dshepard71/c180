export type UsState = 'ME' | 'NH' | '';
export type SaleCategory = 'Signs' | 'Bowls' | 'Cutting Boards' | 'Custom Furniture' | 'Other';
export type PaymentMethod = 'Cash' | 'Venmo' | 'Card' | 'Check' | 'Other';
export type ExpenseType = 'Materials' | 'Booth Fee' | 'Tools' | 'Shipping' | 'Marketing' | 'Other';
export type AssetStatus = 'Good' | 'Needs Repair' | 'Sold';

export interface SavedVenue {
  id: string;
  name: string;
  location: string;
  state: UsState;
  defaultBoothFee: number;
  defaultMiles: number; // Round-trip miles from shop
  defaultStartTime: string;
  defaultEndTime: string;
}

export interface ShopEvent {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  location: string;
  boothFee: number;
  startTime: string;
  endTime: string;
  state: UsState;
}

export interface SaleRecord {
  id: string;
  date: string; // YYYY-MM-DD
  eventId: string;
  marketLocation: string;
  itemDescription: string;
  category: string;
  price: number;
  paymentMethod: string;
  photoDataUrl?: string;
}

export interface ExpenseRecord {
  id: string;
  date: string; // YYYY-MM-DD
  expenseType: string;
  description: string;
  amount: number;
  eventId: string;
  receiptPhotoDataUrl?: string;
}

export interface MileageRecord {
  id: string;
  date: string; // YYYY-MM-DD
  eventId: string;
  destination: string;
  startOdometer?: number;
  endOdometer?: number;
  miles: number;
  inProgress?: boolean;
}

export interface AssetRecord {
  id: string;
  datePurchased: string; // YYYY-MM-DD
  toolName: string;
  brandModel: string;
  serialNumber: string;
  purchasePrice: number;
  status: AssetStatus;
  photoDataUrl?: string;
}

export type PortfolioAvailability = 'made-to-order' | 'available' | 'sold';

export interface PortfolioItem {
  id: string;
  itemName: string;
  category: string;
  startingPrice: number;
  description: string;
  availability?: PortfolioAvailability;
  photoDataUrl?: string;
}

export interface QuoteRequest {
  id: string;
  createdAt: string; // ISO timestamp
  customerName: string;
  contact: string; // Email or phone
  projectType: string;
  dimensions: string;
  details: string;
  deliveryPreference: string;
  referenceItem?: string;
  photoDataUrl?: string;
}

export interface QuickSalePreset {
  id: string;
  label: string;
  category: string;
  price: number;
}

export interface BusinessData {
  venues: SavedVenue[];
  events: ShopEvent[];
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  mileage: MileageRecord[];
  assets: AssetRecord[];
  portfolio: PortfolioItem[];
  quickSales: QuickSalePreset[];
  irsMileageRate: number; // e.g., 0.70 $/mile
}

export const DEFAULT_QUICK_SALES: QuickSalePreset[] = [
  { id: 'qs1', label: 'Keychain', category: 'Other', price: 5 },
  { id: 'qs2', label: 'Small Sign', category: 'Signs', price: 25 },
  { id: 'qs3', label: 'Bowl', category: 'Bowls', price: 25 },
  { id: 'qs4', label: '2 Bowls', category: 'Bowls', price: 50 },
  { id: 'qs5', label: 'Custom Sign', category: 'Signs', price: 40 },
  { id: 'qs6', label: 'Cutting Board', category: 'Cutting Boards', price: 70 },
];

export const DEFAULT_VENUES: SavedVenue[] = [
  {
    id: 'v-fryeburg-fm',
    name: 'Fryeburg Farmers Market',
    location: 'Fryeburg Fairgrounds',
    state: 'ME',
    defaultBoothFee: 10,
    defaultMiles: 21,
    defaultStartTime: '09:00',
    defaultEndTime: '13:00',
  },
  {
    id: 'v-fryeburg-flea',
    name: 'Fryeburg Fleamarket',
    location: 'Fryeburg Fairgrounds',
    state: 'ME',
    defaultBoothFee: 22,
    defaultMiles: 21,
    defaultStartTime: '06:30',
    defaultEndTime: '14:00',
  },
  {
    id: 'v-brownfield-fm',
    name: 'Brownfield Farmers Market',
    location: 'Brownfield, ME',
    state: 'ME',
    defaultBoothFee: 0,
    defaultMiles: 6,
    defaultStartTime: '14:00',
    defaultEndTime: '18:00',
  },
  {
    id: 'v-custom-me',
    name: 'Custom Orders - ME',
    location: 'Brownfield, ME',
    state: 'ME',
    defaultBoothFee: 0,
    defaultMiles: 0,
    defaultStartTime: '',
    defaultEndTime: '',
  },
  {
    id: 'v-custom-nh',
    name: 'Custom Orders - NH',
    location: 'New Hampshire',
    state: 'NH',
    defaultBoothFee: 0,
    defaultMiles: 0,
    defaultStartTime: '',
    defaultEndTime: '',
  },
];

export const EMPTY_BUSINESS_DATA: BusinessData = {
  venues: DEFAULT_VENUES,
  events: [],
  sales: [],
  expenses: [],
  mileage: [],
  assets: [],
  portfolio: [],
  quickSales: DEFAULT_QUICK_SALES,
  irsMileageRate: 0.7,
};

export const BUSINESS_STORAGE_KEY = 'shepscw_business_data_v1';
