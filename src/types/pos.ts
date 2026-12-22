export type PricingTier = 'retail' | 'wholesale';
export type GstSupplyType = 'intra' | 'inter';
export type BillingMode = 'gst' | 'non_gst';
export type TaxMode = 'inclusive' | 'exclusive';
export type PaperFormat = '58mm' | '80mm' | 'A4' | 'A5';

export type SalesDocType =
  | 'tax_invoice'
  | 'non_gst_bill'
  | 'estimate'
  | 'proforma'
  | 'sale_order'
  | 'delivery_challan'
  | 'credit_note';

export type PurchaseDocType = 'purchase_bill' | 'purchase_order' | 'debit_note';

export type InvoiceThemeId =
  | 'thermal_classic'
  | 'thermal_bold_header'
  | 'thermal_gst_box'
  | 'thermal_savings_promo'
  | 'thermal_wholesale_lot'
  | 'thermal_minimal'
  | 'a4_vyapar_blue'
  | 'a4_saffron_modern'
  | 'a4_tally_classic'
  | 'a4_gst_detailed'
  | 'a4_wholesale_dispatch'
  | 'a4_minimal_executive'
  | 'a5_compact_bill'
  | 'a5_estimate_pro';

export type DefaultUnitType = 'PCS' | 'PACK' | 'BAG' | 'KG' | 'GM' | 'LTR' | 'ML' | 'BOX';
export type UnitType = DefaultUnitType | (string & {});
export type PartyKind = 'customer' | 'supplier';
export type CustomerSegment = 'retail' | 'wholesale' | 'udhar';

export interface DocNumberConfig {
  estimate: string;
  proforma: string;
  sale_order: string;
  delivery_challan: string;
  credit_note: string;
  non_gst_bill: string;
  purchase_order: string;
  debit_note: string;
}

export interface DocCounterConfig {
  estimate: number;
  proforma: number;
  sale_order: number;
  delivery_challan: number;
  credit_note: number;
  non_gst_bill: number;
  purchase_order: number;
  debit_note: number;
}

export interface ShopSettings {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  upiId: string;
  invoicePrefix: string;
  nextInvoiceNo: number;
  thermalWidth: '58mm' | '80mm';
  paperFormat?: PaperFormat;
  invoiceTheme?: InvoiceThemeId;
  counterId?: string;
  defaultGodownId?: string;
  logoDataUrl?: string;
  signatureDataUrl?: string;
  showLogoOnThermal?: boolean;
  showLogoOnRegular?: boolean;
  showSignatureOnPrint?: boolean;
  printTextSize?: 'compact' | 'normal' | 'large';
  termsAndConditions?: string;
  customField1Label?: string;
  customField2Label?: string;
  docPrefixes?: DocNumberConfig;
  nextDocNos?: DocCounterConfig;
  loyaltyEnabled?: boolean;
  loyaltyEarnPer100?: number;
  loyaltyPointValue?: number;
  defaultBillingMode?: BillingMode;
  customUnits?: string[];
  receiptFooter: string;
}

export interface Godown {
  id: string;
  name: string;
  code: string;
  location: string;
  isDefault?: boolean;
}

export type StockAdjustmentReason =
  | 'damaged'
  | 'expired'
  | 'lost'
  | 'audit'
  | 'opening'
  | 'other';

export interface StockAdjustmentRecord {
  id: string;
  itemId: string;
  itemName: string;
  godownId: string;
  godownName: string;
  reason: StockAdjustmentReason;
  qtyDelta: number;
  prevQty: number;
  newQty: number;
  batchNo?: string;
  serialNo?: string;
  note: string;
  date: string;
  createdAt: string;
}

export interface StockTransferRecord {
  id: string;
  itemId: string;
  itemName: string;
  fromGodownId: string;
  fromGodownName: string;
  toGodownId: string;
  toGodownName: string;
  qty: number;
  unit: UnitType;
  note: string;
  date: string;
  createdAt: string;
}

export interface BomComponent {
  itemId: string;
  itemName: string;
  qty: number;
  unit: UnitType;
}

export interface BomRecipe {
  id: string;
  name: string;
  finishedItemId: string;
  finishedItemName: string;
  outputQty: number;
  outputUnit: UnitType;
  overheadCost: number;
  components: BomComponent[];
}

export interface ProductionEntry {
  id: string;
  recipeId: string;
  recipeName: string;
  finishedItemId: string;
  finishedItemName: string;
  batchesProduced: number;
  outputQtyProduced: number;
  outputUnit: UnitType;
  rawMaterialCost: number;
  overheadCost: number;
  unitCostProduced: number;
  godownId: string;
  godownName: string;
  date: string;
  note: string;
  createdAt: string;
}

