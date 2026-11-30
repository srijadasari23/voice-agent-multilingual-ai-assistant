import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { Business, PaymentMethod, Product, Sale } from '../types/business';
import { deleteSaleEntry, recordSale, updateSaleEntry } from '../lib/firestoreService';
import { formatINR, getOffsetIsoDate, getTodayIsoDate } from '../lib/translations';
import { useToast } from '../components/ToastProvider';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface SalesPageProps {
  business: Business;
  sales: Sale[];
  products: Product[];
}

export const SalesPage: React.FC<SalesPageProps> = ({ business, sales, products }) => {
  const { showToast } = useToast();

  // Form state
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [productName, setProductName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [saleDate, setSaleDate] = useState(getTodayIsoDate());
  const [saving, setSaving] = useState(false);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Edit & Delete
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [deletingSale, setDeletingSale] = useState<Sale | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const today = getTodayIsoDate();
  const weekStart = getOffsetIsoDate(-6);
  const monthPrefix = today.slice(0, 7);

  const totals = useMemo(() => {
    let daily = 0;
    let weekly = 0;
    let monthly = 0;
    for (const s of sales) {
      if (s.saleDate === today) daily += s.amount;
      if (s.saleDate >= weekStart && s.saleDate <= today) weekly += s.amount;
      if (s.saleDate.startsWith(monthPrefix)) monthly += s.amount;
    }
    return { daily, weekly, monthly };
  }, [sales, today, weekStart, monthPrefix]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sales.filter((s) => {
      if (dateFilter && s.saleDate !== dateFilter) return false;
      if (
        q &&
        !s.description.toLowerCase().includes(q) &&
        !s.productName.toLowerCase().includes(q) &&
        !s.paymentMethod.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === 'amount_desc') {
      return [...list].sort((a, b) => b.amount - a.amount);
    }
    if (sortBy === 'amount_asc') {
      return [...list].sort((a, b) => a.amount - b.amount);
    }
    return list;
  }, [sales, dateFilter, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredSales.length / pageSize));
  const paginatedSales = filteredSales.slice((page - 1) * pageSize, page * pageSize);

  const handleCreateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      showToast('Please enter a valid sale amount greater than ₹0.', 'error');
      return;
    }
    setSaving(true);
    try {
      await recordSale({
        businessId: business.id,
        amount: numAmount,
        description: description.trim() || productName.trim() || 'Counter sale',
        productName: productName.trim(),
        quantity: Number(quantity) || 0,
        paymentMethod,
        saleDate,
        source: 'manual',
      });
      showToast(`Recorded sale of ${formatINR(numAmount)}.`, 'success');
      setAmount('');
      setDescription('');
      setProductName('');
      setQuantity('1');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save sale.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSale) return;
    setActionBusy(true);
    try {
      await updateSaleEntry(editingSale.id, {
        amount: editingSale.amount,
        description: editingSale.description,
        productName: editingSale.productName,
        quantity: editingSale.quantity,
        paymentMethod: editingSale.paymentMethod,
        saleDate: editingSale.saleDate,
      });
      showToast('Sale transaction updated.', 'success');
      setEditingSale(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update sale.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingSale) return;
    setActionBusy(true);
    try {
      await deleteSaleEntry(deletingSale.id);
      showToast('Sale transaction deleted.', 'success');
      setDeletingSale(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete sale.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Period Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <p className="text-xs text-[#6F726B]">Today&apos;s Total Sales</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#315C46]">
            {formatINR(totals.daily)}
          </p>
        </div>
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <p className="text-xs text-[#6F726B]">Last 7 Days Total</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#292B27]">
            {formatINR(totals.weekly)}
          </p>
        </div>
        <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <p className="text-xs text-[#6F726B]">Monthly Total</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-bold text-[#292B27]">
            {formatINR(totals.monthly)}
          </p>
        </div>
      </div>

      {/* Record Sale Form */}
      <form
        onSubmit={handleCreateSale}
        className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <h2 className="font-display text-base font-bold text-[#292B27]">Record New Sale</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Amount (₹)</label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="2500"
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm font-mono-tabular focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Daily counter sales or bill note"
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">
              Product (Optional)
            </label>
            <input
              type="text"
              list="sales-product-options"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="Rice, Oil..."
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
            <datalist id="sales-product-options">
              {products.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Qty</label>
            <input
              type="number"
              min="0"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="1"
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm font-mono-tabular focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Payment</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="credit">Credit</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Date</label>
            <input
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm font-mono-tabular focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Sale'}
          </button>
        </div>
      </form>

      {/* Sales Table */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="font-display text-base font-bold text-[#292B27]">
            Sales Ledger ({filteredSales.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#8C8F87] absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search sales..."
                className="pl-9 pr-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs focus:outline-none focus:border-[#315C46]"
              />
            </div>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by date"
              className="px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs font-mono-tabular"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-xs text-[#315C46] font-medium hover:underline cursor-pointer"
              >
                Clear Date
              </button>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs"
            >
              <option value="date_desc">Newest First</option>
              <option value="amount_desc">Highest Amount</option>
              <option value="amount_asc">Lowest Amount</option>
            </select>
          </div>
        </div>

        {paginatedSales.length === 0 ? (
          <p className="text-sm text-[#6F726B] py-10 text-center">
            No matching sales records found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAE5DA] text-xs text-[#6F726B]">
                  <th className="py-2.5 pr-4 font-medium">Date</th>
                  <th className="py-2.5 pr-4 font-medium">Description</th>
                  <th className="py-2.5 pr-4 font-medium">Payment</th>
                  <th className="py-2.5 pr-4 font-medium">Source</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE5DA] text-sm">
                {paginatedSales.map((s) => (
                  <tr key={s.id} className="hover:bg-[#FAF8F2]/70">
                    <td className="py-3 pr-4 font-mono-tabular text-xs text-[#5C5F58] whitespace-nowrap">
                      {s.saleDate}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-[#292B27]">{s.description}</p>
                      {s.productName && (
                        <p className="text-xs text-[#6F726B]">
                          {s.productName} {s.quantity > 0 ? `× ${s.quantity}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs uppercase text-[#5C5F58]">
                      {s.paymentMethod}
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#6F726B] capitalize">{s.source}</td>
                    <td className="py-3 pr-4 text-right font-mono-tabular font-semibold text-[#315C46] whitespace-nowrap">
                      {formatINR(s.amount)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditingSale({ ...s })}
                        aria-label="Edit sale"
                        className="p-1.5 rounded-lg text-[#5C5F58] hover:bg-[#E6EFE6] hover:text-[#315C46] cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingSale(s)}
                        aria-label="Delete sale"
                        className="p-1.5 rounded-lg text-[#5C5F58] hover:bg-red-50 hover:text-red-600 cursor-pointer ml-1"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-xs text-[#6F726B]">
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

      {/* Edit Sale Modal */}
      {editingSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#292B27]/40 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md bg-white border border-[#EAE5DA] rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-[#292B27]">Edit Sale Entry</h3>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Amount (₹)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={editingSale.amount}
                onChange={(e) =>
                  setEditingSale({ ...editingSale, amount: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Description</label>
              <input
                type="text"
                required
                value={editingSale.description}
                onChange={(e) =>
                  setEditingSale({ ...editingSale, description: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={editingSale.saleDate}
                  onChange={(e) =>
                    setEditingSale({ ...editingSale, saleDate: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1">Payment</label>
                <select
                  value={editingSale.paymentMethod}
                  onChange={(e) =>
                    setEditingSale({
                      ...editingSale,
                      paymentMethod: e.target.value as PaymentMethod,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="credit">Credit</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSale(null)}
                className="px-4 py-2 rounded-xl border border-[#EAE5DA] text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="px-4 py-2 rounded-xl bg-[#315C46] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {actionBusy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingSale)}
        title="Delete Sale Transaction"
        message={
          deletingSale
            ? `Are you sure you want to delete "${deletingSale.description}" (${formatINR(
                deletingSale.amount
              )})? This will immediately update your sales totals.`
            : ''
        }
        confirmLabel="Delete Sale"
        danger
        loading={actionBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingSale(null)}
      />
    </div>
  );
};
