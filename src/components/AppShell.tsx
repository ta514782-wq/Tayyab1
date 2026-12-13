import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Database,
  FileText,
  FlaskConical,
  GitBranch,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Presentation,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sun,
  Terminal,
  UserCircle2,
  X,
  AlertCircle,
  Info,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { EXPECTED_TABLES } from '../data/referenceSchema.ts';
import type { AppRoute } from '../types.ts';

interface NavItem {
  route: AppRoute;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Retail Operations' | 'DBMS Engineering' | 'Competition & QA';
}

export const NAV_ITEMS: NavItem[] = [
  {
    route: '/dashboard',
    label: 'Analytics Dashboard',
    subtitle: 'Live multi-store metrics and Chart.js visualizations from Neon PostgreSQL',
    icon: LayoutDashboard,
    group: 'Retail Operations',
  },
  {
    route: '/inventory',
    label: 'Inventory Management',
    subtitle: 'Product catalog CRUD, store stock levels, restocking, and movement history',
    icon: Package,
    group: 'Retail Operations',
  },
  {
    route: '/sales',
    label: 'Sales & Checkout',
    subtitle: 'Transactional retail POS, fn_place_sale processing, and receipts',
    icon: ShoppingCart,
    group: 'Retail Operations',
  },
  {
    route: '/reports',
    label: 'Reports & BI',
    subtitle: '10 PostgreSQL analytical reports with filtering, CSV, and print export',
    icon: BarChart3,
    group: 'Retail Operations',
  },
  {
    route: '/database-explorer',
    label: 'Database Explorer',
    subtitle: 'Interactive ER diagram and live information_schema catalog inspector',
    icon: Database,
    group: 'DBMS Engineering',
  },
  {
    route: '/sql-playground',
    label: 'SQL Playground',
    subtitle: 'Controlled PostgreSQL query workbench with read-only & rollback sandboxes',
    icon: Terminal,
    group: 'DBMS Engineering',
  },
  {
    route: '/dbms-lab',
    label: 'DBMS Learning Lab',
    subtitle: 'Interactive 1NF–3NF normalization, ER modeling, and integrity constraints',
    icon: GraduationCap,
    group: 'DBMS Engineering',
  },
  {
    route: '/transaction-lab',
    label: 'Transaction Lab',
    subtitle: 'Step-by-step ACID execution, row locking, COMMIT, and ROLLBACK verification',
    icon: GitBranch,
    group: 'DBMS Engineering',
  },
  {
    route: '/security',
    label: 'Security & Access',
    subtitle: 'JWT login, role-based access, RLS status, and live audit log explorer',
    icon: ShieldCheck,
    group: 'DBMS Engineering',
  },
  {
    route: '/documentation',
    label: 'Project Documentation',
    subtitle: 'Full 21-section COMP 351 technical specification and schema reference',
    icon: BookOpen,
    group: 'Competition & QA',
  },
  {
    route: '/competition-demo',
    label: 'Competition Demo',
    subtitle: '17-step guided professor walkthrough and Viva Q&A preparation',
    icon: Presentation,
    group: 'Competition & QA',
  },
  {
    route: '/competition-rubric',
    label: 'Competition Rubric',
    subtitle: '13-criteria (100 marks) COMP 351 grading alignment and readiness checklist',
    icon: Award,
    group: 'Competition & QA',
  },
  {
    route: '/testing',
    label: 'Testing & QA',
    subtitle: 'Live executable verification suite for DB, SQL safety, and ACID rollback',
    icon: FlaskConical,
    group: 'Competition & QA',
  },
];

