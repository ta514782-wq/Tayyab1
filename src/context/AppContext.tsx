import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setAuthToken } from '../lib/api.ts';
import type { AppRoute, AuthUser, DbHealth } from '../types.ts';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

const VALID_ROUTES: AppRoute[] = [
  '/dashboard',
  '/database-explorer',
  '/inventory',
  '/sales',
  '/sql-playground',
  '/dbms-lab',
  '/transaction-lab',
  '/security',
  '/reports',
  '/documentation',
  '/competition-demo',
  '/competition-rubric',
  '/testing',
];

function resolveInitialRoute(): AppRoute {
  const path = window.location.pathname as AppRoute;
  if (VALID_ROUTES.includes(path)) return path;
  return '/dashboard';
}

interface AppContextValue {
  route: AppRoute;
  navigate: (to: AppRoute) => void;
  dark: boolean;
  toggleDark: () => void;
  health: DbHealth | null;
  healthLoading: boolean;
  refreshHealth: () => Promise<void>;
  user: AuthUser | null;
  setSession: (token: string | null, user: AuthUser | null) => void;
  logout: () => void;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<AppRoute>(resolveInitialRoute);
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sales_store_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [health, setHealth] = useState<DbHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('sales_store_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveInitialRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: AppRoute) => {
    setRoute(to);
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const toggleDark = useCallback(() => {
    setDark((d) => !d);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, description }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  const refreshHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const res = await fetch('/api/health');
      const data = (await res.json()) as DbHealth;
      setHealth(data);
    } catch (err) {
      setHealth({
        configured: false,
        connected: false,
        database: null,
        serverVersion: null,
        latencyMs: null,
        tableCount: 0,
        hasFnPlaceSale: false,
        error: err instanceof Error ? err.message : 'Backend API unreachable.',
      });
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  const setSession = useCallback((token: string | null, nextUser: AuthUser | null) => {
    setAuthToken(token);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    notify('info', 'Signed out', 'Session token cleared from memory.');
  }, [notify]);

  // Verify session if token is present on mount
  useEffect(() => {
    api
      .get<{ authenticated: boolean; user: AuthUser }>('/api/auth/me')
      .then((res) => {
        if (res.authenticated && res.user) setUser(res.user);
      })
      .catch(() => {});
  }, []);

  return (
    <AppContext.Provider
      value={{
        route,
        navigate,
        dark,
        toggleDark,
        health,
        healthLoading,
        refreshHealth,
        user,
        setSession,
        logout,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
