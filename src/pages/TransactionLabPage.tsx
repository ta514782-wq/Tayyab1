import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, GitBranch, Play, RotateCcw, ShieldCheck } from 'lucide-react';
import { DbStatusBanner } from '../components/DbStatusBanner.tsx';
import { useApp } from '../context/AppContext.tsx';
import { api, formatNumber } from '../lib/api.ts';
import type { ProductItem } from '../types.ts';

interface SimResult {
  mode: string;
  committed: boolean;
  before: { inventoryQty: number; totalSalesCount: number };
  after: { inventoryQty: number; totalSalesCount: number };
  steps: {
    step: number;
    title: string;
    sql: string;
    status: 'success' | 'error' | 'rolled_back';
    detail: string;
    durationMs: number;
  }[];
}

export function TransactionLabPage() {
  const { health, healthLoading, refreshHealth, user, navigate, notify } = useApp();
  const [stores, setStores] = useState<Record<string, unknown>[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [storeId, setStoreId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('2');
  const [mode, setMode] = useState<'rollback_demo' | 'insufficient_stock' | 'live_commit'>('rollback_demo');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SimResult | null>(null);

  const loadLookups = useCallback(async () => {
    if (!health?.connected) return;
    try {
      const [stRes, prodRes] = await Promise.all([
        api.get<{ stores: Record<string, unknown>[] }>('/api/stores'),
        api.get<{ products: ProductItem[] }>('/api/products?pageSize=50'),
      ]);
      const stList = stRes.stores || [];
      const pList = prodRes.products || [];
      setStores(stList);
      setProducts(pList);
      if (stList[0] && !storeId) setStoreId(String(stList[0].store_id ?? stList[0].id ?? ''));
      if (pList[0] && !productId) setProductId(String(pList[0].product_id));
    } catch {
      // ignore
    }
  }, [health?.connected, storeId, productId]);

  useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  const runSimulation = async () => {
    if (!health?.connected) return;
    setRunning(true);
    try {
      const res = await api.post<SimResult>('/api/transactions/simulate', {
        mode,
        store_id: Number(storeId),
        product_id: Number(productId),
        quantity: Number(quantity),
      });
      setResult(res);
      notify(
        res.committed ? 'success' : 'info',
        res.committed ? 'Transaction Committed' : 'Transaction Rolled Back Cleanly',
        `Net inventory change: ${res.after.inventoryQty - res.before.inventoryQty}`
      );
    } catch (err) {
      notify('error', 'Simulation error', err instanceof Error ? err.message : undefined);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <DbStatusBanner health={health} onRetry={refreshHealth} loading={healthLoading} />

      {/* ACID Reference Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            title: 'Atomicity',
            desc: 'All 6 checkout steps succeed as one unit or ROLLBACK leaves zero partial sales or orphan order rows.',
          },
          {
            title: 'Consistency',
            desc: 'CHECK constraints, Foreign Keys, and row locks ensure stock never becomes negative.',
          },
          {
            title: 'Isolation',
            desc: 'SELECT ... FOR UPDATE locks the store inventory row so concurrent checkouts cannot double-sell stock.',
          },
          {
            title: 'Durability',
            desc: 'Once PostgreSQL executes COMMIT, Neon WAL storage guarantees changes survive crashes.',
          },
        ].map((card) => (
          <div
            key={card.title}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]"
          >
            <div className="font-display text-sm font-semibold text-blue-700 dark:text-blue-400">
              {card.title}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{card.desc}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#0F1A33]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Live PostgreSQL Transaction Lab
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Executes real SQL statements inside a PostgreSQL transaction against your Neon database and captures the live execution timeline.
          </p>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Store
            <select
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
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
            Product
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.product_name} (Total Stock: {p.stock_quantity})
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Quantity
            <input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              disabled={mode === 'insufficient_stock'}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900"
            />
          </label>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Execution Scenario</div>
            {(
              [
                {
                  id: 'rollback_demo',
                  label: 'Safe Rollback Demo (BEGIN → ROLLBACK)',
                  note: 'Runs all inserts & stock deduction, then rolls back so production data stays clean.',
                },
                {
                  id: 'insufficient_stock',
                  label: 'Insufficient Stock Failure Test',
                  note: 'Requests stock + 500 units to trigger stock validation error and atomic ROLLBACK.',
                },
                {
                  id: 'live_commit',
                  label: 'Live COMMIT Mode (Auth Required)',
                  note: 'Persists a real sale and inventory deduction permanently to Neon PostgreSQL.',
                },
              ] as const
            ).map((opt) => (
              <label
                key={opt.id}
                className={`block cursor-pointer rounded-lg border p-3 text-xs transition-colors ${
                  mode === opt.id
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <input
                    type="radio"
                    name="txnMode"
                    checked={mode === opt.id}
                    onChange={() => setMode(opt.id)}
                    className="accent-blue-700"
                  />
                  {opt.label}
                </div>
                <p className="mt-1 pl-5 text-[11px] text-slate-500 dark:text-slate-400">{opt.note}</p>
              </label>
            ))}
          </div>

          {mode === 'live_commit' && !user && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              Live COMMIT requires sign-in.{' '}
              <button type="button" onClick={() => navigate('/security')} className="underline font-semibold">
                Go to Security &amp; Access
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={runSimulation}
            disabled={running || !health?.connected || !storeId || !productId}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'Executing Transaction...' : 'Execute Live Transaction'}
          </button>
        </div>

        {/* Visual Timeline */}
        <div className="lg:col-span-8 space-y-4">
          {result && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
                <div className="text-xs text-slate-500">Outcome</div>
                <div
                  className={`mt-1 font-display text-base font-bold ${
                    result.committed ? 'text-emerald-700 dark:text-emerald-400' : 'text-blue-700 dark:text-blue-400'
                  }`}
                >
                  {result.committed ? 'COMMITTED' : 'ROLLED BACK'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
                <div className="text-xs text-slate-500">Store Stock (Before → After)</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums">
                  {formatNumber(result.before.inventoryQty)} → {formatNumber(result.after.inventoryQty)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
                <div className="text-xs text-slate-500">Total Sales Rows (Before → After)</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums">
                  {formatNumber(result.before.totalSalesCount)} → {formatNumber(result.after.totalSalesCount)}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <GitBranch className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                Transaction Execution Timeline
              </div>
              {result && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {result.committed ? 'Durably persisted' : 'Zero partial updates verified'}
                </span>
              )}
            </div>

            {!result ? (
              <div className="py-16 text-center text-xs text-slate-500">
                Choose a scenario and click "Execute Live Transaction" to inspect PostgreSQL step-by-step execution.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {result.steps.map((s) => (
                  <div
                    key={s.step}
                    className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                        {s.status === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                        {s.status === 'error' && <AlertCircle className="h-4 w-4 text-red-600" />}
                        {s.status === 'rolled_back' && <RotateCcw className="h-4 w-4 text-blue-600" />}
                        <span>
                          Step {s.step}. {s.title}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">
                        {s.durationMs}ms
                      </span>
                    </div>
                    <pre className="mt-2 overflow-x-auto rounded bg-slate-950 px-3 py-2 font-mono text-[11px] text-slate-100">
                      {s.sql}
                    </pre>
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{s.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
