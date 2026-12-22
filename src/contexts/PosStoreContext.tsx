import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  clearCachedDriveAccessToken,
  db,
  getCachedDriveAccessToken,
  normalizePhoneE164,
  resetPhoneOtpSession,
  sendPhoneLoginOtp,
  signInGoogleWithWorkspace,
  signOutGoogleWorkspace,
  verifyPhoneLoginOtp,
} from '../lib/firebase';
import {
  deleteDriveBackupFile,
  downloadDriveBackup,
  DriveAuthError,
  DriveBackupFile,
  listDriveBackupFiles,
  overwriteDriveBackup,
  uploadNewDriveBackup,
} from '../utils/googleDriveBackup';
import { createSeedDatabase } from '../data/seedData';
import {
  AccountTransfer,
  AccountingEntry,
  ActivityCategory,
  ActivityLogEntry,
  BankAccount,
  BillingMode,
  BillingUnitMode,
  BomRecipe,
  ChequeRecord,
  ChequeStatus,
  CompanyProfile,
  ConnectedDevice,
  CustomInvoiceField,
  Godown,
  GstSupplyType,
  HeldCart,
  InventoryItem,
  KhataTransaction,
  LocalAutoBackup,
  MarketingCampaign,
  MiraItemRule,
  MiraPurchaseMemory,
  MiraSupplierRule,
  OnlineOrder,
  OnlineOrderItem,
  OnlineOrderStatus,
  OnlineStoreConfig,
  Party,
  PosDatabase,
  PosInvoice,
  PricingTier,
  ProductionEntry,
  PurchaseDocType,
  PurchaseLineItem,
  PurchaseRecord,
  ReminderSchedule,
  SalesDocType,
  SalesmanGpsLog,
  SecuritySettings,
  ShopSettings,
  SplitPayment,
  StaffMember,
  StaffRole,
  StockAdjustmentReason,
  StockAdjustmentRecord,
  StockTransferRecord,
  StoreMemberInvite,
  TaxMode,
  TransportDetails,
  UnitType,
} from '../types/pos';
import { MiraCorrectionBatch, normalizeMiraKey } from '../utils/miraPurchaseMemory';
import {
  computeBillSummary,
  computeCartLine,
  computeNextReminderDate,
  resolveUnitOption,
  round2,
  todayISO,
} from '../utils/posMath';
import {
  defaultPermissionsForRole,
  detectCurrentDeviceInfo,
  getStaffRoleLabel,
} from '../utils/staffRoles';
import {
  acceptCloudStoreInvite,
  buildSectionPayload,
  canRoleReadCloudLogs,
  canRoleWriteSection,
  CloudMemberRecord,
  computeBusinessIdForOwner,
  createCloudStaffInvite,
  ensureOwnerBusinessDoc,
  JoinedStoreBinding,
  mergeSectionIntoDb,
  pushActivityLogToCloud,
  pushWorkspaceSection,
  registerOrHeartbeatDevice,
  setCloudDeviceStatus,
  setCloudInviteStatus,
  setCloudMemberStatus,
  subscribeCloudActivityLogs,
  subscribeConnectedDevices,
  subscribeOwnerMembersAndInvites,
  subscribeWorkspaceSections,
  upsertUserProfileDoc,
  WORKSPACE_SECTIONS,
  WorkspaceSectionId,
} from '../utils/cloudSyncEngine';

export { defaultPermissionsForRole };

const DEFAULT_STORAGE_KEY = 'kiranasetu_pos_db_v1';
const COMPANIES_KEY = 'kiranasetu_companies_v1';
const ACTIVE_COMPANY_KEY = 'kiranasetu_active_company_v1';
const AUTO_BACKUPS_KEY = 'kiranasetu_autobackups_v1';
const SECURITY_KEY = 'kiranasetu_security_v1';
const ACTIVE_STAFF_SESSION_KEY = 'kiranasetu_active_staff_v1';
const JOINED_STORE_KEY = 'kiranasetu_joined_store_v1';
const SYNC_CHANNEL = 'kiranasetu_pos_sync_v1';

const DEFAULT_STAFF_MEMBERS: StaffMember[] = [
  {
    id: 'stf_owner',
    name: 'Store Owner (Primary Admin)',
    phone: '9820000001',
    pin: '1234',
    role: 'owner',
    active: true,
    gpsTrackingEnabled: false,
    permissions: defaultPermissionsForRole('owner'),
    createdAt: '2026-04-01T09:00:00.000Z',
  },
  {
    id: 'stf_manager',
    name: 'Ramesh Deshmukh (Partner)',
    phone: '9820000002',
    pin: '2222',
    role: 'secondary_admin',
    active: true,
    gpsTrackingEnabled: false,
    permissions: defaultPermissionsForRole('secondary_admin'),
    createdAt: '2026-04-01T09:00:00.000Z',
  },
  {
    id: 'stf_cashier',
    name: 'Pooja Kulkarni (Counter)',
    phone: '9820000003',
    pin: '3333',
    role: 'cashier',
    active: true,
    gpsTrackingEnabled: false,
    permissions: defaultPermissionsForRole('cashier'),
    createdAt: '2026-04-01T09:00:00.000Z',
  },
  {
    id: 'stf_accountant',
    name: 'CA Vivek Joshi (Auditor)',
    phone: '9820000005',
    pin: '6666',
    role: 'accountant',
    active: true,
    gpsTrackingEnabled: false,
    permissions: defaultPermissionsForRole('accountant'),
    createdAt: '2026-04-01T09:00:00.000Z',
  },
  {
    id: 'stf_stock',
    name: 'Mahesh Shinde (Godown)',
    phone: '9820000006',
    pin: '7777',
    role: 'stock_keeper',
    active: true,
    gpsTrackingEnabled: false,
    permissions: defaultPermissionsForRole('stock_keeper'),
    createdAt: '2026-04-01T09:00:00.000Z',
  },
  {
    id: 'stf_salesman',
    name: 'Sagar Patil (Field)',
    phone: '9820000004',
    pin: '4444',
    role: 'salesman',
    active: true,
    gpsTrackingEnabled: true,
    permissions: defaultPermissionsForRole('salesman'),
    createdAt: '2026-04-01T09:00:00.000Z',
  },
];

const DEFAULT_GODOWNS: Godown[] = [
  {
    id: 'gdn_main',
    name: 'Main Store Counter',
    code: 'SHOP',
    location: 'Main Counter',
    isDefault: true,
  },
  {
    id: 'gdn_back',
    name: 'Backyard Godown A',
    code: 'GDN-A',
    location: 'Rear Storage',
  },
];

const DEFAULT_BANK_ACCOUNTS: BankAccount[] = [
  {
    id: 'acc_cash',
    name: 'Cash in Hand (Counter Drawer)',
    type: 'cash',
    openingBalance: 0,
  },
  {
    id: 'acc_hdfc',
    name: 'Primary Business Bank A/c',
    type: 'bank',
    bankName: 'HDFC Bank',
    openingBalance: 0,
    isDefault: true,
  },
];

const DEFAULT_DOC_PREFIXES = {
  estimate: 'EST',
  proforma: 'PI',
  sale_order: 'SO',
  delivery_challan: 'DC',
  credit_note: 'CN',
  non_gst_bill: 'NG',
  purchase_order: 'PO',
  debit_note: 'DN',
};

const DEFAULT_NEXT_DOC_NOS = {
  estimate: 101,
  proforma: 201,
  sale_order: 301,
  delivery_challan: 41,
  credit_note: 1,
  non_gst_bill: 501,
  purchase_order: 101,
  debit_note: 1,
};

function sumGodownStock(gs: Record<string, number>): number {
  return round2(Object.values(gs).reduce((s, v) => s + (Number(v) || 0), 0));
}

function normalizeDb(rawDb: PosDatabase): PosDatabase {
  const godowns = rawDb.godowns && rawDb.godowns.length > 0 ? rawDb.godowns : DEFAULT_GODOWNS;
  const defaultGdn = rawDb.shop.defaultGodownId || godowns[0]?.id || 'gdn_main';

  const items = rawDb.items.map((it) => {
    if (it.godownStock && Object.keys(it.godownStock).length > 0) {
      return it;
    }
    return {
      ...it,
      godownStock: { [defaultGdn]: it.stockQty },
    };
  });

  return {
    ...rawDb,
    items,
    godowns,
    stockAdjustments: rawDb.stockAdjustments || [],
    stockTransfers: rawDb.stockTransfers || [],
    bomRecipes: rawDb.bomRecipes || [],
    productionEntries: rawDb.productionEntries || [],
    bankAccounts:
      rawDb.bankAccounts && rawDb.bankAccounts.length > 0
        ? rawDb.bankAccounts
        : DEFAULT_BANK_ACCOUNTS,
    accountTransfers: rawDb.accountTransfers || [],
    cheques: rawDb.cheques || [],
    accountingEntries: rawDb.accountingEntries || [],
    onlineStore: rawDb.onlineStore || {
      published: false,
      slug:
        rawDb.shop.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'my-digital-dukaan',
      tagline: rawDb.shop.tagline || 'Fresh Daily Groceries & Essentials',
      minOrderAmount: 0,
      deliveryFee: 0,
      freeDeliveryAbove: 499,
      acceptPickup: true,
      acceptDelivery: true,
      acceptCod: true,
      acceptUpi: true,
      hiddenItemIds: [],
    },
    onlineOrders: rawDb.onlineOrders || [],
    marketingCampaigns: rawDb.marketingCampaigns || [],
    staffMembers:
      rawDb.staffMembers && rawDb.staffMembers.length > 0
        ? rawDb.staffMembers.map((s) => ({
            ...s,
            permissions: {
              ...defaultPermissionsForRole(s.role),
              ...s.permissions,
            },
          }))
        : DEFAULT_STAFF_MEMBERS,
    gpsLogs: rawDb.gpsLogs || [],
    activityLogs: rawDb.activityLogs || [],
    connectedDevices: rawDb.connectedDevices || [],
    miraMemory: {
      supplierRules: Array.isArray(rawDb.miraMemory?.supplierRules)
        ? rawDb.miraMemory.supplierRules
        : [],
      itemRules: Array.isArray(rawDb.miraMemory?.itemRules)
        ? rawDb.miraMemory.itemRules
        : [],
    },
    shop: {
      ...rawDb.shop,
      paperFormat: rawDb.shop.paperFormat || rawDb.shop.thermalWidth || '58mm',
      invoiceTheme: rawDb.shop.invoiceTheme || 'thermal_classic',
      counterId: rawDb.shop.counterId || 'Counter-1',
      defaultGodownId: defaultGdn,
      docPrefixes: { ...DEFAULT_DOC_PREFIXES, ...(rawDb.shop.docPrefixes || {}) },
      nextDocNos: { ...DEFAULT_NEXT_DOC_NOS, ...(rawDb.shop.nextDocNos || {}) },
      loyaltyEnabled: rawDb.shop.loyaltyEnabled !== false,
      loyaltyEarnPer100: rawDb.shop.loyaltyEarnPer100 ?? 2,
      loyaltyPointValue: rawDb.shop.loyaltyPointValue ?? 1,
    },
  };
}

