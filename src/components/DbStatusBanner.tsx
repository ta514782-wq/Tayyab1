import { AlertTriangle, Database, RefreshCw } from 'lucide-react';
import type { DbHealth } from '../types.ts';

interface DbStatusBannerProps {
  health: DbHealth | null;
  onRetry: () => void;
  loading?: boolean;
}

export function DbStatusBanner({ health, onRetry, loading }: DbStatusBannerProps) {
  if (health?.connected) return null;

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-5 text-slate-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-slate-100">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
            {health?.configured ? <AlertTriangle className="h-5 w-5" /> : <Database className="h-5 w-5" />}
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {health?.configured
                ? 'PostgreSQL Connection Failed'
                : 'Neon PostgreSQL Connection Not Configured'}
            </h3>
            <p className="max-w-2xl text-sm text-slate-700 dark:text-slate-300">
              {health?.error ||
                'Add your Neon PostgreSQL connection string as DATABASE_URL in server environment secrets (and JWT_SECRET for session signing) to inspect live tables, analytics, and transactions.'}
            </p>
            <div className="pt-1 text-xs text-slate-600 dark:text-slate-400">
              Live database metrics are never fabricated. Educational modules (DBMS Learning Lab, Documentation, Competition Demo, and Rubric) remain fully interactive while database-backed views await a live Neon connection.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Verify Connection
        </button>
      </div>
    </div>
  );
}
