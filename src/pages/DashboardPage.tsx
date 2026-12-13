import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Filter, RefreshCw } from 'lucide-react';
import { ChartCanvas } from '../components/ChartCanvas.tsx';
import { DbStatusBanner } from '../components/DbStatusBanner.tsx';
import { useApp } from '../context/AppContext.tsx';
import { api, exportRowsToCsv, formatCurrency, formatNumber } from '../lib/api.ts';
import type { DashboardData } from '../types.ts';

export function DashboardPage() {
  const { dark, health, healthLoading, refreshHealth, navigate, notify } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [stores, setStores] = useState<Record<string, unknown>[]>([]);
  const [categories, setCategories] = useState<Record<string, unknown>[]>([]);
  const [storeId, setStoreId] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadFilters = useCallback(async () => {
    if (!health?.connected) return;
    try {
      const [sRes, cRes] = await Promise.all([
        api.get<{ stores: Record<string, unknown>[] }>('/api/stores'),
        api.get<{ categories: Record<string, unknown>[] }>('/api/categories'),
      ]);
      setStores(sRes.stores || []);
      setCategories(cRes.categories || []);
    } catch {
      // ignore filter lookup failure
    }
  }, [health?.connected]);

  const loadDashboard = useCallback(async () => {
    if (!health?.connected) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (storeId) qs.set('storeId', storeId);
      if (categoryId) qs.set('categoryId', categoryId);
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const queryStr = qs.toString();
      const res = await api.get<DashboardData>(`/api/dashboard${queryStr ? `?${queryStr}` : ''}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, [health?.connected, storeId, categoryId, fromDate, toDate]);

  useEffect(() => {
    loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleExport = () => {
    if (!data) return;
    exportRowsToCsv('sales_store_dashboard_kpis.csv', [
      {
        total_sales: data.kpis.totalSales,
        total_revenue: data.kpis.totalRevenue,
        delivered_orders: data.kpis.deliveredOrders,
        cancelled_orders: data.kpis.cancelledOrders,
        returned_orders: data.kpis.returnedOrders,
        total_customers: data.kpis.totalCustomers,
        total_products: data.kpis.totalProducts,
        total_stores: data.kpis.totalStores,
        total_inventory_qty: data.kpis.totalInventoryQty,
        low_stock_products: data.kpis.lowStockProducts,
        best_product: data.kpis.bestProduct ?? '',
        best_category: data.kpis.bestCategory ?? '',
      },
    ]);
    notify('success', 'CSV exported', 'Dashboard summary metrics downloaded.');
  };

  const palette = ['#1D4ED8', '#0EA5E9', '#059669', '#D97706', '#6366F1', '#DC2626', '#0F766E', '#475569'];

  const chartConfigs = useMemo(() => {
    if (!data) return null;
    return {
      revenueTrend: {
        type: 'line' as const,
        data: {
          labels: data.charts.revenueTrend.map((d) => d.day),
          datasets: [
            {
              label: 'Daily Revenue (Rs.)',
              data: data.charts.revenueTrend.map((d) => d.revenue),
              borderColor: '#1D4ED8',
              backgroundColor: 'rgba(29, 78, 216, 0.12)',
              fill: true,
              tension: 0.25,
              pointRadius: 3,
            },
          ],
        },
      },
      salesByCategory: {
        type: 'bar' as const,
        data: {
          labels: data.charts.salesByCategory.map((c) => c.category),
          datasets: [
            {
              label: 'Category Revenue (Rs.)',
              data: data.charts.salesByCategory.map((c) => c.revenue),
              backgroundColor: '#2563EB',
              borderRadius: 6,
            },
          ],
        },
      },
      salesByStore: {
        type: 'bar' as const,
        data: {
          labels: data.charts.salesByStore.map((s) => s.store),
          datasets: [
            {
              label: 'Store Revenue (Rs.)',
              data: data.charts.salesByStore.map((s) => s.revenue),
              backgroundColor: '#0EA5E9',
              borderRadius: 6,
            },
          ],
        },
        options: { indexAxis: 'y' as const },
      },
      paymentMethods: {
        type: 'doughnut' as const,
        data: {
          labels: data.charts.paymentMethods.map((p) => p.method),
          datasets: [
            {
              data: data.charts.paymentMethods.map((p) => p.count),
              backgroundColor: palette,
              borderWidth: 0,
            },
          ],
        },
      },
      topProducts: {
        type: 'bar' as const,
        data: {
          labels: data.charts.topProducts.map((p) => p.product),
          datasets: [
            {
              label: 'Units Sold',
              data: data.charts.topProducts.map((p) => p.units),
              backgroundColor: '#059669',
              borderRadius: 6,
            },
          ],
        },
        options: { indexAxis: 'y' as const },
      },
      orderStatuses: {
        type: 'pie' as const,
        data: {
          labels: data.charts.orderStatuses.map((o) => o.status),
          datasets: [
            {
              data: data.charts.orderStatuses.map((o) => o.count),
              backgroundColor: ['#059669', '#DC2626', '#D97706', '#1D4ED8', '#64748B'],
              borderWidth: 0,
            },
          ],
        },
      },
      inventoryAnalysis: {
        type: 'bar' as const,
        data: {
          labels: data.charts.inventoryAnalysis.map((i) => i.store),
          datasets: [
            {
              label: 'Healthy SKUs',
              data: data.charts.inventoryAnalysis.map((i) => i.healthySkus),
              backgroundColor: '#059669',
              borderRadius: 4,
            },
            {
              label: 'Low Stock SKUs',
              data: data.charts.inventoryAnalysis.map((i) => i.lowStockSkus),
              backgroundColor: '#D97706',
              borderRadius: 4,
            },
          ],
        },
      },
      salesTimeAnalysis: {
        type: 'line' as const,
        data: {
          labels: data.charts.salesTimeAnalysis.map((t) => t.hour),
          datasets: [
            {
              label: 'Transactions by Hour',
              data: data.charts.salesTimeAnalysis.map((t) => t.salesCount),
              borderColor: '#6366F1',
              backgroundColor: 'rgba(99, 102, 241, 0.14)',
              fill: true,
              tension: 0.3,
            },
          ],
        },
      },
    };
  }, [data]);

  return (
    <div className="space-y-6">
      <DbStatusBanner health={health} onRetry={refreshHealth} loading={healthLoading} />

      {/* Filter Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Store
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                disabled={!health?.connected}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All Stores</option>
                {stores.map((s) => {
                  const id = String(s.store_id ?? s.id ?? '');
                  const name = String(s.store_name ?? s.name ?? `Store ${id}`);
                  return (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Category
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                disabled={!health?.connected}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All Categories</option>
                {categories.map((c, idx) => {
                  const id = String(c.category_id ?? c.id ?? '');
                  const name = String(c.category_name ?? c.name ?? `Category ${id}`);
                  return (
                    <option key={`${c.store_id ?? '0'}-${id}-${idx}`} value={id}>
                      {name}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              From Date
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                disabled={!health?.connected}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              To Date
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                disabled={!health?.connected}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setStoreId('');
                setCategoryId('');
                setFromDate('');
                setToDate('');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Filter className="h-3.5 w-3.5" />
              Clear Filters
            </button>
            <button
              type="button"
              onClick={loadDashboard}
              disabled={!health?.connected || loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={!data}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]"
            />
          ))}
        </div>
      )}

      {/* KPI Grid */}
      {data && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Total Revenue" value={formatCurrency(data.kpis.totalRevenue)} note="Aggregated from sales" />
            <KpiCard label="Total Sales" value={formatNumber(data.kpis.totalSales)} note="Committed transactions" />
            <KpiCard label="Delivered Orders" value={formatNumber(data.kpis.deliveredOrders)} note="Completed fulfillment" tone="emerald" />
            <KpiCard
              label="Cancelled / Returned"
              value={`${formatNumber(data.kpis.cancelledOrders)} / ${formatNumber(data.kpis.returnedOrders)}`}
              note="Cancelled · Returned"
              tone={data.kpis.cancelledOrders + data.kpis.returnedOrders > 0 ? 'amber' : 'neutral'}
            />
            <KpiCard label="Total Inventory Qty" value={formatNumber(data.kpis.totalInventoryQty)} note={`Across ${formatNumber(data.kpis.totalStores)} stores`} />
            <KpiCard
              label="Low-Stock Products"
              value={formatNumber(data.kpis.lowStockProducts)}
              note="At or below reorder level"
              tone={data.kpis.lowStockProducts > 0 ? 'amber' : 'emerald'}
            />
            <KpiCard label="Total Products · Customers" value={`${formatNumber(data.kpis.totalProducts)} · ${formatNumber(data.kpis.totalCustomers)}`} note="Master catalog · Buyers" />
            <KpiCard
              label="Top Product · Category"
              value={data.kpis.bestProduct || 'No sales yet'}
              note={data.kpis.bestCategory ? `Top category: ${data.kpis.bestCategory}` : 'Derived from orders'}
              compact
            />
          </section>

          {/* 8 Interactive Charts */}
          {chartConfigs && (
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <ChartPanel
                title="1. Revenue Trend Over Time"
                subtitle="Daily sales revenue aggregated via DATE_TRUNC"
                empty={data.charts.revenueTrend.length === 0}
              >
                <ChartCanvas config={chartConfigs.revenueTrend} dark={dark} />
              </ChartPanel>

              <ChartPanel
                title="2. Sales by Category"
                subtitle="Revenue contribution across product categories"
                empty={data.charts.salesByCategory.length === 0}
              >
                <ChartCanvas config={chartConfigs.salesByCategory} dark={dark} />
              </ChartPanel>

              <ChartPanel
                title="3. Sales by Store"
                subtitle="Branch performance comparison across stores"
                empty={data.charts.salesByStore.length === 0}
              >
                <ChartCanvas config={chartConfigs.salesByStore} dark={dark} />
              </ChartPanel>

              <ChartPanel
                title="4. Payment Method Distribution"
                subtitle="Breakdown of checkout payment tenders"
                empty={data.charts.paymentMethods.length === 0}
              >
                <ChartCanvas config={chartConfigs.paymentMethods} dark={dark} />
              </ChartPanel>

              <ChartPanel
                title="5. Top-Selling Products"
                subtitle="Highest volume products ranked by units sold"
                empty={data.charts.topProducts.length === 0}
              >
                <ChartCanvas config={chartConfigs.topProducts} dark={dark} />
              </ChartPanel>

              <ChartPanel
                title="6. Order Status Distribution"
                subtitle="Delivered, cancelled, and returned order counts"
                empty={data.charts.orderStatuses.length === 0}
              >
                <ChartCanvas config={chartConfigs.orderStatuses} dark={dark} />
              </ChartPanel>

              <ChartPanel
                title="7. Inventory Level Analysis"
                subtitle="Healthy vs low-stock SKUs per store"
                empty={data.charts.inventoryAnalysis.length === 0}
              >
                <ChartCanvas config={chartConfigs.inventoryAnalysis} dark={dark} />
              </ChartPanel>

              <ChartPanel
                title="8. Sales Time Analysis"
                subtitle="Hourly transaction volume via EXTRACT(HOUR)"
                empty={data.charts.salesTimeAnalysis.length === 0}
              >
                <ChartCanvas config={chartConfigs.salesTimeAnalysis} dark={dark} />
              </ChartPanel>
            </section>
          )}
        </>
      )}

      {/* Quick Academic Module Links */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Competition Evaluation Modules
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Jump directly to database schema inspection, interactive SQL queries, normalization lab, or guided presentation mode.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/database-explorer')}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Open ER Diagram
            </button>
            <button
              type="button"
              onClick={() => navigate('/sql-playground')}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              SQL Playground
            </button>
            <button
              type="button"
              onClick={() => navigate('/competition-demo')}
              className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap"
            >
              Start Competition Demo
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  note,
  tone = 'neutral',
  compact = false,
}: {
  label: string;
  value: string;
  note: string;
  tone?: 'neutral' | 'emerald' | 'amber';
  compact?: boolean;
}) {
  const toneClass =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'amber'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-slate-900 dark:text-white';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div
        className={`mt-2 font-display font-bold tabular-nums tracking-tight ${toneClass} ${
          compact ? 'text-lg truncate' : 'text-2xl'
        }`}
        title={value}
      >
        {value}
      </div>
      <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">{note}</div>
    </div>
  );
}

function ChartPanel({
  title,
  subtitle,
  empty,
  children,
}: {
  title: string;
  subtitle: string;
  empty: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
      <div className="mb-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>
      {empty ? (
        <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          No matching records in PostgreSQL for the selected filters.
        </div>
      ) : (
        children
      )}
    </div>
  );
}
