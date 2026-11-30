import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, Search, UserPlus } from 'lucide-react';
import type { Business, CreditTransaction, Customer } from '../types/business';
import {
  addCustomerRecord,
  recordCustomerCreditTransaction,
  updateCustomerRecord,
} from '../lib/firestoreService';
import { formatINR, getTodayIsoDate } from '../lib/translations';
import { useToast } from '../components/ToastProvider';

interface CustomersPageProps {
  business: Business;
  customers: Customer[];
  creditTransactions: CreditTransaction[];
}

export const CustomersPage: React.FC<CustomersPageProps> = ({
  business,
  customers,
  creditTransactions,
}) => {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');

  // Add Customer form
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [addingCustomer, setAddingCustomer] = useState(false);

  // Credit / Repayment modal
  const [txModal, setTxModal] = useState<{
    customer: Customer;
    type: 'credit' | 'repayment';
  } | null>(null);
  const [txAmount, setTxAmount] = useState('');
  const [txNote, setTxNote] = useState('');
  const [txDate, setTxDate] = useState(getTodayIsoDate());
  const [txSaving, setTxSaving] = useState(false);

  // Edit customer modal
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.nameLower.includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const selectedCustomer = useMemo(
    () =>
      customers.find((c) => c.id === selectedCustomerId) ||
      filteredCustomers[0] ||
      null,
    [customers, filteredCustomers, selectedCustomerId]
  );

  const selectedHistory = useMemo(() => {
    if (!selectedCustomer) return [];
    return creditTransactions.filter((t) => t.customerId === selectedCustomer.id);
  }, [creditTransactions, selectedCustomer]);

  const totalOutstanding = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(0, c.outstandingBalance), 0),
    [customers]
  );

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setAddingCustomer(true);
    try {
      const id = await addCustomerRecord({
        businessId: business.id,
        name: newName.trim(),
        phone: newPhone.trim(),
        notes: newNotes.trim(),
      });
      setSelectedCustomerId(id);
      setNewName('');
      setNewPhone('');
      setNewNotes('');
      showToast('Customer added to ledger.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add customer.', 'error');
    } finally {
      setAddingCustomer(false);
    }
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txModal) return;
    const amt = Number(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid amount greater than ₹0.', 'error');
      return;
    }
    setTxSaving(true);
    try {
      await recordCustomerCreditTransaction({
        businessId: business.id,
        customerId: txModal.customer.id,
        customerName: txModal.customer.name,
        type: txModal.type,
        amount: amt,
        note: txNote.trim() || `${txModal.type === 'credit' ? 'Credit given' : 'Repayment received'}`,
        transactionDate: txDate,
        source: 'manual',
        existingCustomers: customers,
      });
      showToast(
        `${txModal.type === 'credit' ? 'Credit added' : 'Repayment recorded'} for ${txModal.customer.name}.`,
        'success'
      );
      setTxModal(null);
      setTxAmount('');
      setTxNote('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Transaction failed.', 'error');
    } finally {
      setTxSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setEditSaving(true);
    try {
      await updateCustomerRecord(editingCustomer.id, {
        name: editingCustomer.name,
        phone: editingCustomer.phone,
        notes: editingCustomer.notes,
      });
      showToast('Customer details updated.', 'success');
      setEditingCustomer(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update customer.', 'error');
    } finally {
      setEditSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Summary + Add Customer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-[#EAE5DA] rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#6F726B]">Total Outstanding Customer Credit</p>
            <p className="mt-2 font-mono-tabular text-3xl font-bold text-[#292B27]">
              {formatINR(totalOutstanding)}
            </p>
          </div>
          <p className="mt-4 text-xs text-[#6F726B]">
            Across {customers.length} customer accounts
          </p>
        </div>

        <form
          onSubmit={handleAddCustomer}
          className="lg:col-span-8 bg-white border border-[#EAE5DA] rounded-2xl p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#315C46]" />
            <h2 className="font-display text-base font-bold text-[#292B27]">Add Customer</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Customer Name (e.g., Ramesh)"
              className="px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
            <input
              type="text"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Phone (optional)"
              className="px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={addingCustomer}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#315C46] text-white text-xs font-medium hover:bg-[#274A38] cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {addingCustomer ? 'Adding...' : 'Add Customer'}
            </button>
          </div>
        </form>
      </div>

      {/* Customer List + Selected Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Customer Directory */}
        <div className="lg:col-span-7 bg-white border border-[#EAE5DA] rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-base font-bold text-[#292B27]">
              Customers ({filteredCustomers.length})
            </h2>
            <div className="relative">
              <Search className="w-4 h-4 text-[#8C8F87] absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer..."
                className="pl-9 pr-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs focus:outline-none focus:border-[#315C46]"
              />
            </div>
          </div>

          {filteredCustomers.length === 0 ? (
            <p className="text-sm text-[#6F726B] py-10 text-center">
              No customers yet. Add a customer above or say &ldquo;Add 500 rupees to Ramesh&apos;s credit&rdquo;.
            </p>
          ) : (
            <div className="divide-y divide-[#EAE5DA]">
              {filteredCustomers.map((c) => {
                const isSelected = selectedCustomer?.id === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedCustomerId(c.id)}
                    className={`py-3.5 px-3 -mx-3 rounded-xl flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#E6EFE6]/60' : 'hover:bg-[#FAF8F2]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-sm text-[#292B27] truncate">{c.name}</p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingCustomer({ ...c });
                          }}
                          aria-label={`Edit ${c.name}`}
                          className="p-1 rounded-lg text-[#6F726B] hover:text-[#315C46] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-[#6F726B] truncate">
                        {c.phone || 'No phone'} · Credit: {formatINR(c.totalCredit)} · Repaid:{' '}
                        {formatINR(c.totalRepaid)}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-[11px] text-[#6F726B]">Balance</p>
                        <p
                          className={`font-mono-tabular text-sm font-bold ${
                            c.outstandingBalance > 0 ? 'text-[#C25E28]' : 'text-[#315C46]'
                          }`}
                        >
                          {formatINR(c.outstandingBalance)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTxModal({ customer: c, type: 'credit' });
                            setTxDate(getTodayIsoDate());
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#FFF4E8] text-[#9C5714] border border-[#E9A15B]/40 text-xs font-medium hover:bg-[#FCE6CF] cursor-pointer whitespace-nowrap"
                        >
                          + Credit
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTxModal({ customer: c, type: 'repayment' });
                            setTxDate(getTodayIsoDate());
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#E6EFE6] text-[#315C46] border border-[#315C46]/25 text-xs font-medium hover:bg-[#D5E5D5] cursor-pointer whitespace-nowrap"
                        >
                          + Repay
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Customer Transaction History */}
        <div className="lg:col-span-5 bg-white border border-[#EAE5DA] rounded-2xl p-5">
          {selectedCustomer ? (
            <>
              <div className="border-b border-[#EAE5DA] pb-4">
                <h3 className="font-display text-base font-bold text-[#292B27]">
                  {selectedCustomer.name} — Ledger History
                </h3>
                <p className="text-xs text-[#6F726B] mt-1">
                  {selectedCustomer.notes || 'Credit & repayment entries'}
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-[#FAF8F2] p-2.5">
                    <span className="text-[#6F726B] block">Given</span>
                    <span className="font-mono-tabular font-semibold text-[#292B27]">
                      {formatINR(selectedCustomer.totalCredit)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#FAF8F2] p-2.5">
                    <span className="text-[#6F726B] block">Repaid</span>
                    <span className="font-mono-tabular font-semibold text-[#315C46]">
                      {formatINR(selectedCustomer.totalRepaid)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#FAF8F2] p-2.5">
                    <span className="text-[#6F726B] block">Due</span>
                    <span className="font-mono-tabular font-semibold text-[#C25E28]">
                      {formatINR(selectedCustomer.outstandingBalance)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 divide-y divide-[#EAE5DA] max-h-96 overflow-y-auto">
                {selectedHistory.length === 0 ? (
                  <p className="text-xs text-[#6F726B] py-8 text-center">
                    No credit or repayment transactions recorded for {selectedCustomer.name} yet.
                  </p>
                ) : (
                  selectedHistory.map((t) => (
                    <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            t.type === 'credit'
                              ? 'bg-[#FFF4E8] text-[#C25E28]'
                              : 'bg-[#E6EFE6] text-[#315C46]'
                          }`}
                        >
                          {t.type === 'credit' ? (
                            <ArrowUpRight className="w-4 h-4" />
                          ) : (
                            <ArrowDownLeft className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#292B27] truncate">
                            {t.note || (t.type === 'credit' ? 'Credit given' : 'Repayment')}
                          </p>
                          <p className="text-[11px] text-[#6F726B]">
                            {t.transactionDate} · {t.source}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono-tabular text-xs font-semibold whitespace-nowrap ${
                          t.type === 'credit' ? 'text-[#C25E28]' : 'text-[#315C46]'
                        }`}
                      >
                        {t.type === 'credit' ? '+' : '-'}
                        {formatINR(t.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-[#6F726B] py-12 text-center">
              Select a customer to view their credit and repayment ledger.
            </p>
          )}
        </div>
      </div>

      {/* Record Credit / Repayment Modal */}
      {txModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#292B27]/40 p-4">
          <form
            onSubmit={handleSaveTx}
            className="w-full max-w-md bg-white border border-[#EAE5DA] rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-[#292B27]">
              {txModal.type === 'credit' ? 'Add Customer Credit' : 'Record Repayment'} —{' '}
              {txModal.customer.name}
            </h3>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Amount (₹)</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="500"
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Note</label>
              <input
                type="text"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder={txModal.type === 'credit' ? 'Grocery items on credit' : 'Cash / UPI received'}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Date</label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm font-mono-tabular"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTxModal(null)}
                className="px-4 py-2 rounded-xl border border-[#EAE5DA] text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={txSaving}
                className="px-4 py-2 rounded-xl bg-[#315C46] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {txSaving ? 'Saving...' : 'Confirm & Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Customer Modal */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#292B27]/40 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md bg-white border border-[#EAE5DA] rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-[#292B27]">Edit Customer</h3>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Name</label>
              <input
                type="text"
                required
                value={editingCustomer.name}
                onChange={(e) =>
                  setEditingCustomer({ ...editingCustomer, name: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Phone</label>
              <input
                type="text"
                value={editingCustomer.phone}
                onChange={(e) =>
                  setEditingCustomer({ ...editingCustomer, phone: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Notes</label>
              <input
                type="text"
                value={editingCustomer.notes}
                onChange={(e) =>
                  setEditingCustomer({ ...editingCustomer, notes: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="px-4 py-2 rounded-xl border border-[#EAE5DA] text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="px-4 py-2 rounded-xl bg-[#315C46] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {editSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
