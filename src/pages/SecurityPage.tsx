import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Lock, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import { DbStatusBanner } from '../components/DbStatusBanner.tsx';
import { useApp } from '../context/AppContext.tsx';
import { api } from '../lib/api.ts';
import type { AuthUser } from '../types.ts';

interface SecurityOverview {
  userCount: number;
  roles: Record<string, unknown>[];
  roleDashboards: Record<string, unknown>[];
  auditLogs: Record<string, unknown>[];
  rlsSummary: {
    anyRlsEnabled: boolean;
    tables: { table: string; rlsEnabled: boolean }[];
    isolationMechanism: string;
  };
}

export function SecurityPage() {
  const { health, healthLoading, refreshHealth, user, setSession, logout, notify } = useApp();
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionFilter, setActionFilter] = useState('');

  // Login form
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // First-run bootstrap form (only visible if users table has 0 rows)
  const [bootUser, setBootUser] = useState('');
  const [bootEmail, setBootEmail] = useState('');
  const [bootPass, setBootPass] = useState('');

  const loadOverview = useCallback(async () => {
    if (!health?.connected) return;
    setLoading(true);
    try {
      const qs = actionFilter.trim() ? `?action=${encodeURIComponent(actionFilter.trim())}` : '';
      const res = await api.get<SecurityOverview>(`/api/security/overview${qs}`);
      setOverview(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [health?.connected, actionFilter]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    try {
      const res = await api.post<{ token: string; user: AuthUser }>('/api/auth/login', {
        identifier,
        password,
      });
      setSession(res.token, res.user);
      setPassword('');
      notify('success', 'Signed in', `Authenticated as ${res.user.username} (${res.user.roleName}).`);
      loadOverview();
    } catch (err) {
      notify('error', 'Authentication failed', err instanceof Error ? err.message : undefined);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    try {
      const res = await api.post<{ token?: string; user?: AuthUser }>('/api/auth/bootstrap', {
        username: bootUser,
        email: bootEmail,
        password: bootPass,
      });
      if (res.token && res.user) {
        setSession(res.token, res.user);
      }
      setBootPass('');
      notify('success', 'Initial admin created', 'Password hashed securely with bcrypt and saved to PostgreSQL.');
      loadOverview();
    } catch (err) {
      notify('error', 'Setup failed', err instanceof Error ? err.message : undefined);
    } finally {
      setAuthSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <DbStatusBanner health={health} onRetry={refreshHealth} loading={healthLoading} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Auth Card */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#0F1A33]">
          <div className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
            <Lock className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            Session Authentication (JWT + Backend RBAC)
          </div>

          {user ? (
            <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
                <UserCheck className="h-4 w-4" /> Active Authenticated Session
              </div>
              <div className="space-y-1 text-slate-700 dark:text-slate-200">
                <div>
                  <span className="text-slate-500">User:</span> {user.fullName || user.username}
                </div>
                <div>
                  <span className="text-slate-500">Role:</span> {user.roleName}
                </div>
                <div>
                  <span className="text-slate-500">Store Scope:</span>{' '}
                  {user.storeName
                    ? `${user.storeName} (store_id=${user.storeId})`
                    : user.storeId
                      ? `Store #${user.storeId}`
                      : 'Global / All Stores'}
                </div>
                <div className="text-[11px] text-slate-500">
                  Bearer JWT is held strictly in JavaScript memory (never stored in localStorage).
                </div>
              </div>
              <button
                type="button"
                onClick={logout}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <form onSubmit={handleLogin} className="space-y-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Username or Email
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter user email or username"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Password
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Verified against bcrypt/scrypt hash on server"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
              <button
                type="submit"
                disabled={authSubmitting || !health?.connected}
                className="w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {authSubmitting ? 'Verifying...' : 'Sign In'}
              </button>
            </form>
          )}

          {overview && overview.userCount === 0 && !user && (
            <form
              onSubmit={handleBootstrap}
              className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                First-Run Admin Setup (users table is currently empty)
              </div>
              <input
                type="text"
                required
                value={bootUser}
                onChange={(e) => setBootUser(e.target.value)}
                placeholder="Admin username"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="email"
                required
                value={bootEmail}
                onChange={(e) => setBootEmail(e.target.value)}
                placeholder="Admin email"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="password"
                required
                minLength={8}
                value={bootPass}
                onChange={(e) => setBootPass(e.target.value)}
                placeholder="Password (min 8 chars)"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-lg border border-blue-600 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/30"
              >
                Claim Initial Admin Account
              </button>
            </form>
          )}
        </div>

        {/* Security Mechanisms & RLS Reality Check */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#0F1A33]">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              Verified Security Architecture
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-white">Store Data Isolation</div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  {overview
                    ? overview.rlsSummary.isolationMechanism
                    : 'Enforced via backend JWT store_id checks and relational foreign keys.'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-white">Credential Protection</div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  DATABASE_URL and JWT_SECRET exist exclusively in server-side process.env. Password hashes are redacted from table previews and verified server-side with bcrypt/scrypt.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-white">
                SQL Injection Prevention (Parameterized Queries)
              </div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 font-mono text-[11px]">
                <div className="rounded bg-red-50 p-2 text-red-800 dark:bg-red-950/40 dark:text-red-300">
                  Unsafe: {`\`SELECT * FROM products WHERE sku = '\${input}'\``}
                </div>
                <div className="rounded bg-emerald-50 p-2 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                  Used Here: {`dbQuery('SELECT ... WHERE sku = $1', [input])`}
                </div>
              </div>
            </div>
          </div>

          {/* Roles & Role Dashboards from DB */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
              <KeyRound className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              Database Roles &amp; Permissions Matrix
            </h3>
            {!overview || overview.roles.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                {health?.connected
                  ? 'No rows returned from roles table.'
                  : 'Connect Neon PostgreSQL to inspect live roles and role_dashboards.'}
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      {Object.keys(overview.roles[0]).map((col) => (
                        <th key={col} className="py-2 pr-4 font-mono font-semibold">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.roles.map((r, idx) => (
                      <tr key={idx}>
                        {Object.keys(overview.roles[0]).map((col) => (
                          <td key={col} className="py-2 pr-4 font-mono">
                            {String(r[col] ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Audit Log Explorer */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F1A33]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Live Audit Log Explorer (audit_log)
            </h3>
            <p className="text-xs text-slate-500">Tracks authentication events, product CRUD, restocks, and sales commits.</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              placeholder="Filter by action..."
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={loadOverview}
              disabled={!health?.connected || loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          {!overview || overview.auditLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No audit log entries found.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  {Object.keys(overview.auditLogs[0]).map((col) => (
                    <th key={col} className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {overview.auditLogs.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    {Object.keys(overview.auditLogs[0]).map((col) => (
                      <td key={col} className="max-w-[240px] truncate px-3 py-2 font-mono">
                        {row[col] === null || row[col] === undefined
                          ? '—'
                          : typeof row[col] === 'object'
                            ? JSON.stringify(row[col])
                            : String(row[col])}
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