export type BillingUnitMode = 'primary' | 'secondary' | 'tertiary';

export interface InventoryItem {
  id: string;
  name: string;
  aliases: string; // regional Marathi/Hindi aliases e.g. "sakhar, chini"
  sku: string;
  barcode: string;
  hsnCode: string;
  category: string;
  unit: UnitType;
  secondaryUnit?: UnitType;
  conversionRate?: number; // e.g. 1 BOX = 10 STRIP -> conversionRate: 10
  tertiaryUnit?: UnitType;
  tertiaryConversionRate?: number; // total tertiary units per 1 primary unit (e.g. 1 BOX = 100 TAB -> 100)
  gstRate: number; // 0, 5, 12, 18, 28
  mrp: number;
  retailPrice: number;
  wholesalePrice: number;
  unitCost: number; // latest/weighted purchase cost per primary unit
  stockQty: number;
  lowStockThreshold: number;
  batchNo: string;
  mfgDate?: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  serialNumbers?: string[]; // IMEI / serial numbers tracked in stock
  godownStock?: Record<string, number>; // godownId -> qty in primary unit
  imageUrl?: string;
  itemType?: 'product' | 'service';
  location?: string;
}

export type ReminderSchedule = 'none' | 'weekly' | 'biweekly' | 'monthly';

export interface Party {
  id: string;
  kind: PartyKind;
  segment: CustomerSegment;
  groupName?: string;
  name: string;
  phone: string;
  gstin?: string;
  stateCode: string;
  address?: string;
  openingBalance?: number;
  creditLimit: number;
  currentBalance: number; // +ve = customer owes us (Udhar), -ve = we owe supplier
  customPrices?: Record<string, number>; // itemId -> party-specific selling/purchase rate
  loyaltyPoints?: number;
  reminderSchedule?: ReminderSchedule;
  nextReminderDate?: string; // YYYY-MM-DD
  lastRemindedAt?: string; // ISO datetime
}

export interface InvoiceLineItem {
  itemId: string;
  name: string;
  hsnCode: string;
  batchNo: string;
  unit: UnitType;
  unitConversionFactor?: number;
  serialNo?: string;
  qty: number;
  mrp: number;
  rate: number; // applied retail or wholesale price (inclusive or exclusive per taxMode)
  unit_cost_at_sale: number; // CRITICAL: snapshot at moment of sale
  gstRate: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  lineTotal: number;
  mrpSavings: number;
  lineProfit: number;
  customItemNote?: string;
}

export interface SplitPayment {
  cash: number;
  upi: number;
  card: number;
  bank?: number;
  cheque?: number;
  chequeNo?: string;
  loyaltyRedeemed?: number;
  udhar: number;
}

export interface TransportDetails {
  transporter?: string;
  vehicleNo?: string;
  lrNo?: string;
  ewayBillNo?: string;
  placeOfSupply?: string;
}

export interface CustomInvoiceField {
  label: string;
  value: string;
}

export interface PosInvoice {
  id: string;
  invoiceNumber: string;
  docType?: SalesDocType;
  billingMode?: BillingMode;
  taxMode?: TaxMode;
  counterId?: string;
  createdAt: string; // ISO datetime
  invoiceDate: string; // YYYY-MM-DD
  validUntil?: string;
  partyId: string;
  partyName: string;
  partyPhone?: string;
  partyGstin?: string;
  partyAddress?: string;
  pricingTier: PricingTier;
  gstSupplyType: GstSupplyType;
  isReturn?: boolean;
  returnedFromId?: string;
  convertedFromId?: string;
  convertedFromNumber?: string;
  convertedToInvoiceId?: string;
  convertedToInvoiceNumber?: string;
  transportDetails?: TransportDetails;
  customFields?: CustomInvoiceField[];
  termsAndConditions?: string;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  billDiscountPct: number;
  billDiscountAmount: number;
  roundOff: number;
  grandTotal: number;
  totalMrpSavings: number;
  totalCostOfGoods: number;
  totalProfit: number;
  splitPayment: SplitPayment;
  cashTendered: number;
  changeReturned: number;
  previousBalance?: number;
  currentBalance?: number;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyBalanceAfter?: number;
}

export interface PurchaseLineItem {
  itemId?: string;
  name: string;
  hsnCode: string;
  batchNo: string;
  expiryDate: string;
  qty: number;
  unit: UnitType;
  purchaseRate: number;
  mrp: number;
  gstRate: number;
  lineTotal: number;
}

