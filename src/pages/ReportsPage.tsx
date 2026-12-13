import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Printer, RefreshCw } from 'lucide-react';
import { ChartCanvas } from '../components/ChartCanvas.tsx';
import { DbStatusBanner } from '../components/DbStatusBanner.tsx';
import { useApp } from '../context/AppContext.tsx';
import { api, exportRowsToCsv } from '../lib/api.ts';

const REPORT_TYPES = [
  { id: 'sales-summary', label: 'Sales Summary' },
  { id: 'revenue-analysis', label: 'Revenue Analysis' },
  { id: 'store-performance', label: 'Store Performance' },
  { id: 'product-performance', label: 'Product Performance' },
  { id: 'category-performance', label: 'Category Performance' },
  { id: 'inventory', label: 'Inventory Report' },
  { id: 'stock-movements', label: 'Stock Movement Report' },
  { id: 'payment-analysis', label: 'Payment Analysis' },
  { id: 'customer-analysis', label: 'Customer Analysis' },
  { id: 'order-status', label: 'Order Status Report' },
] as const;

export function ReportsPage() {
  const { dark, health, healthLoading, refreshHealth, notify } = useApp();
  const [reportType, setReportType] = useState<string>('store-performance');
  const [storeId, setStoreId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [stores, setStores] = useState<Record<string, unknown>[]>([]);
  const [categories, setCategories] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [reportData, setReportData] = useState<{
    sqlPreview: string;
    rowCount: number;
    rows: Record<string, unknown>[];
  } | null>(null);

  useEffect(() => {
    if (!health?.connected) return;
    Promise.all([
      api.get<{ stores: Record<string, unknown>[] }>('/api/stores'),
      api.get<{ categories: Record<string, unknown>[] }>('/api/categories'),
    ])
      .then(([s, c]) => {
        setStores(s.stores || []);
        setCategories(c.categories || []);
      })
      .catch(() => {});
  }, [health?.connected]);

  const loadReport = useCallback(async () => {
    if (!health?.connected) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (storeId) qs.set('storeId', storeId);
      if (categoryId) qs.set('categoryId', categoryId);
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const qStr = qs.toString();
      const res = await api.get<{
        sqlPreview: string;
        rowCount: number;
        rows: Record<string, unknown>[];
      }>(`/api/reports/${reportType}${qStr ? `?${qStr}` : ''}`);
      setReportData(res);
    } catch (err) {
      notify('error', 'Report query failed', err instanceof Error ? err.message : undefined);
      setReportData(null);
    } finally {
      setLoading(false);
    }
  }, [health?.connected, reportType, storeId, categoryId, fromDate, toDate, notify]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const chartConfig = useMemo(() => {
    const rows = reportData?.rows ?? [];
    if (rows.length === 0) return null;
    const cols = Object.keys(rows[0]);
    const labelCol = cols.find((c) => typeof rows[0][c] === 'string') ?? cols[0];
    const numericCol =
      cols.find((c) => c.includes('revenue') || c.includes('spent') || c.includes('total') || c.includes('quantity') || c.includes('count')) ??
      cols[1];

    if (!labelCol || !numericCol) return null;
    const sliced = rows.slice(0, 12);

    return {
      type: 'bar' as const,
      data: {
        labels: sliced.map((r) => String(r[labelCol] ?? '—')),
        datasets: [
          {
            label: numericCol.replace(/_/g, ' '),
            data: sliced.map((r) => Number(r[numericCol] ?? 0)),
            backgroundColor: '#1D4ED8',
            borderRadius: 6,
          },
        ],
      },
    };
  }, [reportData]);

  const columns = reportData?.rows[0] ? Object.keys(reportData.rows[0]) : [];

  return (
    <div className="space-y-6">
      <DbStatusBanner health={health} onRetry={refreshHealth} loading={healthLoading} />

      {/* Report Selector & Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 dark:border-slate-800 dark:bg-[#0F1A33] no-print">
        <div className="flex flex-wrap gap-1.5">
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt.id}
              type="button"
              onClick={() => setReportType(rt.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                reportType === rt.id
                  ? 'bg-blue-700 text-white'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {rt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select
            value={storeId}
            onChange={(e) => setStoreId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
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

          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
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

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadReport}
              disabled={!health?.connected || loading}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium dark:border-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Run
            </button>
            <button
              type="button"
              onClick={() => reportData && exportRowsToCsv(`report_${reportType}.csv`, reportData.rows)}
              disabled={!reportData || reportData.rows.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium dark:border-slate-700"
              title="Print / Save PDF"
            >
              <Printer className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Chart */}
      {chartConfig && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
          <h3 className="mb-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
            {REPORT_TYPES.find((r) => r.id === reportType)?.label} Visualization
          </h3>
          <ChartCanvas config={chartConfig} height={240} dark={dark} />
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F1A33]">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
          <span className="font-semibold text-slate-900 dark:text-white">
            Report Output ({reportData?.rowCount ?? 0} rows)
          </span>
          {reportData?.sqlPreview && (
            <span className="hidden font-mono text-[11px] text-slate-400 md:inline truncate max-w-xl">
              {reportData.sqlPreview}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          {!reportData || reportData.rows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              {health?.connected
                ? 'Insufficient or zero matching records in PostgreSQL for the selected report and filters.'
                : 'Connect Neon PostgreSQL to generate live business intelligence reports.'}
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                <tr>
                  {columns.map((c) => (
                    <th key={c} className="px-4 py-2.5 font-mono font-semibold whitespace-nowrap">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reportData.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    {columns.map((c) => (
                      <td key={c} className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                        {row[c] === null || row[c] === undefined ? '—' : String(row[c])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
