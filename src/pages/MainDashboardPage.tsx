import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Package,
  Plus,
  ReceiptIndianRupee,
  Users,
} from 'lucide-react';
import type {
  ConversationLog,
  CreditTransaction,
  GeminiVoiceName,
  InventoryTransaction,
  Language,
  LiveConnectionState,
  PageRoute,
  PendingVoiceConfirmation,
  Product,
  Reminder,
  Sale,
  VoiceState,
} from '../types/business';
import { formatINR } from '../lib/translations';
import { VoiceAssistantPanel } from '../components/VoiceAssistantPanel';
import { SalesTrendChart } from '../components/SalesTrendChart';

function getActivitySortMs(ts: unknown, fallbackDate?: string): number {
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'seconds' in ts &&
    typeof (ts as { seconds: number }).seconds === 'number'
  ) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return fallbackDate ? Date.parse(`${fallbackDate}T12:00:00Z`) || 0 : 0;
}

interface MainDashboardPageProps {
  dataLoading: boolean;
  metrics: {
    today: string;
    todaySales: number;
    todaySalesCount: number;
    monthlySales: number;
    totalCustomerCredit: number;
    totalInventoryItems: number;
    totalInventoryUnits: number;
    lowStockProducts: Product[];
    todayTransactionsCount: number;
    last7DaysSeries: Array<{ date: string; label: string; total: number }>;
    pendingReminders: Reminder[];
  };
  sales: Sale[];
  creditTransactions: CreditTransaction[];
  inventoryTransactions: InventoryTransaction[];
  products: Product[];
  onNavigate: (route: PageRoute) => void;
  // Voice assistant props
  voiceState: VoiceState;
  connectionState: LiveConnectionState;
  statusMessage: string;
  micAvailable: boolean;
  isMuted: boolean;
  voiceName: GeminiVoiceName;
  volume: number;
  onChangeVolume: (val: number) => void;
  onToggleMute: () => void;
  onRetryConnection: () => void;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  isSpeechSupported: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  audioLevels: number[];
  assistantReply: string;
  errorMessage: string | null;
  pendingConfirmation: PendingVoiceConfirmation | null;
  pendingReminderDraft: { title: string; date: string } | null;
  conversationLogs: ConversationLog[];
  onStartListening: () => void;
  onStopListening: () => void;
  onSubmitText: (text: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onSubmitReminderTime: (timeStr: string) => void;
  onClearConversation: () => void;
}

export const MainDashboardPage: React.FC<MainDashboardPageProps> = ({
  dataLoading,
  metrics,
  sales,
  creditTransactions,
  inventoryTransactions,
  products,
  onNavigate,
  ...voiceProps
}) => {
  const recentActivities = [
    ...sales.slice(0, 6).map((s) => ({
      id: `s_${s.id}`,
      kind: 'Sale' as const,
      title: s.description,
      meta: `${s.saleDate} · ${s.paymentMethod.toUpperCase()} · ${s.source}`,
      amount: formatINR(s.amount),
      positive: true,
      sortTs: getActivitySortMs(s.createdAt, s.saleDate),
    })),
    ...creditTransactions.slice(0, 6).map((c) => ({
      id: `c_${c.id}`,
      kind: c.type === 'credit' ? ('Credit' as const) : ('Repayment' as const),
      title: `${c.customerName} (${c.type === 'credit' ? 'Credit given' : 'Repayment'})`,
      meta: `${c.transactionDate} · ${c.source}`,
      amount: formatINR(c.amount),
      positive: c.type === 'repayment',
      sortTs: getActivitySortMs(c.createdAt, c.transactionDate),
    })),
    ...inventoryTransactions.slice(0, 4).map((i) => ({
      id: `i_${i.id}`,
      kind: 'Stock' as const,
      title: `${i.productName} (${i.note || i.type})`,
      meta: `Bal: ${i.resultingQuantity} · ${i.source}`,
      amount: `${i.quantityDelta >= 0 ? `+${i.quantityDelta}` : i.quantityDelta} units`,
      positive: i.quantityDelta >= 0,
      sortTs: getActivitySortMs(i.createdAt),
    })),
  ]
    .sort((a, b) => b.sortTs - a.sortTs)
    .slice(0, 6);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* LEFT PANEL – VOICE ASSISTANT */}
      <section className="xl:col-span-5" aria-label="Voice Assistant">
        <VoiceAssistantPanel {...voiceProps} />
      </section>

