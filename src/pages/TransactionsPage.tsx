import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { CreditTransaction, InventoryTransaction, Sale } from '../types/business';
import { formatINR } from '../lib/translations';

interface TransactionsPageProps {
  sales: Sale[];
  creditTransactions: CreditTransaction[];
  inventoryTransactions: InventoryTransaction[];
}

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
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
  return 0;
}

function formatDateFromMillis(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const TransactionsPage: React.FC<TransactionsPageProps> = ({
  sales,
  creditTransactions,
  inventoryTransactions,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | 'sale' | 'credit' | 'inventory'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'voice' | 'manual' | 'demo'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const combined = useMemo(() => {
    const rows = [
      ...sales.map((s) => ({
        id: `sale_${s.id}`,
        category: 'sale' as const,
        label: 'Sale',
        title: s.description,
        subtitle: `${s.paymentMethod.toUpperCase()}${s.productName ? ` · ${s.productName}` : ''}`,
        date: s.saleDate,
        sortTs: getTimestampMillis(s.createdAt) || Date.parse(`${s.saleDate}T12:00:00Z`) || 0,
        source: s.source,
        valueText: formatINR(s.amount),
        positive: true,
      })),
      ...creditTransactions.map((c) => ({
        id: `credit_${c.id}`,
        category: 'credit' as const,
        label: c.type === 'credit' ? 'Credit Given' : 'Repayment',
        title: c.customerName,
        subtitle: c.note || c.type,
        date: c.transactionDate,
        sortTs:
          getTimestampMillis(c.createdAt) || Date.parse(`${c.transactionDate}T12:00:00Z`) || 0,
        source: c.source,
        valueText: `${c.type === 'credit' ? '+' : '-'}${formatINR(c.amount)}`,
        positive: c.type === 'repayment',
      })),
      ...inventoryTransactions.map((i) => {
        const tsMs = getTimestampMillis(i.createdAt);
        return {
          id: `inv_${i.id}`,
          category: 'inventory' as const,
          label: 'Stock',
          title: i.productName,
          subtitle: `${i.note || i.type} (Bal: ${i.resultingQuantity})`,
          date: formatDateFromMillis(tsMs),
          sortTs: tsMs,
          source: i.source,
          valueText: `${i.quantityDelta >= 0 ? `+${i.quantityDelta}` : i.quantityDelta} units`,
          positive: i.quantityDelta >= 0,
        };
      }),
    ].sort((a, b) => b.sortTs - a.sortTs || b.date.localeCompare(a.date));

    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (typeFilter !== 'all' && r.category !== typeFilter) return false;
      if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !r.subtitle.toLowerCase().includes(q) &&
        !r.label.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [sales, creditTransactions, inventoryTransactions, typeFilter, sourceFilter, search]);

  const totalPages = Math.max(1, Math.ceil(combined.length / pageSize));
  const pageItems = combined.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#292B27]">
            Unified Transaction History ({combined.length})
          </h2>
          <p className="text-xs text-[#6F726B]">
            Audit log across sales, customer credit, and inventory adjustments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8C8F87] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search ledger..."
              className="pl-9 pr-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs focus:outline-none focus:border-[#315C46]"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as typeof typeFilter);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs"
          >
            <option value="all">All Types</option>
            <option value="sale">Sales</option>
            <option value="credit">Customer Credit</option>
            <option value="inventory">Inventory</option>
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value as typeof sourceFilter);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs"
          >
            <option value="all">All Sources</option>
            <option value="voice">Voice Commands</option>
            <option value="manual">Manual Entry</option>
            <option value="demo">Sample Data</option>
          </select>
        </div>
      </div>

      {pageItems.length === 0 ? (
        <p className="text-sm text-[#6F726B] py-12 text-center">
          No matching transactions found.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EAE5DA] text-xs text-[#6F726B]">
                <th className="py-2.5 pr-4 font-medium">Type</th>
                <th className="py-2.5 pr-4 font-medium">Details</th>
                <th className="py-2.5 pr-4 font-medium">Date</th>
                <th className="py-2.5 pr-4 font-medium">Source</th>
                <th className="py-2.5 font-medium text-right">Amount / Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE5DA] text-sm">
              {pageItems.map((row) => (
                <tr key={row.id} className="hover:bg-[#FAF8F2]/70">
                  <td className="py-3 pr-4 text-xs font-semibold text-[#315C46] whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-[#292B27]">{row.title}</p>
                    <p className="text-xs text-[#6F726B]">{row.subtitle}</p>
                  </td>
                  <td className="py-3 pr-4 font-mono-tabular text-xs text-[#6F726B] whitespace-nowrap">
                    {row.date || 'Live'}
                  </td>
                  <td className="py-3 pr-4 text-xs text-[#6F726B] capitalize">{row.source}</td>
                  <td
                    className={`py-3 text-right font-mono-tabular font-semibold whitespace-nowrap ${
                      row.positive ? 'text-[#315C46]' : 'text-[#C25E28]'
                    }`}
                  >
                    {row.valueText}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#6F726B] pt-2">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg border border-[#EAE5DA] disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-[#EAE5DA] disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
