import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ActivityCategory,
  ActivityLogEntry,
  ConnectedDevice,
  PosDatabase,
  StaffMember,
  StaffRole,
  StoreMemberInvite,
} from '../types/pos';
import { detectCurrentDeviceInfo } from './staffRoles';

export type WorkspaceSectionId =
  | 'catalog'
  | 'parties'
  | 'invoices'
  | 'purchases'
  | 'ledger'
  | 'settings';

export const WORKSPACE_SECTIONS: WorkspaceSectionId[] = [
  'catalog',
  'parties',
  'invoices',
  'purchases',
  'ledger',
  'settings',
];

export interface JoinedStoreBinding {
  businessId: string;
  ownerId: string;
  businessName: string;
  role: StaffRole;
  staffId: string;
  staffName: string;
  joinedAt: string;
}

export interface CloudMemberRecord {
  uid: string;
  businessId: string;
  ownerId: string;
  inviteId: string;
  staffId: string;
  staffName: string;
  email: string;
  phoneNumber?: string;
  role: StaffRole;
  status: 'active' | 'revoked';
  createdAt?: string;
}

export function sanitizeForFirestore<T>(val: T): T {
  if (val === undefined) return undefined as T;
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val
      .map((item) => sanitizeForFirestore(item))
      .filter((item) => item !== undefined) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (v === undefined) continue;
    const clean = sanitizeForFirestore(v);
    if (clean !== undefined) {
      out[k] = clean;
    }
  }
  return out as T;
}

export function buildSectionPayload(
  dbState: PosDatabase,
  section: WorkspaceSectionId,
): Record<string, unknown> {
  switch (section) {
    case 'catalog': {
      const sanitizedItems = sanitizeForFirestore(dbState.items.slice(0, 1600));
      // Keep catalog section document safely under Firestore's 1 MiB document size limit
      let boundedItems = sanitizedItems;
      const estimateCatalogBytes = (arr: typeof boundedItems) =>
        JSON.stringify({
          items: arr,
          godowns: dbState.godowns || [],
          stockAdjustments: (dbState.stockAdjustments || []).slice(0, 120),
          stockTransfers: (dbState.stockTransfers || []).slice(0, 120),
          bomRecipes: (dbState.bomRecipes || []).slice(0, 60),
          productionEntries: (dbState.productionEntries || []).slice(0, 80),
        }).length;

      if (estimateCatalogBytes(boundedItems) > 760000) {
        // First strip oversized inline base64 images so item prices/units/stock ALWAYS sync
        boundedItems = boundedItems.map((it) => {
          if (it.imageUrl && it.imageUrl.startsWith('data:') && it.imageUrl.length > 20000) {
            const copy = { ...it };
            delete copy.imageUrl;
            return copy;
          }
          return it;
        });
      }
      if (estimateCatalogBytes(boundedItems) > 760000) {
        // If still oversized, strip remaining inline data URLs
        boundedItems = boundedItems.map((it) => {
          if (it.imageUrl && it.imageUrl.startsWith('data:')) {
            const copy = { ...it };
            delete copy.imageUrl;
            return copy;
          }
          return it;
        });
      }
      if (estimateCatalogBytes(boundedItems) > 760000 && boundedItems.length > 100) {
        const approxBytes = estimateCatalogBytes(boundedItems);
        const avgBytesPerItem = Math.max(1, Math.ceil(approxBytes / boundedItems.length));
        const maxSafeCount = Math.max(100, Math.floor(720000 / avgBytesPerItem));
        boundedItems = boundedItems.slice(0, maxSafeCount);
      }
      return sanitizeForFirestore({
        items: boundedItems,
        godowns: dbState.godowns || [],
        stockAdjustments: (dbState.stockAdjustments || []).slice(0, 120),
        stockTransfers: (dbState.stockTransfers || []).slice(0, 120),
        bomRecipes: (dbState.bomRecipes || []).slice(0, 60),
        productionEntries: (dbState.productionEntries || []).slice(0, 80),
      });
    }
    case 'parties':
      return sanitizeForFirestore({
        parties: dbState.parties.slice(0, 400),
        khataTxns: dbState.khataTxns.slice(0, 250),
      });
    case 'invoices':
      return sanitizeForFirestore({
        invoices: dbState.invoices.slice(0, 250),
        heldCarts: dbState.heldCarts.slice(0, 10),
        onlineOrders: (dbState.onlineOrders || []).slice(0, 100),
      });
    case 'purchases':
      return sanitizeForFirestore({
        purchases: dbState.purchases.slice(0, 200),
        miraMemory: dbState.miraMemory || { supplierRules: [], itemRules: [] },
      });
    case 'ledger':
      return sanitizeForFirestore({
        bankAccounts: dbState.bankAccounts || [],
        accountTransfers: (dbState.accountTransfers || []).slice(0, 120),
        cheques: (dbState.cheques || []).slice(0, 120),
        accountingEntries: (dbState.accountingEntries || []).slice(0, 200),
        gpsLogs: (dbState.gpsLogs || []).slice(0, 100),
        marketingCampaigns: (dbState.marketingCampaigns || []).slice(0, 50),
      });
    case 'settings': {
      const shopCopy = { ...dbState.shop };
      // Guard Firestore 1MB doc budget against oversized inline data URLs
      if (shopCopy.logoDataUrl && shopCopy.logoDataUrl.length > 60000) {
        delete shopCopy.logoDataUrl;
      }
      if (shopCopy.signatureDataUrl && shopCopy.signatureDataUrl.length > 40000) {
        delete shopCopy.signatureDataUrl;
      }
      return sanitizeForFirestore({
        shop: shopCopy,
        staffMembers: dbState.staffMembers || [],
        onlineStore: dbState.onlineStore,
      });
    }
  }
}

