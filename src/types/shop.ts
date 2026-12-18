import type { CustomizerSpec } from './business';

export type OrderCategory = 'Furniture Build' | 'Carved Sign' | 'Laser / Ornaments' | 'Small Goods' | 'Custom';

export type OrderStatus =
  | 'Inquiry'
  | 'Deposit Paid'
  | 'Milling / Build'
  | 'Finishing'
  | 'Ready'
  | 'Completed';

export const ORDER_STATUSES: OrderStatus[] = [
  'Inquiry',
  'Deposit Paid',
  'Milling / Build',
  'Finishing',
  'Ready',
  'Completed',
];

export const ORDER_CATEGORIES: OrderCategory[] = [
  'Furniture Build',
  'Carved Sign',
  'Laser / Ornaments',
  'Small Goods',
  'Custom',
];

export interface QuoteLumberLine {
  id: string;
  label: string;
  materialId: string;
  thicknessOption: string;
  widthStr: string;
  lengthStr: string;
  qty: number;
}

export interface QuoteExtraLine {
  id: string;
  label: string;
  materialId: string;
  qty: number;
  customUnitCost: number;
}

export interface QuoteSnapshot {
  lumberLines: QuoteLumberLine[];
  extraLines: QuoteExtraLine[];
  wastePct: number;
  shopHours: number;
  hourlyRate: number;
  profitMarginPct: number;
  discountType: 'pct' | 'flat';
  discountValue: number;
  depositPct: number;
  projectQty?: number;
  notes?: string;
}

export interface ShopOrder {
  id: string;
  customerName: string;
  contact: string;
  title: string;
  category: OrderCategory;
  status: OrderStatus;
  woodMaterial: string;
  finishRecipe: string;
  dimensions: string;
  dueDate: string;
  totalPrice: number;
  depositPaid: number;
  notes: string;
  createdAt: string;
  quoteSnapshot?: QuoteSnapshot;
  photoDataUrl?: string;
  customizerSpec?: CustomizerSpec;
}

export interface FinishRecipe {
  id: string;
  name: string;
  wood: string;
  steps: string;
}

export interface MaterialPrice {
  id: string;
  name: string;
  unit: 'bf' | 'sheet' | 'each';
  price: number;
  group: 'Hardwood' | 'Sheet Goods' | 'Laser / Small';
}

export const DEFAULT_MATERIAL_PRICES: MaterialPrice[] = [
  // Realistic moderate New England mill/retail prices (all editable by user!)
  { id: 'walnut', name: 'Black Walnut', unit: 'bf', price: 12.5, group: 'Hardwood' },
  { id: 'white-oak', name: 'White Oak', unit: 'bf', price: 9.5, group: 'Hardwood' },
  { id: 'hard-maple', name: 'Hard Maple', unit: 'bf', price: 7.5, group: 'Hardwood' },
  { id: 'cherry', name: 'Cherry', unit: 'bf', price: 7.5, group: 'Hardwood' },
  { id: 'red-oak', name: 'Red Oak', unit: 'bf', price: 6.25, group: 'Hardwood' },
  { id: 'ash', name: 'Ash / Hickory', unit: 'bf', price: 6.5, group: 'Hardwood' },
  { id: 'cedar', name: 'Aromatic / Western Cedar', unit: 'bf', price: 5.5, group: 'Hardwood' },
  { id: 'pine', name: 'Eastern White Pine', unit: 'bf', price: 4.25, group: 'Hardwood' },
  { id: 'live-edge', name: 'Live Edge Slab (Avg)', unit: 'bf', price: 14.0, group: 'Hardwood' },
  // Sheet goods
  { id: 'ply-birch-34', name: '3/4" Baltic Birch (4x8)', unit: 'sheet', price: 105, group: 'Sheet Goods' },
  { id: 'ply-walnut-34', name: '3/4" Walnut / White Oak Ply', unit: 'sheet', price: 125, group: 'Sheet Goods' },
  { id: 'ply-maple-34', name: '3/4" Maple / Birch Ply', unit: 'sheet', price: 82, group: 'Sheet Goods' },
  { id: 'mdf-34', name: '3/4" MDF (4x8)', unit: 'sheet', price: 52, group: 'Sheet Goods' },
  { id: 'laser-birch-18', name: '1/8" Laser Birch (12x18)', unit: 'each', price: 3.5, group: 'Laser / Small' },
  { id: 'slate-coaster', name: 'Black Slate Coaster (4")', unit: 'each', price: 2.0, group: 'Laser / Small' },
  { id: 'cast-acrylic', name: '1/8" Cast Acrylic (12x18)', unit: 'each', price: 8.5, group: 'Laser / Small' },
  { id: 'leather-patch', name: 'Leatherette Patch', unit: 'each', price: 1.5, group: 'Laser / Small' },
];

export const ORDERS_STORAGE_KEY = 'shepscw_orders_v1';
export const RECIPES_STORAGE_KEY = 'shepscw_finish_recipes_v1';
export const PRICES_STORAGE_KEY = 'shepscw_material_prices_v1';