      {/* RIGHT PANEL – LIVE BUSINESS DASHBOARD */}
      <section className="xl:col-span-7 space-y-6" aria-label="Live Business Dashboard">
        {/* Quick Actions Bar */}
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#5C5F58]">Quick Actions</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#315C46] text-white text-xs font-medium hover:bg-[#274A38] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Sale
            </button>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-[#292B27] text-xs font-medium hover:bg-[#E6EFE6]/50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 text-[#315C46]" />
              Add Credit
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-[#292B27] text-xs font-medium hover:bg-[#E6EFE6]/50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Package className="w-3.5 h-3.5 text-[#315C46]" />
              Update Stock
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reminders')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-[#292B27] text-xs font-medium hover:bg-[#E6EFE6]/50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5 text-[#E9A15B]" />
              New Reminder
            </button>
          </div>
        </div>

        {/* KPI Grid (Real Firestore Totals) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#6F726B]">
              <span>Today&apos;s Sales</span>
              <ReceiptIndianRupee className="w-4 h-4 text-[#315C46]" />
            </div>
            <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#292B27]">
              {dataLoading ? '—' : formatINR(metrics.todaySales)}
            </p>
            <p className="mt-1 text-xs text-[#6F726B] font-mono-tabular">
              {metrics.todaySalesCount} sale entries today
            </p>
          </div>

          <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#6F726B]">
              <span>Monthly Sales</span>
              <ArrowUpRight className="w-4 h-4 text-[#315C46]" />
            </div>
            <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#292B27]">
              {dataLoading ? '—' : formatINR(metrics.monthlySales)}
            </p>
            <p className="mt-1 text-xs text-[#6F726B]">Current calendar month</p>
          </div>

          <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#6F726B]">
              <span>Total Customer Credit</span>
              <Users className="w-4 h-4 text-[#E9A15B]" />
            </div>
            <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#292B27]">
              {dataLoading ? '—' : formatINR(metrics.totalCustomerCredit)}
            </p>
            <p className="mt-1 text-xs text-[#6F726B]">Outstanding receivable</p>
          </div>

          <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#6F726B]">
              <span>Inventory Items</span>
              <Package className="w-4 h-4 text-[#315C46]" />
            </div>
            <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#292B27]">
              {dataLoading ? '—' : metrics.totalInventoryItems}
            </p>
            <p className="mt-1 text-xs text-[#6F726B] font-mono-tabular">
              {metrics.totalInventoryUnits} total units in stock
            </p>
          </div>

          <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#6F726B]">
              <span>Low Stock Alerts</span>
              <AlertTriangle
                className={`w-4 h-4 ${
                  metrics.lowStockProducts.length > 0 ? 'text-[#C25E28]' : 'text-[#315C46]'
                }`}
              />
            </div>
            <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#292B27]">
              {dataLoading ? '—' : metrics.lowStockProducts.length}
            </p>
            <p className="mt-1 text-xs text-[#6F726B]">
              {metrics.lowStockProducts.length > 0
                ? 'Products at or below threshold'
                : 'All stock levels healthy'}
            </p>
          </div>

          <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#6F726B]">
              <span>Today&apos;s Transactions</span>
              <Bell className="w-4 h-4 text-[#315C46]" />
            </div>
            <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#292B27]">
              {dataLoading ? '—' : metrics.todayTransactionsCount}
            </p>
            <p className="mt-1 text-xs text-[#6F726B] font-mono-tabular">
              {metrics.pendingReminders.length} pending reminders
            </p>
          </div>
        </div>

        {/* 7-Day Sales Trend Chart */}
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#292B27]">
                Daily Sales Summary (Last 7 Days)
              </h3>
              <p className="text-xs text-[#6F726B]">
                Live totals calculated from Firestore sales records
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#315C46] hover:underline cursor-pointer whitespace-nowrap"
            >
              View Full Report
            </button>
          </div>
          <SalesTrendChart series={metrics.last7DaysSeries} loading={dataLoading} />
        </div>

        {/* Inventory Status + Recent Transactions */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Inventory Status */}
          <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-[#292B27]">
                Inventory Status
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-semibold text-[#315C46] hover:underline cursor-pointer"
              >
                Manage Stock
              </button>
            </div>

            {products.length === 0 ? (
              <p className="text-xs text-[#6F726B] py-6 text-center">
                No products in inventory yet. Add products manually or say &ldquo;Add 20 rice packets to inventory&rdquo;.
              </p>
            ) : (
              <div className="divide-y divide-[#EAE5DA]">
                {(metrics.lowStockProducts.length > 0
                  ? metrics.lowStockProducts
                  : products
                )
                  .slice(0, 5)
                  .map((p) => {
                    const isLow = p.quantity <= p.minStockLevel;
                    return (
                      <div
                        key={p.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#292B27] truncate">{p.name}</p>
                          <p className="text-xs text-[#6F726B]">
                            Min: {p.minStockLevel} {p.unit}
                            {isLow ? ' · Low Stock Alert' : ''}
                          </p>
                        </div>
                        <span
                          className={`font-mono-tabular text-xs font-semibold whitespace-nowrap ${
                            isLow ? 'text-[#C25E28]' : 'text-[#315C46]'
                          }`}
                        >
                          {p.quantity} {p.unit}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Recent Transactions & Activities */}
          <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-[#292B27]">
                Recent Transactions
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-xs font-semibold text-[#315C46] hover:underline cursor-pointer"
              >
                See All
              </button>
            </div>

            {recentActivities.length === 0 ? (
              <p className="text-xs text-[#6F726B] py-6 text-center">
                No transactions recorded yet. Use the voice assistant on the left to record your first sale or credit.
              </p>
            ) : (
              <div className="divide-y divide-[#EAE5DA]">
                {recentActivities.map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#292B27] truncate">{item.title}</p>
                      <p className="text-xs text-[#6F726B] truncate">
                        {item.kind} · {item.meta}
                      </p>
                    </div>
                    <span
                      className={`font-mono-tabular text-xs font-semibold whitespace-nowrap ${
                        item.positive ? 'text-[#315C46]' : 'text-[#C25E28]'
                      }`}
                    >
                      {item.amount}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