export function mergeSectionIntoDb(
  prev: PosDatabase,
  section: WorkspaceSectionId,
  records: Record<string, unknown>,
): PosDatabase {
  switch (section) {
    case 'catalog': {
      const prevImageMap = new Map<string, string>();
      for (const existing of prev.items) {
        if (existing.imageUrl) prevImageMap.set(existing.id, existing.imageUrl);
      }
      const nextItems = Array.isArray(records.items)
        ? (records.items as PosDatabase['items']).map((it) => {
            if (!it.imageUrl && prevImageMap.has(it.id)) {
              return { ...it, imageUrl: prevImageMap.get(it.id) };
            }
            return it;
          })
        : prev.items;
      return {
        ...prev,
        items: nextItems,
        godowns: Array.isArray(records.godowns)
          ? (records.godowns as PosDatabase['godowns'])
          : prev.godowns,
        stockAdjustments: Array.isArray(records.stockAdjustments)
          ? (records.stockAdjustments as PosDatabase['stockAdjustments'])
          : prev.stockAdjustments,
        stockTransfers: Array.isArray(records.stockTransfers)
          ? (records.stockTransfers as PosDatabase['stockTransfers'])
          : prev.stockTransfers,
        bomRecipes: Array.isArray(records.bomRecipes)
          ? (records.bomRecipes as PosDatabase['bomRecipes'])
          : prev.bomRecipes,
        productionEntries: Array.isArray(records.productionEntries)
          ? (records.productionEntries as PosDatabase['productionEntries'])
          : prev.productionEntries,
      };
    }
    case 'parties':
      return {
        ...prev,
        parties: Array.isArray(records.parties)
          ? (records.parties as PosDatabase['parties'])
          : prev.parties,
        khataTxns: Array.isArray(records.khataTxns)
          ? (records.khataTxns as PosDatabase['khataTxns'])
          : prev.khataTxns,
      };
    case 'invoices':
      return {
        ...prev,
        invoices: Array.isArray(records.invoices)
          ? (records.invoices as PosDatabase['invoices'])
          : prev.invoices,
        heldCarts: Array.isArray(records.heldCarts)
          ? (records.heldCarts as PosDatabase['heldCarts'])
          : prev.heldCarts,
        onlineOrders: Array.isArray(records.onlineOrders)
          ? (records.onlineOrders as PosDatabase['onlineOrders'])
          : prev.onlineOrders,
      };
    case 'purchases':
      return {
        ...prev,
        purchases: Array.isArray(records.purchases)
          ? (records.purchases as PosDatabase['purchases'])
          : prev.purchases,
        miraMemory:
          records.miraMemory && typeof records.miraMemory === 'object'
            ? (records.miraMemory as PosDatabase['miraMemory'])
            : prev.miraMemory,
      };
    case 'ledger':
      return {
        ...prev,
        bankAccounts: Array.isArray(records.bankAccounts)
          ? (records.bankAccounts as PosDatabase['bankAccounts'])
          : prev.bankAccounts,
        accountTransfers: Array.isArray(records.accountTransfers)
          ? (records.accountTransfers as PosDatabase['accountTransfers'])
          : prev.accountTransfers,
        cheques: Array.isArray(records.cheques)
          ? (records.cheques as PosDatabase['cheques'])
          : prev.cheques,
        accountingEntries: Array.isArray(records.accountingEntries)
          ? (records.accountingEntries as PosDatabase['accountingEntries'])
          : prev.accountingEntries,
        gpsLogs: Array.isArray(records.gpsLogs)
          ? (records.gpsLogs as PosDatabase['gpsLogs'])
          : prev.gpsLogs,
        marketingCampaigns: Array.isArray(records.marketingCampaigns)
          ? (records.marketingCampaigns as PosDatabase['marketingCampaigns'])
          : prev.marketingCampaigns,
      };
    case 'settings': {
      const incomingShop =
        records.shop && typeof records.shop === 'object'
          ? (records.shop as PosDatabase['shop'])
          : prev.shop;
      return {
        ...prev,
        shop: {
          ...prev.shop,
          ...incomingShop,
          logoDataUrl: incomingShop.logoDataUrl || prev.shop.logoDataUrl,
          signatureDataUrl: incomingShop.signatureDataUrl || prev.shop.signatureDataUrl,
        },
        staffMembers: Array.isArray(records.staffMembers)
          ? (records.staffMembers as PosDatabase['staffMembers'])
          : prev.staffMembers,
        onlineStore:
          records.onlineStore && typeof records.onlineStore === 'object'
            ? (records.onlineStore as PosDatabase['onlineStore'])
            : prev.onlineStore,
      };
    }
  }
}