function loadJoinedStoreBinding(): JoinedStoreBinding | null {
  try {
    const raw = localStorage.getItem(JOINED_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as JoinedStoreBinding;
      if (parsed && parsed.businessId && parsed.ownerId) return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadDbForKey(storageKey: string): PosDatabase {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as PosDatabase;
      if (parsed && parsed.shop && Array.isArray(parsed.items)) {
        return normalizeDb(parsed);
      }
    }
  } catch {
    // fallback to seed
  }
  const seed = normalizeDb(createSeedDatabase());
  localStorage.setItem(storageKey, JSON.stringify(seed));
  return seed;
}

function loadInitialCompanies(): { companies: CompanyProfile[]; activeId: string } {
  try {
    const rawList = localStorage.getItem(COMPANIES_KEY);
    const activeId = localStorage.getItem(ACTIVE_COMPANY_KEY) || 'cmp_default';
    if (rawList) {
      const parsed = JSON.parse(rawList) as CompanyProfile[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const hasActive = parsed.some((c) => c.id === activeId);
        return { companies: parsed, activeId: hasActive ? activeId : parsed[0].id };
      }
    }
  } catch {
    // fallback
  }
  const seedDb = loadDbForKey(DEFAULT_STORAGE_KEY);
  const defaultCompany: CompanyProfile = {
    id: 'cmp_default',
    name: seedDb.shop.name || 'Mahalaxmi Super Mart & Kirana',
    gstin: seedDb.shop.gstin || '',
    financialYear: 'FY 2026-27',
    dbStorageKey: DEFAULT_STORAGE_KEY,
    createdAt: '2026-04-01T00:00:00.000Z',
  };
  localStorage.setItem(COMPANIES_KEY, JSON.stringify([defaultCompany]));
  localStorage.setItem(ACTIVE_COMPANY_KEY, defaultCompany.id);
  return { companies: [defaultCompany], activeId: defaultCompany.id };
}

function loadSecuritySettings(): SecuritySettings {
  try {
    const raw = localStorage.getItem(SECURITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SecuritySettings;
      if (parsed && typeof parsed.passcode === 'string') return parsed;
    }
  } catch {
    // fallback
  }
  return {
    pinLockEnabled: false,
    passcode: '1234',
    biometricEnabled: false,
    autoLockMinutes: 0,
  };
}

function loadAutoBackups(): LocalAutoBackup[] {
  try {
    const raw = localStorage.getItem(AUTO_BACKUPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalAutoBackup[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

let idCounter = 0;

function makeId(prefix: string): string {
  idCounter = (idCounter + 1) % 1000000;
  return `${prefix}_${Date.now()}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function isPostedFinancialSale(inv: PosInvoice): boolean {
  const dt = inv.docType || (inv.isReturn ? 'credit_note' : 'tax_invoice');
  return dt === 'tax_invoice' || dt === 'non_gst_bill' || dt === 'credit_note';
}

interface CompleteSaleParams {
  cartLines: Array<{
    item: InventoryItem;
    qty: number;
    customRate?: number;
    customName?: string;
    customItemNote?: string;
    billingUnitMode?: BillingUnitMode;
    serialNo?: string;
  }>;
  partyId: string;
  partyNameOverride?: string;
  partyPhoneOverride?: string;
  pricingTier: PricingTier;
  gstSupplyType: GstSupplyType;
  billingMode?: BillingMode;
  taxMode?: TaxMode;
  docType?: SalesDocType;
  counterId?: string;
  billDiscountPct: number;
  splitPayment: SplitPayment;
  cashTendered: number;
  transportDetails?: TransportDetails;
  customFields?: CustomInvoiceField[];
  termsAndConditions?: string;
  validUntil?: string;
}

export interface UpdateSaleInvoiceParams {
  cartLines: Array<{
    item: InventoryItem;
    qty: number;
    customRate?: number;
    customName?: string;
    customItemNote?: string;
    billingUnitMode?: BillingUnitMode;
    serialNo?: string;
  }>;
  partyId: string;
  partyNameOverride?: string;
  partyPhoneOverride?: string;
  invoiceDate?: string;
  pricingTier: PricingTier;
  gstSupplyType: GstSupplyType;
  billingMode?: BillingMode;
  taxMode?: TaxMode;
  billDiscountPct: number;
  splitPayment: SplitPayment;
  cashTendered?: number;
  termsAndConditions?: string;
}

interface PosStoreContextValue {
  dbState: PosDatabase;
  user: User | null;
  cloudSyncing: boolean;
  lastCloudSync: string;
  lastCounterSync: string;
  signInGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  sendPhoneOtp: (phone: string, recaptchaContainer: HTMLElement) => Promise<string>;
  confirmPhoneOtp: (otpCode: string) => Promise<User>;
  cancelPhoneOtp: () => void;
  syncToCloud: () => Promise<void>;
  pullFromCloud: () => Promise<boolean>;
  completeSale: (params: CompleteSaleParams) => PosInvoice;
  updateSaleInvoice: (invoiceId: string, params: UpdateSaleInvoiceParams) => PosInvoice | null;
  convertSalesDocToInvoice: (docId: string) => PosInvoice | null;
  createReturnInvoice: (original: PosInvoice) => PosInvoice;
  holdCart: (cart: Omit<HeldCart, 'id' | 'createdAt'>) => boolean;
  removeHeldCart: (id: string) => void;
  saveItem: (item: Omit<InventoryItem, 'id'>, existingId?: string) => string;
  deleteItem: (id: string) => void;
  recordStockAdjustment: (params: {
    itemId: string;
    godownId: string;
    reason: StockAdjustmentReason;
    qtyDelta: number;
    serialNo?: string;
    note: string;
    date: string;
  }) => StockAdjustmentRecord | null;
  saveGodown: (godown: Omit<Godown, 'id'>) => Godown;
  transferGodownStock: (params: {
    itemId: string;
    fromGodownId: string;
    toGodownId: string;
    qty: number;
    note: string;
    date: string;
  }) => StockTransferRecord | null;
  saveBomRecipe: (recipe: Omit<BomRecipe, 'id'>, existingId?: string) => void;
  deleteBomRecipe: (id: string) => void;
  recordProductionEntry: (params: {
    recipeId: string;
    batchesProduced: number;
    godownId: string;
    date: string;
    note: string;
  }) => ProductionEntry | null;
  saveParty: (party: Omit<Party, 'id'>, existingId?: string) => string;
  savePartyCustomRates: (partyId: string, rates: Record<string, number>) => void;
  deleteParty: (id: string) => void;
  markPartyReminded: (partyId: string, nextSchedule?: ReminderSchedule) => void;
  recordKhataPayment: (params: {
    partyId: string;
    type: 'payment_in' | 'payment_out';
    amount: number;
    mode: 'cash' | 'upi' | 'bank' | 'card' | 'cheque';
    chequeNo?: string;
    date: string;
    note: string;
  }) => void;
  collectInvoicePayment: (params: {
    invoiceId: string;
    amount: number;
    mode: 'cash' | 'upi' | 'card' | 'bank' | 'cheque';
    chequeNo?: string;
  }) => void;
  savePurchaseEntry: (params: {
    docType?: PurchaseDocType;
    taxMode?: TaxMode;
    supplierId: string;
    supplierName: string;
    supplierGstin: string;
    invoiceNumber: string;
    invoiceDate: string;
    paidAmount: number;
    transportRef?: string;
    notes?: string;
    items: PurchaseLineItem[];
  }) => PurchaseRecord;
  convertPurchaseOrderToBill: (poId: string) => PurchaseRecord | null;
  saveBankAccount: (account: Omit<BankAccount, 'id'>, existingId?: string) => string;
  recordAccountTransfer: (params: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    date: string;
    reference?: string;
    note: string;
  }) => AccountTransfer | null;
  saveChequeRecord: (cheque: Omit<ChequeRecord, 'id' | 'createdAt'>) => ChequeRecord;
  updateChequeStatus: (
    chequeId: string,
    status: ChequeStatus,
    depositAccountId?: string,
  ) => void;
  saveAccountingEntry: (
    entry: Omit<AccountingEntry, 'id' | 'createdAt' | 'accountName'>,
  ) => AccountingEntry;
  deleteAccountingEntry: (id: string) => void;
  updateOnlineStoreConfig: (patch: Partial<OnlineStoreConfig>) => void;
  toggleOnlineItemVisibility: (itemId: string) => void;
  placeOnlineOrder: (params: {
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    fulfillmentType: 'delivery' | 'pickup';
    paymentMethod: 'cod' | 'upi';
    notes?: string;
    items: Array<{ itemId: string; qty: number }>;
  }) => OnlineOrder | null;
  updateOnlineOrderStatus: (orderId: string, status: OnlineOrderStatus) => void;
  convertOnlineOrderToInvoice: (orderId: string) => PosInvoice | null;
  logMarketingCampaign: (
    campaign: Omit<MarketingCampaign, 'id' | 'sentAt'>,
  ) => MarketingCampaign;
  updateShopSettings: (patch: Partial<ShopSettings>) => void;
  exportBackupJson: () => void;
  importBackupJson: (jsonText: string) => void;
  resetToSeedData: () => void;
  // Module 8: Offline-First, Multi-Company/FY, Staff & GPS, Backups, Drive, Lock, Bulk Import
  isOnline: boolean;
  pendingSyncCount: number;
  companies: CompanyProfile[];
  activeCompany: CompanyProfile;
  switchCompany: (companyId: string) => void;
  createCompanyOrFY: (params: {
    name: string;
    gstin: string;
    financialYear: string;
    mode: 'fresh' | 'clone_masters' | 'carry_forward_fy';
  }) => CompanyProfile;
  deleteCompany: (companyId: string) => boolean;
  autoBackups: LocalAutoBackup[];
  createLocalSnapshot: (label?: string) => LocalAutoBackup;
  restoreAutoBackup: (backupId: string) => boolean;
  driveTokenReady: boolean;
  driveBackups: DriveBackupFile[];
  driveBusy: boolean;
  connectGoogleDrive: () => Promise<boolean>;
  refreshDriveBackups: () => Promise<DriveBackupFile[]>;
  backupToGoogleDrive: (overwriteFileId?: string) => Promise<DriveBackupFile>;
  restoreFromGoogleDrive: (fileId: string) => Promise<void>;
  deleteGoogleDriveBackup: (fileId: string) => Promise<void>;
  staffMembers: StaffMember[];
  activeStaff: StaffMember;
  switchStaff: (staffId: string, pin?: string) => boolean;
  saveStaffMember: (member: Omit<StaffMember, 'id' | 'createdAt'>, existingId?: string) => void;
  deleteStaffMember: (id: string) => void;
  revokeStaffAccess: (staffId: string) => Promise<void>;
  restoreStaffAccess: (staffId: string) => Promise<void>;
  recordSalesmanGpsCheckin: (params: {
    partyId?: string;
    activityType: SalesmanGpsLog['activityType'];
    note: string;
  }) => Promise<SalesmanGpsLog>;
  // Multi-Device Cloud Sync, Device Registry, Invites & Activity Logs
  joinedStore: JoinedStoreBinding | null;
  activeCloudBusinessId: string;
  isPrimaryAdmin: boolean;
  liveSyncActive: boolean;
  accessRevokedNotice: string;
  clearAccessRevokedNotice: () => void;
  connectedDevices: ConnectedDevice[];
  cloudMembers: CloudMemberRecord[];
  cloudInvites: StoreMemberInvite[];
  activityLogs: ActivityLogEntry[];
  issueDeviceInvite: (staffId: string, contact: string) => Promise<{ inviteCode: string; fullSyncCode: string; targetContact: string; channel: 'email' | 'phone' }>;
  joinStoreWithCode: (fullJoinCode: string) => Promise<JoinedStoreBinding>;
  leaveJoinedStore: () => void;
  revokeCloudMember: (memberUid: string) => Promise<void>;
  restoreCloudMember: (memberUid: string) => Promise<void>;
  revokeDeviceAccess: (deviceId: string) => Promise<void>;
  restoreDeviceAccess: (deviceId: string) => Promise<void>;
  securityConfig: SecuritySettings;
  isAppLocked: boolean;
  lockApp: () => void;
  unlockWithPin: (pin: string, targetStaffId?: string) => boolean;
  updateSecurityConfig: (patch: Partial<SecuritySettings>) => void;
  registerBiometricLock: () => Promise<boolean>;
  unlockWithBiometric: () => Promise<boolean>;
  bulkImportItems: (items: Array<Omit<InventoryItem, 'id'>>) => number;
  bulkImportParties: (parties: Array<Omit<Party, 'id'>>) => number;
  bulkUpdateItemsAndStock: (
    patches: BulkItemPatch[],
    reasonNote?: string,
  ) => { updatedCount: number; stockChangedCount: number };
  saveMiraMemoryCorrections: (
    batch: MiraCorrectionBatch,
    appliedRuleIds?: { supplierRuleId?: string; itemRuleIds?: string[] },
  ) => number;
  deleteMiraMemoryRule: (kind: 'supplier' | 'item', ruleId: string) => void;
  clearMiraMemory: () => void;
}

export interface BulkItemPatch {
  id: string;
  name?: string;
  category?: string;
  hsnCode?: string;
  barcode?: string;
  unit?: UnitType;
  secondaryUnit?: UnitType | '';
  conversionRate?: number;
  tertiaryUnit?: UnitType | '';
  tertiaryConversionRate?: number;
  gstRate?: number;
  mrp?: number;
  retailPrice?: number;
  wholesalePrice?: number;
  unitCost?: number;
  lowStockThreshold?: number;
  batchNo?: string;
  expiryDate?: string;
  location?: string;
  targetGodownId?: string;
  newGodownQty?: number;
}

const PosStoreContext = createContext<PosStoreContextValue | null>(null);

export function usePosStore(): PosStoreContextValue {
  const ctx = useContext(PosStoreContext);
  if (!ctx) throw new Error('usePosStore must be used inside PosStoreProvider');
  return ctx;
}

export function PosStoreProvider({ children }: { children: React.ReactNode }) {
  const initialCompanyBundle = useMemo(() => loadInitialCompanies(), []);
  const [companies, setCompanies] = useState<CompanyProfile[]>(initialCompanyBundle.companies);
  const [activeCompanyId, setActiveCompanyId] = useState<string>(initialCompanyBundle.activeId);

  const activeCompany = useMemo(
    () => companies.find((c) => c.id === activeCompanyId) || companies[0],
    [companies, activeCompanyId],
  );
  const activeStorageKey = activeCompany.dbStorageKey;

  const [dbState, setDbState] = useState<PosDatabase>(() => loadDbForKey(activeStorageKey));
  const [user, setUser] = useState<User | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [lastCloudSync, setLastCloudSync] = useState('');
  const [lastCounterSync, setLastCounterSync] = useState('');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [autoBackups, setAutoBackups] = useState<LocalAutoBackup[]>(() => loadAutoBackups());
  const [driveTokenReady, setDriveTokenReady] = useState(() => Boolean(getCachedDriveAccessToken()));
  const [driveBackups, setDriveBackups] = useState<DriveBackupFile[]>([]);
  const [driveBusy, setDriveBusy] = useState(false);

  const [securityConfig, setSecurityConfig] = useState<SecuritySettings>(() =>
    loadSecuritySettings(),
  );
  const [isAppLocked, setIsAppLocked] = useState(() => loadSecuritySettings().pinLockEnabled);
  const [activeStaffId, setActiveStaffId] = useState<string>(() => {
    try {
      return sessionStorage.getItem(ACTIVE_STAFF_SESSION_KEY) || 'stf_owner';
    } catch {
      return 'stf_owner';
    }
  });

  const suppressBroadcastRef = useRef(false);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const tabInstanceIdRef = useRef(makeId('tab'));
  const lastAutoSnapTimeRef = useRef<number>(Date.now());
  const isFirstRenderRef = useRef(true);

  const [joinedStore, setJoinedStore] = useState<JoinedStoreBinding | null>(() =>
    loadJoinedStoreBinding(),
  );
  const [liveSyncActive, setLiveSyncActive] = useState(false);
  const [accessRevokedNotice, setAccessRevokedNotice] = useState('');
  const [cloudDevices, setCloudDevices] = useState<ConnectedDevice[]>([]);
  const [cloudMembers, setCloudMembers] = useState<CloudMemberRecord[]>([]);
  const [cloudInvites, setCloudInvites] = useState<StoreMemberInvite[]>([]);
  const [cloudActivityLogs, setCloudActivityLogs] = useState<ActivityLogEntry[]>([]);

  const sectionHashRef = useRef<Partial<Record<WorkspaceSectionId, string>>>({});
  const sectionRevisionRef = useRef<Partial<Record<WorkspaceSectionId, number>>>({});
  const localSectionHashRef = useRef<Partial<Record<WorkspaceSectionId, string>>>({});
  const dirtySectionsRef = useRef<Set<WorkspaceSectionId>>(new Set());
  const pushRetryTimerRef = useRef<number | null>(null);
  const [pushRetryTick, setPushRetryTick] = useState(0);
  const applyingRemoteRef = useRef(false);
  const cloudSyncReadyRef = useRef(false);
  const dbStateRef = useRef(dbState);
  dbStateRef.current = dbState;

  const dirtyStorageKey = `${activeStorageKey}:dirty_sections`;

  const persistDirtySections = useCallback((setRef: Set<WorkspaceSectionId>) => {
    try {
      const list = Array.from(setRef);
      if (list.length === 0) {
        localStorage.removeItem(dirtyStorageKey);
      } else {
        localStorage.setItem(dirtyStorageKey, JSON.stringify(list));
      }
    } catch {
      // ignore
    }
  }, [dirtyStorageKey]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(dirtyStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          dirtySectionsRef.current = new Set(
            parsed.filter((s): s is WorkspaceSectionId =>
              WORKSPACE_SECTIONS.includes(s as WorkspaceSectionId),
            ),
          );
        }
      } else {
        dirtySectionsRef.current = new Set();
      }
    } catch {
      dirtySectionsRef.current = new Set();
    }
    localSectionHashRef.current = {};
    sectionHashRef.current = {};
    sectionRevisionRef.current = {};
  }, [dirtyStorageKey]);

  const currentDeviceInfo = useMemo(() => detectCurrentDeviceInfo(), []);

  const staffMembers = useMemo(
    () =>
      dbState.staffMembers && dbState.staffMembers.length > 0
        ? dbState.staffMembers
        : DEFAULT_STAFF_MEMBERS,
    [dbState.staffMembers],
  );

  const activeStaff = useMemo(() => {
    if (joinedStore) {
      const bound = staffMembers.find((s) => s.id === joinedStore.staffId && s.active);
      if (bound) return bound;
      return {
        id: joinedStore.staffId,
        name: joinedStore.staffName,
        phone: '',
        pin: '',
        role: joinedStore.role,
        active: true,
        permissions: defaultPermissionsForRole(joinedStore.role),
        createdAt: joinedStore.joinedAt,
      };
    }
    return staffMembers.find((s) => s.id === activeStaffId && s.active) || staffMembers[0];
  }, [joinedStore, staffMembers, activeStaffId]);

  const activeCloudBusinessId = useMemo(() => {
    if (joinedStore?.businessId) return joinedStore.businessId;
    if (user?.uid) return computeBusinessIdForOwner(user.uid);
    return '';
  }, [joinedStore, user]);

  const activeCloudOwnerId = useMemo(() => {
    if (joinedStore?.ownerId) return joinedStore.ownerId;
    return user?.uid || '';
  }, [joinedStore, user]);

  const isPrimaryAdmin = useMemo(() => {
    if (joinedStore) return false;
    return activeStaff.role === 'owner';
  }, [joinedStore, activeStaff.role]);

  const recordActivity = useCallback(
    (category: ActivityCategory, action: string, details?: string) => {
      const entry: ActivityLogEntry = {
        id: makeId('act'),
        category,
        action: action.slice(0, 180),
        details: details ? details.slice(0, 300) : undefined,
        actorStaffId: activeStaff.id,
        actorName: activeStaff.name,
        actorRole: activeStaff.role,
        actorEmail: user?.email || user?.phoneNumber || undefined,
        deviceId: currentDeviceInfo.deviceId,
        deviceName: currentDeviceInfo.deviceName,
        timestamp: new Date().toISOString(),
      };

      setDbState((prev) => ({
        ...prev,
        activityLogs: [entry, ...(prev.activityLogs || [])].slice(0, 150),
      }));

      if (user && isOnline && activeCloudBusinessId && activeCloudOwnerId && cloudSyncReadyRef.current) {
        pushActivityLogToCloud({
          businessId: activeCloudBusinessId,
          ownerId: activeCloudOwnerId,
          user,
          entry,
        }).catch(() => {
          // non-blocking; local log already preserved
        });
      }
    },
    [
      activeStaff.id,
      activeStaff.name,
      activeStaff.role,
      user,
      isOnline,
      activeCloudBusinessId,
      activeCloudOwnerId,
      currentDeviceInfo.deviceId,
      currentDeviceInfo.deviceName,
    ],
  );

  // Persist companies registry & security settings
  useEffect(() => {
    try {
      localStorage.setItem(COMPANIES_KEY, JSON.stringify(companies));
      localStorage.setItem(ACTIVE_COMPANY_KEY, activeCompanyId);
    } catch {
      // ignore
    }
  }, [companies, activeCompanyId]);

  useEffect(() => {
    try {
      localStorage.setItem(SECURITY_KEY, JSON.stringify(securityConfig));
    } catch {
      // ignore
    }
  }, [securityConfig]);

  // Keep active company display metadata synced with shop settings
  useEffect(() => {
    setCompanies((prev) =>
      prev.map((c) =>
        c.id === activeCompanyId &&
        (c.name !== dbState.shop.name || c.gstin !== dbState.shop.gstin)
          ? { ...c, name: dbState.shop.name, gstin: dbState.shop.gstin }
          : c,
      ),
    );
  }, [activeCompanyId, dbState.shop.name, dbState.shop.gstin]);

  // Online / Offline connectivity listeners
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Persist every update to localStorage + rolling auto-backup + multi-counter broadcast
  useEffect(() => {
    try {
      const serialized = JSON.stringify(dbState);
      let persisted = false;
      try {
        localStorage.setItem(activeStorageKey, serialized);
        persisted = true;
      } catch {
        // Reclaim space from rolling auto-backups if localStorage quota is tight
        try {
          const existingBackups = loadAutoBackups();
          if (existingBackups.length > 1) {
            const trimmed = existingBackups.slice(0, 1);
            localStorage.setItem(AUTO_BACKUPS_KEY, JSON.stringify(trimmed));
            setAutoBackups(trimmed);
            localStorage.setItem(activeStorageKey, serialized);
            persisted = true;
          }
        } catch {
          // ignore
        }
        if (!persisted) {
          try {
            localStorage.removeItem(AUTO_BACKUPS_KEY);
            setAutoBackups([]);
            localStorage.setItem(activeStorageKey, serialized);
            persisted = true;
          } catch {
            // Last-resort quota guard: strip oversized inline base64 images so prices/items/bills still save
            try {
              const slimDb: PosDatabase = {
                ...dbState,
                items: dbState.items.map((it) => {
                  if (it.imageUrl && it.imageUrl.startsWith('data:') && it.imageUrl.length > 20000) {
                    const copy = { ...it };
                    delete copy.imageUrl;
                    return copy;
                  }
                  return it;
                }),
                shop: {
                  ...dbState.shop,
                  logoDataUrl:
                    dbState.shop.logoDataUrl && dbState.shop.logoDataUrl.length > 60000
                      ? undefined
                      : dbState.shop.logoDataUrl,
                },
              };
              localStorage.setItem(activeStorageKey, JSON.stringify(slimDb));
              persisted = true;
            } catch {
              // storage quota truly full
            }
          }
        }
      }

      // Track locally modified sections immediately so stale cloud snapshots cannot overwrite them
      const isLocalEdit =
        !isFirstRenderRef.current && !suppressBroadcastRef.current && !applyingRemoteRef.current;
      let dirtyChanged = false;
      for (const sec of WORKSPACE_SECTIONS) {
        const nextHash = JSON.stringify(buildSectionPayload(dbState, sec));
        const prevHash = localSectionHashRef.current[sec];
        localSectionHashRef.current[sec] = nextHash;
        if (isLocalEdit && prevHash !== undefined && prevHash !== nextHash) {
          if (!dirtySectionsRef.current.has(sec)) {
            dirtySectionsRef.current.add(sec);
            dirtyChanged = true;
          }
        }
      }
      if (dirtyChanged) {
        persistDirtySections(dirtySectionsRef.current);
      }

      if (!suppressBroadcastRef.current && bcRef.current) {
        bcRef.current.postMessage({
          sender: tabInstanceIdRef.current,
          storageKey: activeStorageKey,
          db: dbState,
          at: new Date().toLocaleTimeString('en-IN'),
        });
      }
      if (isLocalEdit) {
        setPendingSyncCount((n) => n + 1);
      }
      isFirstRenderRef.current = false;
      suppressBroadcastRef.current = false;

      // Rolling automatic local backup every 45s on active edits (quota-aware)
      const nowMs = Date.now();
      if (persisted && nowMs - lastAutoSnapTimeRef.current > 45000 && serialized.length < 1800000) {
        lastAutoSnapTimeRef.current = nowMs;
        const maxBackups = serialized.length > 600000 ? 1 : serialized.length > 250000 ? 3 : 6;
        const snap: LocalAutoBackup = {
          id: makeId('abk'),
          companyId: activeCompany.id,
          companyName: activeCompany.name,
          financialYear: activeCompany.financialYear,
          createdAt: new Date().toISOString(),
          itemCount: dbState.items.length,
          invoiceCount: dbState.invoices.length,
          partyCount: dbState.parties.length,
          sizeKb: Math.max(1, Math.round(serialized.length / 1024)),
          payloadJson: serialized,
        };
        setAutoBackups((prev) => {
          const next = [snap, ...prev].slice(0, maxBackups);
          try {
            localStorage.setItem(AUTO_BACKUPS_KEY, JSON.stringify(next));
          } catch {
            try {
              const single = next.slice(0, 1);
              localStorage.setItem(AUTO_BACKUPS_KEY, JSON.stringify(single));
              return single;
            } catch {
              try {
                localStorage.removeItem(AUTO_BACKUPS_KEY);
              } catch {
                // ignore
              }
              return [];
            }
          }
          return next;
        });
      }
    } catch {
      // storage quota ignore
    }
  }, [dbState, activeStorageKey, activeCompany.id, activeCompany.name, activeCompany.financialYear, persistDirtySections]);

  // Multi-counter real-time sync via BroadcastChannel & localStorage events
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL);
      bcRef.current = ch;
      ch.onmessage = (ev) => {
        const msg = ev.data as
          | { sender?: string; storageKey?: string; db?: PosDatabase; at?: string }
          | undefined;
        if (
          !msg ||
          msg.sender === tabInstanceIdRef.current ||
          msg.storageKey !== activeStorageKey ||
          !msg.db
        ) {
          return;
        }
        suppressBroadcastRef.current = true;
        setDbState(normalizeDb(msg.db));
        setLastCounterSync(msg.at || new Date().toLocaleTimeString('en-IN'));
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === activeStorageKey && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as PosDatabase;
          if (parsed?.shop && Array.isArray(parsed.items)) {
            suppressBroadcastRef.current = true;
            setDbState(normalizeDb(parsed));
            setLastCounterSync(new Date().toLocaleTimeString('en-IN'));
          }
        } catch {
          // ignore invalid json
        }
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('storage', onStorage);
      bcRef.current?.close();
      bcRef.current = null;
    };
  }, [activeStorageKey]);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setDriveTokenReady(Boolean(getCachedDriveAccessToken()));
      if (!u) {
        setDriveBackups([]);
        setLiveSyncActive(false);
        cloudSyncReadyRef.current = false;
      }
    });
  }, []);

  const leaveJoinedStore = useCallback(() => {
    setJoinedStore(null);
    try {
      localStorage.removeItem(JOINED_STORE_KEY);
    } catch {
      // ignore
    }
    setCloudDevices([]);
    setCloudMembers([]);
    setCloudInvites([]);
    setCloudActivityLogs([]);
    setLiveSyncActive(false);
    cloudSyncReadyRef.current = false;
  }, []);

  // Real-time Firestore Multi-Device Sync, Device Heartbeat, Revocation Gate, and Audit Stream
  useEffect(() => {
    if (!user || !isOnline || !activeCloudBusinessId || !activeCloudOwnerId) {
      setLiveSyncActive(false);
      cloudSyncReadyRef.current = false;
      return;
    }

    let cancelled = false;
    const unsubs: Array<() => void> = [];
    const currentRole: StaffRole = joinedStore ? joinedStore.role : 'owner';

    async function initCloudSession() {
      if (!user) return;
      try {
        if (!joinedStore) {
          await ensureOwnerBusinessDoc(user, dbStateRef.current);
        }
        await upsertUserProfileDoc(user, activeCloudBusinessId);

        const devStatus = await registerOrHeartbeatDevice({
          businessId: activeCloudBusinessId,
          ownerId: activeCloudOwnerId,
          user,
          staff: activeStaff,
        });
        if (cancelled) return;
        if (devStatus === 'revoked') {
          setAccessRevokedNotice(
            'This device access was revoked by the Primary Admin. Ask the store owner to restore access.',
          );
          if (joinedStore) leaveJoinedStore();
          return;
        }

        cloudSyncReadyRef.current = true;
        setLiveSyncActive(true);

        // If joined as staff/partner, watch membership doc for instant 1-click revocation
        if (joinedStore) {
          const memberRef = doc(db, 'businesses', activeCloudBusinessId, 'members', user.uid);
          unsubs.push(
            onSnapshot(
              memberRef,
              (snap) => {
                if (!snap.exists() || snap.data().status === 'revoked') {
                  setAccessRevokedNotice(
                    `Access to "${joinedStore.businessName}" was revoked by the Primary Admin.`,
                  );
                  leaveJoinedStore();
                } else {
                  const remoteRole = snap.data().role as StaffRole | undefined;
                  if (remoteRole && remoteRole !== joinedStore.role) {
                    const updated = { ...joinedStore, role: remoteRole };
                    setJoinedStore(updated);
                    localStorage.setItem(JOINED_STORE_KEY, JSON.stringify(updated));
                  }
                }
              },
              () => {
                setAccessRevokedNotice(
                  `Access to "${joinedStore.businessName}" was revoked or unavailable.`,
                );
                leaveJoinedStore();
              },
            ),
          );
        }

        // Watch live workspace sections across Desktop & Mobile
        unsubs.push(
          subscribeWorkspaceSections({
            businessId: activeCloudBusinessId,
            currentDeviceId: currentDeviceInfo.deviceId,
            onSectionUpdate: (section, records, meta) => {
              const jsonHash = JSON.stringify(records);
              const prevRev = sectionRevisionRef.current[section] || 0;
              if (meta.revision > prevRev) {
                sectionRevisionRef.current[section] = meta.revision;
              }
              // Never overwrite a section that has unsynced local edits waiting to push
              if (dirtySectionsRef.current.has(section)) {
                return;
              }
              // Ignore older/redundant echoes from this same device
              if (
                meta.updatedByDeviceId === currentDeviceInfo.deviceId &&
                meta.revision <= prevRev
              ) {
                return;
              }
              if (sectionHashRef.current[section] === jsonHash) return;
              sectionHashRef.current[section] = jsonHash;
              applyingRemoteRef.current = true;
              setDbState((prev) => {
                const next = normalizeDb(mergeSectionIntoDb(prev, section, records));
                localSectionHashRef.current[section] = JSON.stringify(
                  buildSectionPayload(next, section),
                );
                return next;
              });
              setLastCloudSync(new Date().toLocaleTimeString('en-IN'));
              setLastCounterSync(`${meta.updatedByName}`);
              if (dirtySectionsRef.current.size === 0) {
                setPendingSyncCount(0);
              }
              setTimeout(() => {
                applyingRemoteRef.current = false;
              }, 120);
            },
            onPermissionError: () => {
              if (joinedStore) {
                setAccessRevokedNotice(
                  'Cloud sync stopped: access revoked by Primary Admin.',
                );
                leaveJoinedStore();
              }
            },
          }),
        );

        // Watch connected devices
        unsubs.push(
          subscribeConnectedDevices({
            businessId: activeCloudBusinessId,
            ownerId: activeCloudOwnerId,
            currentUid: user.uid,
            isOwner: !joinedStore,
            onDevices: (devices) => {
              setCloudDevices(devices);
              const thisDev = devices.find((d) => d.id === currentDeviceInfo.deviceId);
              if (thisDev && thisDev.status === 'revoked' && joinedStore) {
                setAccessRevokedNotice('This device was revoked by the Primary Admin.');
                leaveJoinedStore();
              }
            },
          }),
        );

        // Watch cloud activity logs if permitted
        if (canRoleReadCloudLogs(currentRole)) {
          unsubs.push(
            subscribeCloudActivityLogs({
              businessId: activeCloudBusinessId,
              onLogs: (logs) => setCloudActivityLogs(logs),
            }),
          );
        }

        // Primary Admin manages team invites & cloud members
        if (!joinedStore) {
          unsubs.push(
            subscribeOwnerMembersAndInvites({
              businessId: activeCloudBusinessId,
              ownerId: activeCloudOwnerId,
              onMembers: (members) => setCloudMembers(members),
              onInvites: (invites) => setCloudInvites(invites),
            }),
          );
        }
      } catch {
        setLiveSyncActive(false);
      }
    }

    initCloudSession();

    return () => {
      cancelled = true;
      cloudSyncReadyRef.current = false;
      for (const fn of unsubs) fn();
    };
  }, [
    user,
    isOnline,
    activeCloudBusinessId,
    activeCloudOwnerId,
    joinedStore,
    currentDeviceInfo.deviceId,
    leaveJoinedStore,
    activeStaff.id,
    activeStaff.name,
    activeStaff.role,
  ]);

  // Debounced Real-Time Cloud Push for changed workspace sections (respects RBAC)
  useEffect(() => {
    if (
      !user ||
      !isOnline ||
      !liveSyncActive ||
      !cloudSyncReadyRef.current ||
      !activeCloudBusinessId ||
      !activeCloudOwnerId ||
      applyingRemoteRef.current
    ) {
      return;
    }

    const currentRole: StaffRole = joinedStore ? joinedStore.role : activeStaff.role;
    const timer = window.setTimeout(async () => {
      const changedSections: Array<{
        section: WorkspaceSectionId;
        records: Record<string, unknown>;
        hash: string;
      }> = [];

      for (const sec of WORKSPACE_SECTIONS) {
        if (!canRoleWriteSection(currentRole, sec)) continue;
        const records = buildSectionPayload(dbState, sec);
        const hash = JSON.stringify(records);
        if (dirtySectionsRef.current.has(sec) || sectionHashRef.current[sec] !== hash) {
          changedSections.push({ section: sec, records, hash });
        }
      }

      if (changedSections.length === 0) return;

      setCloudSyncing(true);
      let anyFailed = false;
      try {
        for (const item of changedSections) {
          const nextRev = (sectionRevisionRef.current[item.section] || 0) + 1;
          try {
            await pushWorkspaceSection({
              businessId: activeCloudBusinessId,
              ownerId: activeCloudOwnerId,
              section: item.section,
              records: item.records,
              revision: nextRev,
              user,
              actorName: activeStaff.name,
              deviceId: currentDeviceInfo.deviceId,
            });
            sectionHashRef.current[item.section] = item.hash;
            sectionRevisionRef.current[item.section] = nextRev;
            // Only clear dirty flag if no newer local edit happened while pushing
            if (localSectionHashRef.current[item.section] === item.hash) {
              dirtySectionsRef.current.delete(item.section);
            }
          } catch (pushErr) {
            anyFailed = true;
            console.error(`Failed to sync section "${item.section}":`, pushErr);
          }
        }
        persistDirtySections(dirtySectionsRef.current);
        if (!anyFailed && dirtySectionsRef.current.size === 0) {
          setPendingSyncCount(0);
          setLastCloudSync(new Date().toLocaleTimeString('en-IN'));
        } else if (anyFailed) {
          if (pushRetryTimerRef.current) window.clearTimeout(pushRetryTimerRef.current);
          pushRetryTimerRef.current = window.setTimeout(() => {
            setPushRetryTick((t) => t + 1);
          }, 4000);
        }
      } finally {
        setCloudSyncing(false);
      }
    }, 600);

    return () => {
      window.clearTimeout(timer);
      if (pushRetryTimerRef.current) {
        window.clearTimeout(pushRetryTimerRef.current);
        pushRetryTimerRef.current = null;
      }
    };
  }, [
    dbState,
    user,
    isOnline,
    liveSyncActive,
    activeCloudBusinessId,
    activeCloudOwnerId,
    joinedStore,
    activeStaff.name,
    activeStaff.role,
    currentDeviceInfo.deviceId,
    pushRetryTick,
    persistDirtySections,
  ]);

  const signInGoogle = useCallback(async () => {
    const res = await signInGoogleWithWorkspace();
    setUser(res.user);
    setDriveTokenReady(Boolean(res.accessToken));
  }, []);

  const signOutGoogle = useCallback(async () => {
    await signOutGoogleWorkspace();
    setUser(null);
    setDriveTokenReady(false);
    setDriveBackups([]);
    setLiveSyncActive(false);
  }, []);

  const sendPhoneOtp = useCallback(
    async (phone: string, recaptchaContainer: HTMLElement): Promise<string> => {
      return sendPhoneLoginOtp(phone, recaptchaContainer);
    },
    [],
  );

  const confirmPhoneOtp = useCallback(async (otpCode: string): Promise<User> => {
    const signedInUser = await verifyPhoneLoginOtp(otpCode);
    setUser(signedInUser);
    return signedInUser;
  }, []);

  const cancelPhoneOtp = useCallback(() => {
    resetPhoneOtpSession();
  }, []);

  const syncToCloud = useCallback(async () => {
    if (!user) return;
    if (!isOnline) {
      throw new Error('Device is currently offline. Data is saved locally and will sync when online.');
    }
    const bizId = activeCloudBusinessId || computeBusinessIdForOwner(user.uid);
    const ownerUid = activeCloudOwnerId || user.uid;
    const currentRole: StaffRole = joinedStore ? joinedStore.role : activeStaff.role;

    setCloudSyncing(true);
    try {
      if (!joinedStore) {
        await ensureOwnerBusinessDoc(user, dbState);
      }
      await upsertUserProfileDoc(user, bizId);
      await registerOrHeartbeatDevice({
        businessId: bizId,
        ownerId: ownerUid,
        user,
        staff: activeStaff,
      });

      for (const sec of WORKSPACE_SECTIONS) {
        if (!canRoleWriteSection(currentRole, sec)) continue;
        const records = buildSectionPayload(dbState, sec);
        const hash = JSON.stringify(records);
        const nextRev = (sectionRevisionRef.current[sec] || 0) + 1;
        sectionHashRef.current[sec] = hash;
        sectionRevisionRef.current[sec] = nextRev;
        await pushWorkspaceSection({
          businessId: bizId,
          ownerId: ownerUid,
          section: sec,
          records,
          revision: nextRev,
          user,
          actorName: activeStaff.name,
          deviceId: currentDeviceInfo.deviceId,
        });
      }
      dirtySectionsRef.current.clear();
      persistDirtySections(dirtySectionsRef.current);
      setPendingSyncCount(0);
      setLastCloudSync(new Date().toLocaleTimeString('en-IN'));
    } finally {
      setCloudSyncing(false);
    }
  }, [
    user,
    isOnline,
    activeCloudBusinessId,
    activeCloudOwnerId,
    joinedStore,
    activeStaff,
    dbState,
    currentDeviceInfo.deviceId,
  ]);

  const pullFromCloud = useCallback(async () => {
    if (!user || !isOnline) return false;
    const bizId = activeCloudBusinessId || computeBusinessIdForOwner(user.uid);
    setCloudSyncing(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'businesses', bizId, 'workspaceState'),
          where('businessId', '==', bizId),
          limit(10),
        ),
      );
      if (snap.empty) return false;
      applyingRemoteRef.current = true;
      setDbState((prev) => {
        let next = prev;
        for (const docSnap of snap.docs) {
          const data = docSnap.data() as {
            section?: WorkspaceSectionId;
            records?: Record<string, unknown>;
            revision?: number;
          };
          if (data.section && data.records) {
            sectionHashRef.current[data.section] = JSON.stringify(data.records);
            sectionRevisionRef.current[data.section] = Number(data.revision) || 1;
            dirtySectionsRef.current.delete(data.section);
            next = mergeSectionIntoDb(next, data.section, data.records);
            localSectionHashRef.current[data.section] = JSON.stringify(
              buildSectionPayload(next, data.section),
            );
          }
        }
        return normalizeDb(next);
      });
      persistDirtySections(dirtySectionsRef.current);
      setTimeout(() => {
        applyingRemoteRef.current = false;
      }, 120);
      setPendingSyncCount(0);
      setLastCloudSync(new Date().toLocaleTimeString('en-IN'));
      return true;
    } finally {
      setCloudSyncing(false);
    }
  }, [user, isOnline, activeCloudBusinessId]);

  const getNextDocNumber = useCallback(
    (shop: ShopSettings, docType: SalesDocType): { numberStr: string; nextShop: ShopSettings } => {
      const prefixes = { ...DEFAULT_DOC_PREFIXES, ...(shop.docPrefixes || {}) };
      const nos = { ...DEFAULT_NEXT_DOC_NOS, ...(shop.nextDocNos || {}) };
      if (docType === 'tax_invoice') {
        const num = shop.nextInvoiceNo;
        return {
          numberStr: `${shop.invoicePrefix}-${String(num).padStart(4, '0')}`,
          nextShop: { ...shop, nextInvoiceNo: num + 1 },
        };
      }
      const key = docType;
      const num = nos[key] ?? 1;
      const prefix = prefixes[key] ?? 'DOC';
      return {
        numberStr: `${prefix}-${String(num).padStart(4, '0')}`,
        nextShop: {
          ...shop,
          nextDocNos: { ...nos, [key]: num + 1 },
        },
      };
    },
    [],
  );

  const completeSale = useCallback(
    (params: CompleteSaleParams) => {
      const party =
        dbState.parties.find((p) => p.id === params.partyId) ?? dbState.parties[0];
      const docType: SalesDocType = params.docType || 'tax_invoice';
      const billingMode: BillingMode =
        docType === 'non_gst_bill'
          ? 'non_gst'
          : params.billingMode || (dbState.shop.defaultBillingMode === 'gst' ? 'gst' : 'non_gst');
      const taxMode: TaxMode = params.taxMode || 'inclusive';
      const postsStockAndBalance = docType === 'tax_invoice' || docType === 'non_gst_bill';

      const { numberStr: invoiceNumber } = getNextDocNumber(dbState.shop, docType);

      const lines = params.cartLines.map((c) =>
        computeCartLine(
          c.item,
          c.qty,
          params.pricingTier,
          params.gstSupplyType,
          params.billDiscountPct,
          c.customRate,
          c.customName,
          billingMode,
          taxMode,
          c.customItemNote,
          c.billingUnitMode || 'primary',
          c.serialNo,
        ),
      );
      const rawGross = params.cartLines.reduce((s, c) => {
        const { convFactor } = resolveUnitOption(c.item, c.billingUnitMode || 'primary');
        const baseRate =
          params.pricingTier === 'wholesale' ? c.item.wholesalePrice : c.item.retailPrice;
        const effRate =
          c.customRate !== undefined && Number.isFinite(c.customRate) && c.customRate >= 0
            ? c.customRate
            : convFactor > 1
              ? round2(baseRate / convFactor)
              : baseRate;
        return s + c.qty * effRate;
      }, 0);
      const summary = computeBillSummary(lines, rawGross, params.billDiscountPct);
      const nowIso = new Date().toISOString();

      const loyaltyRedeemedRupees = postsStockAndBalance
        ? round2(Math.min(summary.grandTotal, params.splitPayment.loyaltyRedeemed || 0))
        : 0;
      const bankAmt = postsStockAndBalance ? round2(params.splitPayment.bank || 0) : 0;
      const chequeAmt = postsStockAndBalance ? round2(params.splitPayment.cheque || 0) : 0;

      const nonCash = round2(
        params.splitPayment.upi +
          params.splitPayment.card +
          bankAmt +
          chequeAmt +
          loyaltyRedeemedRupees +
          params.splitPayment.udhar,
      );
      const cashApplied = postsStockAndBalance
        ? round2(Math.max(0, summary.grandTotal - nonCash))
        : 0;
      const changeReturned = postsStockAndBalance
        ? round2(Math.max(0, params.cashTendered - cashApplied))
        : 0;

      const udharAmt = postsStockAndBalance ? round2(params.splitPayment.udhar) : 0;
      const prevPartyBal = round2(party.currentBalance);
      const currPartyBal = postsStockAndBalance ? round2(prevPartyBal + udharAmt) : prevPartyBal;

      const loyaltyActive =
        postsStockAndBalance &&
        party.id !== 'pty_walkin' &&
        dbState.shop.loyaltyEnabled !== false;
      const pointValue = Math.max(0.1, dbState.shop.loyaltyPointValue ?? 1);
      const earnPer100 = Math.max(0, dbState.shop.loyaltyEarnPer100 ?? 2);
      const currentPts = Math.max(0, party.loyaltyPoints ?? 0);
      const loyaltyPointsRedeemed = loyaltyActive
        ? Math.min(currentPts, Math.round(loyaltyRedeemedRupees / pointValue))
        : 0;
      const loyaltyPointsEarned = loyaltyActive
        ? Math.floor((Math.max(0, summary.grandTotal - loyaltyRedeemedRupees) / 100) * earnPer100)
        : 0;
      const loyaltyBalanceAfter = loyaltyActive
        ? Math.max(0, Math.round(currentPts - loyaltyPointsRedeemed + loyaltyPointsEarned))
        : currentPts;

      const newInvoice: PosInvoice = {
        id: makeId('inv'),
        invoiceNumber,
        docType,
        billingMode,
        taxMode,
        counterId: params.counterId || dbState.shop.counterId || 'Counter-1',
        createdAt: nowIso,
        invoiceDate: nowIso.slice(0, 10),
        validUntil: params.validUntil,
        partyId: party.id,
        partyName: params.partyNameOverride?.trim() || party.name,
        partyPhone:
          params.partyPhoneOverride?.trim() !== undefined &&
          params.partyPhoneOverride.trim() !== ''
            ? params.partyPhoneOverride.trim()
            : params.partyNameOverride?.trim()
              ? ''
              : party.phone,
        partyGstin: party.gstin,
        partyAddress: party.address,
        pricingTier: params.pricingTier,
        gstSupplyType: params.gstSupplyType,
        transportDetails: params.transportDetails,
        customFields: params.customFields,
        termsAndConditions: params.termsAndConditions ?? dbState.shop.termsAndConditions,
        lineItems: lines,
        ...summary,
        splitPayment: postsStockAndBalance
          ? {
              cash: cashApplied,
              upi: round2(params.splitPayment.upi),
              card: round2(params.splitPayment.card),
              bank: bankAmt > 0 ? bankAmt : undefined,
              cheque: chequeAmt > 0 ? chequeAmt : undefined,
              chequeNo:
                chequeAmt > 0 && params.splitPayment.chequeNo?.trim()
                  ? params.splitPayment.chequeNo.trim()
                  : undefined,
              loyaltyRedeemed: loyaltyRedeemedRupees > 0 ? loyaltyRedeemedRupees : undefined,
              udhar: round2(params.splitPayment.udhar),
            }
          : { cash: 0, upi: 0, card: 0, udhar: 0 },
        cashTendered: postsStockAndBalance ? round2(params.cashTendered) : 0,
        changeReturned,
        previousBalance: prevPartyBal,
        currentBalance: currPartyBal,
        loyaltyPointsEarned: loyaltyActive ? loyaltyPointsEarned : undefined,
        loyaltyPointsRedeemed:
          loyaltyActive && loyaltyPointsRedeemed > 0 ? loyaltyPointsRedeemed : undefined,
        loyaltyBalanceAfter: loyaltyActive ? loyaltyBalanceAfter : undefined,
      };

      setDbState((prev) => {
        const { nextShop } = getNextDocNumber(prev.shop, docType);

        if (!postsStockAndBalance) {
          return {
            ...prev,
            shop: nextShop,
            invoices: [newInvoice, ...prev.invoices],
          };
        }

        const qtyMap = new Map<string, number>();
        const soldSerialsMap = new Map<string, Set<string>>();
        for (const l of lines) {
          const primaryQty = round2(l.qty / (l.unitConversionFactor || 1));
          qtyMap.set(l.itemId, round2((qtyMap.get(l.itemId) ?? 0) + primaryQty));
          if (l.serialNo) {
            const set = soldSerialsMap.get(l.itemId) ?? new Set<string>();
            set.add(l.serialNo);
            soldSerialsMap.set(l.itemId, set);
          }
        }

        const defaultGdn = prev.shop.defaultGodownId || prev.godowns?.[0]?.id || 'gdn_main';
        const nextItems = prev.items.map((it) => {
          const sold = qtyMap.get(it.id);
          const soldSerials = soldSerialsMap.get(it.id);
          if (!sold && !soldSerials) return it;
          const baseGs = it.godownStock || { [defaultGdn]: it.stockQty };
          const updatedGs = sold
            ? { ...baseGs, [defaultGdn]: round2((baseGs[defaultGdn] ?? 0) - sold) }
            : baseGs;
          return {
            ...it,
            stockQty: sold ? round2(it.stockQty - sold) : it.stockQty,
            godownStock: updatedGs,
            serialNumbers:
              soldSerials && it.serialNumbers
                ? it.serialNumbers.filter((sn) => !soldSerials.has(sn))
                : it.serialNumbers,
          };
        });

        const nextParties = prev.parties.map((p) => {
          if (p.id !== party.id) return p;
          return {
            ...p,
            currentBalance: udharAmt > 0 ? round2(p.currentBalance + udharAmt) : p.currentBalance,
            loyaltyPoints: loyaltyActive ? loyaltyBalanceAfter : p.loyaltyPoints,
          };
        });

        const nextKhata =
          udharAmt > 0
            ? [
                {
                  id: makeId('kht'),
                  partyId: party.id,
                  partyName: party.name,
                  type: 'udhar_bill' as const,
                  amount: udharAmt,
                  mode: 'credit' as const,
                  date: nowIso.slice(0, 10),
                  note: `Udhar on ${invoiceNumber}`,
                },
                ...prev.khataTxns,
              ]
            : prev.khataTxns;

        const bankAccs = prev.bankAccounts || DEFAULT_BANK_ACCOUNTS;
        const defBankId =
          bankAccs.find((a) => a.type === 'bank' && a.isDefault)?.id ||
          bankAccs.find((a) => a.type === 'bank')?.id ||
          'acc_hdfc';
        const nextCheques =
          chequeAmt > 0
            ? [
                {
                  id: makeId('chq'),
                  direction: 'inward' as const,
                  chequeNo: newInvoice.splitPayment.chequeNo || 'CHQ-POS',
                  bankName: 'Customer Bank',
                  partyId: party.id,
                  partyName: party.name,
                  amount: chequeAmt,
                  issueDate: newInvoice.invoiceDate,
                  depositAccountId: defBankId,
                  status: 'pending' as const,
                  invoiceId: newInvoice.id,
                  note: `POS Bill ${invoiceNumber}`,
                  createdAt: nowIso,
                },
                ...(prev.cheques || []),
              ]
            : prev.cheques || [];

        return {
          ...prev,
          shop: nextShop,
          items: nextItems,
          parties: nextParties,
          invoices: [newInvoice, ...prev.invoices],
          khataTxns: nextKhata,
          cheques: nextCheques,
        };
      });

      recordActivity(
        'invoice',
        `Created ${docType.replace('_', ' ')} ${invoiceNumber}`,
        `Party: ${newInvoice.partyName} · ₹${newInvoice.grandTotal}`,
      );

      return newInvoice;
    },
    [dbState.parties, dbState.shop, getNextDocNumber, recordActivity],
  );

  const convertSalesDocToInvoice = useCallback(
    (docId: string): PosInvoice | null => {
      const source = dbState.invoices.find((i) => i.id === docId);
      if (!source || isPostedFinancialSale(source) || source.convertedToInvoiceId) {
        return null;
      }

      const party =
        dbState.parties.find((p) => p.id === source.partyId) ?? dbState.parties[0];
      const { numberStr: invoiceNumber } = getNextDocNumber(dbState.shop, 'tax_invoice');
      const nowIso = new Date().toISOString();
      const prevBal = round2(party.currentBalance);
      const currBal = round2(prevBal + source.grandTotal);

      const convertedInv: PosInvoice = {
        ...source,
        id: makeId('inv'),
        invoiceNumber,
        docType: 'tax_invoice',
        billingMode: 'gst',
        createdAt: nowIso,
        invoiceDate: nowIso.slice(0, 10),
        convertedFromId: source.id,
        convertedFromNumber: source.invoiceNumber,
        convertedToInvoiceId: undefined,
        convertedToInvoiceNumber: undefined,
        splitPayment: {
          cash: party.id === 'pty_walkin' ? source.grandTotal : 0,
          upi: 0,
          card: 0,
          udhar: party.id === 'pty_walkin' ? 0 : source.grandTotal,
        },
        cashTendered: party.id === 'pty_walkin' ? source.grandTotal : 0,
        changeReturned: 0,
        previousBalance: prevBal,
        currentBalance: currBal,
      };

      setDbState((prev) => {
        const { nextShop } = getNextDocNumber(prev.shop, 'tax_invoice');
        const qtyMap = new Map<string, number>();
        for (const l of convertedInv.lineItems) {
          qtyMap.set(l.itemId, (qtyMap.get(l.itemId) ?? 0) + l.qty);
        }
        const nextItems = prev.items.map((it) => {
          const sold = qtyMap.get(it.id);
          return sold ? { ...it, stockQty: round2(it.stockQty - sold) } : it;
        });

        const udharAmt = convertedInv.splitPayment.udhar;
        const nextParties = prev.parties.map((p) =>
          p.id === party.id && udharAmt > 0
            ? { ...p, currentBalance: round2(p.currentBalance + udharAmt) }
            : p,
        );
        const nextKhata =
          udharAmt > 0
            ? [
                {
                  id: makeId('kht'),
                  partyId: party.id,
                  partyName: party.name,
                  type: 'udhar_bill' as const,
                  amount: udharAmt,
                  mode: 'credit' as const,
                  date: nowIso.slice(0, 10),
                  note: `Converted ${source.invoiceNumber} → ${invoiceNumber}`,
                },
                ...prev.khataTxns,
              ]
            : prev.khataTxns;

        const nextInvoices = [
          convertedInv,
          ...prev.invoices.map((inv) =>
            inv.id === source.id
              ? {
                  ...inv,
                  convertedToInvoiceId: convertedInv.id,
                  convertedToInvoiceNumber: convertedInv.invoiceNumber,
                }
              : inv,
          ),
        ];

        return {
          ...prev,
          shop: nextShop,
          items: nextItems,
          parties: nextParties,
          invoices: nextInvoices,
          khataTxns: nextKhata,
        };
      });

      return convertedInv;
    },
    [dbState.invoices, dbState.parties, dbState.shop, getNextDocNumber],
  );

  const createReturnInvoice = useCallback(
    (original: PosInvoice) => {
      const nowIso = new Date().toISOString();
      const party = dbState.parties.find((p) => p.id === original.partyId);
      const prevBal = round2(party?.currentBalance ?? original.currentBalance ?? 0);
      const currBal = round2(prevBal - original.splitPayment.udhar);
      const cnPrefix = dbState.shop.docPrefixes?.credit_note || 'CN';
      const cnNo = dbState.shop.nextDocNos?.credit_note || 1;
      const returnInv: PosInvoice = {
        ...original,
        id: makeId('ret'),
        docType: 'credit_note',
        invoiceNumber: `${cnPrefix}-${String(cnNo).padStart(4, '0')}`,
        createdAt: nowIso,
        invoiceDate: nowIso.slice(0, 10),
        isReturn: true,
        returnedFromId: original.id,
        subtotal: -original.subtotal,
        cgstTotal: -original.cgstTotal,
        sgstTotal: -original.sgstTotal,
        igstTotal: -original.igstTotal,
        taxTotal: -original.taxTotal,
        grandTotal: -original.grandTotal,
        totalCostOfGoods: -original.totalCostOfGoods,
        totalProfit: -original.totalProfit,
        previousBalance: prevBal,
        currentBalance: currBal,
        lineItems: original.lineItems.map((l) => ({
          ...l,
          qty: -l.qty,
          lineTotal: -l.lineTotal,
          lineProfit: -l.lineProfit,
        })),
      };

      setDbState((prev) => {
        const qtyMap = new Map<string, number>();
        for (const l of original.lineItems) {
          qtyMap.set(l.itemId, (qtyMap.get(l.itemId) ?? 0) + l.qty);
        }
        const nextItems = prev.items.map((it) => {
          const retQty = qtyMap.get(it.id);
          return retQty ? { ...it, stockQty: round2(it.stockQty + retQty) } : it;
        });
        const udharReverse = original.splitPayment.udhar;
        const ptsReverse = (original.loyaltyPointsEarned || 0) - (original.loyaltyPointsRedeemed || 0);
        const nextParties = prev.parties.map((p) => {
          if (p.id !== original.partyId) return p;
          return {
            ...p,
            currentBalance:
              udharReverse > 0 ? round2(p.currentBalance - udharReverse) : p.currentBalance,
            loyaltyPoints:
              ptsReverse !== 0
                ? Math.max(0, Math.round((p.loyaltyPoints ?? 0) - ptsReverse))
                : p.loyaltyPoints,
          };
        });
        const nos = { ...DEFAULT_NEXT_DOC_NOS, ...(prev.shop.nextDocNos || {}) };
        return {
          ...prev,
          shop: {
            ...prev.shop,
            nextDocNos: { ...nos, credit_note: cnNo + 1 },
          },
          items: nextItems,
          parties: nextParties,
          invoices: [returnInv, ...prev.invoices],
        };
      });

      recordActivity(
        'invoice',
        `Issued credit note ${returnInv.invoiceNumber}`,
        `Against ${original.invoiceNumber} · ₹${Math.abs(returnInv.grandTotal)}`,
      );
      return returnInv;
    },
    [dbState.parties, dbState.shop.docPrefixes?.credit_note, dbState.shop.nextDocNos?.credit_note, recordActivity],
  );

  const updateSaleInvoice = useCallback(
    (invoiceId: string, params: UpdateSaleInvoiceParams): PosInvoice | null => {
      const original = dbState.invoices.find((i) => i.id === invoiceId);
      if (!original || original.isReturn) return null;

      const docType: SalesDocType = original.docType || 'tax_invoice';
      const billingMode: BillingMode =
        docType === 'non_gst_bill' ? 'non_gst' : params.billingMode || original.billingMode || 'gst';
      const taxMode: TaxMode = params.taxMode || original.taxMode || 'inclusive';
      const postsStockAndBalance = docType === 'tax_invoice' || docType === 'non_gst_bill';

      const newParty =
        dbState.parties.find((p) => p.id === params.partyId) ??
        dbState.parties.find((p) => p.id === original.partyId) ??
        dbState.parties[0];

      const lines = params.cartLines.map((c) =>
        computeCartLine(
          c.item,
          c.qty,
          params.pricingTier,
          params.gstSupplyType,
          params.billDiscountPct,
          c.customRate,
          c.customName,
          billingMode,
          taxMode,
          c.customItemNote,
          c.billingUnitMode || 'primary',
          c.serialNo,
        ),
      );
      const rawGross = params.cartLines.reduce((s, c) => {
        const { convFactor } = resolveUnitOption(c.item, c.billingUnitMode || 'primary');
        const baseRate =
          params.pricingTier === 'wholesale' ? c.item.wholesalePrice : c.item.retailPrice;
        const effRate =
          c.customRate !== undefined && Number.isFinite(c.customRate) && c.customRate >= 0
            ? c.customRate
            : convFactor > 1
              ? round2(baseRate / convFactor)
              : baseRate;
        return s + c.qty * effRate;
      }, 0);
      const summary = computeBillSummary(lines, rawGross, params.billDiscountPct);

      const bankAmt = postsStockAndBalance ? round2(params.splitPayment.bank || 0) : 0;
      const chequeAmt = postsStockAndBalance ? round2(params.splitPayment.cheque || 0) : 0;
      const loyaltyRedeemedRupees = postsStockAndBalance
        ? round2(Math.min(summary.grandTotal, params.splitPayment.loyaltyRedeemed || 0))
        : 0;
      const udharAmt = postsStockAndBalance ? round2(Math.max(0, params.splitPayment.udhar || 0)) : 0;

      const oldPartyId = original.partyId;
      const oldUdhar = postsStockAndBalance ? round2(original.splitPayment?.udhar || 0) : 0;

      const adjustedPartyBaseBal =
        newParty.id === oldPartyId
          ? round2(newParty.currentBalance - oldUdhar)
          : round2(newParty.currentBalance);
      const currPartyBal = postsStockAndBalance
        ? round2(adjustedPartyBaseBal + udharAmt)
        : adjustedPartyBaseBal;

      const updatedInvoice: PosInvoice = {
        ...original,
        invoiceDate: params.invoiceDate || original.invoiceDate,
        partyId: newParty.id,
        partyName: params.partyNameOverride?.trim() || newParty.name,
        partyPhone:
          params.partyPhoneOverride?.trim() !== undefined &&
          params.partyPhoneOverride.trim() !== ''
            ? params.partyPhoneOverride.trim()
            : params.partyNameOverride?.trim()
              ? ''
              : newParty.phone,
        partyGstin: newParty.gstin,
        partyAddress: newParty.address,
        pricingTier: params.pricingTier,
        gstSupplyType: params.gstSupplyType,
        billingMode,
        taxMode,
        termsAndConditions: params.termsAndConditions ?? original.termsAndConditions,
        lineItems: lines,
        ...summary,
        splitPayment: postsStockAndBalance
          ? {
              cash: round2(Math.max(0, params.splitPayment.cash || 0)),
              upi: round2(Math.max(0, params.splitPayment.upi || 0)),
              card: round2(Math.max(0, params.splitPayment.card || 0)),
              bank: bankAmt > 0 ? bankAmt : undefined,
              cheque: chequeAmt > 0 ? chequeAmt : undefined,
              chequeNo:
                chequeAmt > 0 && params.splitPayment.chequeNo?.trim()
                  ? params.splitPayment.chequeNo.trim()
                  : undefined,
              loyaltyRedeemed: loyaltyRedeemedRupees > 0 ? loyaltyRedeemedRupees : undefined,
              udhar: udharAmt,
            }
          : { cash: 0, upi: 0, card: 0, udhar: 0 },
        cashTendered: round2(params.cashTendered ?? params.splitPayment.cash ?? 0),
        previousBalance: adjustedPartyBaseBal,
        currentBalance: currPartyBal,
      };

      setDbState((prev) => {
        const defaultGdn = prev.shop.defaultGodownId || prev.godowns?.[0]?.id || 'gdn_main';
        const stockDeltaMap = new Map<string, number>();

        if (postsStockAndBalance) {
          for (const oldLine of original.lineItems) {
            if (!oldLine.itemId || oldLine.itemId.startsWith('adhoc_')) continue;
            const factor = oldLine.unitConversionFactor || 1;
            const baseQty = oldLine.qty / factor;
            stockDeltaMap.set(oldLine.itemId, (stockDeltaMap.get(oldLine.itemId) ?? 0) + baseQty);
          }
          for (const newLine of lines) {
            if (!newLine.itemId || newLine.itemId.startsWith('adhoc_')) continue;
            const factor = newLine.unitConversionFactor || 1;
            const baseQty = newLine.qty / factor;
            stockDeltaMap.set(newLine.itemId, (stockDeltaMap.get(newLine.itemId) ?? 0) - baseQty);
          }
        }

        const nextItems =
          postsStockAndBalance && stockDeltaMap.size > 0
            ? prev.items.map((it) => {
                const delta = stockDeltaMap.get(it.id);
                if (!delta || Math.abs(delta) < 0.0001) return it;
                const baseGs = it.godownStock || { [defaultGdn]: it.stockQty };
                return {
                  ...it,
                  stockQty: round2(it.stockQty + delta),
                  godownStock: {
                    ...baseGs,
                    [defaultGdn]: round2((baseGs[defaultGdn] ?? 0) + delta),
                  },
                };
              })
            : prev.items;

        const nextParties = postsStockAndBalance
          ? prev.parties.map((p) => {
              let bal = p.currentBalance;
              if (p.id === oldPartyId) bal = round2(bal - oldUdhar);
              if (p.id === newParty.id) bal = round2(bal + udharAmt);
              if (bal === p.currentBalance) return p;
              return { ...p, currentBalance: bal };
            })
          : prev.parties;

        const nextInvoices = prev.invoices.map((inv) =>
          inv.id === invoiceId ? updatedInvoice : inv,
        );

        return {
          ...prev,
          items: nextItems,
          parties: nextParties,
          invoices: nextInvoices,
        };
      });

      recordActivity(
        'invoice',
        `Edited bill ${updatedInvoice.invoiceNumber}`,
        `Party: ${updatedInvoice.partyName} · ₹${updatedInvoice.grandTotal}`,
      );

      return updatedInvoice;
    },
    [dbState.invoices, dbState.parties, recordActivity],
  );

  const holdCart = useCallback(
    (cart: Omit<HeldCart, 'id' | 'createdAt'>): boolean => {
      if (dbState.heldCarts.length >= 5) return false;
      const entry: HeldCart = {
        ...cart,
        id: makeId('hold'),
        createdAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      };
      setDbState((prev) => ({
        ...prev,
        heldCarts: [...prev.heldCarts, entry],
      }));
      return true;
    },
    [dbState.heldCarts.length],
  );

  const removeHeldCart = useCallback((id: string) => {
    setDbState((prev) => ({
      ...prev,
      heldCarts: prev.heldCarts.filter((c) => c.id !== id),
    }));
  }, []);

  const saveItem = useCallback(
    (item: Omit<InventoryItem, 'id'>, existingId?: string): string => {
      const targetId = existingId || makeId('itm');
      setDbState((prev) => {
        const defaultGdn = prev.shop.defaultGodownId || prev.godowns?.[0]?.id || 'gdn_main';
        if (existingId) {
          return {
            ...prev,
            items: prev.items.map((it) => {
              if (it.id !== existingId) return it;
              const prevGs = it.godownStock || { [defaultGdn]: it.stockQty };
              const nextGs = item.godownStock || prevGs;
              const delta = round2(item.stockQty - it.stockQty);
              const adjustedGs =
                delta !== 0 && !item.godownStock
                  ? { ...nextGs, [defaultGdn]: round2((nextGs[defaultGdn] ?? 0) + delta) }
                  : nextGs;
              return { ...item, id: existingId, godownStock: adjustedGs };
            }),
          };
        }
        const newGs = item.godownStock || { [defaultGdn]: item.stockQty };
        return {
          ...prev,
          items: [{ ...item, id: targetId, godownStock: newGs }, ...prev.items],
        };
      });
      recordActivity(
        'stock',
        `${existingId ? 'Updated' : 'Added'} item "${item.name}"`,
        `Stock: ${item.stockQty} ${item.unit} · Rate ₹${item.retailPrice}`,
      );
      return targetId;
    },
    [recordActivity],
  );

  const deleteItem = useCallback(
    (id: string) => {
      setDbState((prev) => ({
        ...prev,
        items: prev.items.filter((it) => it.id !== id),
      }));
      recordActivity('stock', `Deleted item ${id}`);
    },
    [recordActivity],
  );

  const recordStockAdjustment = useCallback(
    (params: {
      itemId: string;
      godownId: string;
      reason: StockAdjustmentReason;
      qtyDelta: number;
      serialNo?: string;
      note: string;
      date: string;
    }): StockAdjustmentRecord | null => {
      const targetItem = dbState.items.find((i) => i.id === params.itemId);
      const godown = (dbState.godowns || DEFAULT_GODOWNS).find((g) => g.id === params.godownId);
      if (!targetItem || !godown || params.qtyDelta === 0) return null;

      const prevQty = round2(targetItem.stockQty);
      const newQty = round2(Math.max(0, prevQty + params.qtyDelta));
      const rec: StockAdjustmentRecord = {
        id: makeId('adj'),
        itemId: targetItem.id,
        itemName: targetItem.name,
        godownId: godown.id,
        godownName: godown.name,
        reason: params.reason,
        qtyDelta: round2(params.qtyDelta),
        prevQty,
        newQty,
        batchNo: targetItem.batchNo,
        serialNo: params.serialNo?.trim() || undefined,
        note: params.note.trim() || `${params.reason.toUpperCase()} stock adjustment`,
        date: params.date || todayISO(),
        createdAt: new Date().toISOString(),
      };

      setDbState((prev) => ({
        ...prev,
        items: prev.items.map((it) => {
          if (it.id !== targetItem.id) return it;
          const baseGs = it.godownStock || { [godown.id]: it.stockQty };
          const updatedGdnQty = round2(Math.max(0, (baseGs[godown.id] ?? 0) + params.qtyDelta));
          const updatedGs = { ...baseGs, [godown.id]: updatedGdnQty };
          let nextSerials = it.serialNumbers ? [...it.serialNumbers] : undefined;
          if (params.serialNo?.trim()) {
            const sn = params.serialNo.trim();
            if (params.qtyDelta < 0 && nextSerials) {
              nextSerials = nextSerials.filter((s) => s !== sn);
            } else if (params.qtyDelta > 0) {
              nextSerials = Array.from(new Set([...(nextSerials || []), sn]));
            }
          }
          return {
            ...it,
            godownStock: updatedGs,
            stockQty: sumGodownStock(updatedGs),
            serialNumbers: nextSerials,
          };
        }),
        stockAdjustments: [rec, ...(prev.stockAdjustments || [])],
      }));

      recordActivity(
        'stock',
        `Stock adjustment (${params.reason}) on ${targetItem.name}`,
        `Delta: ${params.qtyDelta > 0 ? '+' : ''}${params.qtyDelta} ${targetItem.unit} · ${godown.name}`,
      );
      return rec;
    },
    [dbState.godowns, dbState.items, recordActivity],
  );

  const saveGodown = useCallback((godown: Omit<Godown, 'id'>): Godown => {
    const newGdn: Godown = { ...godown, id: makeId('gdn') };
    setDbState((prev) => ({
      ...prev,
      godowns: [...(prev.godowns || DEFAULT_GODOWNS), newGdn],
    }));
    return newGdn;
  }, []);

  const transferGodownStock = useCallback(
    (params: {
      itemId: string;
      fromGodownId: string;
      toGodownId: string;
      qty: number;
      note: string;
      date: string;
    }): StockTransferRecord | null => {
      const targetItem = dbState.items.find((i) => i.id === params.itemId);
      const godowns = dbState.godowns || DEFAULT_GODOWNS;
      const fromG = godowns.find((g) => g.id === params.fromGodownId);
      const toG = godowns.find((g) => g.id === params.toGodownId);
      const moveQty = round2(Math.max(0, params.qty));
      if (!targetItem || !fromG || !toG || fromG.id === toG.id || moveQty <= 0) return null;

      const rec: StockTransferRecord = {
        id: makeId('trf'),
        itemId: targetItem.id,
        itemName: targetItem.name,
        fromGodownId: fromG.id,
        fromGodownName: fromG.name,
        toGodownId: toG.id,
        toGodownName: toG.name,
        qty: moveQty,
        unit: targetItem.unit,
        note: params.note.trim() || `Transferred ${moveQty} ${targetItem.unit}`,
        date: params.date || todayISO(),
        createdAt: new Date().toISOString(),
      };

      setDbState((prev) => ({
        ...prev,
        items: prev.items.map((it) => {
          if (it.id !== targetItem.id) return it;
          const defaultGdn = prev.shop.defaultGodownId || godowns[0]?.id || 'gdn_main';
          const baseGs = it.godownStock || { [defaultGdn]: it.stockQty };
          const avail = Math.max(0, baseGs[fromG.id] ?? 0);
          const actualMove = round2(Math.min(avail, moveQty));
          const updatedGs = {
            ...baseGs,
            [fromG.id]: round2(avail - actualMove),
            [toG.id]: round2((baseGs[toG.id] ?? 0) + actualMove),
          };
          return {
            ...it,
            godownStock: updatedGs,
            stockQty: sumGodownStock(updatedGs),
          };
        }),
        stockTransfers: [rec, ...(prev.stockTransfers || [])],
      }));

      recordActivity(
        'stock',
        `Transferred ${moveQty} ${targetItem.unit} of ${targetItem.name}`,
        `${fromG.name} → ${toG.name}`,
      );
      return rec;
    },
    [dbState.godowns, dbState.items, recordActivity],
  );

  const saveBomRecipe = useCallback((recipe: Omit<BomRecipe, 'id'>, existingId?: string) => {
    setDbState((prev) => {
      const current = prev.bomRecipes || [];
      if (existingId) {
        return {
          ...prev,
          bomRecipes: current.map((r) => (r.id === existingId ? { ...recipe, id: existingId } : r)),
        };
      }
      return {
        ...prev,
        bomRecipes: [{ ...recipe, id: makeId('bom') }, ...current],
      };
    });
  }, []);

  const deleteBomRecipe = useCallback((id: string) => {
    setDbState((prev) => ({
      ...prev,
      bomRecipes: (prev.bomRecipes || []).filter((r) => r.id !== id),
    }));
  }, []);

  const recordProductionEntry = useCallback(
    (params: {
      recipeId: string;
      batchesProduced: number;
      godownId: string;
      date: string;
      note: string;
    }): ProductionEntry | null => {
      const recipe = (dbState.bomRecipes || []).find((r) => r.id === params.recipeId);
      const godown = (dbState.godowns || DEFAULT_GODOWNS).find((g) => g.id === params.godownId);
      const batches = Math.max(0.01, Number(params.batchesProduced) || 0);
      if (!recipe || !godown || batches <= 0) return null;

      let rawMaterialCost = 0;
      const consumeMap = new Map<string, number>();
      for (const comp of recipe.components) {
        const compItem = dbState.items.find((i) => i.id === comp.itemId);
        const qtyNeeded = round2(comp.qty * batches);
        consumeMap.set(comp.itemId, round2((consumeMap.get(comp.itemId) ?? 0) + qtyNeeded));
        if (compItem) {
          rawMaterialCost += qtyNeeded * compItem.unitCost;
        }
      }
      rawMaterialCost = round2(rawMaterialCost);
      const overheadTotal = round2((recipe.overheadCost || 0) * batches);
      const outputQtyProduced = round2(recipe.outputQty * batches);
      const unitCostProduced =
        outputQtyProduced > 0 ? round2((rawMaterialCost + overheadTotal) / outputQtyProduced) : 0;

      const entry: ProductionEntry = {
        id: makeId('prd'),
        recipeId: recipe.id,
        recipeName: recipe.name,
        finishedItemId: recipe.finishedItemId,
        finishedItemName: recipe.finishedItemName,
        batchesProduced: batches,
        outputQtyProduced,
        outputUnit: recipe.outputUnit,
        rawMaterialCost,
        overheadCost: overheadTotal,
        unitCostProduced,
        godownId: godown.id,
        godownName: godown.name,
        date: params.date || todayISO(),
        note: params.note.trim() || `Produced ${outputQtyProduced} ${recipe.outputUnit}`,
        createdAt: new Date().toISOString(),
      };

      setDbState((prev) => {
        const defaultGdn = prev.shop.defaultGodownId || godown.id;
        const nextItems = prev.items.map((it) => {
          const consumed = consumeMap.get(it.id);
          const isFinished = it.id === recipe.finishedItemId;
          if (!consumed && !isFinished) return it;

          const baseGs = { ...(it.godownStock || { [defaultGdn]: it.stockQty }) };
          let nextUnitCost = it.unitCost;

          if (consumed) {
            baseGs[godown.id] = round2(Math.max(0, (baseGs[godown.id] ?? 0) - consumed));
          }
          if (isFinished) {
            const oldQty = Math.max(0, it.stockQty);
            const totalAfter = oldQty + outputQtyProduced;
            if (totalAfter > 0 && unitCostProduced > 0) {
              nextUnitCost = round2(
                (oldQty * it.unitCost + outputQtyProduced * unitCostProduced) / totalAfter,
              );
            }
            baseGs[godown.id] = round2((baseGs[godown.id] ?? 0) + outputQtyProduced);
          }

          return {
            ...it,
            godownStock: baseGs,
            stockQty: sumGodownStock(baseGs),
            unitCost: nextUnitCost,
          };
        });

        return {
          ...prev,
          items: nextItems,
          productionEntries: [entry, ...(prev.productionEntries || [])],
        };
      });

      return entry;
    },
    [dbState.bomRecipes, dbState.godowns, dbState.items],
  );

  const saveParty = useCallback(
    (party: Omit<Party, 'id'>, existingId?: string) => {
      const newId = existingId || makeId(party.kind === 'supplier' ? 'sup' : 'pty');
      setDbState((prev) => {
        if (existingId) {
          return {
            ...prev,
            parties: prev.parties.map((p) => (p.id === existingId ? { ...party, id: existingId } : p)),
          };
        }
        return {
          ...prev,
          parties: [...prev.parties, { ...party, id: newId }],
        };
      });
      recordActivity(
        'party',
        `${existingId ? 'Updated' : 'Added'} ${party.kind} "${party.name}"`,
      );
      return newId;
    },
    [recordActivity],
  );

  const savePartyCustomRates = useCallback(
    (partyId: string, rates: Record<string, number>) => {
      if (!partyId || partyId === 'pty_walkin') return;
      const entries = Object.entries(rates).filter(
        ([itemId, rate]) => itemId && !itemId.startsWith('adhoc_') && Number.isFinite(rate) && rate >= 0,
      );
      if (entries.length === 0) return;
      let partyName = '';
      setDbState((prev) => ({
        ...prev,
        parties: prev.parties.map((p) => {
          if (p.id !== partyId) return p;
          partyName = p.name;
          const nextPrices: Record<string, number> = { ...(p.customPrices || {}) };
          for (const [itemId, rate] of entries) {
            nextPrices[itemId] = round2(rate);
          }
          return { ...p, customPrices: nextPrices };
        }),
      }));
      recordActivity(
        'party',
        `Saved ${entries.length} party rate${entries.length > 1 ? 's' : ''}${partyName ? ` for "${partyName}"` : ''}`,
      );
    },
    [recordActivity],
  );

  const deleteParty = useCallback(
    (id: string) => {
      setDbState((prev) => ({
        ...prev,
        parties: prev.parties.filter((p) => p.id !== id),
      }));
      recordActivity('party', `Deleted party ${id}`);
    },
    [recordActivity],
  );

  const markPartyReminded = useCallback((partyId: string, nextSchedule?: ReminderSchedule) => {
    const nowIso = new Date().toISOString();
    setDbState((prev) => ({
      ...prev,
      parties: prev.parties.map((p) => {
        if (p.id !== partyId) return p;
        const schedule = nextSchedule !== undefined ? nextSchedule : p.reminderSchedule || 'none';
        return {
          ...p,
          reminderSchedule: schedule,
          lastRemindedAt: nextSchedule !== undefined && nextSchedule !== p.reminderSchedule ? p.lastRemindedAt : nowIso,
          nextReminderDate: computeNextReminderDate(schedule, todayISO()),
        };
      }),
    }));
  }, []);

  const recordKhataPayment = useCallback(
    (params: {
      partyId: string;
      type: 'payment_in' | 'payment_out';
      amount: number;
      mode: 'cash' | 'upi' | 'bank' | 'card' | 'cheque';
      chequeNo?: string;
      date: string;
      note: string;
    }) => {
      setDbState((prev) => {
        const party = prev.parties.find((p) => p.id === params.partyId);
        if (!party) return prev;
        // payment_in reduces customer receivable (+bal -> lower); payment_out reduces supplier payable (-bal -> higher toward 0)
        const delta = params.type === 'payment_in' ? -params.amount : params.amount;
        const txn: KhataTransaction = {
          id: makeId('kht'),
          partyId: party.id,
          partyName: party.name,
          type: params.type,
          amount: round2(params.amount),
          mode: params.mode,
          chequeNo: params.mode === 'cheque' && params.chequeNo?.trim() ? params.chequeNo.trim() : undefined,
          date: params.date,
          note: params.note,
        };
        const bankAccs = prev.bankAccounts || DEFAULT_BANK_ACCOUNTS;
        const defBankId =
          bankAccs.find((a) => a.type === 'bank' && a.isDefault)?.id ||
          bankAccs.find((a) => a.type === 'bank')?.id ||
          'acc_hdfc';
        const nextCheques =
          params.mode === 'cheque' && params.amount > 0
            ? [
                {
                  id: makeId('chq'),
                  direction: params.type === 'payment_in' ? ('inward' as const) : ('outward' as const),
                  chequeNo: params.chequeNo?.trim() || 'CHQ-KHT',
                  bankName: params.type === 'payment_in' ? 'Party Bank' : 'Business Bank',
                  partyId: party.id,
                  partyName: party.name,
                  amount: round2(params.amount),
                  issueDate: params.date || todayISO(),
                  depositAccountId: defBankId,
                  status: 'pending' as const,
                  note: params.note || `Khata ${params.type === 'payment_in' ? 'Receipt' : 'Payment'}`,
                  createdAt: new Date().toISOString(),
                },
                ...(prev.cheques || []),
              ]
            : prev.cheques || [];

        return {
          ...prev,
          parties: prev.parties.map((p) =>
            p.id === party.id ? { ...p, currentBalance: round2(p.currentBalance + delta) } : p,
          ),
          khataTxns: [txn, ...prev.khataTxns],
          cheques: nextCheques,
        };
      });
      recordActivity(
        'payment',
        `Recorded ${params.type === 'payment_in' ? 'Payment In' : 'Payment Out'} ₹${round2(params.amount)}`,
        `Mode: ${params.mode.toUpperCase()} · ${params.note || ''}`,
      );
    },
    [recordActivity],
  );

  const collectInvoicePayment = useCallback(
    (params: {
      invoiceId: string;
      amount: number;
      mode: 'cash' | 'upi' | 'card' | 'bank' | 'cheque';
      chequeNo?: string;
    }) => {
      setDbState((prev) => {
        const inv = prev.invoices.find((i) => i.id === params.invoiceId);
        if (!inv || inv.splitPayment.udhar <= 0) return prev;
        const payAmt = round2(Math.min(inv.splitPayment.udhar, Math.max(0, params.amount)));
        if (payAmt <= 0) return prev;

        const nextInvoices = prev.invoices.map((item) => {
          if (item.id !== inv.id) return item;
          return {
            ...item,
            splitPayment: {
              ...item.splitPayment,
              [params.mode]: round2((item.splitPayment[params.mode] || 0) + payAmt),
              chequeNo:
                params.mode === 'cheque' && params.chequeNo?.trim()
                  ? params.chequeNo.trim()
                  : item.splitPayment.chequeNo,
              udhar: round2(Math.max(0, item.splitPayment.udhar - payAmt)),
            },
          };
        });

        const nextParties = prev.parties.map((p) =>
          p.id === inv.partyId
            ? { ...p, currentBalance: round2(p.currentBalance - payAmt) }
            : p,
        );

        const txn: KhataTransaction = {
          id: makeId('kht'),
          partyId: inv.partyId,
          partyName: inv.partyName,
          type: 'payment_in',
          amount: payAmt,
          mode: params.mode,
          chequeNo:
            params.mode === 'cheque' && params.chequeNo?.trim()
              ? params.chequeNo.trim()
              : undefined,
          date: todayISO(),
          note:
            payAmt < inv.splitPayment.udhar
              ? `Partial payment for ${inv.invoiceNumber}`
              : `Due cleared for ${inv.invoiceNumber}`,
        };

        const bankAccs = prev.bankAccounts || DEFAULT_BANK_ACCOUNTS;
        const defBankId =
          bankAccs.find((a) => a.type === 'bank' && a.isDefault)?.id ||
          bankAccs.find((a) => a.type === 'bank')?.id ||
          'acc_hdfc';
        const nextCheques =
          params.mode === 'cheque' && payAmt > 0
            ? [
                {
                  id: makeId('chq'),
                  direction: 'inward' as const,
                  chequeNo: params.chequeNo?.trim() || 'CHQ-INV',
                  bankName: 'Customer Bank',
                  partyId: inv.partyId,
                  partyName: inv.partyName,
                  amount: payAmt,
                  issueDate: todayISO(),
                  depositAccountId: defBankId,
                  status: 'pending' as const,
                  invoiceId: inv.id,
                  note: `Invoice collection ${inv.invoiceNumber}`,
                  createdAt: new Date().toISOString(),
                },
                ...(prev.cheques || []),
              ]
            : prev.cheques || [];

        return {
          ...prev,
          invoices: nextInvoices,
          parties: nextParties,
          khataTxns: [txn, ...prev.khataTxns],
          cheques: nextCheques,
        };
      });
      recordActivity(
        'payment',
        `Collected invoice payment ₹${round2(params.amount)}`,
        `Mode: ${params.mode.toUpperCase()}`,
      );
    },
    [recordActivity],
  );

  const savePurchaseEntry = useCallback(
    (params: {
      docType?: PurchaseDocType;
      taxMode?: TaxMode;
      supplierId: string;
      supplierName: string;
      supplierGstin: string;
      invoiceNumber: string;
      invoiceDate: string;
      paidAmount: number;
      transportRef?: string;
      notes?: string;
      items: PurchaseLineItem[];
    }) => {
      const docType: PurchaseDocType = params.docType || 'purchase_bill';
      const grandTotal = round2(params.items.reduce((s, l) => s + l.lineTotal, 0));
      const unpaid = round2(Math.max(0, grandTotal - params.paidAmount));
      const record: PurchaseRecord = {
        id: makeId(docType === 'purchase_order' ? 'po' : docType === 'debit_note' ? 'dn' : 'pur'),
        docType,
        taxMode: params.taxMode || 'exclusive',
        supplierId: params.supplierId,
        supplierName: params.supplierName,
        supplierGstin: params.supplierGstin,
        invoiceNumber: params.invoiceNumber,
        invoiceDate: params.invoiceDate || todayISO(),
        items: params.items,
        grandTotal,
        paidAmount: docType === 'purchase_order' ? 0 : round2(params.paidAmount),
        transportRef: params.transportRef,
        notes: params.notes,
        createdAt: new Date().toISOString(),
      };

      setDbState((prev) => {
        const nos = { ...DEFAULT_NEXT_DOC_NOS, ...(prev.shop.nextDocNos || {}) };
        const nextShop =
          docType === 'purchase_order'
            ? { ...prev.shop, nextDocNos: { ...nos, purchase_order: (nos.purchase_order || 101) + 1 } }
            : docType === 'debit_note'
              ? { ...prev.shop, nextDocNos: { ...nos, debit_note: (nos.debit_note || 1) + 1 } }
              : prev.shop;

        // Purchase Orders do not alter stock or supplier balance
        if (docType === 'purchase_order') {
          return {
            ...prev,
            shop: nextShop,
            purchases: [record, ...prev.purchases],
          };
        }

        const updatedItems = [...prev.items];

        if (docType === 'debit_note') {
          // Purchase Return / Debit Note: deduct stock & reduce payable balance
          const defaultGdn = prev.shop.defaultGodownId || prev.godowns?.[0]?.id || 'gdn_main';
          for (const pLine of params.items) {
            const matchIdx = updatedItems.findIndex(
              (it) =>
                (pLine.itemId && it.id === pLine.itemId) ||
                it.name.toLowerCase() === pLine.name.toLowerCase(),
            );
            if (matchIdx >= 0) {
              const existing = updatedItems[matchIdx];
              const deduct = Math.max(0, pLine.qty);
              const baseGs = existing.godownStock || { [defaultGdn]: existing.stockQty };
              const nextGs = {
                ...baseGs,
                [defaultGdn]: round2(Math.max(0, (baseGs[defaultGdn] ?? 0) - deduct)),
              };
              updatedItems[matchIdx] = {
                ...existing,
                godownStock: nextGs,
                stockQty: sumGodownStock(nextGs),
              };
            }
          }
          const nextParties = prev.parties.map((p) =>
            p.id === params.supplierId
              ? { ...p, currentBalance: round2(p.currentBalance + grandTotal) }
              : p,
          );
          const txn: KhataTransaction = {
            id: makeId('kht'),
            partyId: params.supplierId,
            partyName: params.supplierName,
            type: 'payment_out',
            amount: grandTotal,
            mode: 'credit',
            date: params.invoiceDate || todayISO(),
            note: `Debit Note / Purchase Return ${params.invoiceNumber}`,
          };
          return {
            ...prev,
            shop: nextShop,
            items: updatedItems,
            parties: nextParties,
            purchases: [record, ...prev.purchases],
            khataTxns: [txn, ...prev.khataTxns],
          };
        }

        // Standard Purchase Bill: add stock & update weighted average purchase cost
        const defaultGdn = prev.shop.defaultGodownId || prev.godowns?.[0]?.id || 'gdn_main';
        for (const pLine of params.items) {
          const matchIdx = updatedItems.findIndex(
            (it) =>
              (pLine.itemId && it.id === pLine.itemId) ||
              it.name.toLowerCase() === pLine.name.toLowerCase(),
          );
          if (matchIdx >= 0) {
            const existing = updatedItems[matchIdx];
            const oldQty = Math.max(0, existing.stockQty);
            const newQty = Math.max(0, pLine.qty);
            const totalQty = oldQty + newQty;
            const weightedCost =
              totalQty > 0
                ? round2((oldQty * existing.unitCost + newQty * pLine.purchaseRate) / totalQty)
                : pLine.purchaseRate;

            const baseGs = existing.godownStock || { [defaultGdn]: existing.stockQty };
            const nextGs = {
              ...baseGs,
              [defaultGdn]: round2((baseGs[defaultGdn] ?? 0) + newQty),
            };
            updatedItems[matchIdx] = {
              ...existing,
              godownStock: nextGs,
              stockQty: sumGodownStock(nextGs),
              unitCost: weightedCost,
              mrp: pLine.mrp > 0 ? pLine.mrp : existing.mrp,
              batchNo: pLine.batchNo || existing.batchNo,
              expiryDate: pLine.expiryDate || existing.expiryDate,
              hsnCode: pLine.hsnCode || existing.hsnCode,
              gstRate: pLine.gstRate ?? existing.gstRate,
            };
          } else {
            const mrpVal = pLine.mrp > 0 ? pLine.mrp : Math.round(pLine.purchaseRate * 1.2);
            updatedItems.unshift({
              id: makeId('itm'),
              name: pLine.name,
              aliases: '',
              sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
              barcode: '',
              hsnCode: pLine.hsnCode || '2106',
              category: 'Purchased',
              unit: pLine.unit || 'PCS',
              gstRate: pLine.gstRate ?? 5,
              mrp: mrpVal,
              retailPrice: Math.round(mrpVal * 0.94),
              wholesalePrice: Math.round(pLine.purchaseRate * 1.08),
              unitCost: pLine.purchaseRate,
              stockQty: pLine.qty,
              lowStockThreshold: 10,
              batchNo: pLine.batchNo || 'NEW-01',
              expiryDate: pLine.expiryDate || '2027-12-31',
              godownStock: { [defaultGdn]: pLine.qty },
            });
          }
        }

        const nextParties = prev.parties.map((p) =>
          p.id === params.supplierId && unpaid > 0
            ? { ...p, currentBalance: round2(p.currentBalance - unpaid) }
            : p,
        );

        const nextKhata =
          unpaid > 0
            ? [
                {
                  id: makeId('kht'),
                  partyId: params.supplierId,
                  partyName: params.supplierName,
                  type: 'purchase_credit' as const,
                  amount: unpaid,
                  mode: 'credit' as const,
                  date: params.invoiceDate || todayISO(),
                  note: `Purchase Bill ${params.invoiceNumber}`,
                },
                ...prev.khataTxns,
              ]
            : prev.khataTxns;

        return {
          ...prev,
          shop: nextShop,
          items: updatedItems,
          parties: nextParties,
          purchases: [record, ...prev.purchases],
          khataTxns: nextKhata,
        };
      });

      recordActivity(
        'purchase',
        `Saved ${docType.replace('_', ' ')} ${params.invoiceNumber}`,
        `Supplier: ${params.supplierName} · ₹${grandTotal}`,
      );
      return record;
    },
    [recordActivity],
  );

  const convertPurchaseOrderToBill = useCallback(
    (poId: string): PurchaseRecord | null => {
      const po = dbState.purchases.find((p) => p.id === poId);
      if (!po || po.docType !== 'purchase_order' || po.convertedToBillId) return null;
      const bill = savePurchaseEntry({
        docType: 'purchase_bill',
        taxMode: po.taxMode,
        supplierId: po.supplierId,
        supplierName: po.supplierName,
        supplierGstin: po.supplierGstin,
        invoiceNumber: `PUR-${po.invoiceNumber}`,
        invoiceDate: todayISO(),
        paidAmount: 0,
        transportRef: po.transportRef,
        notes: `Converted from ${po.invoiceNumber}`,
        items: po.items,
      });
      setDbState((prev) => ({
        ...prev,
        purchases: prev.purchases.map((r) =>
          r.id === po.id ? { ...r, convertedToBillId: bill.id } : r.id === bill.id ? { ...r, convertedFromPoId: po.id } : r,
        ),
      }));
      return bill;
    },
    [dbState.purchases, savePurchaseEntry],
  );

  const saveBankAccount = useCallback(
    (account: Omit<BankAccount, 'id'>, existingId?: string): string => {
      const id = existingId || makeId('acc');
      setDbState((prev) => {
        const current = prev.bankAccounts || DEFAULT_BANK_ACCOUNTS;
        const clearedDefault =
          account.isDefault && account.type === 'bank'
            ? current.map((a) => (a.type === 'bank' ? { ...a, isDefault: false } : a))
            : current;

        if (existingId) {
          return {
            ...prev,
            bankAccounts: clearedDefault.map((a) =>
              a.id === existingId ? { ...account, id: existingId } : a,
            ),
          };
        }
        return {
          ...prev,
          bankAccounts: [...clearedDefault, { ...account, id }],
        };
      });
      return id;
    },
    [],
  );

  const recordAccountTransfer = useCallback(
    (params: {
      fromAccountId: string;
      toAccountId: string;
      amount: number;
      date: string;
      reference?: string;
      note: string;
    }): AccountTransfer | null => {
      const accs = dbState.bankAccounts || DEFAULT_BANK_ACCOUNTS;
      const fromAcc = accs.find((a) => a.id === params.fromAccountId);
      const toAcc = accs.find((a) => a.id === params.toAccountId);
      const amt = round2(Math.max(0, params.amount));
      if (!fromAcc || !toAcc || fromAcc.id === toAcc.id || amt <= 0) return null;

      const transfer: AccountTransfer = {
        id: makeId('atf'),
        fromAccountId: fromAcc.id,
        fromAccountName: fromAcc.name,
        toAccountId: toAcc.id,
        toAccountName: toAcc.name,
        amount: amt,
        date: params.date || todayISO(),
        reference: params.reference?.trim() || undefined,
        note: params.note.trim() || `${fromAcc.name} → ${toAcc.name}`,
        createdAt: new Date().toISOString(),
      };

      setDbState((prev) => ({
        ...prev,
        accountTransfers: [transfer, ...(prev.accountTransfers || [])],
      }));
      return transfer;
    },
    [dbState.bankAccounts],
  );

  const saveChequeRecord = useCallback(
    (cheque: Omit<ChequeRecord, 'id' | 'createdAt'>): ChequeRecord => {
      const rec: ChequeRecord = {
        ...cheque,
        id: makeId('chq'),
        amount: round2(cheque.amount),
        createdAt: new Date().toISOString(),
      };
      setDbState((prev) => ({
        ...prev,
        cheques: [rec, ...(prev.cheques || [])],
      }));
      return rec;
    },
    [],
  );

  const updateChequeStatus = useCallback(
    (chequeId: string, status: ChequeStatus, depositAccountId?: string) => {
      setDbState((prev) => {
        const list = prev.cheques || [];
        const chq = list.find((c) => c.id === chequeId);
        if (!chq) return prev;

        const shouldReverseBounce = status === 'bounced' && chq.status !== 'bounced' && Boolean(chq.partyId);
        let nextParties = prev.parties;
        let nextKhata = prev.khataTxns;

        if (shouldReverseBounce && chq.partyId) {
          const isInward = chq.direction === 'inward';
          const delta = isInward ? chq.amount : -chq.amount;
          nextParties = prev.parties.map((p) =>
            p.id === chq.partyId ? { ...p, currentBalance: round2(p.currentBalance + delta) } : p,
          );
          const txn: KhataTransaction = {
            id: makeId('kht'),
            partyId: chq.partyId,
            partyName: chq.partyName,
            type: isInward ? 'udhar_bill' : 'purchase_credit',
            amount: chq.amount,
            mode: 'cheque',
            chequeNo: chq.chequeNo,
            date: todayISO(),
            note: `${isInward ? 'Inward' : 'Outward'} Cheque #${chq.chequeNo} bounced`,
          };
          nextKhata = [txn, ...prev.khataTxns];
        }

        return {
          ...prev,
          parties: nextParties,
          khataTxns: nextKhata,
          cheques: list.map((c) =>
            c.id === chequeId
              ? {
                  ...c,
                  status,
                  depositAccountId: depositAccountId || c.depositAccountId,
                  clearedDate: status === 'cleared' ? todayISO() : undefined,
                }
              : c,
          ),
        };
      });
    },
    [],
  );

  const saveAccountingEntry = useCallback(
    (entry: Omit<AccountingEntry, 'id' | 'createdAt' | 'accountName'>): AccountingEntry => {
      const accs = dbState.bankAccounts || DEFAULT_BANK_ACCOUNTS;
      const acc = accs.find((a) => a.id === entry.accountId);
      const rec: AccountingEntry = {
        ...entry,
        id: makeId(entry.entryType === 'expense' ? 'exp' : 'inc'),
        amount: round2(entry.amount),
        taxableAmount: round2(entry.taxableAmount),
        gstAmount: round2(entry.gstAmount),
        accountName: acc?.name || 'Cash in Hand',
        createdAt: new Date().toISOString(),
      };
      setDbState((prev) => ({
        ...prev,
        accountingEntries: [rec, ...(prev.accountingEntries || [])],
      }));
      recordActivity(
        'payment',
        `Recorded ${entry.entryType} ₹${rec.amount}`,
        `${entry.category} · ${rec.accountName}`,
      );
      return rec;
    },
    [dbState.bankAccounts, recordActivity],
  );

  const deleteAccountingEntry = useCallback((id: string) => {
    setDbState((prev) => ({
      ...prev,
      accountingEntries: (prev.accountingEntries || []).filter((e) => e.id !== id),
    }));
  }, []);

  const updateOnlineStoreConfig = useCallback((patch: Partial<OnlineStoreConfig>) => {
    setDbState((prev) => {
      const base = prev.onlineStore || normalizeDb(prev).onlineStore!;
      return {
        ...prev,
        onlineStore: {
          ...base,
          ...patch,
          lastPublishedAt:
            patch.published === true ? new Date().toISOString() : base.lastPublishedAt,
        },
      };
    });
  }, []);

  const toggleOnlineItemVisibility = useCallback((itemId: string) => {
    setDbState((prev) => {
      const base = prev.onlineStore || normalizeDb(prev).onlineStore!;
      const hidden = base.hiddenItemIds || [];
      const exists = hidden.includes(itemId);
      return {
        ...prev,
        onlineStore: {
          ...base,
          hiddenItemIds: exists ? hidden.filter((id) => id !== itemId) : [...hidden, itemId],
        },
      };
    });
  }, []);

  const placeOnlineOrder = useCallback(
    (params: {
      customerName: string;
      customerPhone: string;
      deliveryAddress: string;
      fulfillmentType: 'delivery' | 'pickup';
      paymentMethod: 'cod' | 'upi';
      notes?: string;
      items: Array<{ itemId: string; qty: number }>;
    }): OnlineOrder | null => {
      const orderLines: OnlineOrderItem[] = [];
      for (const reqLine of params.items) {
        const it = dbState.items.find((x) => x.id === reqLine.itemId);
        const qty = round2(Math.max(0, reqLine.qty));
        if (!it || qty <= 0) continue;
        orderLines.push({
          itemId: it.id,
          name: it.name,
          unit: it.unit,
          qty,
          price: it.retailPrice,
          mrp: it.mrp,
          lineTotal: round2(qty * it.retailPrice),
        });
      }
      if (orderLines.length === 0 || !params.customerName.trim() || !params.customerPhone.trim()) {
        return null;
      }

      const subtotal = round2(orderLines.reduce((s, l) => s + l.lineTotal, 0));
      const storeCfg = dbState.onlineStore;
      const fee =
        params.fulfillmentType === 'delivery' &&
        storeCfg &&
        subtotal < storeCfg.freeDeliveryAbove
          ? round2(storeCfg.deliveryFee || 0)
          : 0;
      const grandTotal = round2(subtotal + fee);
      const nextNum = 1001 + (dbState.onlineOrders?.length || 0);
      const nowIso = new Date().toISOString();

      const newOrder: OnlineOrder = {
        id: makeId('ord'),
        orderNumber: `ORD-${nextNum}`,
        createdAt: nowIso,
        orderDate: nowIso.slice(0, 10),
        customerName: params.customerName.trim(),
        customerPhone: params.customerPhone.trim(),
        deliveryAddress:
          params.fulfillmentType === 'pickup'
            ? 'Store Self-Pickup'
            : params.deliveryAddress.trim(),
        fulfillmentType: params.fulfillmentType,
        paymentMethod: params.paymentMethod,
        notes: params.notes?.trim() || undefined,
        items: orderLines,
        subtotal,
        deliveryFee: fee,
        grandTotal,
        status: 'pending',
      };

      setDbState((prev) => ({
        ...prev,
        onlineOrders: [newOrder, ...(prev.onlineOrders || [])],
      }));
      return newOrder;
    },
    [dbState.items, dbState.onlineOrders?.length, dbState.onlineStore],
  );

  const updateOnlineOrderStatus = useCallback((orderId: string, status: OnlineOrderStatus) => {
    setDbState((prev) => ({
      ...prev,
      onlineOrders: (prev.onlineOrders || []).map((o) =>
        o.id === orderId ? { ...o, status } : o,
      ),
    }));
  }, []);

  const convertOnlineOrderToInvoice = useCallback(
    (orderId: string): PosInvoice | null => {
      const order = (dbState.onlineOrders || []).find((o) => o.id === orderId);
      if (!order || order.status === 'converted' || order.status === 'cancelled') {
        return null;
      }

      const cartLines: CompleteSaleParams['cartLines'] = [];
      for (const li of order.items) {
        const invItem = dbState.items.find((x) => x.id === li.itemId);
        if (!invItem) continue;
        cartLines.push({
          item: invItem,
          qty: li.qty,
          customRate: li.price,
        });
      }
      if (cartLines.length === 0) return null;

      const phoneClean = order.customerPhone.replace(/\D/g, '').slice(-10);
      let party = dbState.parties.find(
        (p) => phoneClean && p.phone.replace(/\D/g, '').endsWith(phoneClean),
      );
      let partyId = party?.id;
      if (!partyId) {
        partyId = saveParty({
          kind: 'customer',
          segment: 'retail',
          groupName: 'Online Dukaan',
          name: order.customerName,
          phone: order.customerPhone,
          stateCode: dbState.shop.stateCode,
          address: order.deliveryAddress,
          openingBalance: 0,
          creditLimit: 5000,
          currentBalance: 0,
          loyaltyPoints: 0,
        });
      }

      const totalPay = round2(order.subtotal);
      const isUpi = order.paymentMethod === 'upi';

      const inv = completeSale({
        cartLines,
        partyId,
        pricingTier: 'retail',
        gstSupplyType: 'intra',
        billingMode: 'gst',
        taxMode: 'inclusive',
        docType: 'tax_invoice',
        billDiscountPct: 0,
        splitPayment: {
          cash: isUpi ? 0 : totalPay,
          upi: isUpi ? totalPay : 0,
          card: 0,
          udhar: 0,
        },
        cashTendered: isUpi ? 0 : totalPay,
        customFields: [
          { label: 'Online Order #', value: order.orderNumber },
          {
            label: 'Fulfillment',
            value: order.fulfillmentType === 'pickup' ? 'Store Pickup' : 'Home Delivery',
          },
        ],
      });

      setDbState((prev) => ({
        ...prev,
        onlineOrders: (prev.onlineOrders || []).map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: 'converted',
                convertedInvoiceId: inv.id,
                convertedInvoiceNumber: inv.invoiceNumber,
              }
            : o,
        ),
      }));

      return inv;
    },
    [completeSale, dbState.items, dbState.onlineOrders, dbState.parties, dbState.shop.stateCode, saveParty],
  );

  const logMarketingCampaign = useCallback(
    (campaign: Omit<MarketingCampaign, 'id' | 'sentAt'>): MarketingCampaign => {
      const rec: MarketingCampaign = {
        ...campaign,
        id: makeId('cmp'),
        sentAt: new Date().toISOString(),
      };
      setDbState((prev) => ({
        ...prev,
        marketingCampaigns: [rec, ...(prev.marketingCampaigns || [])],
      }));
      return rec;
    },
    [],
  );

  const updateShopSettings = useCallback(
    (patch: Partial<ShopSettings>) => {
      setDbState((prev) => ({
        ...prev,
        shop: normalizeDb({ ...prev, shop: { ...prev.shop, ...patch } }).shop,
      }));
      recordActivity('security', 'Updated store profile & invoice settings');
    },
    [recordActivity],
  );

  const exportBackupJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(dbState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kiranasetu_backup_${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [dbState]);

  const importBackupJson = useCallback((jsonText: string) => {
    const parsed = JSON.parse(jsonText) as PosDatabase;
    if (!parsed || !parsed.shop || !Array.isArray(parsed.items) || !Array.isArray(parsed.parties)) {
      throw new Error('Invalid KiranaSetu backup JSON file.');
    }
    setDbState(normalizeDb(parsed));
  }, []);

  const resetToSeedData = useCallback(() => {
    const fresh = normalizeDb(createSeedDatabase());
    setDbState(fresh);
  }, []);

  // --- Multi-Company & Financial Years ---
  const switchCompany = useCallback(
    (companyId: string) => {
      const target = companies.find((c) => c.id === companyId);
      if (!target || target.id === activeCompanyId) return;
      try {
        localStorage.setItem(activeStorageKey, JSON.stringify(dbState));
      } catch {
        // ignore
      }
      suppressBroadcastRef.current = true;
      setActiveCompanyId(target.id);
      setDbState(loadDbForKey(target.dbStorageKey));
      setPendingSyncCount(0);
    },
    [companies, activeCompanyId, activeStorageKey, dbState],
  );

  const createCompanyOrFY = useCallback(
    (params: {
      name: string;
      gstin: string;
      financialYear: string;
      mode: 'fresh' | 'clone_masters' | 'carry_forward_fy';
    }): CompanyProfile => {
      const id = makeId('cmp');
      const dbStorageKey = `kiranasetu_pos_db_${id}`;
      const cleanName = params.name.trim() || `${dbState.shop.name}`;
      const cleanGstin = params.gstin.trim().toUpperCase();
      const fy = params.financialYear.trim() || 'FY 2027-28';

      let nextDb: PosDatabase;
      if (params.mode === 'fresh') {
        const seed = createSeedDatabase();
        nextDb = normalizeDb({
          ...seed,
          shop: {
            ...seed.shop,
            name: cleanName,
            gstin: cleanGstin,
            nextInvoiceNo: 1,
          },
          items: [],
          parties: seed.parties.filter((p) => p.id === 'pty_walkin'),
          invoices: [],
          purchases: [],
          khataTxns: [],
          heldCarts: [],
          staffMembers,
          gpsLogs: [],
        });
      } else if (params.mode === 'clone_masters') {
        nextDb = normalizeDb({
          ...dbState,
          shop: {
            ...dbState.shop,
            name: cleanName,
            gstin: cleanGstin,
            nextInvoiceNo: 1,
            nextDocNos: { ...DEFAULT_NEXT_DOC_NOS },
          },
          items: dbState.items.map((it) => ({
            ...it,
            stockQty: 0,
            godownStock: undefined,
            serialNumbers: [],
          })),
          parties: dbState.parties.map((p) => ({
            ...p,
            openingBalance: 0,
            currentBalance: 0,
          })),
          invoices: [],
          purchases: [],
          khataTxns: [],
          heldCarts: [],
          stockAdjustments: [],
          stockTransfers: [],
          productionEntries: [],
          accountTransfers: [],
          cheques: [],
          accountingEntries: [],
          onlineOrders: [],
          marketingCampaigns: [],
          gpsLogs: [],
        });
      } else {
        // carry_forward_fy: carry closing item stock + party balances as opening balances
        nextDb = normalizeDb({
          ...dbState,
          shop: {
            ...dbState.shop,
            name: cleanName,
            gstin: cleanGstin || dbState.shop.gstin,
            nextInvoiceNo: 1,
            nextDocNos: { ...DEFAULT_NEXT_DOC_NOS },
          },
          parties: dbState.parties.map((p) => ({
            ...p,
            openingBalance: round2(p.currentBalance),
            currentBalance: round2(p.currentBalance),
          })),
          invoices: [],
          purchases: [],
          khataTxns: [],
          heldCarts: [],
          stockAdjustments: [],
          stockTransfers: [],
          productionEntries: [],
          accountTransfers: [],
          cheques: [],
          accountingEntries: [],
          onlineOrders: [],
          marketingCampaigns: [],
          gpsLogs: [],
        });
      }

      const profile: CompanyProfile = {
        id,
        name: cleanName,
        gstin: cleanGstin,
        financialYear: fy,
        dbStorageKey,
        createdAt: new Date().toISOString(),
      };

      localStorage.setItem(dbStorageKey, JSON.stringify(nextDb));
      setCompanies((prev) => [...prev, profile]);
      suppressBroadcastRef.current = true;
      setActiveCompanyId(id);
      setDbState(nextDb);
      return profile;
    },
    [dbState, staffMembers],
  );

  const deleteCompany = useCallback(
    (companyId: string): boolean => {
      if (companies.length <= 1) return false;
      const target = companies.find((c) => c.id === companyId);
      if (!target) return false;
      const remaining = companies.filter((c) => c.id !== companyId);
      localStorage.removeItem(target.dbStorageKey);
      setCompanies(remaining);
      if (companyId === activeCompanyId) {
        const nextActive = remaining[0];
        suppressBroadcastRef.current = true;
        setActiveCompanyId(nextActive.id);
        setDbState(loadDbForKey(nextActive.dbStorageKey));
      }
      return true;
    },
    [companies, activeCompanyId],
  );

  // --- Rolling Local Auto-Backups ---
  const createLocalSnapshot = useCallback(
    (label?: string): LocalAutoBackup => {
      const serialized = JSON.stringify(dbState);
      const snap: LocalAutoBackup = {
        id: makeId('abk'),
        companyId: activeCompany.id,
        companyName: label ? `${activeCompany.name} (${label})` : activeCompany.name,
        financialYear: activeCompany.financialYear,
        createdAt: new Date().toISOString(),
        itemCount: dbState.items.length,
        invoiceCount: dbState.invoices.length,
        partyCount: dbState.parties.length,
        sizeKb: Math.max(1, Math.round(serialized.length / 1024)),
        payloadJson: serialized,
      };
      setAutoBackups((prev) => {
        const next = [snap, ...prev].slice(0, 6);
        try {
          localStorage.setItem(AUTO_BACKUPS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      return snap;
    },
    [dbState, activeCompany.id, activeCompany.name, activeCompany.financialYear],
  );

  const restoreAutoBackup = useCallback(
    (backupId: string): boolean => {
      const found = autoBackups.find((b) => b.id === backupId);
      if (!found) return false;
      const parsed = JSON.parse(found.payloadJson) as PosDatabase;
      if (!parsed?.shop || !Array.isArray(parsed.items)) return false;
      setDbState(normalizeDb(parsed));
      return true;
    },
    [autoBackups],
  );

  // --- Google Drive Backup & Restore ---
  const ensureDriveToken = useCallback(async (): Promise<string> => {
    const cached = getCachedDriveAccessToken();
    if (cached) {
      setDriveTokenReady(true);
      return cached;
    }
    const res = await signInGoogleWithWorkspace();
    setUser(res.user);
    setDriveTokenReady(Boolean(res.accessToken));
    if (!res.accessToken) {
      throw new Error('Could not obtain Google Drive permission token. Please sign in again.');
    }
    return res.accessToken;
  }, []);

  const connectGoogleDrive = useCallback(async (): Promise<boolean> => {
    setDriveBusy(true);
    try {
      const res = await signInGoogleWithWorkspace();
      setUser(res.user);
      const ok = Boolean(res.accessToken);
      setDriveTokenReady(ok);
      if (res.accessToken) {
        const files = await listDriveBackupFiles(res.accessToken);
        setDriveBackups(files);
      }
      return ok;
    } finally {
      setDriveBusy(false);
    }
  }, []);

  const refreshDriveBackups = useCallback(async (): Promise<DriveBackupFile[]> => {
    setDriveBusy(true);
    try {
      const token = await ensureDriveToken();
      const files = await listDriveBackupFiles(token);
      setDriveBackups(files);
      return files;
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearCachedDriveAccessToken();
        setDriveTokenReady(false);
      }
      throw err;
    } finally {
      setDriveBusy(false);
    }
  }, [ensureDriveToken]);

  const backupToGoogleDrive = useCallback(
    async (overwriteFileId?: string): Promise<DriveBackupFile> => {
      setDriveBusy(true);
      try {
        const token = await ensureDriveToken();
        const jsonContent = JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            company: activeCompany,
            database: dbState,
          },
          null,
          2,
        );
        const safeSlug = activeCompany.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24);
        const fileName = `kiranasetu_backup_${safeSlug}_${todayISO()}.json`;
        const uploaded = overwriteFileId
          ? await overwriteDriveBackup(token, overwriteFileId, jsonContent)
          : await uploadNewDriveBackup(token, fileName, jsonContent);
        const files = await listDriveBackupFiles(token);
        setDriveBackups(files);
        setLastCloudSync(new Date().toLocaleTimeString('en-IN'));
        setPendingSyncCount(0);
        return uploaded;
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearCachedDriveAccessToken();
          setDriveTokenReady(false);
        }
        throw err;
      } finally {
        setDriveBusy(false);
      }
    },
    [ensureDriveToken, activeCompany, dbState],
  );

  const restoreFromGoogleDrive = useCallback(
    async (fileId: string): Promise<void> => {
      setDriveBusy(true);
      try {
        const token = await ensureDriveToken();
        const text = await downloadDriveBackup(token, fileId);
        const parsed = JSON.parse(text) as { database?: PosDatabase } & Partial<PosDatabase>;
        const rawDb = parsed.database ? parsed.database : (parsed as PosDatabase);
        if (!rawDb || !rawDb.shop || !Array.isArray(rawDb.items)) {
          throw new Error('Selected Drive file is not a valid KiranaSetu backup.');
        }
        setDbState(normalizeDb(rawDb));
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearCachedDriveAccessToken();
          setDriveTokenReady(false);
        }
        throw err;
      } finally {
        setDriveBusy(false);
      }
    },
    [ensureDriveToken],
  );

  const deleteGoogleDriveBackup = useCallback(
    async (fileId: string): Promise<void> => {
      setDriveBusy(true);
      try {
        const token = await ensureDriveToken();
        await deleteDriveBackupFile(token, fileId);
        setDriveBackups((prev) => prev.filter((f) => f.id !== fileId));
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearCachedDriveAccessToken();
          setDriveTokenReady(false);
        }
        throw err;
      } finally {
        setDriveBusy(false);
      }
    },
    [ensureDriveToken],
  );

  // --- Role-Based Staff Access, Instant Revocation, Multi-Device Invites & Salesman GPS Tracking ---
  const switchStaff = useCallback(
    (staffId: string, pin?: string): boolean => {
      const target = staffMembers.find((s) => s.id === staffId && s.active);
      if (!target) return false;
      if (pin !== undefined && target.pin !== pin.trim()) {
        return false;
      }
      setActiveStaffId(target.id);
      try {
        sessionStorage.setItem(ACTIVE_STAFF_SESSION_KEY, target.id);
      } catch {
        // ignore
      }
      recordActivity(
        'staff',
        `Switched counter login to ${target.name} (${getStaffRoleLabel(target.role)})`,
      );
      return true;
    },
    [staffMembers, recordActivity],
  );

  const saveStaffMember = useCallback(
    (member: Omit<StaffMember, 'id' | 'createdAt'>, existingId?: string) => {
      setDbState((prev) => {
        const list =
          prev.staffMembers && prev.staffMembers.length > 0
            ? prev.staffMembers
            : DEFAULT_STAFF_MEMBERS;
        if (existingId) {
          return {
            ...prev,
            staffMembers: list.map((s) =>
              s.id === existingId ? { ...s, ...member, id: existingId } : s,
            ),
          };
        }
        const rec: StaffMember = {
          ...member,
          id: makeId('stf'),
          createdAt: new Date().toISOString(),
        };
        return {
          ...prev,
          staffMembers: [...list, rec],
        };
      });
      recordActivity(
        'staff',
        `${existingId ? 'Updated' : 'Created'} staff user "${member.name}" (${getStaffRoleLabel(member.role)})`,
      );
    },
    [recordActivity],
  );

  const deleteStaffMember = useCallback(
    (id: string) => {
      const target = staffMembers.find((s) => s.id === id);
      if (!target || target.role === 'owner') return;
      setDbState((prev) => {
        const list = prev.staffMembers || DEFAULT_STAFF_MEMBERS;
        const owners = list.filter((s) => s.role === 'owner' && s.active);
        const found = list.find((s) => s.id === id);
        if (found?.role === 'owner' && owners.length <= 1) return prev;
        return {
          ...prev,
          staffMembers: list.filter((s) => s.id !== id),
        };
      });
      recordActivity('staff', `Removed staff user "${target.name}"`);
    },
    [staffMembers, recordActivity],
  );

  const revokeStaffAccess = useCallback(
    async (staffId: string): Promise<void> => {
      const target = staffMembers.find((s) => s.id === staffId);
      if (!target || target.role === 'owner') {
        throw new Error('Primary Admin ownership cannot be revoked.');
      }
      const nowIso = new Date().toISOString();
      setDbState((prev) => ({
        ...prev,
        staffMembers: (prev.staffMembers || DEFAULT_STAFF_MEMBERS).map((s) =>
          s.id === staffId
            ? {
                ...s,
                active: false,
                revokedAt: nowIso,
                revokedBy: activeStaff.name,
              }
            : s,
        ),
      }));

      if (activeStaffId === staffId) {
        const ownerFallback = staffMembers.find((s) => s.role === 'owner' && s.active) || staffMembers[0];
        if (ownerFallback) {
          setActiveStaffId(ownerFallback.id);
          try {
            sessionStorage.setItem(ACTIVE_STAFF_SESSION_KEY, ownerFallback.id);
          } catch {
            // ignore
          }
        }
      }

      if (user && isOnline && activeCloudBusinessId && !joinedStore) {
        const normalizedTargetPhone = target.phone ? normalizePhoneE164(target.phone) : '';
        const matchingMembers = cloudMembers.filter(
          (m) =>
            m.staffId === staffId ||
            (target.email && m.email && m.email.toLowerCase() === target.email.toLowerCase()) ||
            (normalizedTargetPhone && m.phoneNumber && m.phoneNumber === normalizedTargetPhone),
        );
        for (const m of matchingMembers) {
          await setCloudMemberStatus({
            businessId: activeCloudBusinessId,
            memberUid: m.uid,
            status: 'revoked',
          });
        }
        const matchingInvites = cloudInvites.filter(
          (inv) =>
            inv.status === 'pending' &&
            (inv.staffId === staffId ||
              (target.email &&
                inv.invitedEmail &&
                inv.invitedEmail.toLowerCase() === target.email.toLowerCase()) ||
              (normalizedTargetPhone &&
                inv.invitedPhone &&
                inv.invitedPhone === normalizedTargetPhone)),
        );
        for (const inv of matchingInvites) {
          await setCloudInviteStatus({
            businessId: activeCloudBusinessId,
            inviteCode: inv.inviteCode,
            status: 'revoked',
          });
        }
      }

      recordActivity(
        'staff',
        `Revoked access for ${target.name} (${getStaffRoleLabel(target.role)})`,
        'Blocked terminal & cloud access immediately',
      );
    },
    [
      staffMembers,
      activeStaff.name,
      activeStaffId,
      user,
      isOnline,
      activeCloudBusinessId,
      joinedStore,
      cloudMembers,
      cloudInvites,
      recordActivity,
    ],
  );

  const restoreStaffAccess = useCallback(
    async (staffId: string): Promise<void> => {
      const target = staffMembers.find((s) => s.id === staffId);
      if (!target) return;
      setDbState((prev) => ({
        ...prev,
        staffMembers: (prev.staffMembers || DEFAULT_STAFF_MEMBERS).map((s) =>
          s.id === staffId
            ? {
                ...s,
                active: true,
                revokedAt: undefined,
                revokedBy: undefined,
              }
            : s,
        ),
      }));

      if (user && isOnline && activeCloudBusinessId && !joinedStore) {
        const normalizedTargetPhone = target.phone ? normalizePhoneE164(target.phone) : '';
        const matchingMembers = cloudMembers.filter(
          (m) =>
            m.staffId === staffId ||
            (target.email && m.email && m.email.toLowerCase() === target.email.toLowerCase()) ||
            (normalizedTargetPhone && m.phoneNumber && m.phoneNumber === normalizedTargetPhone),
        );
        for (const m of matchingMembers) {
          await setCloudMemberStatus({
            businessId: activeCloudBusinessId,
            memberUid: m.uid,
            status: 'active',
          });
        }
      }

      recordActivity(
        'staff',
        `Restored access for ${target.name} (${getStaffRoleLabel(target.role)})`,
      );
    },
    [
      staffMembers,
      user,
      isOnline,
      activeCloudBusinessId,
      joinedStore,
      cloudMembers,
      recordActivity,
    ],
  );

  const issueDeviceInvite = useCallback(
    async (
      staffId: string,
      contact: string,
    ): Promise<{
      inviteCode: string;
      fullSyncCode: string;
      targetContact: string;
      channel: 'email' | 'phone';
    }> => {
      if (!user) {
        throw new Error('Sign in with Google or Phone OTP first to issue multi-device cloud invites.');
      }
      if (!isOnline) {
        throw new Error('Device is offline. Connect to internet to generate a cloud sync code.');
      }
      if (!isPrimaryAdmin) {
        throw new Error('Only the Primary Admin can invite mobile or secondary desktop devices.');
      }

      const raw = contact.trim();
      const isEmail = raw.includes('@');
      let cleanEmail: string | undefined;
      let cleanPhone: string | undefined;

      if (isEmail) {
        cleanEmail = raw.toLowerCase();
        if (!cleanEmail || !cleanEmail.includes('@')) {
          throw new Error('Enter a valid Google account email for the staff member or device.');
        }
      } else {
        cleanPhone = normalizePhoneE164(raw);
      }

      const staff = staffMembers.find((s) => s.id === staffId);
      if (!staff) {
        throw new Error('Staff account not found.');
      }
      const bizId = activeCloudBusinessId || computeBusinessIdForOwner(user.uid);
      await ensureOwnerBusinessDoc(user, dbStateRef.current);
      const invite = await createCloudStaffInvite({
        businessId: bizId,
        ownerId: user.uid,
        staff,
        invitedEmail: cleanEmail,
        invitedPhone: cleanPhone,
      });

      const targetContact = cleanPhone || cleanEmail || '';
      if ((cleanEmail && staff.email !== cleanEmail) || (cleanPhone && staff.phone !== cleanPhone)) {
        setDbState((prev) => ({
          ...prev,
          staffMembers: (prev.staffMembers || DEFAULT_STAFF_MEMBERS).map((s) =>
            s.id === staffId
              ? {
                  ...s,
                  ...(cleanEmail ? { email: cleanEmail } : {}),
                  ...(cleanPhone ? { phone: cleanPhone } : {}),
                }
              : s,
          ),
        }));
      }

      recordActivity(
        'staff',
        `Generated device sync invite for ${staff.name}`,
        `${targetContact} · ${getStaffRoleLabel(invite.role)} (${invite.inviteCode})`,
      );

      return {
        inviteCode: invite.inviteCode,
        fullSyncCode: `${bizId}:${invite.inviteCode}`,
        targetContact,
        channel: cleanPhone ? 'phone' : 'email',
      };
    },
    [user, isOnline, isPrimaryAdmin, staffMembers, activeCloudBusinessId, recordActivity],
  );

  const joinStoreWithCode = useCallback(
    async (fullJoinCode: string): Promise<JoinedStoreBinding> => {
      if (!user) {
        throw new Error('Sign in with the invited Google account before connecting this device.');
      }
      if (!isOnline) {
        throw new Error('Internet connection is required to connect this device to a store.');
      }
      const binding = await acceptCloudStoreInvite({
        joinCode: fullJoinCode,
        user,
      });
      setJoinedStore(binding);
      setAccessRevokedNotice('');
      try {
        localStorage.setItem(JOINED_STORE_KEY, JSON.stringify(binding));
      } catch {
        // ignore
      }
      recordActivity(
        'sync',
        `Connected ${currentDeviceInfo.deviceName} to "${binding.businessName}"`,
        `Role: ${getStaffRoleLabel(binding.role)}`,
      );
      return binding;
    },
    [user, isOnline, currentDeviceInfo.deviceName, recordActivity],
  );

  const revokeCloudMember = useCallback(
    async (memberUid: string): Promise<void> => {
      if (!activeCloudBusinessId || joinedStore) return;
      const member = cloudMembers.find((m) => m.uid === memberUid);
      await setCloudMemberStatus({
        businessId: activeCloudBusinessId,
        memberUid,
        status: 'revoked',
      });
      if (member?.staffId) {
        setDbState((prev) => ({
          ...prev,
          staffMembers: (prev.staffMembers || DEFAULT_STAFF_MEMBERS).map((s) =>
            s.id === member.staffId
              ? { ...s, active: false, revokedAt: new Date().toISOString(), revokedBy: activeStaff.name }
              : s,
          ),
        }));
      }
      recordActivity(
        'staff',
        `Revoked cloud access for ${member?.staffName || member?.email || memberUid}`,
      );
    },
    [activeCloudBusinessId, joinedStore, cloudMembers, activeStaff.name, recordActivity],
  );

  const restoreCloudMember = useCallback(
    async (memberUid: string): Promise<void> => {
      if (!activeCloudBusinessId || joinedStore) return;
      const member = cloudMembers.find((m) => m.uid === memberUid);
      await setCloudMemberStatus({
        businessId: activeCloudBusinessId,
        memberUid,
        status: 'active',
      });
      if (member?.staffId) {
        setDbState((prev) => ({
          ...prev,
          staffMembers: (prev.staffMembers || DEFAULT_STAFF_MEMBERS).map((s) =>
            s.id === member.staffId
              ? { ...s, active: true, revokedAt: undefined, revokedBy: undefined }
              : s,
          ),
        }));
      }
      recordActivity(
        'staff',
        `Restored cloud access for ${member?.staffName || member?.email || memberUid}`,
      );
    },
    [activeCloudBusinessId, joinedStore, cloudMembers, recordActivity],
  );

  const revokeDeviceAccess = useCallback(
    async (deviceId: string): Promise<void> => {
      if (!activeCloudBusinessId || joinedStore) return;
      const dev = cloudDevices.find((d) => d.id === deviceId);
      await setCloudDeviceStatus({
        businessId: activeCloudBusinessId,
        deviceId,
        status: 'revoked',
      });
      recordActivity(
        'security',
        `Revoked device access for ${dev?.deviceName || deviceId}`,
      );
    },
    [activeCloudBusinessId, joinedStore, cloudDevices, recordActivity],
  );

  const restoreDeviceAccess = useCallback(
    async (deviceId: string): Promise<void> => {
      if (!activeCloudBusinessId || joinedStore) return;
      const dev = cloudDevices.find((d) => d.id === deviceId);
      await setCloudDeviceStatus({
        businessId: activeCloudBusinessId,
        deviceId,
        status: 'active',
      });
      recordActivity(
        'security',
        `Restored device access for ${dev?.deviceName || deviceId}`,
      );
    },
    [activeCloudBusinessId, joinedStore, cloudDevices, recordActivity],
  );

  const clearAccessRevokedNotice = useCallback(() => {
    setAccessRevokedNotice('');
  }, []);

  const connectedDevices = useMemo<ConnectedDevice[]>(() => {
    if (cloudDevices.length > 0) return cloudDevices;
    const nowIso = new Date().toISOString();
    return [
      {
        id: currentDeviceInfo.deviceId,
        deviceName: `${currentDeviceInfo.deviceName} (This Terminal)`,
        platform: currentDeviceInfo.platform,
        userEmail: user?.email || user?.phoneNumber || 'Local Offline Session',
        userPhone: user?.phoneNumber || undefined,
        uid: user?.uid || 'local',
        staffId: activeStaff.id,
        staffName: activeStaff.name,
        staffRole: activeStaff.role,
        status: 'active',
        lastSeenAt: nowIso,
        createdAt: nowIso,
      },
    ];
  }, [cloudDevices, currentDeviceInfo, user, activeStaff.id, activeStaff.name, activeStaff.role]);

  const activityLogs = useMemo<ActivityLogEntry[]>(() => {
    const merged = new Map<string, ActivityLogEntry>();
    for (const log of cloudActivityLogs) {
      merged.set(log.id, log);
    }
    for (const log of dbState.activityLogs || []) {
      if (!merged.has(log.id)) {
        merged.set(log.id, log);
      }
    }
    return Array.from(merged.values())
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 150);
  }, [cloudActivityLogs, dbState.activityLogs]);

  const recordSalesmanGpsCheckin = useCallback(
    (params: {
      partyId?: string;
      activityType: SalesmanGpsLog['activityType'];
      note: string;
    }): Promise<SalesmanGpsLog> => {
      return new Promise((resolve, reject) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          reject(new Error('GPS Geolocation is not supported in this browser/device.'));
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const party = params.partyId
              ? dbState.parties.find((p) => p.id === params.partyId)
              : undefined;
            const log: SalesmanGpsLog = {
              id: makeId('gps'),
              staffId: activeStaff.id,
              staffName: activeStaff.name,
              role: activeStaff.role,
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
              accuracyMeters: Math.round(pos.coords.accuracy || 0),
              partyId: party?.id,
              partyName: party?.name,
              activityType: params.activityType,
              note: params.note.trim() || 'Field check-in logged',
              timestamp: new Date().toISOString(),
            };
            setDbState((prev) => ({
              ...prev,
              gpsLogs: [log, ...(prev.gpsLogs || [])].slice(0, 100),
            }));
            recordActivity(
              'staff',
              `GPS field check-in (${params.activityType.replace('_', ' ')})`,
              party ? `${party.name} · ${log.lat}, ${log.lng}` : `${log.lat}, ${log.lng}`,
            );
            resolve(log);
          },
          (geoErr) => {
            reject(
              new Error(
                geoErr.message ||
                  'Location permission denied. Allow browser location access to log GPS check-in.',
              ),
            );
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
        );
      });
    },
    [activeStaff.id, activeStaff.name, activeStaff.role, dbState.parties, recordActivity],
  );

  // --- Passcode & Biometric Lock ---
  const lockApp = useCallback(() => {
    setIsAppLocked(true);
    recordActivity('security', 'Locked counter terminal');
  }, [recordActivity]);

  const unlockWithPin = useCallback(
    (pin: string, targetStaffId?: string): boolean => {
      const clean = pin.trim();
      if (targetStaffId) {
        const staff = staffMembers.find((s) => s.id === targetStaffId && s.active);
        if (staff && staff.pin === clean) {
          switchStaff(staff.id);
          setIsAppLocked(false);
          return true;
        }
        return false;
      }
      if (clean === securityConfig.passcode) {
        setIsAppLocked(false);
        recordActivity('security', 'Unlocked counter with master passcode');
        return true;
      }
      const matchedStaff = staffMembers.find((s) => s.active && s.pin === clean);
      if (matchedStaff) {
        switchStaff(matchedStaff.id);
        setIsAppLocked(false);
        return true;
      }
      return false;
    },
    [securityConfig.passcode, staffMembers, switchStaff, recordActivity],
  );

  const updateSecurityConfig = useCallback((patch: Partial<SecuritySettings>) => {
    setSecurityConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const registerBiometricLock = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
      throw new Error('Biometric WebAuthn is not supported in this browser.');
    }
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const userIdBytes = new TextEncoder().encode(activeStaff.id);
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: dbState.shop.name || 'KiranaSetu POS' },
        user: {
          id: userIdBytes,
          name: activeStaff.name,
          displayName: activeStaff.name,
        },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 30000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) return false;
    setSecurityConfig((prev) => ({
      ...prev,
      biometricEnabled: true,
      biometricCredentialId: cred.id,
    }));
    return true;
  }, [activeStaff.id, activeStaff.name, dbState.shop.name]);

  const unlockWithBiometric = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
      throw new Error('Biometric unlock is unavailable on this device.');
    }
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        userVerification: 'required',
        timeout: 30000,
      },
    });
    if (assertion) {
      setIsAppLocked(false);
      return true;
    }
    return false;
  }, []);

  // --- Bulk Excel Import ---
  const bulkImportItems = useCallback((newItems: Array<Omit<InventoryItem, 'id'>>): number => {
    if (newItems.length === 0) return 0;
    const cleaned = newItems.filter((it) => it.name && it.name.trim() !== '');
    if (cleaned.length === 0) return 0;

    setDbState((prev) => {
      const defaultGdn = prev.shop.defaultGodownId || prev.godowns?.[0]?.id || 'gdn_main';
      const merged = [...prev.items];
      const indexByName = new Map<string, number>();
      merged.forEach((it, idx) => {
        const key = it.name.trim().toLowerCase();
        if (key && !indexByName.has(key)) indexByName.set(key, idx);
      });

      const additions: InventoryItem[] = [];
      const addedIndexByName = new Map<string, number>();

      for (const imp of cleaned) {
        const trimmedName = imp.name.trim();
        const key = trimmedName.toLowerCase();
        const existingIdx = indexByName.get(key);
        if (existingIdx !== undefined) {
          const match = merged[existingIdx];
          const prevGodowns = match.godownStock || {};
          let otherGodownsTotal = 0;
          for (const [gId, gQty] of Object.entries(prevGodowns)) {
            if (gId !== defaultGdn) otherGodownsTotal += Number(gQty) || 0;
          }
          const updatedGodownQty = round2(Math.max(0, imp.stockQty));
          merged[existingIdx] = {
            ...match,
            ...imp,
            id: match.id,
            name: trimmedName,
            aliases: imp.aliases || match.aliases,
            barcode: imp.barcode || match.barcode,
            hsnCode: imp.hsnCode && imp.hsnCode !== '2106' ? imp.hsnCode : match.hsnCode || '2106',
            category:
              imp.category && imp.category !== 'General' ? imp.category : match.category || 'General',
            batchNo: imp.batchNo && imp.batchNo !== 'B-01' ? imp.batchNo : match.batchNo || 'B-01',
            expiryDate:
              imp.expiryDate && imp.expiryDate !== '2027-12-31'
                ? imp.expiryDate
                : match.expiryDate || '2027-12-31',
            location: imp.location || match.location,
            secondaryUnit: imp.secondaryUnit || match.secondaryUnit,
            conversionRate: imp.conversionRate || match.conversionRate,
            tertiaryUnit: imp.tertiaryUnit || match.tertiaryUnit,
            tertiaryConversionRate: imp.tertiaryConversionRate || match.tertiaryConversionRate,
            stockQty: round2(updatedGodownQty + otherGodownsTotal),
            godownStock: { ...prevGodowns, [defaultGdn]: updatedGodownQty },
          };
          continue;
        }

        const batchIdx = addedIndexByName.get(key);
        if (batchIdx !== undefined) {
          const prevNew = additions[batchIdx];
          const nextQty = round2(Math.max(0, imp.stockQty));
          additions[batchIdx] = {
            ...prevNew,
            ...imp,
            id: prevNew.id,
            name: trimmedName,
            aliases: imp.aliases || prevNew.aliases,
            barcode: imp.barcode || prevNew.barcode,
            stockQty: nextQty,
            godownStock: { [defaultGdn]: nextQty },
          };
          continue;
        }

        const qty = round2(Math.max(0, imp.stockQty));
        addedIndexByName.set(key, additions.length);
        additions.push({
          ...imp,
          name: trimmedName,
          id: makeId('itm'),
          stockQty: qty,
          godownStock: { [defaultGdn]: qty },
        });
      }

      return { ...prev, items: [...additions.reverse(), ...merged] };
    });
    return cleaned.length;
  }, []);

  const bulkImportParties = useCallback((newParties: Array<Omit<Party, 'id'>>): number => {
    if (newParties.length === 0) return 0;
    const cleaned = newParties.filter((p) => p.name && p.name.trim() !== '');
    if (cleaned.length === 0) return 0;
    setDbState((prev) => {
      const existingNames = new Set(prev.parties.map((p) => p.name.trim().toLowerCase()));
      const additions: Party[] = [];
      for (const p of cleaned) {
        const key = p.name.trim().toLowerCase();
        if (existingNames.has(key)) continue;
        existingNames.add(key);
        additions.push({
          ...p,
          name: p.name.trim(),
          id: makeId(p.kind === 'supplier' ? 'sup' : 'pty'),
        });
      }
      return {
        ...prev,
        parties: [...prev.parties, ...additions],
      };
    });
    return cleaned.length;
  }, []);

  const bulkUpdateItemsAndStock = useCallback(
    (
      patches: BulkItemPatch[],
      reasonNote?: string,
    ): { updatedCount: number; stockChangedCount: number } => {
      if (patches.length === 0) return { updatedCount: 0, stockChangedCount: 0 };
      const patchMap = new Map(patches.map((p) => [p.id, p]));
      const curDb = dbStateRef.current;
      const defaultGdn = curDb.shop.defaultGodownId || curDb.godowns?.[0]?.id || 'gdn_main';
      const godownsList = curDb.godowns || DEFAULT_GODOWNS;
      const nowIso = new Date().toISOString();
      const today = todayISO();
      const noteText = reasonNote?.trim() || 'Bulk item & stock edit';

      let updatedCount = 0;
      let stockChangedCount = 0;
      for (const it of curDb.items) {
        const p = patchMap.get(it.id);
        if (!p) continue;
        updatedCount += 1;
        if (p.newGodownQty !== undefined) {
          const gdnId = p.targetGodownId || defaultGdn;
          const prevGs = it.godownStock || { [defaultGdn]: it.stockQty };
          const prevGdnQty = round2(
            gdnId in prevGs ? (prevGs[gdnId] ?? 0) : gdnId === defaultGdn ? it.stockQty : 0,
          );
          const nextGdnQty = round2(Math.max(0, p.newGodownQty));
          if (nextGdnQty !== prevGdnQty) stockChangedCount += 1;
        }
      }

      if (updatedCount === 0) return { updatedCount: 0, stockChangedCount: 0 };

      setDbState((prev) => {
        const defGdn = prev.shop.defaultGodownId || prev.godowns?.[0]?.id || 'gdn_main';
        const gList = prev.godowns || DEFAULT_GODOWNS;
        const newAdjustments: StockAdjustmentRecord[] = [];

        const nextItems = prev.items.map((it) => {
          const p = patchMap.get(it.id);
          if (!p) return it;

          let nextGodownStock = it.godownStock ? { ...it.godownStock } : { [defGdn]: it.stockQty };
          let nextTotalStock = it.stockQty;

          if (p.newGodownQty !== undefined) {
            const gdnId = p.targetGodownId || defGdn;
            const prevGdnQty = round2(
              gdnId in nextGodownStock
                ? (nextGodownStock[gdnId] ?? 0)
                : gdnId === defGdn
                  ? it.stockQty
                  : 0,
            );
            const nextGdnQty = round2(Math.max(0, p.newGodownQty));
            if (nextGdnQty !== prevGdnQty) {
              nextGodownStock = { ...nextGodownStock, [gdnId]: nextGdnQty };
              nextTotalStock = sumGodownStock(nextGodownStock);
              const gdnMeta = gList.find((g) => g.id === gdnId);
              newAdjustments.push({
                id: makeId('adj'),
                itemId: it.id,
                itemName: p.name?.trim() || it.name,
                godownId: gdnId,
                godownName: gdnMeta?.name || 'Main Counter',
                reason: 'audit',
                qtyDelta: round2(nextGdnQty - prevGdnQty),
                prevQty: round2(it.stockQty),
                newQty: nextTotalStock,
                batchNo: p.batchNo ?? it.batchNo,
                note: noteText,
                date: today,
                createdAt: nowIso,
              });
            }
          }

          const nextSecondaryUnit =
            p.secondaryUnit !== undefined
              ? p.secondaryUnit === ''
                ? undefined
                : p.secondaryUnit
              : it.secondaryUnit;
          const nextConversionRate =
            p.secondaryUnit === ''
              ? undefined
              : p.conversionRate !== undefined
                ? p.conversionRate > 0
                  ? round2(p.conversionRate)
                  : undefined
                : it.conversionRate;
          const nextTertiaryUnit =
            p.tertiaryUnit !== undefined
              ? p.tertiaryUnit === ''
                ? undefined
                : p.tertiaryUnit
              : it.tertiaryUnit;
          const nextTertiaryConversionRate =
            p.tertiaryUnit === ''
              ? undefined
              : p.tertiaryConversionRate !== undefined
                ? p.tertiaryConversionRate > 0
                  ? round2(p.tertiaryConversionRate)
                  : undefined
                : it.tertiaryConversionRate;

          return {
            ...it,
            name: p.name !== undefined ? p.name.trim() || it.name : it.name,
            category: p.category !== undefined ? p.category.trim() || 'General' : it.category,
            hsnCode: p.hsnCode !== undefined ? p.hsnCode.trim() : it.hsnCode,
            barcode: p.barcode !== undefined ? p.barcode.trim() : it.barcode,
            unit: p.unit !== undefined ? p.unit : it.unit,
            secondaryUnit: nextSecondaryUnit,
            conversionRate: nextConversionRate,
            tertiaryUnit: nextTertiaryUnit,
            tertiaryConversionRate: nextTertiaryConversionRate,
            gstRate: p.gstRate !== undefined ? Math.max(0, Math.min(28, Number(p.gstRate) || 0)) : it.gstRate,
            mrp: p.mrp !== undefined ? round2(Math.max(0, Number(p.mrp) || 0)) : it.mrp,
            retailPrice:
              p.retailPrice !== undefined
                ? round2(Math.max(0, Number(p.retailPrice) || 0))
                : it.retailPrice,
            wholesalePrice:
              p.wholesalePrice !== undefined
                ? round2(Math.max(0, Number(p.wholesalePrice) || 0))
                : it.wholesalePrice,
            unitCost:
              p.unitCost !== undefined
                ? round2(Math.max(0, Number(p.unitCost) || 0))
                : it.unitCost,
            lowStockThreshold:
              p.lowStockThreshold !== undefined
                ? round2(Math.max(0, Number(p.lowStockThreshold) || 0))
                : it.lowStockThreshold,
            batchNo: p.batchNo !== undefined ? p.batchNo.trim() : it.batchNo,
            expiryDate: p.expiryDate !== undefined ? p.expiryDate : it.expiryDate,
            location: p.location !== undefined ? p.location.trim() : it.location,
            godownStock: nextGodownStock,
            stockQty: nextTotalStock,
          };
        });

        return {
          ...prev,
          items: nextItems,
          stockAdjustments:
            newAdjustments.length > 0
              ? [...newAdjustments, ...(prev.stockAdjustments || [])]
              : prev.stockAdjustments,
        };
      });

      recordActivity(
        'stock',
        `Bulk edited ${updatedCount} item(s)`,
        `${stockChangedCount} stock adjustment(s) · ${godownsList.find((g) => g.id === (patches[0]?.targetGodownId || defaultGdn))?.name || 'Store'} · ${noteText}`,
      );

      return { updatedCount, stockChangedCount };
    },
    [recordActivity],
  );

  const saveMiraMemoryCorrections = useCallback(
    (
      batch: MiraCorrectionBatch,
      appliedRuleIds?: { supplierRuleId?: string; itemRuleIds?: string[] },
    ): number => {
      const nowIso = new Date().toISOString();
      let learnedCount = 0;

      if (batch.supplierRule) learnedCount += 1;
      learnedCount += batch.itemRules.length;

      const hadAppliedRules =
        Boolean(appliedRuleIds?.supplierRuleId) ||
        Boolean(appliedRuleIds?.itemRuleIds && appliedRuleIds.itemRuleIds.length > 0);

      if (learnedCount === 0 && !hadAppliedRules) {
        return 0;
      }

      setDbState((prev) => {
        const currentMem: MiraPurchaseMemory = prev.miraMemory || {
          supplierRules: [],
          itemRules: [],
        };

        let nextSupplierRules: MiraSupplierRule[] = currentMem.supplierRules.map((r) =>
          appliedRuleIds?.supplierRuleId && r.id === appliedRuleIds.supplierRuleId
            ? { ...r, appliedCount: (r.appliedCount || 0) + 1, updatedAt: nowIso }
            : r,
        );

        if (batch.supplierRule) {
          const supPatternNorm = normalizeMiraKey(batch.supplierRule.rawSupplierPattern);
          const supGstin = (batch.supplierRule.supplierGstin || '').toUpperCase();
          const existingIdx = nextSupplierRules.findIndex(
            (r) =>
              (supGstin && r.supplierGstin && r.supplierGstin.toUpperCase() === supGstin) ||
              (supPatternNorm && normalizeMiraKey(r.rawSupplierPattern) === supPatternNorm),
          );
          if (existingIdx >= 0) {
            const existing = nextSupplierRules[existingIdx];
            nextSupplierRules[existingIdx] = {
              ...existing,
              ...batch.supplierRule,
              appliedCount: (existing.appliedCount || 1) + 1,
              updatedAt: nowIso,
            };
          } else {
            nextSupplierRules = [
              {
                id: makeId('mira_sup'),
                ...batch.supplierRule,
                appliedCount: 1,
                updatedAt: nowIso,
              },
              ...nextSupplierRules,
            ].slice(0, 80);
          }
        }

        const appliedItemSet = new Set(appliedRuleIds?.itemRuleIds || []);
        let nextItemRules: MiraItemRule[] = currentMem.itemRules.map((r) =>
          appliedItemSet.has(r.id)
            ? { ...r, appliedCount: (r.appliedCount || 0) + 1, updatedAt: nowIso }
            : r,
        );

        for (const itemCorrection of batch.itemRules) {
          const patNorm = normalizeMiraKey(itemCorrection.rawItemPattern);
          if (!patNorm) continue;
          const existingIdx = nextItemRules.findIndex(
            (r) =>
              normalizeMiraKey(r.rawItemPattern) === patNorm &&
              (r.supplierKey || '') === (itemCorrection.supplierKey || ''),
          );
          if (existingIdx >= 0) {
            const existing = nextItemRules[existingIdx];
            nextItemRules[existingIdx] = {
              ...existing,
              ...itemCorrection,
              appliedCount: (existing.appliedCount || 1) + 1,
              updatedAt: nowIso,
            };
          } else {
            nextItemRules = [
              {
                id: makeId('mira_itm'),
                ...itemCorrection,
                appliedCount: 1,
                updatedAt: nowIso,
              },
              ...nextItemRules,
            ].slice(0, 200);
          }
        }

        return {
          ...prev,
          miraMemory: {
            supplierRules: nextSupplierRules,
            itemRules: nextItemRules,
          },
        };
      });

      return learnedCount;
    },
    [],
  );

  const deleteMiraMemoryRule = useCallback((kind: 'supplier' | 'item', ruleId: string) => {
    setDbState((prev) => {
      const current = prev.miraMemory || { supplierRules: [], itemRules: [] };
      return {
        ...prev,
        miraMemory: {
          supplierRules:
            kind === 'supplier'
              ? current.supplierRules.filter((r) => r.id !== ruleId)
              : current.supplierRules,
          itemRules:
            kind === 'item'
              ? current.itemRules.filter((r) => r.id !== ruleId)
              : current.itemRules,
        },
      };
    });
  }, []);

  const clearMiraMemory = useCallback(() => {
    setDbState((prev) => ({
      ...prev,
      miraMemory: { supplierRules: [], itemRules: [] },
    }));
  }, []);

  return (
    <PosStoreContext.Provider
      value={{
        dbState,
        user,
        cloudSyncing,
        lastCloudSync,
        lastCounterSync,
        signInGoogle,
        signOutGoogle,
        sendPhoneOtp,
        confirmPhoneOtp,
        cancelPhoneOtp,
        syncToCloud,
        pullFromCloud,
        completeSale,
        updateSaleInvoice,
        convertSalesDocToInvoice,
        createReturnInvoice,
        holdCart,
        removeHeldCart,
        saveItem,
        deleteItem,
        recordStockAdjustment,
        saveGodown,
        transferGodownStock,
        saveBomRecipe,
        deleteBomRecipe,
        recordProductionEntry,
        saveParty,
        savePartyCustomRates,
        deleteParty,
        markPartyReminded,
        recordKhataPayment,
        collectInvoicePayment,
        savePurchaseEntry,
        convertPurchaseOrderToBill,
        saveBankAccount,
        recordAccountTransfer,
        saveChequeRecord,
        updateChequeStatus,
        saveAccountingEntry,
        deleteAccountingEntry,
        updateOnlineStoreConfig,
        toggleOnlineItemVisibility,
        placeOnlineOrder,
        updateOnlineOrderStatus,
        convertOnlineOrderToInvoice,
        logMarketingCampaign,
        updateShopSettings,
        exportBackupJson,
        importBackupJson,
        resetToSeedData,
        isOnline,
        pendingSyncCount,
        companies,
        activeCompany,
        switchCompany,
        createCompanyOrFY,
        deleteCompany,
        autoBackups,
        createLocalSnapshot,
        restoreAutoBackup,
        driveTokenReady,
        driveBackups,
        driveBusy,
        connectGoogleDrive,
        refreshDriveBackups,
        backupToGoogleDrive,
        restoreFromGoogleDrive,
        deleteGoogleDriveBackup,
        staffMembers,
        activeStaff,
        switchStaff,
        saveStaffMember,
        deleteStaffMember,
        revokeStaffAccess,
        restoreStaffAccess,
        recordSalesmanGpsCheckin,
        joinedStore,
        activeCloudBusinessId,
        isPrimaryAdmin,
        liveSyncActive,
        accessRevokedNotice,
        clearAccessRevokedNotice,
        connectedDevices,
        cloudMembers,
        cloudInvites,
        activityLogs,
        issueDeviceInvite,
        joinStoreWithCode,
        leaveJoinedStore,
        revokeCloudMember,
        restoreCloudMember,
        revokeDeviceAccess,
        restoreDeviceAccess,
        securityConfig,
        isAppLocked,
        lockApp,
        unlockWithPin,
        updateSecurityConfig,
        registerBiometricLock,
        unlockWithBiometric,
        bulkImportItems,
        bulkImportParties,
        bulkUpdateItemsAndStock,
        saveMiraMemoryCorrections,
        deleteMiraMemoryRule,
        clearMiraMemory,
      }}
    >
      {children}
    </PosStoreContext.Provider>
  );
}
