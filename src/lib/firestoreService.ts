import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  Business,
  Customer,
  DataSource,
  Language,
  PaymentMethod,
  Product,
  UserProfile,
} from '../types/business';
import { getOffsetIsoDate, getTodayIsoDate } from './translations';

const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const TIME_PATTERN = /^[0-2][0-9]:[0-5][0-9]$/;

export function makeSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 16) || 'doc';
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const id = `${cleanPrefix}_${rand}`;
  return ID_PATTERN.test(id) ? id.slice(0, 128) : `doc_${Date.now()}`;
}

function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Authentication required. Please sign in.');
  }
  return uid;
}

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const userRef = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: params.uid,
      email: clampStr(params.email || 'user@example.com', 200),
      displayName: clampStr(params.displayName || 'Business Owner', 100),
      preferredLanguage: 'en',
      activeBusinessId: '',
      voiceResponseEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'preferredLanguage' | 'activeBusinessId' | 'voiceResponseEnabled'>>
): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.displayName !== undefined) {
    payload.displayName = clampStr(updates.displayName, 100) || 'Business Owner';
  }
  if (updates.preferredLanguage !== undefined) {
    payload.preferredLanguage = updates.preferredLanguage;
  }
  if (updates.activeBusinessId !== undefined) {
    payload.activeBusinessId = clampStr(updates.activeBusinessId, 128);
  }
  if (updates.voiceResponseEnabled !== undefined) {
    payload.voiceResponseEnabled = Boolean(updates.voiceResponseEnabled);
  }

  try {
    await updateDoc(userRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createBusinessAccount(params: {
  name: string;
  businessType: string;
  defaultLanguage: Language;
  includeDemoData: boolean;
}): Promise<Business> {
  const uid = requireUid();
  const businessId = makeSafeId('biz');
  const bizRef = doc(db, 'businesses', businessId);
  const cleanName = clampStr(params.name, 120);
  const cleanType = clampStr(params.businessType, 80) || 'Retail Store';
  if (!cleanName) {
    throw new Error('Business name is required.');
  }

  const businessDoc: Business = {
    id: businessId,
    ownerId: uid,
    userId: uid,
    name: cleanName,
    businessType: cleanType,
    currency: 'INR',
    defaultLanguage: params.defaultLanguage,
    isDemo: params.includeDemoData,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(bizRef, businessDoc);
    await updateUserPreferences(uid, {
      activeBusinessId: businessId,
      preferredLanguage: params.defaultLanguage,
    });

    if (params.includeDemoData) {
      await seedDemoDataForBusiness(businessId, uid);
    }

    return businessDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}`);
  }
}

export async function seedDemoDataForBusiness(businessId: string, uid: string): Promise<void> {
  const batch = writeBatch(db);
  const today = getTodayIsoDate();
  const yesterday = getOffsetIsoDate(-1);
  const twoDaysAgo = getOffsetIsoDate(-2);
  const threeDaysAgo = getOffsetIsoDate(-3);
  const tomorrow = getOffsetIsoDate(1);

  // Sample Products
  const demoProducts = [
    { name: 'Sona Masoori Rice (25kg)', unit: 'packets', quantity: 24, minStockLevel: 10, unitPrice: 1250, category: 'Grains' },
    { name: 'Sunflower Cooking Oil (1L)', unit: 'bottles', quantity: 6, minStockLevel: 12, unitPrice: 145, category: 'Oils' },
    { name: 'Toor Dal (1kg)', unit: 'packets', quantity: 35, minStockLevel: 10, unitPrice: 165, category: 'Pulses' },
    { name: 'Tata Salt (1kg)', unit: 'packets', quantity: 4, minStockLevel: 15, unitPrice: 28, category: 'Essentials' },
    { name: 'Filter Coffee Powder (500g)', unit: 'packs', quantity: 18, minStockLevel: 8, unitPrice: 240, category: 'Beverages' },
  ];

  for (const p of demoProducts) {
    const prodId = makeSafeId('prod');
    batch.set(doc(db, 'products', prodId), {
      id: prodId,
      businessId,
      userId: uid,
      name: p.name,
      nameLower: p.name.toLowerCase(),
      unit: p.unit,
      quantity: p.quantity,
      minStockLevel: p.minStockLevel,
      unitPrice: p.unitPrice,
      category: p.category,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const invTxId = makeSafeId('itx');
    batch.set(doc(db, 'inventory_transactions', invTxId), {
      id: invTxId,
      businessId,
      userId: uid,
      productId: prodId,
      productName: p.name,
      type: 'add',
      quantityDelta: p.quantity,
      resultingQuantity: p.quantity,
      note: 'Opening sample stock',
      source: 'demo',
      clientRequestId: makeSafeId('req'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Sample Customers
  const rameshId = makeSafeId('cust');
  batch.set(doc(db, 'customers', rameshId), {
    id: rameshId,
    businessId,
    userId: uid,
    name: 'Ramesh Kumar',
    nameLower: 'ramesh kumar',
    phone: '+91 98480 11223',
    notes: 'Regular monthly account',
    totalCredit: 2400,
    totalRepaid: 900,
    outstandingBalance: 1500,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const lakshmiId = makeSafeId('cust');
  batch.set(doc(db, 'customers', lakshmiId), {
    id: lakshmiId,
    businessId,
    userId: uid,
    name: 'Lakshmi Devi',
    nameLower: 'lakshmi devi',
    phone: '+91 97012 44556',
    notes: 'Neighborhood catering orders',
    totalCredit: 3200,
    totalRepaid: 2000,
    outstandingBalance: 1200,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const creditTx1 = makeSafeId('ctx');
  batch.set(doc(db, 'credit_transactions', creditTx1), {
    id: creditTx1,
    businessId,
    userId: uid,
    customerId: rameshId,
    customerName: 'Ramesh Kumar',
    type: 'credit',
    amount: 2400,
    note: 'Monthly provisions credit (sample)',
    transactionDate: twoDaysAgo,
    source: 'demo',
    clientRequestId: makeSafeId('req'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const creditTx2 = makeSafeId('ctx');
  batch.set(doc(db, 'credit_transactions', creditTx2), {
    id: creditTx2,
    businessId,
    userId: uid,
    customerId: rameshId,
    customerName: 'Ramesh Kumar',
    type: 'repayment',
    amount: 900,
    note: 'UPI partial repayment (sample)',
    transactionDate: yesterday,
    source: 'demo',
    clientRequestId: makeSafeId('req'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const creditTx3 = makeSafeId('ctx');
  batch.set(doc(db, 'credit_transactions', creditTx3), {
    id: creditTx3,
    businessId,
    userId: uid,
    customerId: lakshmiId,
    customerName: 'Lakshmi Devi',
    type: 'credit',
    amount: 3200,
    note: 'Bulk catering supplies (sample)',
    transactionDate: threeDaysAgo,
    source: 'demo',
    clientRequestId: makeSafeId('req'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const creditTx4 = makeSafeId('ctx');
  batch.set(doc(db, 'credit_transactions', creditTx4), {
    id: creditTx4,
    businessId,
    userId: uid,
    customerId: lakshmiId,
    customerName: 'Lakshmi Devi',
    type: 'repayment',
    amount: 2000,
    note: 'Bank transfer repayment (sample)',
    transactionDate: yesterday,
    source: 'demo',
    clientRequestId: makeSafeId('req'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Sample Sales
  const demoSales = [
    { amount: 3450, description: 'Morning counter sales (Rice & Pulses)', productName: 'Sona Masoori Rice (25kg)', quantity: 2, paymentMethod: 'upi' as PaymentMethod, saleDate: today },
    { amount: 1850, description: 'Retail grocery bill', productName: 'Toor Dal (1kg)', quantity: 5, paymentMethod: 'cash' as PaymentMethod, saleDate: today },
    { amount: 6200, description: 'Daily counter total', productName: 'Sunflower Cooking Oil (1L)', quantity: 10, paymentMethod: 'upi' as PaymentMethod, saleDate: yesterday },
    { amount: 4950, description: 'Daily counter sales', productName: 'Filter Coffee Powder (500g)', quantity: 6, paymentMethod: 'cash' as PaymentMethod, saleDate: twoDaysAgo },
    { amount: 5400, description: 'Wholesale rice bags', productName: 'Sona Masoori Rice (25kg)', quantity: 4, paymentMethod: 'card' as PaymentMethod, saleDate: threeDaysAgo },
  ];

  for (const s of demoSales) {
    const saleId = makeSafeId('sale');
    batch.set(doc(db, 'sales', saleId), {
      id: saleId,
      businessId,
      userId: uid,
      amount: s.amount,
      description: s.description,
      productName: s.productName,
      quantity: s.quantity,
      paymentMethod: s.paymentMethod,
      saleDate: s.saleDate,
      source: 'demo',
      clientRequestId: makeSafeId('req'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Sample Reminders
  const remId = makeSafeId('rem');
  batch.set(doc(db, 'reminders', remId), {
    id: remId,
    businessId,
    userId: uid,
    title: 'Restock Sunflower Cooking Oil & Tata Salt from wholesale market',
    dueDate: tomorrow,
    dueTime: '09:30',
    status: 'pending',
    source: 'demo',
    clientRequestId: makeSafeId('req'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'demo_seed');
  }
}

export async function updateBusinessProfile(
  businessId: string,
  updates: { name: string; businessType: string; defaultLanguage: Language }
): Promise<void> {
  const ref = doc(db, 'businesses', businessId);
  try {
    await updateDoc(ref, {
      name: clampStr(updates.name, 120) || 'My Business',
      businessType: clampStr(updates.businessType, 80) || 'Retail Store',
      defaultLanguage: updates.defaultLanguage,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function recordSale(params: {
  businessId: string;
  amount: number;
  description: string;
  productName?: string;
  quantity?: number;
  paymentMethod?: PaymentMethod;
  saleDate?: string;
  source: DataSource;
  clientRequestId?: string;
}): Promise<{ id: string; duplicate: boolean }> {
  const uid = requireUid();
  const amount = clampNum(params.amount, 0, 100000000);
  if (amount <= 0) {
    throw new Error('Sale amount must be greater than ₹0.');
  }

  const description = clampStr(params.description || 'Daily sales entry', 300);
  const productName = clampStr(params.productName || '', 120);
  const quantity = clampNum(params.quantity || 0, 0, 10000000);
  const paymentMethod: PaymentMethod = params.paymentMethod || 'cash';
  const saleDate =
    params.saleDate && DATE_PATTERN.test(params.saleDate) ? params.saleDate : getTodayIsoDate();
  const clientRequestId = clampStr(params.clientRequestId || makeSafeId('req'), 120);
  const idempotencyId = `${params.businessId}_${clientRequestId}`.slice(0, 128);
  const saleId = makeSafeId('sale');

  try {
    const result = await runTransaction(db, async (tx) => {
      const idemRef = doc(db, 'idempotency_keys', idempotencyId);
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        return { id: '', duplicate: true };
      }

      tx.set(idemRef, {
        id: idempotencyId,
        businessId: params.businessId,
        userId: uid,
        actionType: 'record_sale',
        createdAt: serverTimestamp(),
      });

      const saleRef = doc(db, 'sales', saleId);
      tx.set(saleRef, {
        id: saleId,
        businessId: params.businessId,
        userId: uid,
        amount,
        description,
        productName,
        quantity,
        paymentMethod,
        saleDate,
        source: params.source,
        clientRequestId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { id: saleId, duplicate: false };
    });

    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sales/${saleId}`);
  }
}

