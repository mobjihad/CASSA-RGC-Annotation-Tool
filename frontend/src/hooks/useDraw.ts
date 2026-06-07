import { useCallback, useState } from 'react';

export interface Point { x: number; y: number; }
export interface DrawState { core: Point | null; tail1: Point | null; tail2: Point | null; }

export type DotKind = 'core' | 'tail1' | 'tail2';

const empty: DrawState = { core: null, tail1: null, tail2: null };

export function useDraw(initial: Partial<DrawState> = {}) {
  const [state, setState] = useState<DrawState>({ ...empty, ...initial });
  const [, setHistory] = useState<DrawState[]>([]);

  const place = useCallback((kind: DotKind, p: Point) => {
    setState((prev) => {
      setHistory((h) => [...h, prev]);
      return { ...prev, [kind]: p };
    });
  }, []);

  const placeQuiet = useCallback((kind: DotKind, p: Point) => {
    setState((prev) => ({ ...prev, [kind]: p }));
  }, []);

  const pushHistory = useCallback(() => {
    setState((prev) => { setHistory((h) => [...h, prev]); return prev; });
  }, []);

  const removeDot = useCallback((kind: DotKind) => {
    setState((prev) => { setHistory((h) => [...h, prev]); return { ...prev, [kind]: null }; });
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      const prev = h[h.length - 1];
      setState(prev);
      return h.slice(0, -1);
    });
  }, []);

  const clear = useCallback(() => { setHistory((h) => [...h, state]); setState(empty); }, [state]);

  const reset = useCallback((next: Partial<DrawState>) => { setState({ ...empty, ...next }); setHistory([]); }, []);

  return { state, place, placeQuiet, pushHistory, removeDot, undo, clear, reset };
}

export function openingAngleDeg(s: DrawState): number | null {
  if (!s.core || !s.tail1 || !s.tail2) return null;
  const v1 = { x: s.tail1.x - s.core.x, y: s.tail1.y - s.core.y };
  const v2 = { x: s.tail2.x - s.core.x, y: s.tail2.y - s.core.y };
  const m1 = Math.hypot(v1.x, v1.y);
  const m2 = Math.hypot(v2.x, v2.y);
  if (m1 === 0 || m2 === 0) return null;
  const cos = Math.min(1, Math.max(-1, (v1.x * v2.x + v1.y * v2.y) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}
