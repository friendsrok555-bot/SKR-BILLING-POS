import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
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
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  Business,
  Expense,
  FIELD_LIMITS,
  InventoryItem,
  Invoice,
  Language,
  Party,
  Payment,
  UserProfile,
} from '../types/accounting';
import { addDaysISO, getStateName, round2, todayISO } from '../utils/indianGst';

function cleanUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  userProfile: UserProfile | null;
  lang: Language;
  setLang: (lang: Language) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  businesses: Business[];
  activeBusiness: Business | null;
  setActiveBusinessId: (id: string) => Promise<void>;
  parties: Party[];
  items: InventoryItem[];
  invoices: Invoice[];
  expenses: Expense[];
  payments: Payment[];
  dataLoading: boolean;
  createBusiness: (input: Omit<Business, 'id' | 'ownerId' | 'nextInvoiceNo' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateBusiness: (id: string, patch: Partial<Business>) => Promise<void>;
  saveParty: (input: Omit<Party, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<string>;
  deleteParty: (id: string) => Promise<void>;
  saveItem: (input: Omit<InventoryItem, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<string>;
  deleteItem: (id: string) => Promise<void>;
  createInvoiceWithSideEffects: (input: Omit<Invoice, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  convertEstimateToSale: (estimate: Invoice) => Promise<void>;
  deleteInvoice: (id: string) => Promise<void>;
  saveExpense: (input: Omit<Expense, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<string>;
  deleteExpense: (id: string) => Promise<void>;
  recordPayment: (input: {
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
  }) => Promise<void>;
  seedSampleBusinessData: () => Promise<void>;
  seeding: boolean;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) throw new Error('useFirebase must be used inside FirebaseProvider');
  return ctx;
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [lang, setLangState] = useState<Language>('en');

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeBusinessId, setActiveBusinessIdState] = useState<string>('');
  const [parties, setParties] = useState<Party[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setUserProfile(null);
        setBusinesses([]);
        setActiveBusinessIdState('');
        setParties([]);
        setItems([]);
        setInvoices([]);
        setExpenses([]);
        setPayments([]);
        return;
      }

      const userPath = `users/${firebaseUser.uid}`;
      try {
        const ref = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setUserProfile(data);
          setLangState(data.preferredLang || 'en');
          if (data.activeBusinessId) {
            setActiveBusinessIdState(data.activeBusinessId);
          }
        } else {
          const profile: UserProfile = cleanUndefined({
            uid: firebaseUser.uid,
            displayName: (firebaseUser.displayName || 'Business Owner').slice(0, 120),
            email: (firebaseUser.email || '').slice(0, 200),
            photoURL: firebaseUser.photoURL ? firebaseUser.photoURL.slice(0, 500) : undefined,
            preferredLang: 'en' as Language,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(ref, profile);
          setUserProfile(profile);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
    });
    return unsub;
  }, []);

  // Listen to user's businesses
  const uid = user?.uid ?? '';
  useEffect(() => {
    if (!authReady || !uid) return;
    const path = 'businesses';
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(25));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Business[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Business, 'id'>) }));
        setBusinesses(list);
        setActiveBusinessIdState((prev) => {
          if (prev && list.some((b) => b.id === prev)) return prev;
          return list[0]?.id ?? '';
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [authReady, uid]);

  // Listen to active business subcollections
  useEffect(() => {
    if (!authReady || !uid || !activeBusinessId) {
      setParties([]);
      setItems([]);
      setInvoices([]);
      setExpenses([]);
      setPayments([]);
      return;
    }

    setDataLoading(true);
    let pending = 5;
    const done = () => {
      pending -= 1;
      if (pending <= 0) setDataLoading(false);
    };

    const sub = <T extends { id: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
    ) => {
      const path = `businesses/${activeBusinessId}/${colName}`;
      const q = query(
        collection(db, 'businesses', activeBusinessId, colName),
        where('ownerId', '==', uid),
        where('businessId', '==', activeBusinessId),
        limit(200),
      );
      return onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
          setter(rows);
          done();
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, path);
        },
      );
    };

    const u1 = sub<Party>('parties', setParties);
    const u2 = sub<InventoryItem>('items', setItems);
    const u3 = sub<Invoice>('invoices', setInvoices);
    const u4 = sub<Expense>('expenses', setExpenses);
    const u5 = sub<Payment>('payments', setPayments);

    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
    };
  }, [authReady, uid, activeBusinessId]);

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) ?? null;

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const setLang = useCallback(
    async (nextLang: Language) => {
      setLangState(nextLang);
      if (!uid) return;
      const path = `users/${uid}`;
      try {
        await updateDoc(doc(db, 'users', uid), {
          preferredLang: nextLang,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [uid],
  );

  const setActiveBusinessId = useCallback(
    async (id: string) => {
      setActiveBusinessIdState(id);
      if (!uid) return;
      const path = `users/${uid}`;
      try {
        await updateDoc(doc(db, 'users', uid), {
          activeBusinessId: id,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [uid],
  );

  const createBusiness = useCallback(
    async (input: Omit<Business, 'id' | 'ownerId' | 'nextInvoiceNo' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) throw new Error('Not signed in');
      const bizId = makeDocId('biz');
      const path = `businesses/${bizId}`;
      const payload = cleanUndefined({
        ownerId: uid,
        name: input.name.trim().slice(0, FIELD_LIMITS.businessNameMax),
        gstin: input.gstin ? input.gstin.trim().toUpperCase().slice(0, 15) : undefined,
        pan: input.pan ? input.pan.trim().toUpperCase().slice(0, 10) : undefined,
        stateCode: input.stateCode,
        stateName: (input.stateName || getStateName(input.stateCode)).slice(0, 60),
        address: input.address ? input.address.trim().slice(0, FIELD_LIMITS.addressMax) : undefined,
        phone: input.phone ? input.phone.trim().slice(0, 20) : undefined,
        email: input.email ? input.email.trim().slice(0, 160) : undefined,
        invoicePrefix: (input.invoicePrefix || 'INV').trim().slice(0, 16),
        nextInvoiceNo: 1,
        upiId: input.upiId ? input.upiId.trim().slice(0, 100) : undefined,
        bankDetails: input.bankDetails ? input.bankDetails.trim().slice(0, 300) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      try {
        await setDoc(doc(db, 'businesses', bizId), payload);
        await setActiveBusinessId(bizId);
        return bizId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [uid, setActiveBusinessId],
  );

  const updateBusiness = useCallback(
    async (id: string, patch: Partial<Business>) => {
      const path = `businesses/${id}`;
      try {
        const cleanPatch = cleanUndefined({
          name: patch.name !== undefined ? patch.name.trim().slice(0, FIELD_LIMITS.businessNameMax) : undefined,
          gstin: patch.gstin !== undefined ? patch.gstin.trim().toUpperCase().slice(0, 15) : undefined,
          pan: patch.pan !== undefined ? patch.pan.trim().toUpperCase().slice(0, 10) : undefined,
          stateCode: patch.stateCode,
          stateName: patch.stateName !== undefined ? patch.stateName.slice(0, 60) : undefined,
          address: patch.address !== undefined ? patch.address.trim().slice(0, FIELD_LIMITS.addressMax) : undefined,
          phone: patch.phone !== undefined ? patch.phone.trim().slice(0, 20) : undefined,
          email: patch.email !== undefined ? patch.email.trim().slice(0, 160) : undefined,
          invoicePrefix: patch.invoicePrefix !== undefined ? patch.invoicePrefix.trim().slice(0, 16) : undefined,
          nextInvoiceNo: patch.nextInvoiceNo,
          upiId: patch.upiId !== undefined ? patch.upiId.trim().slice(0, 100) : undefined,
          bankDetails: patch.bankDetails !== undefined ? patch.bankDetails.trim().slice(0, 300) : undefined,
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'businesses', id), cleanPatch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [],
  );

  const saveParty = useCallback(
    async (
      input: Omit<Party, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>,
      existingId?: string,
    ) => {
      if (!uid || !activeBusinessId) throw new Error('No active business');
      const id = existingId || makeDocId('pty');
      const path = `businesses/${activeBusinessId}/parties/${id}`;
      const base = cleanUndefined({
        name: input.name.trim().slice(0, FIELD_LIMITS.partyNameMax),
        type: input.type,
        phone: input.phone ? input.phone.trim().slice(0, 20) : undefined,
        email: input.email ? input.email.trim().slice(0, 160) : undefined,
        gstin: input.gstin ? input.gstin.trim().toUpperCase().slice(0, 15) : undefined,
        stateCode: input.stateCode,
        stateName: (input.stateName || getStateName(input.stateCode)).slice(0, 60),
        address: input.address ? input.address.trim().slice(0, FIELD_LIMITS.addressMax) : undefined,
        openingBalance: Number(input.openingBalance) || 0,
        currentBalance: Number(input.currentBalance) || 0,
        updatedAt: serverTimestamp(),
      });
      try {
        if (existingId) {
          await updateDoc(doc(db, 'businesses', activeBusinessId, 'parties', id), base);
        } else {
          await setDoc(doc(db, 'businesses', activeBusinessId, 'parties', id), {
            ...base,
            ownerId: uid,
            businessId: activeBusinessId,
            createdAt: serverTimestamp(),
          });
        }
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [uid, activeBusinessId],
  );

  const deleteParty = useCallback(
    async (id: string) => {
      if (!activeBusinessId) return;
      const path = `businesses/${activeBusinessId}/parties/${id}`;
      try {
        await deleteDoc(doc(db, 'businesses', activeBusinessId, 'parties', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [activeBusinessId],
  );

  const saveItem = useCallback(
    async (
      input: Omit<InventoryItem, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>,
      existingId?: string,
    ) => {
      if (!uid || !activeBusinessId) throw new Error('No active business');
      const id = existingId || makeDocId('itm');
      const path = `businesses/${activeBusinessId}/items/${id}`;
      const base = cleanUndefined({
        name: input.name.trim().slice(0, FIELD_LIMITS.itemNameMax),
        sku: input.sku ? input.sku.trim().slice(0, 64) : undefined,
        barcode: input.barcode ? input.barcode.trim().slice(0, 64) : undefined,
        hsnCode: input.hsnCode ? input.hsnCode.trim().slice(0, 16) : undefined,
        unit: (input.unit || 'PCS').trim().slice(0, 20),
        category: input.category ? input.category.trim().slice(0, 60) : undefined,
        salePrice: Math.max(0, Number(input.salePrice) || 0),
        purchasePrice: Math.max(0, Number(input.purchasePrice) || 0),
        gstRate: Math.min(28, Math.max(0, Number(input.gstRate) || 0)),
        stockQty: Number(input.stockQty) || 0,
        lowStockThreshold: Math.max(0, Number(input.lowStockThreshold) || 0),
        updatedAt: serverTimestamp(),
      });
      try {
        if (existingId) {
          await updateDoc(doc(db, 'businesses', activeBusinessId, 'items', id), base);
        } else {
          await setDoc(doc(db, 'businesses', activeBusinessId, 'items', id), {
            ...base,
            ownerId: uid,
            businessId: activeBusinessId,
            createdAt: serverTimestamp(),
          });
        }
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [uid, activeBusinessId],
  );

  const deleteItem = useCallback(
    async (id: string) => {
      if (!activeBusinessId) return;
      const path = `businesses/${activeBusinessId}/items/${id}`;
      try {
        await deleteDoc(doc(db, 'businesses', activeBusinessId, 'items', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [activeBusinessId],
  );

  const createInvoiceWithSideEffects = useCallback(
    async (input: Omit<Invoice, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>) => {
      if (!uid || !activeBusinessId || !activeBusiness) throw new Error('No active business');
      const invId = makeDocId('inv');
      const path = `businesses/${activeBusinessId}/invoices/${invId}`;
      const batch = writeBatch(db);

      const invPayload = cleanUndefined({
        ownerId: uid,
        businessId: activeBusinessId,
        docType: input.docType,
        invoiceNumber: input.invoiceNumber.trim().slice(0, 40),
        invoiceDate: input.invoiceDate,
        dueDate: input.dueDate ? input.dueDate.slice(0, 10) : undefined,
        partyId: input.partyId,
        partyName: input.partyName.trim().slice(0, FIELD_LIMITS.partyNameMax),
        partyPhone: input.partyPhone ? input.partyPhone.trim().slice(0, 20) : undefined,
        partyGstin: input.partyGstin ? input.partyGstin.trim().toUpperCase().slice(0, 15) : undefined,
        placeOfSupplyStateCode: input.placeOfSupplyStateCode,
        isInterState: Boolean(input.isInterState),
        lineItems: input.lineItems.slice(0, FIELD_LIMITS.maxLineItems),
        subtotal: round2(input.subtotal),
        discountTotal: round2(input.discountTotal),
        cgstTotal: round2(input.cgstTotal),
        sgstTotal: round2(input.sgstTotal),
        igstTotal: round2(input.igstTotal),
        taxTotal: round2(input.taxTotal),
        roundOff: round2(input.roundOff),
        grandTotal: round2(input.grandTotal),
        paidAmount: round2(input.paidAmount),
        balanceDue: round2(input.balanceDue),
        status: input.status,
        paymentMode: input.paymentMode,
        notes: input.notes ? input.notes.trim().slice(0, FIELD_LIMITS.notesMax) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'businesses', activeBusinessId, 'invoices', invId), invPayload);

      if (input.docType === 'sale') {
        batch.update(doc(db, 'businesses', activeBusinessId), {
          nextInvoiceNo: (activeBusiness.nextInvoiceNo || 1) + 1,
          updatedAt: serverTimestamp(),
        });
      }

      if (input.docType !== 'estimate') {
        // Update inventory stock quantities
        const deltaMap = new Map<string, number>();
        for (const li of input.lineItems) {
          if (li.itemId) {
            const prev = deltaMap.get(li.itemId) ?? 0;
            deltaMap.set(li.itemId, prev + (input.docType === 'sale' ? -li.qty : li.qty));
          }
        }
        for (const [itemId, delta] of deltaMap.entries()) {
          const item = items.find((i) => i.id === itemId);
          if (item) {
            batch.update(doc(db, 'businesses', activeBusinessId, 'items', itemId), {
              stockQty: round2(item.stockQty + delta),
              updatedAt: serverTimestamp(),
            });
          }
        }

        // Update party balance
        const party = parties.find((p) => p.id === input.partyId);
        if (party && input.balanceDue !== 0) {
          const balDelta = input.docType === 'sale' ? input.balanceDue : -input.balanceDue;
          batch.update(doc(db, 'businesses', activeBusinessId, 'parties', party.id), {
            currentBalance: round2(party.currentBalance + balDelta),
            updatedAt: serverTimestamp(),
          });
        }

        // Record initial payment if paidAmount > 0
        if (input.paidAmount > 0) {
          const payId = makeDocId('pay');
          batch.set(doc(db, 'businesses', activeBusinessId, 'payments', payId), {
            ownerId: uid,
            businessId: activeBusinessId,
            partyId: input.partyId,
            partyName: input.partyName.trim().slice(0, FIELD_LIMITS.partyNameMax),
            invoiceId: invId,
            invoiceNumber: input.invoiceNumber.trim().slice(0, 40),
            type: input.docType === 'sale' ? 'in' : 'out',
            amount: round2(input.paidAmount),
            paymentDate: input.invoiceDate,
            mode: input.paymentMode === 'credit' ? 'cash' : input.paymentMode,
            notes: `Against ${input.invoiceNumber}`,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
        return invId;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [uid, activeBusinessId, activeBusiness, items, parties],
  );

  const convertEstimateToSale = useCallback(
    async (estimate: Invoice) => {
      if (!activeBusinessId || !activeBusiness) return;
      const path = `businesses/${activeBusinessId}/invoices/${estimate.id}`;
      const newNo = `${activeBusiness.invoicePrefix}-${String(activeBusiness.nextInvoiceNo).padStart(4, '0')}`;
      const batch = writeBatch(db);
      batch.update(doc(db, 'businesses', activeBusinessId, 'invoices', estimate.id), {
        docType: 'sale',
        invoiceNumber: newNo,
        invoiceDate: todayISO(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'businesses', activeBusinessId), {
        nextInvoiceNo: (activeBusiness.nextInvoiceNo || 1) + 1,
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [activeBusinessId, activeBusiness],
  );

  const deleteInvoice = useCallback(
    async (id: string) => {
      if (!activeBusinessId) return;
      const path = `businesses/${activeBusinessId}/invoices/${id}`;
      try {
        await deleteDoc(doc(db, 'businesses', activeBusinessId, 'invoices', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [activeBusinessId],
  );

  const saveExpense = useCallback(
    async (
      input: Omit<Expense, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>,
      existingId?: string,
    ) => {
      if (!uid || !activeBusinessId) throw new Error('No active business');
      const id = existingId || makeDocId('exp');
      const path = `businesses/${activeBusinessId}/expenses/${id}`;
      const base = cleanUndefined({
        title: input.title.trim().slice(0, 160),
        category: input.category.trim().slice(0, 60),
        amount: Math.max(0, round2(Number(input.amount) || 0)),
        gstAmount: Math.max(0, round2(Number(input.gstAmount) || 0)),
        itcEligible: Boolean(input.itcEligible),
        expenseDate: input.expenseDate,
        paymentMode: input.paymentMode,
        vendorName: input.vendorName ? input.vendorName.trim().slice(0, 140) : undefined,
        notes: input.notes ? input.notes.trim().slice(0, 400) : undefined,
        aiCategorized: Boolean(input.aiCategorized),
        updatedAt: serverTimestamp(),
      });
      try {
        if (existingId) {
          await updateDoc(doc(db, 'businesses', activeBusinessId, 'expenses', id), base);
        } else {
          await setDoc(doc(db, 'businesses', activeBusinessId, 'expenses', id), {
            ...base,
            ownerId: uid,
            businessId: activeBusinessId,
            createdAt: serverTimestamp(),
          });
        }
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
      }
    },
    [uid, activeBusinessId],
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      if (!activeBusinessId) return;
      const path = `businesses/${activeBusinessId}/expenses/${id}`;
      try {
        await deleteDoc(doc(db, 'businesses', activeBusinessId, 'expenses', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [activeBusinessId],
  );

  const recordPayment = useCallback(
    async (input: {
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
    }) => {
      if (!uid || !activeBusinessId) throw new Error('No active business');
      const payId = makeDocId('pay');
      const path = `businesses/${activeBusinessId}/payments/${payId}`;
      const amt = round2(Math.max(0.01, Number(input.amount) || 0));
      const batch = writeBatch(db);

      batch.set(
        doc(db, 'businesses', activeBusinessId, 'payments', payId),
        cleanUndefined({
          ownerId: uid,
          businessId: activeBusinessId,
          partyId: input.partyId,
          partyName: input.partyName.trim().slice(0, FIELD_LIMITS.partyNameMax),
          invoiceId: input.invoiceId || undefined,
          invoiceNumber: input.invoiceNumber || undefined,
          type: input.type,
          amount: amt,
          paymentDate: input.paymentDate,
          mode: input.mode,
          reference: input.reference ? input.reference.trim().slice(0, 100) : undefined,
          notes: input.notes ? input.notes.trim().slice(0, 300) : undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );

      // Update invoice status if linked
      if (input.invoiceId) {
        const inv = invoices.find((i) => i.id === input.invoiceId);
        if (inv && inv.status !== 'paid') {
          const newPaid = round2(inv.paidAmount + amt);
          const newDue = round2(Math.max(0, inv.grandTotal - newPaid));
          const newStatus = newDue <= 0 ? 'paid' : 'partial';
          batch.update(doc(db, 'businesses', activeBusinessId, 'invoices', inv.id), {
            paidAmount: newPaid,
            balanceDue: newDue,
            status: newStatus,
            updatedAt: serverTimestamp(),
          });
        }
      }

      // Update party balance
      const party = parties.find((p) => p.id === input.partyId);
      if (party) {
        const delta = input.type === 'in' ? -amt : amt;
        batch.update(doc(db, 'businesses', activeBusinessId, 'parties', party.id), {
          currentBalance: round2(party.currentBalance + delta),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [uid, activeBusinessId, invoices, parties],
  );

  const seedSampleBusinessData = useCallback(async () => {
    if (!uid || seeding) return;
    setSeeding(true);
    try {
      const bizId = makeDocId('biz');
      await setDoc(doc(db, 'businesses', bizId), {
        ownerId: uid,
        name: 'Bharat Electronics & Traders',
        gstin: '27AABCB1234F1Z5',
        pan: 'AABCB1234F',
        stateCode: '27',
        stateName: 'Maharashtra',
        address: 'Shop 14, Lamington Road, Grant Road East, Mumbai 400007',
        phone: '9820411223',
        email: 'billing@bharatelectronics.in',
        invoicePrefix: 'BET',
        nextInvoiceNo: 4,
        upiId: 'bharatelectronics@okicici',
        bankDetails: 'HDFC Bank · A/C 50200044118920 · IFSC HDFC0000240',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      const today = todayISO();

      const p1 = makeDocId('pty');
      const p2 = makeDocId('pty');
      const p3 = makeDocId('pty');
      const p4 = makeDocId('pty');

      batch.set(doc(db, 'businesses', bizId, 'parties', p1), {
        ownerId: uid,
        businessId: bizId,
        name: 'Aarav Retail Enterprises',
        type: 'customer',
        phone: '9819055441',
        gstin: '27AAACA8821D1Z2',
        stateCode: '27',
        stateName: 'Maharashtra',
        address: 'Andheri West, Mumbai',
        openingBalance: 0,
        currentBalance: 14160,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'parties', p2), {
        ownerId: uid,
        businessId: bizId,
        name: 'Narmada Digital Solutions',
        type: 'customer',
        phone: '9825099112',
        gstin: '24AAACN4412K1Z8',
        stateCode: '24',
        stateName: 'Gujarat',
        address: 'CG Road, Ahmedabad',
        openingBalance: 0,
        currentBalance: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'parties', p3), {
        ownerId: uid,
        businessId: bizId,
        name: 'Kaveri Wholesale Distributors',
        type: 'supplier',
        phone: '9845022334',
        gstin: '29AAACK7731P1Z1',
        stateCode: '29',
        stateName: 'Karnataka',
        address: 'SP Road, Bengaluru',
        openingBalance: 0,
        currentBalance: -18000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'parties', p4), {
        ownerId: uid,
        businessId: bizId,
        name: 'Walk-in Cash Customer',
        type: 'customer',
        stateCode: '27',
        stateName: 'Maharashtra',
        openingBalance: 0,
        currentBalance: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const i1 = makeDocId('itm');
      const i2 = makeDocId('itm');
      const i3 = makeDocId('itm');
      const i4 = makeDocId('itm');
      const i5 = makeDocId('itm');

      batch.set(doc(db, 'businesses', bizId, 'items', i1), {
        ownerId: uid,
        businessId: bizId,
        name: 'Logitech Wireless Mouse M235',
        sku: 'SKU-MSE-235',
        barcode: '8901234500011',
        hsnCode: '8471',
        unit: 'PCS',
        category: 'Peripherals',
        salePrice: 950,
        purchasePrice: 680,
        gstRate: 18,
        stockQty: 42,
        lowStockThreshold: 10,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'items', i2), {
        ownerId: uid,
        businessId: bizId,
        name: 'USB-C 6-in-1 Multiport Hub',
        sku: 'SKU-HUB-06',
        barcode: '8901234500028',
        hsnCode: '8471',
        unit: 'PCS',
        category: 'Accessories',
        salePrice: 1850,
        purchasePrice: 1320,
        gstRate: 18,
        stockQty: 6,
        lowStockThreshold: 10,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'items', i3), {
        ownerId: uid,
        businessId: bizId,
        name: 'APC Back-UPS 600VA',
        sku: 'SKU-UPS-600',
        barcode: '8901234500035',
        hsnCode: '8504',
        unit: 'PCS',
        category: 'Power',
        salePrice: 3200,
        purchasePrice: 2550,
        gstRate: 18,
        stockQty: 4,
        lowStockThreshold: 8,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'items', i4), {
        ownerId: uid,
        businessId: bizId,
        name: 'Thermal Billing Paper Roll 80mm (Pack of 10)',
        sku: 'SKU-PPR-80',
        barcode: '8901234500042',
        hsnCode: '4811',
        unit: 'BOX',
        category: 'Consumables',
        salePrice: 540,
        purchasePrice: 380,
        gstRate: 12,
        stockQty: 28,
        lowStockThreshold: 12,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'items', i5), {
        ownerId: uid,
        businessId: bizId,
        name: '24-inch IPS Office Monitor',
        sku: 'SKU-MON-24',
        barcode: '8901234500059',
        hsnCode: '8528',
        unit: 'PCS',
        category: 'Displays',
        salePrice: 9800,
        purchasePrice: 7900,
        gstRate: 18,
        stockQty: 11,
        lowStockThreshold: 5,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const inv1 = makeDocId('inv');
      const inv2 = makeDocId('inv');
      const inv3 = makeDocId('inv');

      batch.set(doc(db, 'businesses', bizId, 'invoices', inv1), {
        ownerId: uid,
        businessId: bizId,
        docType: 'sale',
        invoiceNumber: 'BET-0001',
        invoiceDate: addDaysISO(today, -12),
        dueDate: addDaysISO(today, -2),
        partyId: p1,
        partyName: 'Aarav Retail Enterprises',
        partyPhone: '9819055441',
        partyGstin: '27AAACA8821D1Z2',
        placeOfSupplyStateCode: '27',
        isInterState: false,
        lineItems: [
          {
            itemId: i1,
            name: 'Logitech Wireless Mouse M235',
            hsnCode: '8471',
            qty: 10,
            unit: 'PCS',
            rate: 950,
            discountPct: 0,
            gstRate: 18,
            taxableAmount: 9500,
            cgst: 855,
            sgst: 855,
            igst: 0,
            total: 11210,
          },
          {
            itemId: i4,
            name: 'Thermal Billing Paper Roll 80mm (Pack of 10)',
            hsnCode: '4811',
            qty: 5,
            unit: 'BOX',
            rate: 540,
            discountPct: 0,
            gstRate: 12,
            taxableAmount: 2700,
            cgst: 162,
            sgst: 162,
            igst: 0,
            total: 3024,
          },
        ],
        subtotal: 12200,
        discountTotal: 0,
        cgstTotal: 1017,
        sgstTotal: 1017,
        igstTotal: 0,
        taxTotal: 2034,
        roundOff: 0,
        grandTotal: 14234,
        paidAmount: 0,
        balanceDue: 14234,
        status: 'overdue',
        paymentMode: 'credit',
        notes: 'Deliver to Andheri branch',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'businesses', bizId, 'invoices', inv2), {
        ownerId: uid,
        businessId: bizId,
        docType: 'sale',
        invoiceNumber: 'BET-0002',
        invoiceDate: addDaysISO(today, -3),
        dueDate: addDaysISO(today, 12),
        partyId: p2,
        partyName: 'Narmada Digital Solutions',
        partyPhone: '9825099112',
        partyGstin: '24AAACN4412K1Z8',
        placeOfSupplyStateCode: '24',
        isInterState: true,
        lineItems: [
          {
            itemId: i5,
            name: '24-inch IPS Office Monitor',
            hsnCode: '8528',
            qty: 3,
            unit: 'PCS',
            rate: 9800,
            discountPct: 0,
            gstRate: 18,
            taxableAmount: 29400,
            cgst: 0,
            sgst: 0,
            igst: 5292,
            total: 34692,
          },
        ],
        subtotal: 29400,
        discountTotal: 0,
        cgstTotal: 0,
        sgstTotal: 0,
        igstTotal: 5292,
        taxTotal: 5292,
        roundOff: 0,
        grandTotal: 34692,
        paidAmount: 34692,
        balanceDue: 0,
        status: 'paid',
        paymentMode: 'upi',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'businesses', bizId, 'invoices', inv3), {
        ownerId: uid,
        businessId: bizId,
        docType: 'purchase',
        invoiceNumber: 'KWD-8841',
        invoiceDate: addDaysISO(today, -6),
        dueDate: addDaysISO(today, 15),
        partyId: p3,
        partyName: 'Kaveri Wholesale Distributors',
        partyPhone: '9845022334',
        partyGstin: '29AAACK7731P1Z1',
        placeOfSupplyStateCode: '29',
        isInterState: true,
        lineItems: [
          {
            itemId: i2,
            name: 'USB-C 6-in-1 Multiport Hub',
            hsnCode: '8471',
            qty: 12,
            unit: 'PCS',
            rate: 1320,
            discountPct: 0,
            gstRate: 18,
            taxableAmount: 15840,
            cgst: 0,
            sgst: 0,
            igst: 2851.2,
            total: 18691.2,
          },
        ],
        subtotal: 15840,
        discountTotal: 0,
        cgstTotal: 0,
        sgstTotal: 0,
        igstTotal: 2851.2,
        taxTotal: 2851.2,
        roundOff: -0.2,
        grandTotal: 18691,
        paidAmount: 691,
        balanceDue: 18000,
        status: 'partial',
        paymentMode: 'bank',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const e1 = makeDocId('exp');
      const e2 = makeDocId('exp');
      const e3 = makeDocId('exp');

      batch.set(doc(db, 'businesses', bizId, 'expenses', e1), {
        ownerId: uid,
        businessId: bizId,
        title: 'Showroom Monthly Rent - Lamington Road',
        category: 'Rent',
        amount: 24000,
        gstAmount: 0,
        itcEligible: false,
        expenseDate: addDaysISO(today, -10),
        paymentMode: 'bank',
        vendorName: 'Patel Commercial Properties',
        aiCategorized: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'expenses', e2), {
        ownerId: uid,
        businessId: bizId,
        title: 'BlueDart Courier Dispatch Charges',
        category: 'Logistics',
        amount: 2360,
        gstAmount: 360,
        itcEligible: true,
        expenseDate: addDaysISO(today, -4),
        paymentMode: 'upi',
        vendorName: 'BlueDart Express',
        aiCategorized: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'businesses', bizId, 'expenses', e3), {
        ownerId: uid,
        businessId: bizId,
        title: 'Electricity & Fiber Broadband',
        category: 'Utilities',
        amount: 4130,
        gstAmount: 630,
        itcEligible: true,
        expenseDate: addDaysISO(today, -2),
        paymentMode: 'upi',
        vendorName: 'BEST & Tata Fiber',
        aiCategorized: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const pay1 = makeDocId('pay');
      batch.set(doc(db, 'businesses', bizId, 'payments', pay1), {
        ownerId: uid,
        businessId: bizId,
        partyId: p2,
        partyName: 'Narmada Digital Solutions',
        invoiceId: inv2,
        invoiceNumber: 'BET-0002',
        type: 'in',
        amount: 34692,
        paymentDate: addDaysISO(today, -3),
        mode: 'upi',
        reference: 'UPI/432910884',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      await setActiveBusinessId(bizId);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'businesses/seed');
    } finally {
      setSeeding(false);
    }
  }, [uid, seeding, setActiveBusinessId]);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        userProfile,
        lang,
        setLang,
        signInWithGoogle,
        logout,
        businesses,
        activeBusiness,
        setActiveBusinessId,
        parties,
        items,
        invoices,
        expenses,
        payments,
        dataLoading,
        createBusiness,
        updateBusiness,
        saveParty,
        deleteParty,
        saveItem,
        deleteItem,
        createInvoiceWithSideEffects,
        convertEstimateToSale,
        deleteInvoice,
        saveExpense,
        deleteExpense,
        recordPayment,
        seedSampleBusinessData,
        seeding,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}