export async function updateSaleEntry(
  saleId: string,
  updates: {
    amount: number;
    description: string;
    productName: string;
    quantity: number;
    paymentMethod: PaymentMethod;
    saleDate: string;
  }
): Promise<void> {
  const amount = clampNum(updates.amount, 0, 100000000);
  if (amount <= 0) throw new Error('Amount must be greater than ₹0.');
  const saleDate = DATE_PATTERN.test(updates.saleDate) ? updates.saleDate : getTodayIsoDate();

  try {
    await updateDoc(doc(db, 'sales', saleId), {
      amount,
      description: clampStr(updates.description, 300) || 'Sale entry',
      productName: clampStr(updates.productName, 120),
      quantity: clampNum(updates.quantity, 0, 10000000),
      paymentMethod: updates.paymentMethod,
      saleDate,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sales/${saleId}`);
  }
}

export async function deleteSaleEntry(saleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sales', saleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sales/${saleId}`);
  }
}

export async function addCustomerRecord(params: {
  businessId: string;
  name: string;
  phone?: string;
  notes?: string;
}): Promise<string> {
  const uid = requireUid();
  const name = clampStr(params.name, 120);
  if (!name) throw new Error('Customer name is required.');
  const customerId = makeSafeId('cust');

  try {
    await setDoc(doc(db, 'customers', customerId), {
      id: customerId,
      businessId: params.businessId,
      userId: uid,
      name,
      nameLower: name.toLowerCase(),
      phone: clampStr(params.phone || '', 30),
      notes: clampStr(params.notes || '', 300),
      totalCredit: 0,
      totalRepaid: 0,
      outstandingBalance: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return customerId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `customers/${customerId}`);
  }
}

export async function updateCustomerRecord(
  customerId: string,
  updates: { name: string; phone: string; notes: string }
): Promise<void> {
  const name = clampStr(updates.name, 120);
  if (!name) throw new Error('Customer name is required.');
  try {
    await updateDoc(doc(db, 'customers', customerId), {
      name,
      nameLower: name.toLowerCase(),
      phone: clampStr(updates.phone, 30),
      notes: clampStr(updates.notes, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `customers/${customerId}`);
  }
}

export async function recordCustomerCreditTransaction(params: {
  businessId: string;
  customerId?: string;
  customerName: string;
  type: 'credit' | 'repayment';
  amount: number;
  note?: string;
  transactionDate?: string;
  source: DataSource;
  clientRequestId?: string;
  existingCustomers?: Customer[];
}): Promise<{ id: string; customerId: string; duplicate: boolean }> {
  const uid = requireUid();
  const amount = clampNum(params.amount, 0, 100000000);
  if (amount <= 0) {
    throw new Error('Amount must be greater than ₹0.');
  }

  const cleanName = clampStr(params.customerName, 120);
  if (!cleanName) {
    throw new Error('Customer name is required.');
  }

  // Find matching existing customer if customerId not explicitly provided
  let targetCustomerId = params.customerId || '';
  if (!targetCustomerId && params.existingCustomers) {
    const lower = cleanName.toLowerCase();
    const exact = params.existingCustomers.find((c) => c.nameLower === lower);
    const partial =
      exact ||
      params.existingCustomers.find(
        (c) => c.nameLower.includes(lower) || lower.includes(c.nameLower)
      );
    if (partial) {
      targetCustomerId = partial.id;
    }
  }

  if (!targetCustomerId) {
    // Also check Firestore directly in case local list missed it
    const qSnap = await getDocs(
      query(
        collection(db, 'customers'),
        where('userId', '==', uid),
        where('businessId', '==', params.businessId)
      )
    );
    const lower = cleanName.toLowerCase();
    const docsData = qSnap.docs.map((d) => ({ id: d.id, data: d.data() as Customer }));
    const matchDoc =
      docsData.find((d) => d.data.nameLower === lower) ||
      docsData.find((d) => d.data.nameLower.includes(lower) || lower.includes(d.data.nameLower));
    if (matchDoc) {
      targetCustomerId = matchDoc.id;
    }
  }

  const isNewCustomer = !targetCustomerId;
  if (!targetCustomerId) {
    targetCustomerId = makeSafeId('cust');
  }

  const txId = makeSafeId('ctx');
  const clientRequestId = clampStr(params.clientRequestId || makeSafeId('req'), 120);
  const idempotencyId = `${params.businessId}_${clientRequestId}`.slice(0, 128);
  const transactionDate =
    params.transactionDate && DATE_PATTERN.test(params.transactionDate)
      ? params.transactionDate
      : getTodayIsoDate();

  try {
    const result = await runTransaction(db, async (tx) => {
      const idemRef = doc(db, 'idempotency_keys', idempotencyId);
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        return { id: '', customerId: targetCustomerId, duplicate: true };
      }

      const custRef = doc(db, 'customers', targetCustomerId);
      const custSnap = await tx.get(custRef);

      let resolvedName = cleanName;
      if (!custSnap.exists() || isNewCustomer) {
        const totalCredit = params.type === 'credit' ? amount : 0;
        const totalRepaid = params.type === 'repayment' ? amount : 0;
        const outstandingBalance = totalCredit - totalRepaid;

        tx.set(custRef, {
          id: targetCustomerId,
          businessId: params.businessId,
          userId: uid,
          name: cleanName,
          nameLower: cleanName.toLowerCase(),
          phone: '',
          notes: '',
          totalCredit,
          totalRepaid,
          outstandingBalance,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = custSnap.data() as Customer;
        resolvedName = current.name;
        const newTotalCredit =
          current.totalCredit + (params.type === 'credit' ? amount : 0);
        const newTotalRepaid =
          current.totalRepaid + (params.type === 'repayment' ? amount : 0);
        const newBalance = newTotalCredit - newTotalRepaid;

        tx.update(custRef, {
          totalCredit: newTotalCredit,
          totalRepaid: newTotalRepaid,
          outstandingBalance: newBalance,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(idemRef, {
        id: idempotencyId,
        businessId: params.businessId,
        userId: uid,
        actionType: `credit_${params.type}`,
        createdAt: serverTimestamp(),
      });

      const txRef = doc(db, 'credit_transactions', txId);
      tx.set(txRef, {
        id: txId,
        businessId: params.businessId,
        userId: uid,
        customerId: targetCustomerId,
        customerName: resolvedName,
        type: params.type,
        amount,
        note: clampStr(params.note || '', 300),
        transactionDate,
        source: params.source,
        clientRequestId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { id: txId, customerId: targetCustomerId, duplicate: false };
    });

    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `credit_transactions/${txId}`);
  }
}

export async function addProductRecord(params: {
  businessId: string;
  name: string;
  unit: string;
  quantity: number;
  minStockLevel: number;
  unitPrice: number;
  category?: string;
}): Promise<string> {
  const uid = requireUid();
  const name = clampStr(params.name, 120);
  if (!name) throw new Error('Product name is required.');
  const quantity = clampNum(params.quantity, 0, 100000000);
  const minStockLevel = clampNum(params.minStockLevel, 0, 100000000);
  const unitPrice = clampNum(params.unitPrice, 0, 100000000);
  const unit = clampStr(params.unit || 'units', 40) || 'units';
  const productId = makeSafeId('prod');
  const invTxId = makeSafeId('itx');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'products', productId), {
      id: productId,
      businessId: params.businessId,
      userId: uid,
      name,
      nameLower: name.toLowerCase(),
      unit,
      quantity,
      minStockLevel,
      unitPrice,
      category: clampStr(params.category || 'General', 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (quantity > 0) {
      batch.set(doc(db, 'inventory_transactions', invTxId), {
        id: invTxId,
        businessId: params.businessId,
        userId: uid,
        productId,
        productName: name,
        type: 'add',
        quantityDelta: quantity,
        resultingQuantity: quantity,
        note: 'Initial product stock',
        source: 'manual',
        clientRequestId: makeSafeId('req'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return productId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `products/${productId}`);
  }
}

export async function updateProductDetails(
  productId: string,
  updates: {
    name: string;
    unit: string;
    minStockLevel: number;
    unitPrice: number;
    category: string;
  }
): Promise<void> {
  const name = clampStr(updates.name, 120);
  if (!name) throw new Error('Product name is required.');
  try {
    await updateDoc(doc(db, 'products', productId), {
      name,
      nameLower: name.toLowerCase(),
      unit: clampStr(updates.unit, 40) || 'units',
      minStockLevel: clampNum(updates.minStockLevel, 0, 100000000),
      unitPrice: clampNum(updates.unitPrice, 0, 100000000),
      category: clampStr(updates.category, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function adjustInventoryStock(params: {
  businessId: string;
  productId?: string;
  productName: string;
  type: 'add' | 'remove' | 'adjust';
  quantity: number;
  unit?: string;
  note?: string;
  source: DataSource;
  clientRequestId?: string;
  existingProducts?: Product[];
}): Promise<{ id: string; productId: string; resultingQuantity: number; duplicate: boolean }> {
  const uid = requireUid();
  const qty = clampNum(params.quantity, 0, 100000000);
  if (qty <= 0 && params.type !== 'adjust') {
    throw new Error('Quantity must be greater than 0.');
  }

  const cleanName = clampStr(params.productName, 120);
  if (!cleanName) {
    throw new Error('Product name is required.');
  }

  let targetProductId = params.productId || '';
  if (!targetProductId && params.existingProducts) {
    const lower = cleanName.toLowerCase();
    const exact = params.existingProducts.find((p) => p.nameLower === lower);
    const partial =
      exact ||
      params.existingProducts.find(
        (p) => p.nameLower.includes(lower) || lower.includes(p.nameLower)
      );
    if (partial) {
      targetProductId = partial.id;
    }
  }

  if (!targetProductId) {
    const qSnap = await getDocs(
      query(
        collection(db, 'products'),
        where('userId', '==', uid),
        where('businessId', '==', params.businessId)
      )
    );
    const lower = cleanName.toLowerCase();
    const matchDoc = qSnap.docs.find((d) => {
      const data = d.data() as Product;
      return data.nameLower === lower || data.nameLower.includes(lower) || lower.includes(data.nameLower);
    });
    if (matchDoc) {
      targetProductId = matchDoc.id;
    }
  }

  if (!targetProductId && params.type === 'remove') {
    throw new Error(`Product "${cleanName}" was not found in inventory.`);
  }

  if (!targetProductId) {
    targetProductId = makeSafeId('prod');
  }

  const invTxId = makeSafeId('itx');
  const clientRequestId = clampStr(params.clientRequestId || makeSafeId('req'), 120);
  const idempotencyId = `${params.businessId}_${clientRequestId}`.slice(0, 128);

  try {
    const result = await runTransaction(db, async (tx) => {
      const idemRef = doc(db, 'idempotency_keys', idempotencyId);
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        return { id: '', productId: targetProductId, resultingQuantity: 0, duplicate: true };
      }

      const prodRef = doc(db, 'products', targetProductId);
      const prodSnap = await tx.get(prodRef);

      let resultingQuantity = qty;
      let quantityDelta = qty;
      let resolvedName = cleanName;

      if (!prodSnap.exists()) {
        if (params.type === 'remove') {
          throw new Error(`Product "${cleanName}" was not found in inventory.`);
        }
        tx.set(prodRef, {
          id: targetProductId,
          businessId: params.businessId,
          userId: uid,
          name: cleanName,
          nameLower: cleanName.toLowerCase(),
          unit: clampStr(params.unit || 'packets', 40) || 'units',
          quantity: qty,
          minStockLevel: 5,
          unitPrice: 0,
          category: 'General',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = prodSnap.data() as Product;
        resolvedName = current.name;
        if (params.type === 'add') {
          resultingQuantity = current.quantity + qty;
          quantityDelta = qty;
        } else if (params.type === 'remove') {
          if (current.quantity - qty < 0) {
            throw new Error(
              `Insufficient stock for ${current.name}. Available: ${current.quantity} ${current.unit}.`
            );
          }
          resultingQuantity = current.quantity - qty;
          quantityDelta = -qty;
        } else {
          resultingQuantity = qty;
          quantityDelta = qty - current.quantity;
        }

        tx.update(prodRef, {
          quantity: resultingQuantity,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(idemRef, {
        id: idempotencyId,
        businessId: params.businessId,
        userId: uid,
        actionType: `inventory_${params.type}`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'inventory_transactions', invTxId), {
        id: invTxId,
        businessId: params.businessId,
        userId: uid,
        productId: targetProductId,
        productName: resolvedName,
        type: params.type,
        quantityDelta,
        resultingQuantity,
        note: clampStr(params.note || '', 300),
        source: params.source,
        clientRequestId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { id: invTxId, productId: targetProductId, resultingQuantity, duplicate: false };
    });

    return result;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Insufficient stock') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `inventory_transactions/${invTxId}`);
  }
}

export async function createReminderRecord(params: {
  businessId: string;
  title: string;
  dueDate: string;
  dueTime?: string;
  source: DataSource;
  clientRequestId?: string;
}): Promise<{ id: string; duplicate: boolean }> {
  const uid = requireUid();
  const title = clampStr(params.title, 200);
  if (!title) throw new Error('Reminder title is required.');
  const dueDate = DATE_PATTERN.test(params.dueDate) ? params.dueDate : getTodayIsoDate();
  const dueTime = params.dueTime && TIME_PATTERN.test(params.dueTime) ? params.dueTime : '';
  const clientRequestId = clampStr(params.clientRequestId || makeSafeId('req'), 120);
  const idempotencyId = `${params.businessId}_${clientRequestId}`.slice(0, 128);
  const reminderId = makeSafeId('rem');

  try {
    return await runTransaction(db, async (tx) => {
      const idemRef = doc(db, 'idempotency_keys', idempotencyId);
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        return { id: '', duplicate: true };
      }

      tx.set(idemRef, {
        id: idempotencyId,
        businessId: params.businessId,
        userId: uid,
        actionType: 'create_reminder',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'reminders', reminderId), {
        id: reminderId,
        businessId: params.businessId,
        userId: uid,
        title,
        dueDate,
        dueTime,
        status: 'pending',
        source: params.source,
        clientRequestId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { id: reminderId, duplicate: false };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reminders/${reminderId}`);
  }
}

export async function toggleReminderStatus(
  reminderId: string,
  status: 'pending' | 'completed'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reminders', reminderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reminders/${reminderId}`);
  }
}

export async function deleteReminderRecord(reminderId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reminders', reminderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reminders/${reminderId}`);
  }
}

export async function logConversationEntry(params: {
  businessId: string;
  role: 'user' | 'assistant';
  transcript: string;
  language: Language;
  intent: string;
  status: 'pending_confirmation' | 'confirmed' | 'cancelled' | 'answered' | 'error';
}): Promise<string> {
  const uid = requireUid();
  const logId = makeSafeId('log');
  try {
    await setDoc(doc(db, 'conversation_logs', logId), {
      id: logId,
      businessId: params.businessId,
      userId: uid,
      role: params.role,
      transcript: clampStr(params.transcript, 2000) || '...',
      language: params.language,
      intent: clampStr(params.intent, 80),
      status: params.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return logId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversation_logs/${logId}`);
  }
}

export async function updateConversationEntryStatus(
  logId: string,
  status: 'confirmed' | 'cancelled' | 'answered' | 'error'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversation_logs', logId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-fatal if already updated
    console.warn('Could not update conversation log status:', err);
  }
}

export async function clearBusinessConversationLogs(businessId: string): Promise<void> {
  const uid = requireUid();
  try {
    const snap = await getDocs(
      query(
        collection(db, 'conversation_logs'),
        where('userId', '==', uid),
        where('businessId', '==', businessId)
      )
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'conversation_logs');
  }
}
