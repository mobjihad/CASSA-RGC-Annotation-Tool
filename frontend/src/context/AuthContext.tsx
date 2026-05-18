import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, tokenStorage } from '../services/api';

export type Role = 'Researcher' | 'Supervisor' | 'Admin';
export interface AuthUser { id: string; username: string; role: Role; isActive: boolean; colorHex: string; }

interface AuthCtx {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string, captchaToken: string, captchaAnswer: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const nav = useNavigate();

  const rollToken = useCallback(async () => {
    const { data } = await api.post('/auth/refresh');
    if (data?.token) tokenStorage.set(data.token);
  }, []);

  const refreshSession = useCallback(async () => {
    if (!tokenStorage.get()) { setLoading(false); return; }
    try {
      const cached = sessionStorage.getItem('cassa.user');
      if (cached) setUser(JSON.parse(cached));
      await rollToken();
    } catch {
      tokenStorage.clear();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [rollToken]);

  useEffect(() => { void refreshSession(); }, [refreshSession]);

  useEffect(() => {
    if (!user) return;
    const id = setInterval(() => { void rollToken().catch(() => {}); }, 4 * 60_000);
    return () => clearInterval(id);
  }, [user, rollToken]);

  const login: AuthCtx['login'] = async (username, password, captchaToken, captchaAnswer) => {
    const { data } = await api.post('/auth/login', { username, password, captchaToken, captchaAnswer });
    tokenStorage.set(data.token);
    sessionStorage.setItem('cassa.user', JSON.stringify(data.user));
    setUser(data.user);
  };

  const logout = async () => {
    try { await api.post('/auth/logout'); } catch { /* noop */ }
    tokenStorage.clear();
    sessionStorage.removeItem('cassa.user');
    setUser(null);
    nav('/login');
  };

  return <Ctx.Provider value={{ user, loading, login, logout }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
