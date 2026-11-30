import React, { useMemo, useState } from 'react';
import { AlertTriangle, Minus, PackagePlus, Pencil, Plus, Search } from 'lucide-react';
import type { Business, InventoryTransaction, Product } from '../types/business';
import {
  addProductRecord,
  adjustInventoryStock,
  updateProductDetails,
} from '../lib/firestoreService';
import { formatINR } from '../lib/translations';
import { useToast } from '../components/ToastProvider';

interface InventoryPageProps {
  business: Business;
  products: Product[];
  inventoryTransactions: InventoryTransaction[];
}

export const InventoryPage: React.FC<InventoryPageProps> = ({
  business,
  products,
  inventoryTransactions,
}) => {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'low'>('all');

  // Add Product Form
  const [name, setName] = useState('');
  const [category, setCategory] = useState('General');
  const [unit, setUnit] = useState('packets');
  const [quantity, setQuantity] = useState('');
  const [minStockLevel, setMinStockLevel] = useState('5');
  const [unitPrice, setUnitPrice] = useState('');
  const [adding, setAdding] = useState(false);

  // Adjust stock modal
  const [stockModal, setStockModal] = useState<{
    product: Product;
    type: 'add' | 'remove';
  } | null>(null);
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);

  // Edit product modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editBusy, setEditBusy] = useState(false);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.quantity <= p.minStockLevel).length,
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filterMode === 'low' && p.quantity > p.minStockLevel) return false;
      if (q && !p.nameLower.includes(q) && !p.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, search, filterMode]);

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const qty = Number(quantity) || 0;
    const min = Number(minStockLevel) || 0;
    const price = Number(unitPrice) || 0;
    if (qty < 0 || min < 0 || price < 0) {
      showToast('Quantities and prices cannot be negative.', 'error');
      return;
    }
    setAdding(true);
    try {
      await addProductRecord({
        businessId: business.id,
        name: name.trim(),
        category: category.trim() || 'General',
        unit: unit.trim() || 'units',
        quantity: qty,
        minStockLevel: min,
        unitPrice: price,
      });
      showToast(`Added "${name.trim()}" to inventory.`, 'success');
      setName('');
      setQuantity('');
      setUnitPrice('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add product.', 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModal) return;
    const qty = Number(adjustQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      showToast('Please enter a positive quantity.', 'error');
      return;
    }
    setAdjustBusy(true);
    try {
      await adjustInventoryStock({
        businessId: business.id,
        productId: stockModal.product.id,
        productName: stockModal.product.name,
        type: stockModal.type,
        quantity: qty,
        unit: stockModal.product.unit,
        note: adjustNote.trim() || `Manual stock ${stockModal.type}`,
        source: 'manual',
        existingProducts: products,
      });
      showToast(
        `${stockModal.type === 'add' ? 'Added' : 'Removed'} ${qty} ${stockModal.product.unit} of ${stockModal.product.name}.`,
        'success'
      );
      setStockModal(null);
      setAdjustQty('');
      setAdjustNote('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update stock.', 'error');
    } finally {
      setAdjustBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setEditBusy(true);
    try {
      await updateProductDetails(editingProduct.id, {
        name: editingProduct.name,
        unit: editingProduct.unit,
        minStockLevel: editingProduct.minStockLevel,
        unitPrice: editingProduct.unitPrice,
        category: editingProduct.category,
      });
      showToast('Product details updated.', 'success');
      setEditingProduct(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update product.', 'error');
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Product Form */}
      <form
        onSubmit={handleAddProduct}
        className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PackagePlus className="w-4 h-4 text-[#315C46]" />
            <h2 className="font-display text-base font-bold text-[#292B27]">Add New Product</h2>
          </div>
          {lowStockCount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C25E28]">
              <AlertTriangle className="w-3.5 h-3.5" />
              {lowStockCount} low-stock alerts
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Product Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Rice Packets (25kg)"
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Unit</label>
            <input
              type="text"
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="packets, kg, pcs"
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Initial Qty</label>
            <input
              type="number"
              min="0"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="20"
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm font-mono-tabular focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Min Alert Level</label>
            <input
              type="number"
              min="0"
              required
              value={minStockLevel}
              onChange={(e) => setMinStockLevel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm font-mono-tabular focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Unit Price (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm font-mono-tabular focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs text-[#5C5F58]">Category:</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={adding}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {adding ? 'Adding...' : 'Add Product'}
          </button>
        </div>
      </form>

      {/* Inventory Table */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-bold text-[#292B27]">
              Stock Catalog ({filteredProducts.length})
            </h2>
            <div className="flex items-center gap-1 p-1 bg-[#FAF8F2] border border-[#EAE5DA] rounded-xl">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  filterMode === 'all' ? 'bg-white text-[#315C46] shadow-xs' : 'text-[#5C5F58]'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('low')}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  filterMode === 'low' ? 'bg-white text-[#C25E28] shadow-xs' : 'text-[#5C5F58]'
                }`}
              >
                Low Stock ({lowStockCount})
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#8C8F87] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products..."
              className="pl-9 pr-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs focus:outline-none focus:border-[#315C46]"
            />
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <p className="text-sm text-[#6F726B] py-10 text-center">
            No products match this filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EAE5DA] text-xs text-[#6F726B]">
                  <th className="py-2.5 pr-4 font-medium">Product</th>
                  <th className="py-2.5 pr-4 font-medium">Category</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Available</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Min Level</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Unit Price</th>
                  <th className="py-2.5 font-medium text-right">Stock Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE5DA] text-sm">
                {filteredProducts.map((p) => {
                  const isLow = p.quantity <= p.minStockLevel;
                  return (
                    <tr key={p.id} className="hover:bg-[#FAF8F2]/70">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#292B27]">{p.name}</p>
                        {isLow && (
                          <p className="text-xs text-[#C25E28] font-medium">Low stock alert</p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#6F726B]">{p.category}</td>
                      <td
                        className={`py-3 pr-4 text-right font-mono-tabular font-bold whitespace-nowrap ${
                          isLow ? 'text-[#C25E28]' : 'text-[#315C46]'
                        }`}
                      >
                        {p.quantity} {p.unit}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular text-xs text-[#6F726B]">
                        {p.minStockLevel} {p.unit}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono-tabular text-xs text-[#292B27]">
                        {p.unitPrice > 0 ? formatINR(p.unitPrice) : '—'}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setStockModal({ product: p, type: 'add' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E6EFE6] text-[#315C46] text-xs font-medium hover:bg-[#D5E5D5] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                          <button
                            type="button"
                            onClick={() => setStockModal({ product: p, type: 'remove' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFF4E8] text-[#9C5714] text-xs font-medium hover:bg-[#FCE6CF] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                            Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProduct({ ...p })}
                            aria-label={`Edit ${p.name}`}
                            className="p-1.5 rounded-lg text-[#5C5F58] hover:bg-[#FAF8F2] cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inventory Movement History */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-[#292B27] mb-3">
          Recent Stock Movements
        </h2>
        {inventoryTransactions.length === 0 ? (
          <p className="text-xs text-[#6F726B] py-6 text-center">
            No stock adjustments logged yet.
          </p>
        ) : (
          <div className="divide-y divide-[#EAE5DA]">
            {inventoryTransactions.slice(0, 15).map((tx) => (
              <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-medium text-[#292B27]">{tx.productName}</p>
                  <p className="text-[#6F726B]">
                    {tx.note || tx.type} · {tx.source}
                  </p>
                </div>
                <div className="text-right font-mono-tabular">
                  <p
                    className={`font-semibold ${
                      tx.quantityDelta >= 0 ? 'text-[#315C46]' : 'text-[#C25E28]'
                    }`}
                  >
                    {tx.quantityDelta >= 0 ? `+${tx.quantityDelta}` : tx.quantityDelta}
                  </p>
                  <p className="text-[11px] text-[#6F726B]">Bal: {tx.resultingQuantity}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Stock Adjustment Modal */}
      {stockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#292B27]/40 p-4">
          <form
            onSubmit={handleAdjustStock}
            className="w-full max-w-md bg-white border border-[#EAE5DA] rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-[#292B27]">
              {stockModal.type === 'add' ? 'Add Stock' : 'Remove Stock'} —{' '}
              {stockModal.product.name}
            </h3>
            <p className="text-xs text-[#6F726B]">
              Current available stock:{' '}
              <span className="font-mono-tabular font-semibold text-[#292B27]">
                {stockModal.product.quantity} {stockModal.product.unit}
              </span>
            </p>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">
                Quantity ({stockModal.product.unit})
              </label>
              <input
                type="number"
                required
                min="1"
                max={stockModal.type === 'remove' ? stockModal.product.quantity : 10000000}
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Reason / Note</label>
              <input
                type="text"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder={
                  stockModal.type === 'add' ? 'Supplier restock' : 'Counter sale / wastage'
                }
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStockModal(null)}
                className="px-4 py-2 rounded-xl border border-[#EAE5DA] text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adjustBusy}
                className="px-4 py-2 rounded-xl bg-[#315C46] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {adjustBusy ? 'Updating...' : 'Update Stock'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#292B27]/40 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md bg-white border border-[#EAE5DA] rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-[#292B27]">Edit Product Details</h3>
            <div>
              <label className="block text-xs font-medium text-[#5C5F58] mb-1">Product Name</label>
              <input
                type="text"
                required
                value={editingProduct.name}
                onChange={(e) =>
                  setEditingProduct({ ...editingProduct, name: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1">Unit</label>
                <input
                  type="text"
                  required
                  value={editingProduct.unit}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, unit: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1">
                  Min Stock Level
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={editingProduct.minStockLevel}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      minStockLevel: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm font-mono-tabular"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1">
                  Unit Price (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editingProduct.unitPrice}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      unitPrice: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5F58] mb-1">Category</label>
                <input
                  type="text"
                  value={editingProduct.category}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, category: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-xl border border-[#EAE5DA] text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="px-4 py-2 rounded-xl bg-[#315C46] text-white text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {editBusy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