export interface PurchaseRecord {
  id: string;
  docType?: PurchaseDocType;
  taxMode?: TaxMode;
  supplierId: string;
  supplierName: string;
  supplierGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  items: PurchaseLineItem[];
  grandTotal: number;
  paidAmount: number;
  notes?: string;
  transportRef?: string;
  convertedFromPoId?: string;
  convertedToBillId?: string;
  createdAt: string;
}

export interface KhataTransaction {
  id: string;
  partyId: string;
  partyName: string;
  type: 'payment_in' | 'payment_out' | 'udhar_bill' | 'purchase_credit';
  amount: number;
  mode: 'cash' | 'upi' | 'bank' | 'card' | 'cheque' | 'credit';
  chequeNo?: string;
  date: string;
  note: string;
}

export interface HeldCart {
  id: string;
  label: string;
  createdAt: string;
  counterId?: string;
  partyId: string;
  pricingTier: PricingTier;
  gstSupplyType: GstSupplyType;
  billingMode?: BillingMode;
  taxMode?: TaxMode;
  docType?: SalesDocType;
  billDiscountPct: number;
  lines: Array<{
    itemId: string;
    qty: number;
    customRate?: number;
    customName?: string;
    customItemNote?: string;
    billingUnitMode?: BillingUnitMode;
    serialNo?: string;
    adhocItem?: InventoryItem;
  }>;
}

export type BankAccountType = 'cash' | 'bank' | 'loan';

export interface BankAccount {
  id: string;
  name: string;
  type: BankAccountType;
  bankName?: string;
  accountNo?: string;
  ifsc?: string;
  openingBalance: number;
  interestRate?: number; // for loan accounts (% p.a.)
  emiAmount?: number; // monthly EMI for loan accounts
  isDefault?: boolean;
}

export interface AccountTransfer {
  id: string;
  fromAccountId: string;
  fromAccountName: string;
  toAccountId: string;
  toAccountName: string;
  amount: number;
  date: string;
  reference?: string;
  note: string;
  createdAt: string;
}

export type ChequeStatus = 'pending' | 'cleared' | 'bounced';

export interface ChequeRecord {
  id: string;
  direction: 'inward' | 'outward';
  chequeNo: string;
  bankName: string;
  partyId?: string;
  partyName: string;
  amount: number;
  issueDate: string;
  depositAccountId: string;
  status: ChequeStatus;
  clearedDate?: string;
  invoiceId?: string;
  note: string;
  createdAt: string;
}

export interface AccountingEntry {
  id: string;
  entryType: 'expense' | 'other_income';
  category: string;
  title: string;
  date: string;
  amount: number; // total paid or received
  isGstEligible: boolean;
  gstRate: number;
  taxableAmount: number;
  gstAmount: number;
  vendorOrSource?: string;
  billRef?: string;
  paymentMode: 'cash' | 'upi' | 'bank' | 'cheque';
  accountId: string;
  accountName: string;
  createdAt: string;
}

export interface OnlineStoreConfig {
  published: boolean;
  slug: string;
  tagline: string;
  announcementBanner?: string;
  minOrderAmount: number;
  deliveryFee: number;
  freeDeliveryAbove: number;
  acceptPickup: boolean;
  acceptDelivery: boolean;
  acceptCod: boolean;
  acceptUpi: boolean;
  hiddenItemIds: string[];
  lastPublishedAt?: string;
}

export type OnlineOrderStatus = 'pending' | 'accepted' | 'ready' | 'converted' | 'cancelled';

export interface OnlineOrderItem {
  itemId: string;
  name: string;
  unit: UnitType;
  qty: number;
  price: number;
  mrp: number;
  lineTotal: number;
}

export interface OnlineOrder {
  id: string;
  orderNumber: string;
  createdAt: string;
  orderDate: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  fulfillmentType: 'delivery' | 'pickup';
  paymentMethod: 'cod' | 'upi';
  notes?: string;
  items: OnlineOrderItem[];
  subtotal: number;
  deliveryFee: number;
  grandTotal: number;
  status: OnlineOrderStatus;
  convertedInvoiceId?: string;
  convertedInvoiceNumber?: string;
}

export interface MarketingCampaign {
  id: string;
  title: string;
  channel: 'whatsapp';
  templateType: 'offer' | 'festival' | 'business_card' | 'custom';
  message: string;
  recipientCount: number;
  recipientNames: string[];
  sentAt: string;
}

export type StaffRole =
  | 'owner'
  | 'secondary_admin'
  | 'cashier'
  | 'accountant'
  | 'stock_keeper'
  | 'salesman'
  | 'manager';

