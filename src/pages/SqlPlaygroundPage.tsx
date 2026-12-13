import { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  Download,
  History,
  Play,
  RotateCcw,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import { DbStatusBanner } from '../components/DbStatusBanner.tsx';
import { useApp } from '../context/AppContext.tsx';
import { EXPECTED_TABLES } from '../data/referenceSchema.ts';
import { api, exportRowsToCsv } from '../lib/api.ts';
import type { SqlPreset } from '../types.ts';

const CATEGORIES: SqlPreset['category'][] = [
  'SELECT',
  'JOIN',
  'Aggregation',
  'Subqueries',
  'Views',
  'Advanced',
  'CRUD',
];

export function SqlPlaygroundPage() {
  const { health, healthLoading, refreshHealth, notify } = useApp();
  const [presets, setPresets] = useState<SqlPreset[]>([]);
  const [activeCat, setActiveCat] = useState<SqlPreset['category']>('SELECT');
  const [selectedPreset, setSelectedPreset] = useState<SqlPreset | null>(null);
  const [sql, setSql] = useState<string>('');
  const [running, setRunning] = useState(false);

  const [result, setResult] = useState<{
    mode: string;
    durationMs: number;
    rowCount: number;
    truncated?: boolean;
    fields: string[];
    rows: Record<string, unknown>[];
    notice?: string;
  } | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ sql: string; status: 'ok' | 'err'; ms: number }[]>([]);

  useEffect(() => {
    api
      .get<{ presets: SqlPreset[] }>('/api/sql/presets')
      .then((res) => {
        setPresets(res.presets || []);
        if (res.presets?.[0]) {
          setSelectedPreset(res.presets[0]);
          setSql(res.presets[0].sql);
        }
      })
      .catch(() => {});
  }, []);

  const handleSelectPreset = (preset: SqlPreset) => {
    setSelectedPreset(preset);
    setSql(preset.sql);
    setExecError(null);
  };

  const executeSql = useCallback(async () => {
    if (!health?.connected) {
      notify('error', 'Database not connected', 'Connect Neon PostgreSQL before executing SQL queries.');
      return;
    }
    setRunning(true);
    setExecError(null);
    try {
      const payload: { sql: string; presetId?: string } = { sql };
      if (selectedPreset?.isControlledCrudDemo && sql.trim() === selectedPreset.sql.trim()) {
        payload.presetId = selectedPreset.id;
      }
      const res = await api.post<{
        mode: string;
        durationMs: number;
        rowCount: number;
        truncated?: boolean;
        fields: string[];
        rows: Record<string, unknown>[];
        notice?: string;
      }>('/api/sql/execute', payload);

      setResult(res);
      setHistory((prev) => [{ sql: sql.trim(), status: 'ok' as const, ms: res.durationMs }, ...prev].slice(0, 10));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Query execution failed.';
      setExecError(msg);
      setResult(null);
      setHistory((prev) => [{ sql: sql.trim(), status: 'err' as const, ms: 0 }, ...prev].slice(0, 10));
    } finally {
      setRunning(false);
    }
  }, [health?.connected, sql, selectedPreset, notify]);

  const catPresets = presets.filter((p) => p.category === activeCat);

  return (
    <div className="space-y-6">
      <DbStatusBanner health={health} onRetry={refreshHealth} loading={healthLoading} />

      {/* Security Guardrail Disclosure */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#0F1A33] dark:text-slate-300">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
          <div className="space-y-1">
            <div className="font-semibold text-slate-900 dark:text-white">
              Controlled Educational SQL Sandbox
            </div>
            <p>
              To protect production Neon data, free-form queries are validated server-side and executed inside a{' '}
              <code className="font-mono">BEGIN READ ONLY</code> transaction with a 5,000ms statement timeout (blocking DDL, stacked statements, and credential columns). The{' '}
              <code className="font-mono">CRUD</code> presets execute live DML statements inside a{' '}
              <code className="font-mono">BEGIN ... ROLLBACK</code> envelope so PostgreSQL validates constraints and returns affected rows without altering stored records.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Query Library & Table Reference */}
        <aside className="xl:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              SQL Curriculum Presets
            </h2>
            <div className="mt-3 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCat(cat)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    activeCat === cat
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-[#162547] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="mt-3 space-y-2">
              {catPresets.map((p) => {
                const active = selectedPreset?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPreset(p)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">{p.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{p.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
              <Table2 className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
              Table Quick Reference
            </h3>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {EXPECTED_TABLES.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() =>
                    setSql(
                      `SELECT *\nFROM ${t.name === 'users' ? '(SELECT user_id, username, role_id, store_id FROM users) u' : t.name}\nLIMIT 15;`
                    )
                  }
                  className="rounded border border-slate-200 px-2 py-1 font-mono text-[11px] text-slate-700 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:text-slate-300"
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Right: Editor & Output */}
        <div className="xl:col-span-8 space-y-4">
          {selectedPreset && (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#0F1A33]">
              <span className="font-semibold text-slate-900 dark:text-white">Concept: </span>
              <span className="text-slate-600 dark:text-slate-300">{selectedPreset.concept}</span>
            </div>
          )}

          {/* SQL Editor Box */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <span className="font-mono text-xs font-medium text-slate-600 dark:text-slate-300">
                PostgreSQL Query Editor (Ctrl/Cmd + Enter to run)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(sql);
                    notify('info', 'Copied query', 'SQL copied to clipboard.');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedPreset) setSql(selectedPreset.sql);
                    else setSql('');
                    setExecError(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </button>
                <button
                  type="button"
                  onClick={executeSql}
                  disabled={running || !health?.connected}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  <Play className="h-3.5 w-3.5" />
                  {running ? 'Running...' : 'Run Query'}
                </button>
              </div>
            </div>

            <textarea
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  executeSql();
                }
              }}
              rows={9}
              spellCheck={false}
              className="w-full resize-y bg-[#0B142B] p-4 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
            />
          </div>

          {execError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 font-mono text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {execError}
            </div>
          )}

          {/* Results Table */}
          {result && (
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F1A33]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Executed ({result.mode})
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {result.rowCount} rows · {result.durationMs}ms
                  </span>
                </div>
                {result.rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => exportRowsToCsv('sql_playground_result.csv', result.rows)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium dark:border-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" /> CSV
                  </button>
                )}
              </div>

              {result.notice && (
                <div className="border-b border-slate-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-900 dark:border-slate-800 dark:bg-blue-950/30 dark:text-blue-200">
                  {result.notice}
                </div>
              )}

              <div className="overflow-x-auto">
                {result.rows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Query executed cleanly and returned 0 rows.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                      <tr>
                        {result.fields.map((f) => (
                          <th key={f} className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">
                            {f}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {result.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          {result.fields.map((f) => (
                            <td
                              key={f}
                              className="max-w-[260px] truncate px-3 py-2 font-mono tabular-nums text-slate-700 dark:text-slate-300"
                            >
                              {row[f] === null || row[f] === undefined
                                ? 'NULL'
                                : typeof row[f] === 'object'
                                  ? JSON.stringify(row[f])
                                  : String(row[f])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* Session History */}
          {history.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1A33]">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                <History className="h-3.5 w-3.5" /> Recent Queries (This Session)
              </h3>
              <div className="mt-2 space-y-1.5">
                {history.map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSql(h.sql)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2 text-left text-[11px] hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40"
                  >
                    <span className="font-mono truncate text-slate-700 dark:text-slate-300">{h.sql}</span>
                    <span
                      className={`shrink-0 font-mono ${
                        h.status === 'ok' ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {h.status === 'ok' ? `${h.ms}ms` : 'Blocked/Error'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
