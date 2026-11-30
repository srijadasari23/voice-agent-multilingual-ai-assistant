import React from 'react';
import { Volume2 } from 'lucide-react';
import type { Customer, Language, Product } from '../types/business';
import { formatINR } from '../lib/translations';
import { SalesTrendChart } from '../components/SalesTrendChart';

interface ReportsPageProps {
  language: Language;
  metrics: {
    todaySales: number;
    yesterdaySales: number;
    weeklySales: number;
    monthlySales: number;
    totalCustomerCredit: number;
    totalInventoryItems: number;
    totalInventoryUnits: number;
    lowStockProducts: Product[];
    bestSellingProducts: Array<{ name: string; quantitySold: number; revenue: number }>;
    last7DaysSeries: Array<{ date: string; label: string; total: number }>;
  };
  customers: Customer[];
  onSpeakReport: (text: string, lang: Language) => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  language,
  metrics,
  customers,
  onSpeakReport,
}) => {
  const debtors = customers.filter((c) => c.outstandingBalance > 0);

  const handleReadReportAloud = () => {
    const summary =
      language === 'te'
        ? `ఈరోజు అమ్మకాలు ${formatINR(metrics.todaySales)}. నిన్నటి అమ్మకాలు ${formatINR(metrics.yesterdaySales)}. ఈ నెల అమ్మకాలు ${formatINR(metrics.monthlySales)}. మొత్తం కస్టమర్ క్రెడిట్ ${formatINR(metrics.totalCustomerCredit)}. తక్కువ స్టాక్ ఉత్పత్తులు ${metrics.lowStockProducts.length} ఉన్నాయి.`
        : language === 'hi'
          ? `आज की बिक्री ${formatINR(metrics.todaySales)} है। कल की बिक्री ${formatINR(metrics.yesterdaySales)} थी। इस महीने की कुल बिक्री ${formatINR(metrics.monthlySales)} है। कुल ग्राहक उधार ${formatINR(metrics.totalCustomerCredit)} है और ${metrics.lowStockProducts.length} उत्पाद कम स्टॉक में हैं।`
          : `Today's sales are ${formatINR(metrics.todaySales)}. Yesterday's sales were ${formatINR(metrics.yesterdaySales)}. Monthly sales total ${formatINR(metrics.monthlySales)}. Total customer credit outstanding is ${formatINR(metrics.totalCustomerCredit)}, and ${metrics.lowStockProducts.length} products are low in stock.`;

    onSpeakReport(summary, language);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#292B27]">
            Live Business Analytics
          </h2>
          <p className="text-xs text-[#6F726B] mt-0.5">
            Computed in real time directly from your Firestore records
          </p>
        </div>
        <button
          type="button"
          onClick={handleReadReportAloud}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#315C46] text-white text-xs font-semibold hover:bg-[#274A38] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Volume2 className="w-4 h-4" />
          Speak Report Summary
        </button>
      </div>

      {/* Sales Period Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <p className="text-xs text-[#6F726B]">Today&apos;s Sales</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#315C46]">
            {formatINR(metrics.todaySales)}
          </p>
        </div>
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <p className="text-xs text-[#6F726B]">Yesterday&apos;s Sales</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#292B27]">
            {formatINR(metrics.yesterdaySales)}
          </p>
        </div>
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <p className="text-xs text-[#6F726B]">Weekly Sales (7 Days)</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#292B27]">
            {formatINR(metrics.weeklySales)}
          </p>
        </div>
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <p className="text-xs text-[#6F726B]">Monthly Sales</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#292B27]">
            {formatINR(metrics.monthlySales)}
          </p>
        </div>
      </div>

      {/* Trend Chart */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6">
        <h3 className="font-display text-base font-bold text-[#292B27] mb-2">
          7-Day Sales Performance
        </h3>
        <SalesTrendChart series={metrics.last7DaysSeries} />
      </div>

      {/* Credit, Low Stock & Best Sellers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Outstanding Customer Credit */}
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-bold text-[#292B27]">
              Outstanding Credit
            </h3>
            <span className="font-mono-tabular text-sm font-bold text-[#C25E28]">
              {formatINR(metrics.totalCustomerCredit)}
            </span>
          </div>
          {debtors.length === 0 ? (
            <p className="text-xs text-[#6F726B] py-6 text-center">
              No outstanding customer balances.
            </p>
          ) : (
            <div className="divide-y divide-[#EAE5DA]">
              {debtors.slice(0, 8).map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#292B27] truncate">{c.name}</span>
                  <span className="font-mono-tabular font-semibold text-[#C25E28]">
                    {formatINR(c.outstandingBalance)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low Stock Products */}
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-bold text-[#292B27]">
              Low-Stock Products
            </h3>
            <span className="font-mono-tabular text-xs font-semibold text-[#6F726B]">
              {metrics.totalInventoryItems} total items
            </span>
          </div>
          {metrics.lowStockProducts.length === 0 ? (
            <p className="text-xs text-[#6F726B] py-6 text-center">
              All {metrics.totalInventoryItems} inventory products are above minimum threshold.
            </p>
          ) : (
            <div className="divide-y divide-[#EAE5DA]">
              {metrics.lowStockProducts.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#292B27] truncate">{p.name}</span>
                  <span className="font-mono-tabular font-semibold text-[#C25E28]">
                    {p.quantity} / min {p.minStockLevel} {p.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Best Selling Products */}
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <h3 className="font-display text-base font-bold text-[#292B27] mb-3">
            Best-Selling Products
          </h3>
          {metrics.bestSellingProducts.length === 0 ? (
            <p className="text-xs text-[#6F726B] py-6 text-center">
              Insufficient item-level sales data yet. Include product names when recording sales to rank top sellers.
            </p>
          ) : (
            <div className="divide-y divide-[#EAE5DA]">
              {metrics.bestSellingProducts.map((b, idx) => (
                <div key={b.name} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#292B27] truncate">
                    {idx + 1}. {b.name}
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#315C46] whitespace-nowrap">
                    {formatINR(b.revenue)} ({b.quantitySold})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
