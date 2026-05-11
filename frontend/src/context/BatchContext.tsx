import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { Point } from '../hooks/useDraw';

export interface BatchAnnotation {
  id: string;
  objectId: string;
  selectedTypeId: string;
  coordinates: { core: Point | null; tail1: Point | null; tail2: Point | null } | null;
}

interface BatchState {
  catalogId: string | null;
  items: BatchAnnotation[];
}

interface BatchCtx {
  state: BatchState;
  setBatch: (catalogId: string, items: BatchAnnotation[]) => void;
  updateItem: (idx: number, patch: Partial<BatchAnnotation>) => void;
  replaceItems: (items: BatchAnnotation[]) => void;
  clear: () => void;
}

const Ctx = createContext<BatchCtx | null>(null);

const BATCH_PATH = /^\/researcher\/(grid|draw)\//;

export function BatchProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BatchState>({ catalogId: null, items: [] });
  const location = useLocation();
  const { user } = useAuth();
  const lastUserRef = useRef(user?.id ?? null);

  useEffect(() => {
    if (!BATCH_PATH.test(location.pathname) && (state.catalogId || state.items.length)) {
      setState({ catalogId: null, items: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    const nextId = user?.id ?? null;
    if (lastUserRef.current !== nextId) {
      lastUserRef.current = nextId;
      setState({ catalogId: null, items: [] });
    }
  }, [user]);

  const setBatch = useCallback((catalogId: string, items: BatchAnnotation[]) => {
    setState({ catalogId, items });
  }, []);
  const updateItem = useCallback((idx: number, patch: Partial<BatchAnnotation>) => {
    setState((s) => ({ ...s, items: s.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) }));
  }, []);
  const replaceItems = useCallback((items: BatchAnnotation[]) => {
    setState((s) => ({ ...s, items }));
  }, []);
  const clear = useCallback(() => setState({ catalogId: null, items: [] }), []);

  return <Ctx.Provider value={{ state, setBatch, updateItem, replaceItems, clear }}>{children}</Ctx.Provider>;
}

export function useBatch(): BatchCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useBatch must be used within BatchProvider');
  return c;
}