const GROUPS: NavItem['group'][] = ['Retail Operations', 'DBMS Engineering', 'Competition & QA'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { route, navigate, dark, toggleDark, health, user, logout, toasts, dismissToast } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const currentItem = NAV_ITEMS.find((n) => n.route === route) ?? NAV_ITEMS[0];

  const quickResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const navMatches = NAV_ITEMS.filter(
      (n) => n.label.toLowerCase().includes(q) || n.subtitle.toLowerCase().includes(q)
    ).map((n) => ({ type: 'Module' as const, label: n.label, target: n.route }));

    const tableMatches = EXPECTED_TABLES.filter(
      (t) => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)
    ).map((t) => ({
      type: 'Table' as const,
      label: t.name,
      target: '/database-explorer' as AppRoute,
    }));

    return [...navMatches, ...tableMatches].slice(0, 8);
  }, [searchQuery]);

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0B1736] text-slate-100 dark:bg-[#060C1C]">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <button
          type="button"
          onClick={() => {
            navigate('/dashboard');
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Database className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
              SALES STORE
            </div>
            <div className="text-[11px] text-slate-400 whitespace-nowrap truncate">
              COMP 351 · CASPAM BZU
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Main navigation">
        {GROUPS.map((group) => (
          <div key={group}>
            <div className="px-3 pb-2 text-[11px] font-medium text-slate-400">{group}</div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                const active = route === item.route;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => {
                      navigate(item.route);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4 text-xs text-slate-400 space-y-1.5">
        <div className="flex items-center justify-between">
          <span>Database</span>
          <span className={health?.connected ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
            {health?.connected ? 'Neon Connected' : 'Not Connected'}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span>Owner: Tayyab Ali</span>
          <span>Post-ADP 4th Sem</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#080F20] dark:text-slate-100 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[85vw]">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-64">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0B142B]/95 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="hidden text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white sm:inline whitespace-nowrap shrink-0"
              >
                SALES STORE
              </button>
              <ChevronRight className="hidden h-3.5 w-3.5 text-slate-400 sm:inline shrink-0" />
              <span className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {currentItem.label}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Global Search */}
            <div className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                placeholder="Jump to module or table..."
                className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-500"
              />
              {searchFocused && quickResults.length > 0 && (
                <div className="absolute right-0 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-[#0F1A33]">
                  {quickResults.map((res, idx) => (
                    <button
                      key={`${res.target}-${idx}`}
                      type="button"
                      onMouseDown={() => {
                        navigate(res.target);
                        setSearchQuery('');
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-100">{res.label}</span>
                      <span className="text-[11px] text-slate-400">{res.type}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Notification / System Activity Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((o) => !o)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Database and system activity"
                title="System status & activity"
              >
                <Bell className="h-4 w-4" />
              </button>
              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-slate-700 dark:bg-[#0F1A33]">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Platform Status
                    </span>
                    <button
                      type="button"
                      onClick={() => setAlertsOpen(false)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-3 space-y-2.5 text-xs">
                    <div className="flex items-start gap-2.5">
                      <Activity className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                      <div>
                        <div className="font-medium text-slate-800 dark:text-slate-100">
                          {health?.connected
                            ? `Connected to ${health.database}`
                            : 'Database awaiting configuration'}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {health?.connected
                            ? `${health.tableCount} public tables · ${health.latencyMs}ms latency`
                            : 'Configure DATABASE_URL in Secrets'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5 pt-1">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                      <div>
                        <div className="font-medium text-slate-800 dark:text-slate-100">
                          Competition Mode Ready
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAlertsOpen(false);
                            navigate('/competition-demo');
                          }}
                          className="text-blue-700 hover:underline dark:text-blue-400"
                        >
                          Launch 17-step professor walkthrough
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleDark}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* User Profile / Auth Action */}
            {user ? (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                <UserCircle2 className="h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span className="font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                  {user.username}
                </span>
                <span className="hidden text-slate-400 sm:inline">·</span>
                <span className="hidden text-slate-500 dark:text-slate-400 sm:inline whitespace-nowrap">
                  {user.roleName}
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="ml-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/security')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <UserCircle2 className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Page Header + Content */}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col gap-2 border-b border-slate-200 pb-5 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {currentItem.label}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{currentItem.subtitle}</p>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              <span>COMP 351 DBMS</span>
              <span aria-hidden="true">·</span>
              <span>Dr. Imran Javaid</span>
            </div>
          </div>

          {children}
        </main>

        {/* Clean Footer */}
        <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0B142B] dark:text-slate-400">
          <div className="mx-auto flex max-w-[1400px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              SALES STORE — Multi-Store Inventory, Sales &amp; Analytics Platform · Tayyab Ali (BS Mathematics Post-ADP, 4th Semester, CASPAM, BZU Multan)
            </div>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => navigate('/competition-rubric')}
                className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
              >
                Rubric (100 Marks)
              </button>
              <button
                type="button"
                onClick={() => navigate('/documentation')}
                className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
              >
                Documentation
              </button>
              <button
                type="button"
                onClick={() => navigate('/testing')}
                className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
              >
                QA Report
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-slate-700 dark:bg-[#0F1A33]"
            >
              {t.type === 'success' && (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              {t.type === 'error' && (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              )}
              {t.type === 'info' && (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              )}
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white">{t.title}</div>
                {t.description && (
                  <div className="mt-0.5 text-slate-600 dark:text-slate-300">{t.description}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
