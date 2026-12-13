import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpDown,
  Barcode,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { DbStatusBanner } from '../components/DbStatusBanner.tsx';
import { useApp } from '../context/AppContext.tsx';
import { api, exportRowsToCsv, formatCurrency, formatNumber } from '../lib/api.ts';
import type { ProductItem } from '../types.ts';

export function InventoryPage() {
  const { health, healthLoading, refreshHealth, user, navigate, notify } = useApp();
  const [tab, setTab] = useState<'products' | 'categories' | 'suppliers' | 'movements'>('products');

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [storeId, setStoreId] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [stores, setStores] = useState<Record<string, unknown>[]>([]);
  const [categories, setCategories] = useState<Record<string, unknown>[]>([]);
  const [suppliers, setSuppliers] = useState<Record<string, unknown>[]>([]);
  const [movements, setMovements] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);

  // Modals
  const [detailProduct, setDetailProduct] = useState<ProductItem | null>(null);
  const [formModal, setFormModal] = useState<{ mode: 'create' | 'edit'; product?: ProductItem } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductItem | null>(null);
  const [restockTarget, setRestockTarget] = useState<ProductItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Product Form fields
  const [fName, setFName] = useState('');
  const [fSku, setFSku] = useState('');
  const [fBarcode, setFBarcode] = useState('');
  const [fPrice, setFPrice] = useState('');
  const [fCatId, setFCatId] = useState('');
  const [fSupId, setFSupId] = useState('');
  const [fStoreId, setFStoreId] = useState('');
  const [fInitQty, setFInitQty] = useState('0');
  const [fReorder, setFReorder] = useState('10');

  // Restock Form fields
  const [rStoreId, setRStoreId] = useState('');
  const [rQty, setRQty] = useState('10');
  const [rReason, setRReason] = useState('Supplier Replenishment');

  // Category & Supplier Quick Add
  const [newCatName, setNewCatName] = useState('');
  const [newSupName, setNewSupName] = useState('');
  const [newSupPhone, setNewSupPhone] = useState('');
  const [newSupEmail, setNewSupEmail] = useState('');

  const loadLookups = useCallback(async () => {
    if (!health?.connected) return;
    try {
      const [st, cat, sup] = await Promise.all([
        api.get<{ stores: Record<string, unknown>[] }>('/api/stores'),
        api.get<{ categories: Record<string, unknown>[] }>('/api/categories'),
        api.get<{ suppliers: Record<string, unknown>[] }>('/api/suppliers'),
      ]);
      setStores(st.stores || []);
      setCategories(cat.categories || []);
      setSuppliers(sup.suppliers || []);
    } catch {
      // ignore
    }
  }, [health?.connected]);

  const loadProducts = useCallback(async () => {
    if (!health?.connected) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortDir,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (categoryId) qs.set('categoryId', categoryId);
      if (storeId) qs.set('storeId', storeId);
      if (lowStock) qs.set('lowStock', 'true');

      const res = await api.get<{ products: ProductItem[]; total: number }>(`/api/products?${qs}`);
      setProducts(res.products || []);
      setTotal(res.total || 0);
    } catch (err) {
      notify('error', 'Failed to load products', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [health?.connected, page, search, categoryId, storeId, lowStock, sortBy, sortDir, notify]);

  const loadMovements = useCallback(async () => {
    if (!health?.connected) return;
    try {
      const res = await api.get<{ movements: Record<string, unknown>[] }>('/api/inventory/movements');
      setMovements(res.movements || []);
    } catch {
      setMovements([]);
    }
  }, [health?.connected]);

  useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (tab === 'movements') loadMovements();
  }, [tab, loadMovements]);

  const openCreateModal = () => {
    setFName('');
    setFSku('');
    setFBarcode('');
    setFPrice('');
    setFCatId(categories[0] ? String(categories[0].category_id ?? categories[0].id ?? '') : '');
    setFSupId('');
    setFStoreId(stores[0] ? String(stores[0].store_id ?? stores[0].id ?? '') : '');
    setFInitQty('25');
    setFReorder('10');
    setFormModal({ mode: 'create' });
  };

  const openEditModal = (p: ProductItem) => {
    setFName(p.product_name);
    setFSku(p.sku ?? '');
    setFBarcode(p.barcode ?? '');
    setFPrice(String(p.unit_price));
    setFCatId(p.category_id ? String(p.category_id) : '');
    setFSupId(p.supplier_id ? String(p.supplier_id) : '');
    setFormModal({ mode: 'edit', product: p });
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      notify('error', 'Authentication required', 'Sign in on the Security & Access page before modifying products.');
      return;
    }
    setSubmitting(true);
    try {
      if (formModal?.mode === 'create') {
        await api.post('/api/products', {
          product_name: fName,
          sku: fSku || undefined,
          barcode: fBarcode || undefined,
          unit_price: Number(fPrice),
          category_id: fCatId ? Number(fCatId) : undefined,
          supplier_id: fSupId ? Number(fSupId) : undefined,
          store_id: fStoreId ? Number(fStoreId) : undefined,
          initial_quantity: Number(fInitQty),
          reorder_level: Number(fReorder),
        });
        notify('success', 'Product created', `"${fName}" saved to PostgreSQL.`);
      } else if (formModal?.product) {
        await api.put(`/api/products/${formModal.product.product_id}`, {
          product_name: fName,
          sku: fSku || undefined,
          barcode: fBarcode || undefined,
          unit_price: Number(fPrice),
          category_id: fCatId ? Number(fCatId) : undefined,
          supplier_id: fSupId ? Number(fSupId) : null,
          store_id: formModal.product.store_id ?? undefined,
        });
        notify('success', 'Product updated', `"${fName}" updated in PostgreSQL.`);
      }
      setFormModal(null);
      loadProducts();
    } catch (err) {
      notify('error', 'Save failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      const qs = deleteTarget.store_id != null ? `?storeId=${deleteTarget.store_id}` : '';
      await api.delete(`/api/products/${deleteTarget.product_id}${qs}`);
      notify('success', 'Product deleted', `"${deleteTarget.product_name}" removed.`);
      setDeleteTarget(null);
      loadProducts();
    } catch (err) {
      notify('error', 'Delete blocked', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    if (!user) {
      notify('error', 'Authentication required', 'Sign in first to restock store inventory.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/api/inventory/restock', {
        store_id: Number(rStoreId),
        product_id: restockTarget.product_id,
        quantity: Number(rQty),
        reason: rReason,
      });
      notify('success', 'Inventory restocked', `Added ${rQty} units to Store #${rStoreId}.`);
      setRestockTarget(null);
      loadProducts();
      loadMovements();
    } catch (err) {
      notify('error', 'Restock failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await api.post('/api/categories', { category_name: newCatName.trim() });
      notify('success', 'Category added', `"${newCatName.trim()}" saved.`);
      setNewCatName('');
      loadLookups();
    } catch (err) {
      notify('error', 'Failed to add category', err instanceof Error ? err.message : undefined);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSupName.trim()) return;
    try {
      await api.post('/api/suppliers', {
        supplier_name: newSupName.trim(),
        phone: newSupPhone.trim(),
        email: newSupEmail.trim(),
      });
      notify('success', 'Supplier added', `"${newSupName.trim()}" saved.`);
      setNewSupName('');
      setNewSupPhone('');
      setNewSupEmail('');
      loadLookups();
    } catch (err) {
      notify('error', 'Failed to add supplier', err instanceof Error ? err.message : undefined);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <DbStatusBanner health={health} onRetry={refreshHealth} loading={healthLoading} />

      {!user && health?.connected && (
        <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-slate-700 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-300 sm:flex-row sm:items-center sm:justify-between">
          <span>
            You are viewing live inventory in read-only mode. Sign in with a store manager or admin account to add, edit, restock, or delete records.
          </span>
          <button
            type="button"
            onClick={() => navigate('/security')}
            className="rounded-lg bg-blue-700 px-3 py-1.5 font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            Sign In to Modify
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
          {(
            [
              { id: 'products', label: 'Products & Stock' },
              { id: 'categories', label: 'Categories' },
              { id: 'suppliers', label: 'Suppliers' },
              { id: 'movements', label: 'Stock Movements' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#162547] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'products' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                exportRowsToCsv(
                  'sales_store_inventory.csv',
                  products.map((p) => ({
                    product_id: p.product_id,
                    product_name: p.product_name,
                    sku: p.sku ?? '',
                    barcode: p.barcode ?? '',
                    category: p.category_name ?? '',
                    unit_price: p.unit_price,
                    stock_quantity: p.stock_quantity,
                    reorder_level: p.reorder_level,
                  }))
                );
              }}
              disabled={products.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              disabled={!health?.connected}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Product
            </button>
          </div>
        )}
      </div>

      {/* Tab 1: Products & Stock */}
      {tab === 'products' && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33] sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by product name, SKU, or barcode..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">All Categories</option>
              {categories.map((c, idx) => {
                const id = String(c.category_id ?? c.id ?? '');
                return (
                  <option key={`${c.store_id ?? '0'}-${id}-${idx}`} value={id}>
                    {String(c.category_name ?? c.name ?? '')}
                  </option>
                );
              })}
            </select>

            <select
              value={storeId}
              onChange={(e) => {
                setStoreId(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">All Stores</option>
              {stores.map((s) => {
                const id = String(s.store_id ?? s.id ?? '');
                return (
                  <option key={id} value={id}>
                    {String(s.store_name ?? s.name ?? '')}
                  </option>
                );
              })}
            </select>

            <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <span>Low-Stock Alerts Only</span>
              <input
                type="checkbox"
                checked={lowStock}
                onChange={(e) => {
                  setLowStock(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded accent-blue-700"
              />
            </label>
          </div>

          {/* Data Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          setSortBy('name');
                          setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                      >
                        Product <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">SKU / Barcode</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          setSortBy('price');
                          setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                      >
                        Unit Price <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          setSortBy('stock');
                          setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                      >
                        Stock <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        Loading inventory from PostgreSQL...
                      </td>
                    </tr>
                  )}
                  {!loading && products.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        {health?.connected
                          ? 'No products found for the current filters.'
                          : 'Connect Neon PostgreSQL to view and manage products.'}
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    products.map((p) => {
                      const isLow = p.stock_quantity <= p.reorder_level;
                      const isOut = p.stock_quantity <= 0;
                      return (
                        <tr key={`${p.store_id ?? '0'}-${p.product_id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                            {p.product_name}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                            {p.sku || '—'}
                            {p.barcode ? ` · ${p.barcode}` : ''}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {p.category_name || 'Uncategorized'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                            {formatCurrency(p.unit_price)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                            {formatNumber(p.stock_quantity)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-medium ${
                                isOut
                                  ? 'text-red-600 dark:text-red-400'
                                  : isLow
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailProduct(p)}
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                                title="View Details"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRestockTarget(p);
                                  setRStoreId(
                                    p.store_id != null
                                      ? String(p.store_id)
                                      : stores[0]
                                        ? String(stores[0].store_id ?? stores[0].id ?? '')
                                        : '1'
                                  );
                                }}
                                className="rounded p-1.5 text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
                                title="Restock"
                              >
                                <PackagePlus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                                title="Edit"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(p)}
                                className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                title="Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <span className="tabular-nums">
                Page {page} of {totalPages} · {formatNumber(total)} total products
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Categories */}
      {tab === 'categories' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateCategory}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#0F1A33]"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Add Category
            </h3>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Category Name
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="e.g. Beverages"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <button
              type="submit"
              disabled={!health?.connected}
              className="w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              Create Category
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Registered Categories ({categories.length})
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">ID</th>
                    <th className="py-2 font-semibold">Category Name</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {categories.map((c, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-4 font-mono tabular-nums">
                        {String(c.category_id ?? c.id ?? idx + 1)}
                      </td>
                      <td className="py-2 font-medium">{String(c.category_name ?? c.name ?? '')}</td>
                    </tr>
                  ))}
                  {categories.length === 0 && (
                    <tr>
                      <td colSpan={2} className="py-6 text-center text-slate-500">
                        No categories available.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Suppliers */}
      {tab === 'suppliers' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateSupplier}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#0F1A33]"
          >
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Add Supplier
            </h3>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Supplier Name
              <input
                type="text"
                required
                value={newSupName}
                onChange={(e) => setNewSupName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Phone
              <input
                type="text"
                value={newSupPhone}
                onChange={(e) => setNewSupPhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Email
              <input
                type="email"
                value={newSupEmail}
                onChange={(e) => setNewSupEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <button
              type="submit"
              disabled={!health?.connected}
              className="w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              Create Supplier
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Registered Suppliers ({suppliers.length})
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">ID</th>
                    <th className="py-2 pr-4 font-semibold">Supplier</th>
                    <th className="py-2 pr-4 font-semibold">Phone</th>
                    <th className="py-2 font-semibold">City / Email</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {suppliers.map((s, idx) => (
                    <tr key={`${s.store_id ?? '0'}-${s.supplier_id ?? idx}`}>
                      <td className="py-2 pr-4 font-mono">{String(s.supplier_id ?? s.id ?? idx + 1)}</td>
                      <td className="py-2 pr-4 font-medium">{String(s.supplier_name ?? s.name ?? '')}</td>
                      <td className="py-2 pr-4 font-mono">{String(s.phone ?? s.contact_phone ?? '—')}</td>
                      <td className="py-2">{String(s.email ?? s.contact_email ?? s.city ?? '—')}</td>
                    </tr>
                  ))}
                  {suppliers.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500">
                        No suppliers found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Stock Movements */}
      {tab === 'movements' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
          <div className="flex items-center justify-between pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Stock Movement Ledger
            </h3>
            <button
              type="button"
              onClick={loadMovements}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Store</th>
                  <th className="py-2 pr-3 font-semibold">Product</th>
                  <th className="py-2 pr-3 font-semibold">Type</th>
                  <th className="py-2 pr-3 text-right font-semibold">Qty Change</th>
                  <th className="py-2 font-semibold">Notes / Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {movements.map((m, idx) => {
                  const qtyDelta = Number(m.change_qty ?? m.quantity_change ?? m.quantity ?? m.qty_change ?? 0);
                  const noteText =
                    m.previous_qty != null && m.new_qty != null
                      ? `${m.previous_qty} → ${m.new_qty}${m.transaction_id ? ` · ${m.transaction_id}` : ''}`
                      : String(m.transaction_id ?? m.notes ?? m.reference ?? m.description ?? '—');
                  return (
                    <tr key={String(m.movement_id ?? idx)}>
                      <td className="py-2 pr-3">{String(m.store_name ?? m.store_id ?? '—')}</td>
                      <td className="py-2 pr-3 font-medium">{String(m.product_name ?? m.product_id ?? '—')}</td>
                      <td className="py-2 pr-3 font-mono">{String(m.reason ?? m.movement_type ?? m.type ?? 'MOVEMENT')}</td>
                      <td className={`py-2 pr-3 text-right font-mono tabular-nums ${qtyDelta < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {qtyDelta > 0 ? `+${qtyDelta}` : String(qtyDelta)}
                      </td>
                      <td className="py-2 text-slate-500">{noteText}</td>
                    </tr>
                  );
                })}
                {movements.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No stock movement records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Product Details Modal */}
      {detailProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {detailProduct.product_name}
                </h3>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                  <span>SKU: {detailProduct.sku || 'N/A'}</span>
                  <span>·</span>
                  <span>{detailProduct.category_name || 'Uncategorized'}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailProduct.barcode && (
              <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center gap-2 text-xs font-mono">
                  <Barcode className="h-5 w-5 text-slate-600 dark:text-slate-300" />
                  <span>{detailProduct.barcode}</span>
                </div>
                <span className="font-mono text-sm font-bold tabular-nums">
                  {formatCurrency(detailProduct.unit_price)}
                </span>
              </div>
            )}

            <div className="mt-4">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Store-Specific Inventory
              </h4>
              <div className="mt-2 space-y-2">
                {detailProduct.store_inventory.length === 0 ? (
                  <p className="text-xs text-slate-500">No inventory rows linked to stores yet.</p>
                ) : (
                  detailProduct.store_inventory.map((si) => (
                    <div
                      key={`${si.store_id}-${si.product_id}`}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                    >
                      <span className="font-medium">{si.store_name}</span>
                      <span className="font-mono tabular-nums">
                        {si.quantity} units (reorder ≤ {si.reorder_level})
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {formModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0F1A33] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {formModal.mode === 'create' ? 'Add New Product' : 'Update Product'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Product Name
                <input
                  type="text"
                  required
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                SKU
                <input
                  type="text"
                  value={fSku}
                  onChange={(e) => setFSku(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Barcode
                <input
                  type="text"
                  value={fBarcode}
                  onChange={(e) => setFBarcode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unit Price
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={fPrice}
                  onChange={(e) => setFPrice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Category
                <select
                  value={fCatId}
                  onChange={(e) => setFCatId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="">Select category</option>
                  {categories.map((c, idx) => {
                    const id = String(c.category_id ?? c.id ?? '');
                    return (
                      <option key={`${c.store_id ?? '0'}-${id}-${idx}`} value={id}>
                        {String(c.category_name ?? c.name ?? '')}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Supplier
                <select
                  value={fSupId}
                  onChange={(e) => setFSupId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="">Optional supplier</option>
                  {suppliers.map((s, idx) => {
                    const id = String(s.supplier_id ?? s.id ?? '');
                    return (
                      <option key={`${s.store_id ?? '0'}-${id}-${idx}`} value={id}>
                        {String(s.supplier_name ?? s.name ?? '')}
                      </option>
                    );
                  })}
                </select>
              </label>

              {formModal.mode === 'create' && (
                <>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Initial Store
                    <select
                      value={fStoreId}
                      onChange={(e) => setFStoreId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {stores.map((s) => {
                        const id = String(s.store_id ?? s.id ?? '');
                        return (
                          <option key={id} value={id}>
                            {String(s.store_name ?? s.name ?? '')}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Initial Quantity
                    <input
                      type="number"
                      min="0"
                      value={fInitQty}
                      onChange={(e) => setFInitQty(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Reorder Level
                    <input
                      type="number"
                      min="0"
                      value={fReorder}
                      onChange={(e) => setFReorder(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </label>
                </>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setFormModal(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Restock Modal */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleRestock}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0F1A33] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Restock: {restockTarget.product_name}
              </h3>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Destination Store
              <select
                value={rStoreId}
                onChange={(e) => setRStoreId(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {stores.map((s) => {
                  const id = String(s.store_id ?? s.id ?? '');
                  return (
                    <option key={id} value={id}>
                      {String(s.store_name ?? s.name ?? '')}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Quantity to Add
              <input
                type="number"
                min="1"
                required
                value={rQty}
                onChange={(e) => setRQty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Movement Note
              <input
                type="text"
                value={rReason}
                onChange={(e) => setRReason(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Updating...' : 'Commit Restock'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product"
        description={`Are you sure you want to delete "${deleteTarget?.product_name}"? PostgreSQL foreign key constraints will block deletion if historical sales or orders reference this product.`}
        confirmLabel="Delete Product"
        danger
        loading={submitting}
        onConfirm={handleDeleteProduct}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
