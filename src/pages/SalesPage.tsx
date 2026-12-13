import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  Minus,
  Plus,
  Printer,
  Receipt,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { DbStatusBanner } from '../components/DbStatusBanner.tsx';
import { useApp } from '../context/AppContext.tsx';
import { api, formatCurrency } from '../lib/api.ts';
import type { ProductItem } from '../types.ts';

interface CartItem {
  product: ProductItem;
  quantity: number;
  maxStock: number;
}

export function SalesPage() {
  const { health, healthLoading, refreshHealth, user, navigate, notify } = useApp();
  const [tab, setTab] = useState<'pos' | 'history'>('pos');

  const [stores, setStores] = useState<Record<string, unknown>[]>([]);
  const [customers, setCustomers] = useState<Record<string, unknown>[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [salesHistory, setSalesHistory] = useState<Record<string, unknown>[]>([]);

  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('Cash');
  const [searchTerm, setSearchTerm] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [processing, setProcessing] = useState(false);

  const [receiptData, setReceiptData] = useState<{
    processedBy?: string;
    sale: Record<string, unknown>;
    items: Record<string, unknown>[];
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!health?.connected) return;
    try {
      const [stRes, custRes, prodRes, salesRes] = await Promise.all([
        api.get<{ stores: Record<string, unknown>[] }>('/api/stores'),
        api.get<{ customers: Record<string, unknown>[] }>('/api/customers'),
        api.get<{ products: ProductItem[] }>('/api/products?pageSize=100'),
        api.get<{ sales: Record<string, unknown>[] }>('/api/sales?limit=30'),
      ]);
      const stList = stRes.stores || [];
      setStores(stList);
      setCustomers(custRes.customers || []);
      setProducts(prodRes.products || []);
      setSalesHistory(salesRes.sales || []);

      if (user?.storeId) {
        setSelectedStoreId(String(user.storeId));
      } else if (stList[0]) {
        setSelectedStoreId(String(stList[0].store_id ?? stList[0].id ?? ''));
      }
    } catch (err) {
      notify('error', 'Failed to load POS data', err instanceof Error ? err.message : undefined);
    }
  }, [health?.connected, user?.storeId, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getStoreStock = useCallback(
    (product: ProductItem): number => {
      if (!selectedStoreId) return product.stock_quantity;
      const entry = product.store_inventory.find((si) => String(si.store_id) === selectedStoreId);
      return entry ? Number(entry.quantity) : 0;
    },
    [selectedStoreId]
  );

  const storeProducts = useMemo(() => {
    if (!selectedStoreId) return products;
    return products.filter((p) => p.store_id == null || String(p.store_id) === selectedStoreId);
  }, [products, selectedStoreId]);

  const storeCustomers = useMemo(() => {
    if (!selectedStoreId) return customers;
    return customers.filter((c) => c.store_id == null || String(c.store_id) === selectedStoreId);
  }, [customers, selectedStoreId]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return storeProducts.filter(
      (p) =>
        !q ||
        p.product_name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
    );
  }, [storeProducts, searchTerm]);

  const addToCart = (product: ProductItem) => {
    const stock = getStoreStock(product);
    if (stock <= 0) {
      notify('error', 'Out of stock in selected store', `${product.product_name} has 0 units available.`);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.product_id === product.product_id);
      if (idx >= 0) {
        const nextQty = Math.min(stock, prev[idx].quantity + 1);
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: nextQty, maxStock: stock };
        return copy;
      }
      return [...prev, { product, quantity: 1, maxStock: stock }];
    });
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return;
    const exact = storeProducts.find(
      (p) => (p.barcode && p.barcode.toLowerCase() === q) || (p.sku && p.sku.toLowerCase() === q)
    );
    if (exact) {
      addToCart(exact);
      setSearchTerm('');
    }
  };

  const updateCartQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.product_id !== productId) return item;
          const next = item.quantity + delta;
          if (next <= 0) return null;
          return { ...item, quantity: Math.min(item.maxStock, next) };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.unit_price * item.quantity, 0),
    [cart]
  );

  const handleCheckout = async () => {
    if (!user) {
      setConfirmOpen(false);
      notify('error', 'Sign in required', 'Authenticate in Security & Access to commit sales transactions.');
      return;
    }
    setProcessing(true);
    try {
      const res = await api.post<{
        processedBy: string;
        sale?: Record<string, unknown>;
        items?: Record<string, unknown>[];
        result?: unknown;
      }>('/api/sales', {
        store_id: Number(selectedStoreId),
        customer_id: selectedCustomerId || null,
        payment_method: paymentMethod,
        items: cart.map((c) => ({ product_id: c.product.product_id, quantity: c.quantity })),
      });

      notify('success', 'Sale committed', `Processed via ${res.processedBy}`);
      setCart([]);
      setConfirmOpen(false);
      await loadData();

      if (res.sale) {
        setReceiptData({
          processedBy: res.processedBy,
          sale: res.sale,
          items: res.items ?? [],
        });
      }
    } catch (err) {
      notify('error', 'Transaction rolled back', err instanceof Error ? err.message : undefined);
      setConfirmOpen(false);
    } finally {
      setProcessing(false);
    }
  };

  const viewSaleDetail = async (saleId: unknown) => {
    try {
      const res = await api.get<{ sale: Record<string, unknown>; items: Record<string, unknown>[] }>(
        `/api/sales/${saleId}`
      );
      setReceiptData(res);
    } catch (err) {
      notify('error', 'Could not load receipt', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      <DbStatusBanner health={health} onRetry={refreshHealth} loading={healthLoading} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('pos')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'pos'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#162547] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Checkout Terminal
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'history'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#162547] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Sales History ({salesHistory.length})
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          {health?.hasFnPlaceSale
            ? 'Checkout engine: PostgreSQL fn_place_sale() detected'
            : 'Checkout engine: PostgreSQL BEGIN / FOR UPDATE / COMMIT transaction'}
        </div>
      </div>

      {tab === 'pos' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Product Selection */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Active Store
                  <select
                    value={selectedStoreId}
                    onChange={(e) => {
                      setSelectedStoreId(e.target.value);
                      setSelectedCustomerId('');
                      setCart([]);
                    }}
                    disabled={Boolean(user?.storeId && !user.roleName.toLowerCase().includes('admin'))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {stores.map((s) => {
                      const id = String(s.store_id ?? s.id ?? '');
                      return (
                        <option key={id} value={id}>
                          {String(s.store_name ?? s.name ?? `Store ${id}`)}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Search or Scan Barcode (Enter to add)
                  <div className="relative mt-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      onKeyDown={handleBarcodeEnter}
                      placeholder="Product name, SKU, or barcode..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredProducts.slice(0, 24).map((p) => {
                const stock = getStoreStock(p);
                return (
                  <button
                    key={`${p.store_id ?? '0'}-${p.product_id}`}
                    type="button"
                    onClick={() => addToCart(p)}
                    disabled={stock <= 0}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-500 disabled:opacity-50 dark:border-slate-800 dark:bg-[#0F1A33] dark:hover:border-blue-500"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {p.product_name}
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                          {p.sku || `ID #${p.product_id}`}
                          {p.barcode ? ` · ${p.barcode}` : ''}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-bold tabular-nums text-blue-700 dark:text-blue-400">
                        {formatCurrency(p.unit_price)}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span
                        className={
                          stock <= 0
                            ? 'text-red-600 dark:text-red-400'
                            : stock <= p.reorder_level
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        Store stock: {stock}
                      </span>
                      <span className="font-medium text-blue-700 dark:text-blue-400">+ Add</span>
                    </div>
                  </button>
                );
              })}
              {filteredProducts.length === 0 && (
                <div className="sm:col-span-2 rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-slate-700">
                  {health?.connected
                    ? 'No products match your search.'
                    : 'Connect Neon PostgreSQL to load store inventory for checkout.'}
                </div>
              )}
            </div>
          </div>

          {/* Right: Basket & Checkout */}
          <div className="lg:col-span-5">
            <div className="sticky top-20 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33] space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                  <ShoppingCart className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                  Current Basket
                </div>
                <span className="text-xs text-slate-500 tabular-nums">{cart.length} items</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Customer
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="">Walk-in Customer</option>
                    {storeCustomers.map((c) => {
                      const id = String(c.customer_id ?? c.id ?? '');
                      return (
                        <option key={`${c.store_id ?? '0'}-${id}`} value={id}>
                          {String(c.customer_name ?? c.full_name ?? c.name ?? `Customer ${id}`)}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Payment Method
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Digital Wallet">Digital Wallet</option>
                  </select>
                </label>
              </div>

              {/* Cart Items */}
              <div className="max-h-72 space-y-2 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {cart.length === 0 && (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Select products on the left to build a sale transaction.
                  </div>
                )}
                {cart.map((item) => (
                  <div key={item.product.product_id} className="flex items-center justify-between gap-3 pt-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                        {item.product.product_name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {formatCurrency(item.product.unit_price)} × {item.quantity}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.product.product_id, -1)}
                        className="rounded border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-7 text-center font-mono text-xs tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.product.product_id, 1)}
                        className="rounded border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.product.product_id, -item.quantity)}
                        className="ml-1 text-slate-400 hover:text-red-600"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatCurrency(cartTotal)}</span>
                </div>
                <div className="flex items-center justify-between text-base font-bold text-slate-900 dark:text-white">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{formatCurrency(cartTotal)}</span>
                </div>
              </div>

              {!user && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-[11px] text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
                  Sign in on{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/security')}
                    className="font-semibold underline"
                  >
                    Security &amp; Access
                  </button>{' '}
                  to execute live sales transactions.
                </div>
              )}

              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={cart.length === 0 || !selectedStoreId}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                Complete Transactional Sale
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F1A33]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Sale ID</th>
                  <th className="px-4 py-3 font-semibold">Store</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Payment</th>
                  <th className="px-4 py-3 text-right font-semibold">Total</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {salesHistory.map((s, idx) => {
                  const sid = s.sale_id ?? s.id ?? idx;
                  return (
                    <tr key={`${s.store_id ?? '0'}-${String(sid)}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-semibold">#{String(sid)}</td>
                      <td className="px-4 py-3">{String(s.store_name ?? s.store_id ?? '—')}</td>
                      <td className="px-4 py-3">{String(s.customer_name ?? 'Walk-in')}</td>
                      <td className="px-4 py-3">{String(s.payment_method ?? s.payment_mode ?? s.payment_type ?? '—')}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                        {formatCurrency(s.total_amount as number)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500">
                        {s.sale_date ? new Date(String(s.sale_date)).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => viewSaleDetail(sid)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Receipt className="h-3.5 w-3.5" /> View
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {salesHistory.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No sales history available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm PostgreSQL Sale Transaction"
        description={`This will process ${cart.length} line item(s) totaling ${formatCurrency(cartTotal)} inside an atomic PostgreSQL transaction. Stock will be validated and deducted by database logic.`}
        confirmLabel="Commit Sale"
        loading={processing}
        onConfirm={handleCheckout}
        onCancel={() => setConfirmOpen(false)}
      />

      {/* Receipt Modal */}
      {receiptData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  SALES STORE · Official Receipt
                </h3>
                <p className="text-[11px] text-slate-500">
                  Sale #{String(receiptData.sale.sale_id ?? receiptData.sale.id ?? '')} ·{' '}
                  {String(receiptData.sale.store_name ?? `Store ${receiptData.sale.store_id ?? ''}`)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Customer</span>
                <span className="font-medium">{String(receiptData.sale.customer_name ?? 'Walk-in')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment</span>
                <span className="font-medium">{String(receiptData.sale.payment_method ?? 'Cash')}</span>
              </div>
              {receiptData.processedBy && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Engine</span>
                  <span className="text-right font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                    {receiptData.processedBy}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-b border-slate-200 py-3 dark:border-slate-800">
              {receiptData.items.length === 0 ? (
                <div className="text-xs text-slate-500">Order line items recorded in database.</div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-500">
                      <th className="pb-1.5 text-left font-medium">Item</th>
                      <th className="pb-1.5 text-right font-medium">Qty</th>
                      <th className="pb-1.5 text-right font-medium">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {receiptData.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5">{String(it.product_name ?? `Product #${it.product_id}`)}</td>
                        <td className="py-1.5 text-right font-mono tabular-nums">{String(it.quantity ?? 1)}</td>
                        <td className="py-1.5 text-right font-mono tabular-nums">
                          {formatCurrency((it.total_price ?? it.subtotal ?? it.unit_price ?? 0) as number)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between font-bold">
              <span>Total Paid</span>
              <span className="font-mono text-base tabular-nums">
                {formatCurrency((receiptData.sale.total_amount ?? receiptData.sale.total ?? 0) as number)}
              </span>
            </div>

            <div className="mt-5 flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium dark:border-slate-700"
              >
                <Printer className="h-3.5 w-3.5" /> Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
