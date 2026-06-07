import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ToastCtx { notify: (msg: string) => void; }
const Ctx = createContext<ToastCtx | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [host, setHost] = useState<HTMLElement>(() => (document.fullscreenElement as HTMLElement) ?? document.body);

  useEffect(() => {
    const update = () => setHost((document.fullscreenElement as HTMLElement) ?? document.body);
    document.addEventListener('fullscreenchange', update);
    update();
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  const notify = useCallback((m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(null), 3000);
  }, []);
  return (
    <Ctx.Provider value={{ notify }}>
      {children}
      {msg && createPortal(<div className="toast">{msg}</div>, host)}
    </Ctx.Provider>
  );
}

export function useToast(): ToastCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useToast must be inside ToastProvider');
  return ctx;
}
