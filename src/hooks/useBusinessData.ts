import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Business,
  ConversationLog,
  CreditTransaction,
  Customer,
  InventoryTransaction,
  Product,
  Reminder,
  Sale,
} from '../types/business';
import { getOffsetIsoDate, getTodayIsoDate } from '../lib/translations';

function getTimeMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function useBusinessData(uid: string | null, activeBusinessId: string) {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [creditTransactions, setCreditTransactions] = useState<CreditTransaction[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [inventoryTransactions, setInventoryTransactions] = useState<InventoryTransaction[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [conversationLogs, setConversationLogs] = useState<ConversationLog[]>([]);
  const [businessesLoaded, setBusinessesLoaded] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);

  // Listen to user's businesses
  useEffect(() => {
    if (!uid) {
      setBusinesses([]);
      setBusinessesLoaded(true);
      return;
    }

    const q = query(collection(db, 'businesses'), where('ownerId', '==', uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Business)
          .sort((a, b) => getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt));
        setBusinesses(list);
        setBusinessesLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    );

    return () => unsub();
  }, [uid]);

  // Listen to active business collections
  useEffect(() => {
    if (!uid || !activeBusinessId) {
      setSales([]);
      setCustomers([]);
      setCreditTransactions([]);
      setProducts([]);
      setInventoryTransactions([]);
      setReminders([]);
      setConversationLogs([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let readyCount = 0;
    const markReady = () => {
      readyCount += 1;
      if (readyCount >= 7) {
        setDataLoading(false);
      }
    };

    const unsubs = [
      onSnapshot(
        query(collection(db, 'sales'), where('userId', '==', uid), where('businessId', '==', activeBusinessId)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as Sale)
            .sort((a, b) => {
              if (b.saleDate !== a.saleDate) return b.saleDate.localeCompare(a.saleDate);
              return getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt);
            });
          setSales(items);
          markReady();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'sales')
      ),

      onSnapshot(
        query(collection(db, 'customers'), where('userId', '==', uid), where('businessId', '==', activeBusinessId)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as Customer)
            .sort((a, b) => b.outstandingBalance - a.outstandingBalance || a.name.localeCompare(b.name));
          setCustomers(items);
          markReady();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
      ),

      onSnapshot(
        query(collection(db, 'credit_transactions'), where('userId', '==', uid), where('businessId', '==', activeBusinessId)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as CreditTransaction)
            .sort((a, b) => getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt));
          setCreditTransactions(items);
          markReady();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'credit_transactions')
      ),

      onSnapshot(
        query(collection(db, 'products'), where('userId', '==', uid), where('businessId', '==', activeBusinessId)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as Product)
            .sort((a, b) => a.name.localeCompare(b.name));
          setProducts(items);
          markReady();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'products')
      ),

      onSnapshot(
        query(collection(db, 'inventory_transactions'), where('userId', '==', uid), where('businessId', '==', activeBusinessId)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as InventoryTransaction)
            .sort((a, b) => getTimeMillis(b.createdAt) - getTimeMillis(a.createdAt));
          setInventoryTransactions(items);
          markReady();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'inventory_transactions')
      ),

      onSnapshot(
        query(collection(db, 'reminders'), where('userId', '==', uid), where('businessId', '==', activeBusinessId)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as Reminder)
            .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.dueTime.localeCompare(b.dueTime));
          setReminders(items);
          markReady();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'reminders')
      ),

      onSnapshot(
        query(collection(db, 'conversation_logs'), where('userId', '==', uid), where('businessId', '==', activeBusinessId)),
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as ConversationLog)
            .sort((a, b) => getTimeMillis(a.createdAt) - getTimeMillis(b.createdAt));
          setConversationLogs(items);
          markReady();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversation_logs')
      ),
    ];

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [uid, activeBusinessId]);

  const metrics = useMemo(() => {
    const today = getTodayIsoDate();
    const yesterday = getOffsetIsoDate(-1);
    const weekStart = getOffsetIsoDate(-6);
    const monthPrefix = today.slice(0, 7);

    let todaySales = 0;
    let todaySalesCount = 0;
    let yesterdaySales = 0;
    let weeklySales = 0;
    let monthlySales = 0;

    const productSalesMap = new Map<string, { name: string; quantitySold: number; revenue: number }>();

    for (const s of sales) {
      if (s.saleDate === today) {
        todaySales += s.amount;
        todaySalesCount += 1;
      }
      if (s.saleDate === yesterday) {
        yesterdaySales += s.amount;
      }
      if (s.saleDate >= weekStart && s.saleDate <= today) {
        weeklySales += s.amount;
      }
      if (s.saleDate.startsWith(monthPrefix)) {
        monthlySales += s.amount;
      }
      if (s.productName && s.productName.trim()) {
        const key = s.productName.trim().toLowerCase();
        const prev = productSalesMap.get(key) || {
          name: s.productName.trim(),
          quantitySold: 0,
          revenue: 0,
        };
        prev.quantitySold += s.quantity > 0 ? s.quantity : 1;
        prev.revenue += s.amount;
        productSalesMap.set(key, prev);
      }
    }

    const totalCustomerCredit = customers.reduce(
      (sum, c) => sum + Math.max(0, c.outstandingBalance),
      0
    );

    const lowStockProducts = products.filter((p) => p.quantity <= p.minStockLevel);
    const totalInventoryItems = products.length;
    const totalInventoryUnits = products.reduce((sum, p) => sum + p.quantity, 0);

    const todayCreditCount = creditTransactions.filter((t) => t.transactionDate === today).length;
    const todayTransactionsCount = todaySalesCount + todayCreditCount;

    const bestSellingProducts = Array.from(productSalesMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const last7DaysSeries = Array.from({ length: 7 }, (_, i) => {
      const date = getOffsetIsoDate(i - 6);
      const total = sales
        .filter((s) => s.saleDate === date)
        .reduce((acc, s) => acc + s.amount, 0);
      const label = new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
        weekday: 'short',
      });
      return { date, label, total };
    });

    const pendingReminders = reminders.filter((r) => r.status === 'pending');

    return {
      today,
      todaySales,
      todaySalesCount,
      yesterdaySales,
      weeklySales,
      monthlySales,
      totalCustomerCredit,
      totalInventoryItems,
      totalInventoryUnits,
      lowStockProducts,
      todayTransactionsCount,
      bestSellingProducts,
      last7DaysSeries,
      pendingReminders,
    };
  }, [sales, customers, creditTransactions, products, reminders]);

  const activeBusiness = useMemo(
    () => businesses.find((b) => b.id === activeBusinessId) || businesses[0] || null,
    [businesses, activeBusinessId]
  );

  return {
    businesses,
    activeBusiness,
    businessesLoaded,
    dataLoading,
    sales,
    customers,
    creditTransactions,
    products,
    inventoryTransactions,
    reminders,
    conversationLogs,
    metrics,
  };
}
