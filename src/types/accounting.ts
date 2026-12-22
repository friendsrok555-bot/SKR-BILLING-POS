export type Language = 'en' | 'hi';

export type DocType = 'sale' | 'purchase' | 'estimate';
export type InvoiceStatus = 'paid' | 'partial' | 'unpaid' | 'overdue';
export type PaymentMode = 'cash' | 'upi' | 'bank' | 'card' | 'credit';
export type PartyType = 'customer' | 'supplier' | 'both';

// Synchronized validation constraints matching firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  idMax: 128,
  idRegex: /^[a-zA-Z0-9_-]+$/,
  gstinRegex: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/,
  stateCodeRegex: /^[0-9]{2}$/,
  dateRegex: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  businessNameMax: 140,
  partyNameMax: 140,
  itemNameMax: 160,
  addressMax: 300,
  notesMax: 500,
  maxLineItems: 50,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  preferredLang: Language;
  activeBusinessId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  gstin?: string;
  pan?: string;
  stateCode: string;
  stateName: string;
  address?: string;
  phone?: string;
  email?: string;
  invoicePrefix: string;
  nextInvoiceNo: number;
  upiId?: string;
  bankDetails?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Party {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  type: PartyType;
  phone?: string;
  email?: string;
  gstin?: string;
  stateCode: string;
  stateName?: string;
  address?: string;
  openingBalance: number;
  currentBalance: number; // +ve = receivable from customer, -ve = payable to supplier
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryItem {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  sku?: string;
  barcode?: string;
  hsnCode?: string;
  unit: string;
  category?: string;
  salePrice: number;
  purchasePrice: number;
  gstRate: number;
  stockQty: number;
  lowStockThreshold: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvoiceLineItem {
  itemId?: string;
  name: string;
  hsnCode: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct: number;
  gstRate: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface Invoice {
  id: string;
  ownerId: string;
  businessId: string;
  docType: DocType;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  partyId: string;
  partyName: string;
  partyPhone?: string;
  partyGstin?: string;
  placeOfSupplyStateCode: string;
  isInterState: boolean;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  discountTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
  paymentMode: PaymentMode;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Expense {
  id: string;
  ownerId: string;
  businessId: string;
  title: string;
  category: string;
  amount: number;
  gstAmount: number;
  itcEligible: boolean;
  expenseDate: string;
  paymentMode: 'cash' | 'upi' | 'bank' | 'card';
  vendorName?: string;
  notes?: string;
  aiCategorized: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Payment {
  id: string;
  ownerId: string;
  businessId: string;
  partyId: string;
  partyName: string;
  invoiceId?: string;
  invoiceNumber?: string;
  type: 'in' | 'out';
  amount: number;
  paymentDate: string;
  mode: 'cash' | 'upi' | 'bank' | 'card' | 'cheque';
  reference?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