export function canRoleWriteSection(role: StaffRole, section: WorkspaceSectionId): boolean {
  if (role === 'owner' || role === 'secondary_admin' || role === 'manager') return true;
  switch (section) {
    case 'catalog':
      return role === 'stock_keeper' || role === 'cashier' || role === 'salesman';
    case 'parties':
      return role === 'cashier' || role === 'accountant' || role === 'salesman';
    case 'invoices':
      return role === 'cashier' || role === 'salesman';
    case 'purchases':
      return role === 'accountant' || role === 'stock_keeper';
    case 'ledger':
      return role === 'accountant' || role === 'cashier';
    case 'settings':
      return false;
  }
}

export function canRoleReadCloudLogs(role: StaffRole): boolean {
  return (
    role === 'owner' ||
    role === 'secondary_admin' ||
    role === 'manager' ||
    role === 'accountant'
  );
}

export function computeBusinessIdForOwner(uid: string): string {
  return `pos_${uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18)}`;
}

function safeStateCode(code: string | undefined): string {
  const clean = (code || '27').replace(/\D/g, '').slice(0, 2).padStart(2, '0');
  return /^[0-9]{2}$/.test(clean) ? clean : '27';
}

function safeGstin(gstin: string | undefined): string {
  const clean = (gstin || '').trim().toUpperCase();
  if (/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(clean)) {
    return clean;
  }
  return '';
}