export interface StaffPermissions {
  viewPurchaseCost: boolean;
  viewProfitReports: boolean;
  editStock: boolean;
  deleteDocs: boolean;
  manageSettings: boolean;
  manageAccounting: boolean;
  createBills?: boolean;
  manageParties?: boolean;
  viewActivityLogs?: boolean;
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  email?: string;
  pin: string;
  role: StaffRole;
  active: boolean;
  revokedAt?: string;
  revokedBy?: string;
  lastActiveAt?: string;
  gpsTrackingEnabled?: boolean;
  permissions: StaffPermissions;
  createdAt: string;
}

export type DevicePlatform = 'desktop' | 'android' | 'ios' | 'tablet';

export interface ConnectedDevice {
  id: string;
  deviceName: string;
  platform: DevicePlatform;
  userEmail: string;
  userPhone?: string;
  uid: string;
  staffId: string;
  staffName: string;
  staffRole: StaffRole;
  status: 'active' | 'revoked';
  lastSeenAt: string;
  createdAt: string;
}

export type ActivityCategory =
  | 'invoice'
  | 'payment'
  | 'stock'
  | 'purchase'
  | 'party'
  | 'staff'
  | 'security'
  | 'sync';

export interface ActivityLogEntry {
  id: string;
  category: ActivityCategory;
  action: string;
  details?: string;
  actorStaffId: string;
  actorName: string;
  actorRole: StaffRole;
  actorEmail?: string;
  deviceId: string;
  deviceName: string;
  timestamp: string;
}

export interface StoreMemberInvite {
  inviteCode: string;
  businessId: string;
  staffId: string;
  staffName: string;
  invitedEmail?: string;
  invitedPhone?: string;
  role: StaffRole;
  status: 'pending' | 'accepted' | 'revoked';
  claimedByUid?: string;
  createdAt: string;
}

export interface SalesmanGpsLog {
  id: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  lat: number;
  lng: number;
  accuracyMeters: number;
  partyId?: string;
  partyName?: string;
  activityType: 'checkin' | 'order_visit' | 'collection' | 'checkout';
  note: string;
  timestamp: string;
}

export interface CompanyProfile {
  id: string;
  name: string;
  gstin: string;
  financialYear: string;
  dbStorageKey: string;
  createdAt: string;
}

export interface LocalAutoBackup {
  id: string;
  companyId: string;
  companyName: string;
  financialYear: string;
  createdAt: string;
  itemCount: number;
  invoiceCount: number;
  partyCount: number;
  sizeKb: number;
  payloadJson: string;
}

export interface SecuritySettings {
  pinLockEnabled: boolean;
  passcode: string;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  autoLockMinutes: number;
}

export interface MiraSupplierRule {
  id: string;
  rawSupplierPattern: string;
  supplierGstin?: string;
  mappedSupplierId: string;
  mappedSupplierName: string;
  preferredTaxMode?: TaxMode;
  stateCode?: string;
  appliedCount: number;
  updatedAt: string;
}

export interface MiraItemRule {
  id: string;
  rawItemPattern: string;
  supplierKey?: string;
  mappedItemId?: string;
  mappedItemName: string;
  hsnCode?: string;
  gstRate?: number;
  unit?: UnitType;
  qtyMultiplier?: number;
  appliedCount: number;
  updatedAt: string;
}

export interface MiraPurchaseMemory {
  supplierRules: MiraSupplierRule[];
  itemRules: MiraItemRule[];
}

export interface PosDatabase {
  shop: ShopSettings;
  items: InventoryItem[];
  parties: Party[];
  invoices: PosInvoice[];
  purchases: PurchaseRecord[];
  khataTxns: KhataTransaction[];
  heldCarts: HeldCart[];
  godowns?: Godown[];
  stockAdjustments?: StockAdjustmentRecord[];
  stockTransfers?: StockTransferRecord[];
  bomRecipes?: BomRecipe[];
  productionEntries?: ProductionEntry[];
  bankAccounts?: BankAccount[];
  accountTransfers?: AccountTransfer[];
  cheques?: ChequeRecord[];
  accountingEntries?: AccountingEntry[];
  onlineStore?: OnlineStoreConfig;
  onlineOrders?: OnlineOrder[];
  marketingCampaigns?: MarketingCampaign[];
  staffMembers?: StaffMember[];
  gpsLogs?: SalesmanGpsLog[];
  activityLogs?: ActivityLogEntry[];
  connectedDevices?: ConnectedDevice[];
  miraMemory?: MiraPurchaseMemory;
}