export async function ensureOwnerBusinessDoc(
  user: User,
  dbState: PosDatabase,
): Promise<{ businessId: string; ownerId: string }> {
  const businessId = computeBusinessIdForOwner(user.uid);
  const bizRef = doc(db, 'businesses', businessId);
  const path = `businesses/${businessId}`;

  try {
    const snap = await getDoc(bizRef);
    const fields = {
      name: (dbState.shop.name?.trim() || 'KiranaSetu Store').slice(0, 140),
      gstin: safeGstin(dbState.shop.gstin),
      stateCode: safeStateCode(dbState.shop.stateCode),
      stateName: (dbState.shop.stateName?.trim() || 'Maharashtra').slice(0, 60),
      address: (dbState.shop.address || '').slice(0, 300),
      phone: (dbState.shop.phone || '').slice(0, 20),
      email: (user.email || '').slice(0, 160),
      invoicePrefix: (dbState.shop.invoicePrefix?.trim() || 'INV').slice(0, 16),
      nextInvoiceNo: Math.max(1, Math.floor(dbState.shop.nextInvoiceNo || 1)),
      upiId: (dbState.shop.upiId || '').slice(0, 100),
      updatedAt: serverTimestamp(),
    };

    if (snap.exists()) {
      await updateDoc(bizRef, fields);
    } else {
      await setDoc(bizRef, {
        ownerId: user.uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return { businessId, ownerId: user.uid };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function upsertUserProfileDoc(
  user: User,
  activeBusinessId: string,
): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const path = `users/${user.uid}`;
  try {
    const snap = await getDoc(userRef);
    const base = {
      uid: user.uid,
      displayName: (
        user.displayName ||
        user.email?.split('@')[0] ||
        user.phoneNumber ||
        'Store User'
      ).slice(0, 120),
      email: (user.email || '').slice(0, 200),
      phoneNumber: (user.phoneNumber || '').slice(0, 30),
      photoURL: (user.photoURL || '').slice(0, 500),
      preferredLang: 'en',
      activeBusinessId: activeBusinessId.slice(0, 128),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(userRef, {
        displayName: base.displayName,
        email: base.email,
        phoneNumber: base.phoneNumber,
        photoURL: base.photoURL,
        activeBusinessId: base.activeBusinessId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        ...base,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushWorkspaceSection(params: {
  businessId: string;
  ownerId: string;
  section: WorkspaceSectionId;
  records: Record<string, unknown>;
  revision: number;
  user: User;
  actorName: string;
  deviceId: string;
}): Promise<void> {
  const ref = doc(db, 'businesses', params.businessId, 'workspaceState', params.section);
  const path = `businesses/${params.businessId}/workspaceState/${params.section}`;
  try {
    const snap = await getDoc(ref);
    const payload = {
      businessId: params.businessId,
      ownerId: params.ownerId,
      section: params.section,
      records: params.records,
      revision: Math.max(1, Math.floor(params.revision)),
      updatedByUid: params.user.uid,
      updatedByName: (params.actorName || params.user.displayName || 'Staff').slice(0, 120),
      updatedByDeviceId: params.deviceId.slice(0, 128),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, {
        records: payload.records,
        revision: payload.revision,
        updatedByUid: payload.updatedByUid,
        updatedByName: payload.updatedByName,
        updatedByDeviceId: payload.updatedByDeviceId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function registerOrHeartbeatDevice(params: {
  businessId: string;
  ownerId: string;
  user: User;
  staff: StaffMember;
}): Promise<'active' | 'revoked'> {
  const info = detectCurrentDeviceInfo();
  const ref = doc(db, 'businesses', params.businessId, 'devices', info.deviceId);
  const path = `businesses/${params.businessId}/devices/${info.deviceId}`;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingStatus = snap.data().status;
      if (existingStatus === 'revoked') {
        return 'revoked';
      }
      await updateDoc(ref, {
        deviceName: info.deviceName.slice(0, 120),
        staffId: params.staff.id.slice(0, 128),
        staffName: params.staff.name.slice(0, 120),
        staffRole: params.staff.role,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return 'active';
    }
    await setDoc(ref, {
      id: info.deviceId,
      businessId: params.businessId,
      ownerId: params.ownerId,
      uid: params.user.uid,
      userEmail: (params.user.email || '').toLowerCase().slice(0, 200),
      userPhone: (params.user.phoneNumber || '').slice(0, 30),
      deviceName: info.deviceName.slice(0, 120),
      platform: info.platform,
      staffId: params.staff.id.slice(0, 128),
      staffName: params.staff.name.slice(0, 120),
      staffRole: params.staff.role,
      status: 'active',
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return 'active';
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushActivityLogToCloud(params: {
  businessId: string;
  ownerId: string;
  user: User;
  entry: ActivityLogEntry;
}): Promise<void> {
  const cleanId = params.entry.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const ref = doc(db, 'businesses', params.businessId, 'activityLogs', cleanId);
  const path = `businesses/${params.businessId}/activityLogs/${cleanId}`;
  try {
    await setDoc(ref, {
      id: cleanId,
      businessId: params.businessId,
      ownerId: params.ownerId,
      actorUid: params.user.uid,
      actorEmail: (params.user.email || params.user.phoneNumber || '').slice(0, 200),
      actorStaffId: (params.entry.actorStaffId || params.user.uid).slice(0, 128),
      actorName: (
        params.entry.actorName ||
        params.user.displayName ||
        params.user.phoneNumber ||
        'Staff'
      ).slice(0, 120),
      actorRole: params.entry.actorRole,
      category: params.entry.category as ActivityCategory,
      action: (params.entry.action || 'Activity').slice(0, 180),
      details: (params.entry.details || '').slice(0, 300),
      deviceId: (params.entry.deviceId || 'dev_web').slice(0, 128),
      deviceName: (params.entry.deviceName || 'Web Terminal').slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createCloudStaffInvite(params: {
  businessId: string;
  ownerId: string;
  staff: StaffMember;
  invitedEmail?: string;
  invitedPhone?: string;
}): Promise<StoreMemberInvite> {
  const cleanEmail = (params.invitedEmail || '').trim().toLowerCase().slice(0, 200);
  const cleanPhone = (params.invitedPhone || '').trim().slice(0, 30);
  if (!cleanEmail && !cleanPhone) {
    throw new Error('Provide either a Google email or a mobile phone number for the device invite.');
  }
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const inviteCode = `KS-${rand.padEnd(6, '8')}`;
  const ref = doc(db, 'businesses', params.businessId, 'invites', inviteCode);
  const path = `businesses/${params.businessId}/invites/${inviteCode}`;
  const role: StaffRole =
    params.staff.role === 'owner' ? 'secondary_admin' : params.staff.role;

  try {
    const docPayload: Record<string, unknown> = {
      businessId: params.businessId,
      ownerId: params.ownerId,
      staffId: params.staff.id.slice(0, 128),
      staffName: params.staff.name.slice(0, 120),
      role,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanEmail) docPayload.invitedEmail = cleanEmail;
    if (cleanPhone) docPayload.invitedPhone = cleanPhone;

    await setDoc(ref, docPayload);
    return {
      inviteCode,
      businessId: params.businessId,
      staffId: params.staff.id,
      staffName: params.staff.name,
      invitedEmail: cleanEmail || undefined,
      invitedPhone: cleanPhone || undefined,
      role,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function acceptCloudStoreInvite(params: {
  joinCode: string; // format: "<businessId>:<inviteCode>"
  user: User;
}): Promise<JoinedStoreBinding> {
  const trimmed = params.joinCode.trim();
  const [rawBizId, rawInviteCode] = trimmed.split(':').map((s) => s.trim());
  if (!rawBizId || !rawInviteCode) {
    throw new Error('Enter the full Store Sync Code (e.g. pos_xxx:KS-ABC123).');
  }
  const userEmail = (params.user.email || '').trim().toLowerCase();
  const userPhone = (params.user.phoneNumber || '').trim();
  if (!userEmail && !userPhone) {
    throw new Error('Sign in with Google Email or Phone OTP before joining a store.');
  }

  const inviteRef = doc(db, 'businesses', rawBizId, 'invites', rawInviteCode);
  const invitePath = `businesses/${rawBizId}/invites/${rawInviteCode}`;

  try {
    let inviteSnap;
    try {
      inviteSnap = await getDoc(inviteRef);
    } catch (readErr) {
      const msg = readErr instanceof Error ? readErr.message : '';
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        throw new Error(
          'Invite code not found, already used, or issued for a different Google email / phone number.',
        );
      }
      throw readErr;
    }
    if (!inviteSnap.exists()) {
      throw new Error('Invite code not found or access was revoked.');
    }
    const inv = inviteSnap.data() as {
      businessId: string;
      ownerId: string;
      staffId: string;
      staffName: string;
      invitedEmail?: string;
      invitedPhone?: string;
      role: StaffRole;
      status: string;
    };
    if (inv.status !== 'pending') {
      throw new Error(`This invite is ${inv.status} and can no longer be used.`);
    }
    const emailMatched =
      Boolean(userEmail && inv.invitedEmail && inv.invitedEmail.toLowerCase() === userEmail);
    const phoneMatched = Boolean(userPhone && inv.invitedPhone && inv.invitedPhone === userPhone);
    if (!emailMatched && !phoneMatched) {
      const expected = inv.invitedPhone || inv.invitedEmail || 'another account';
      const signedInAs = userPhone || userEmail;
      throw new Error(
        `This invite was issued for ${expected}. You are signed in as ${signedInAs}.`,
      );
    }

    const memberRef = doc(db, 'businesses', rawBizId, 'members', params.user.uid);
    const batch = writeBatch(db);
    const memberPayload: Record<string, unknown> = {
      uid: params.user.uid,
      businessId: rawBizId,
      ownerId: inv.ownerId,
      inviteId: rawInviteCode,
      staffId: inv.staffId,
      staffName: inv.staffName,
      email: userEmail,
      role: inv.role,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (userPhone) memberPayload.phoneNumber = userPhone;

    batch.set(memberRef, memberPayload);
    batch.update(inviteRef, {
      status: 'accepted',
      claimedByUid: params.user.uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    let businessName = 'Shared KiranaSetu Store';
    try {
      const bizSnap = await getDoc(doc(db, 'businesses', rawBizId));
      if (bizSnap.exists()) {
        businessName = String(bizSnap.data().name || businessName);
      }
    } catch {
      // fallback name
    }

    await upsertUserProfileDoc(params.user, rawBizId);

    return {
      businessId: rawBizId,
      ownerId: inv.ownerId,
      businessName,
      role: inv.role,
      staffId: inv.staffId,
      staffName: inv.staffName,
      joinedAt: new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Firestore Error')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, invitePath);
  }
}

export async function setCloudMemberStatus(params: {
  businessId: string;
  memberUid: string;
  status: 'active' | 'revoked';
}): Promise<void> {
  const ref = doc(db, 'businesses', params.businessId, 'members', params.memberUid);
  const path = `businesses/${params.businessId}/members/${params.memberUid}`;
  try {
    await updateDoc(ref, {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setCloudInviteStatus(params: {
  businessId: string;
  inviteCode: string;
  status: 'pending' | 'accepted' | 'revoked';
}): Promise<void> {
  const ref = doc(db, 'businesses', params.businessId, 'invites', params.inviteCode);
  const path = `businesses/${params.businessId}/invites/${params.inviteCode}`;
  try {
    await updateDoc(ref, {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setCloudDeviceStatus(params: {
  businessId: string;
  deviceId: string;
  status: 'active' | 'revoked';
}): Promise<void> {
  const ref = doc(db, 'businesses', params.businessId, 'devices', params.deviceId);
  const path = `businesses/${params.businessId}/devices/${params.deviceId}`;
  try {
    await updateDoc(ref, {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeWorkspaceSections(params: {
  businessId: string;
  currentDeviceId: string;
  onSectionUpdate: (
    section: WorkspaceSectionId,
    records: Record<string, unknown>,
    meta: { updatedByDeviceId: string; updatedByName: string; revision: number },
  ) => void;
  onPermissionError: (err: Error) => void;
}): () => void {
  const q = query(
    collection(db, 'businesses', params.businessId, 'workspaceState'),
    where('businessId', '==', params.businessId),
    limit(10),
  );
  const path = `businesses/${params.businessId}/workspaceState`;
  return onSnapshot(
    q,
    (snap) => {
      for (const change of snap.docChanges()) {
        if (change.type === 'added' || change.type === 'modified') {
          const data = change.doc.data() as {
            section?: WorkspaceSectionId;
            records?: Record<string, unknown>;
            updatedByDeviceId?: string;
            updatedByName?: string;
            revision?: number;
          };
          if (!data.section || !data.records) continue;
          if (data.updatedByDeviceId === params.currentDeviceId && snap.metadata.hasPendingWrites) {
            continue;
          }
          params.onSectionUpdate(data.section, data.records, {
            updatedByDeviceId: data.updatedByDeviceId || '',
            updatedByName: data.updatedByName || 'Remote Device',
            revision: Number(data.revision) || 1,
          });
        }
      }
    },
    (err) => {
      params.onPermissionError(err);
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // already logged
      }
    },
  );
}

export function subscribeConnectedDevices(params: {
  businessId: string;
  ownerId: string;
  currentUid: string;
  isOwner: boolean;
  onDevices: (devices: ConnectedDevice[]) => void;
}): () => void {
  const q = query(
    collection(db, 'businesses', params.businessId, 'devices'),
    where('businessId', '==', params.businessId),
    where(params.isOwner ? 'ownerId' : 'uid', '==', params.isOwner ? params.ownerId : params.currentUid),
    limit(25),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ConnectedDevice[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const tsToIso = (v: unknown): string => {
          if (v && typeof (v as { toDate?: () => Date }).toDate === 'function') {
            return (v as { toDate: () => Date }).toDate().toISOString();
          }
          return typeof v === 'string' ? v : new Date().toISOString();
        };
        return {
          id: String(data.id || d.id),
          deviceName: String(data.deviceName || 'Device'),
          platform: (data.platform as ConnectedDevice['platform']) || 'desktop',
          userEmail: String(data.userEmail || ''),
          userPhone: data.userPhone ? String(data.userPhone) : undefined,
          uid: String(data.uid || ''),
          staffId: String(data.staffId || ''),
          staffName: String(data.staffName || ''),
          staffRole: (data.staffRole as StaffRole) || 'cashier',
          status: (data.status as 'active' | 'revoked') || 'active',
          lastSeenAt: tsToIso(data.lastSeenAt),
          createdAt: tsToIso(data.createdAt),
        };
      });
      list.sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
      params.onDevices(list);
    },
    () => {
      // handled silently if non-owner reads only own device
    },
  );
}

export function subscribeCloudActivityLogs(params: {
  businessId: string;
  onLogs: (logs: ActivityLogEntry[]) => void;
}): () => void {
  const q = query(
    collection(db, 'businesses', params.businessId, 'activityLogs'),
    where('businessId', '==', params.businessId),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      const logs: ActivityLogEntry[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const created = data.createdAt as { toDate?: () => Date } | string | undefined;
        const ts =
          created && typeof (created as { toDate?: () => Date }).toDate === 'function'
            ? (created as { toDate: () => Date }).toDate().toISOString()
            : typeof created === 'string'
              ? created
              : new Date().toISOString();
        return {
          id: String(data.id || d.id),
          category: (data.category as ActivityCategory) || 'sync',
          action: String(data.action || ''),
          details: data.details ? String(data.details) : undefined,
          actorStaffId: String(data.actorStaffId || ''),
          actorName: String(data.actorName || ''),
          actorRole: (data.actorRole as StaffRole) || 'cashier',
          actorEmail: data.actorEmail ? String(data.actorEmail) : undefined,
          deviceId: String(data.deviceId || ''),
          deviceName: String(data.deviceName || ''),
          timestamp: ts,
        };
      });
      logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      params.onLogs(logs);
    },
    () => {
      // restricted roles without log read permission skip cloud log feed cleanly
    },
  );
}

export function subscribeOwnerMembersAndInvites(params: {
  businessId: string;
  ownerId: string;
  onMembers: (members: CloudMemberRecord[]) => void;
  onInvites: (invites: StoreMemberInvite[]) => void;
}): () => void {
  const mQ = query(
    collection(db, 'businesses', params.businessId, 'members'),
    where('businessId', '==', params.businessId),
    where('ownerId', '==', params.ownerId),
    limit(50),
  );
  const iQ = query(
    collection(db, 'businesses', params.businessId, 'invites'),
    where('businessId', '==', params.businessId),
    where('ownerId', '==', params.ownerId),
    limit(50),
  );

  const unsubM = onSnapshot(
    mQ,
    (snap) => {
      const list: CloudMemberRecord[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: String(data.uid || d.id),
          businessId: String(data.businessId || params.businessId),
          ownerId: String(data.ownerId || ''),
          inviteId: String(data.inviteId || ''),
          staffId: String(data.staffId || ''),
          staffName: String(data.staffName || ''),
          email: String(data.email || ''),
          phoneNumber: data.phoneNumber ? String(data.phoneNumber) : undefined,
          role: (data.role as StaffRole) || 'cashier',
          status: (data.status as 'active' | 'revoked') || 'active',
        };
      });
      params.onMembers(list);
    },
    () => {},
  );

  const unsubI = onSnapshot(
    iQ,
    (snap) => {
      const list: StoreMemberInvite[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const created = data.createdAt as { toDate?: () => Date } | string | undefined;
        const ts =
          created && typeof (created as { toDate?: () => Date }).toDate === 'function'
            ? (created as { toDate: () => Date }).toDate().toISOString()
            : typeof created === 'string'
              ? created
              : new Date().toISOString();
        return {
          inviteCode: d.id,
          businessId: String(data.businessId || params.businessId),
          staffId: String(data.staffId || ''),
          staffName: String(data.staffName || ''),
          invitedEmail: data.invitedEmail ? String(data.invitedEmail) : undefined,
          invitedPhone: data.invitedPhone ? String(data.invitedPhone) : undefined,
          role: (data.role as StaffRole) || 'cashier',
          status: (data.status as StoreMemberInvite['status']) || 'pending',
          claimedByUid: data.claimedByUid ? String(data.claimedByUid) : undefined,
          createdAt: ts,
        };
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      params.onInvites(list);
    },
    () => {},
  );

  return () => {
    unsubM();
    unsubI();
  };
}
