import { useEffect, useRef, useState, MouseEvent } from 'react';
import { DrawState, DotKind, openingAngleDeg, Point } from '../hooks/useDraw';

const DOT_HIT_RADIUS_PX = 14;

export interface DotPalette { core: string; tail1: string; tail2: string; }

const DEFAULT_PALETTE: DotPalette = { core: '#f4ede0', tail1: '#f4ede0', tail2: '#f4ede0' };

export function DrawCanvas({
  src, state, onPlace, onMoveQuiet, onBeginMove, readOnly = false, overlays = [],
  active: activeProp, onActiveChange,
  palette, showInvert = false
}: {
  src: string;
  state: DrawState;
  onPlace?: (kind: DotKind, p: { x: number; y: number }) => void;
  onMoveQuiet?: (kind: DotKind, p: { x: number; y: number }) => void;
  onBeginMove?: () => void;
  readOnly?: boolean;
  overlays?: { color: string; state: DrawState; label?: string }[];
  active?: DotKind;
  onActiveChange?: (k: DotKind) => void;
  palette?: DotPalette;
  showInvert?: boolean;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [internalActive, setInternalActive] = useState<DotKind>('core');
  const active = activeProp ?? internalActive;
  const setActive = (k: DotKind) => {
    if (onActiveChange) onActiveChange(k);
    else setInternalActive(k);
  };
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [invert, setInvert] = useState(false);
  const dragState = useRef<
    | { mode: 'pan'; x: number; y: number; tx: number; ty: number; moved: boolean }
    | { mode: 'dot'; kind: DotKind; moved: boolean }
    | null
  >(null);

  const dotAtClient = (clientX: number, clientY: number): DotKind | null => {
    const el = viewportRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const probe = (p: Point | null): number => {
      if (!p) return Infinity;
      const sx = rect.left + tx + p.x * rect.width * scale;
      const sy = rect.top + ty + p.y * rect.height * scale;
      return Math.hypot(clientX - sx, clientY - sy);
    };
    const candidates: { kind: DotKind; d: number }[] = [
      { kind: 'core', d: probe(state.core) },
      { kind: 'tail1', d: probe(state.tail1) },
      { kind: 'tail2', d: probe(state.tail2) }
    ];
    candidates.sort((a, b) => a.d - b.d);
    return candidates[0].d <= DOT_HIT_RADIUS_PX ? candidates[0].kind : null;
  };

  const clientToNormalized = (clientX: number, clientY: number): Point | null => {
    const el = viewportRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const sx = (clientX - rect.left - tx) / (rect.width * scale);
    const sy = (clientY - rect.top - ty) / (rect.height * scale);
    if (sx < 0 || sx > 1 || sy < 0 || sy > 1) return null;
    return { x: sx, y: sy };
  };

  // Reset invert when the underlying image changes
  useEffect(() => { setInvert(false); }, [src]);

  // Spacebar toggles invert (only when this canvas exposes the invert affordance)
  useEffect(() => {
    if (!showInvert) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      setInvert((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showInvert]);

  const angle = openingAngleDeg(state);
  const pal = palette ?? DEFAULT_PALETTE;

  const onMouseDown = (e: MouseEvent) => {
    if (readOnly || e.button !== 0) return;
    const hit = dotAtClient(e.clientX, e.clientY);
    if (hit && onPlace) {
      onBeginMove?.();
      dragState.current = { mode: 'dot', kind: hit, moved: false };
      setActive(hit);
    } else {
      dragState.current = { mode: 'pan', x: e.clientX, y: e.clientY, tx, ty, moved: false };
    }
  };
  const onMouseMove = (e: MouseEvent) => {
    const d = dragState.current;
    if (!d) return;
    if (d.mode === 'dot') {
      d.moved = true;
      const np = clientToNormalized(e.clientX, e.clientY);
      if (np) (onMoveQuiet ?? onPlace)?.(d.kind, np);
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      d.moved = true;
      setTx(d.tx + dx);
      setTy(d.ty + dy);
    }
  };
  const onMouseUp = (e: MouseEvent) => {
    const d = dragState.current;
    dragState.current = null;
    if (readOnly || !d || d.moved || !onPlace) return;
    if (d.mode !== 'pan') return;
    const np = clientToNormalized(e.clientX, e.clientY);
    if (np) onPlace(active, np);
  };

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      setScale((s) => {
        const nextScale = Math.min(8, Math.max(1, s * factor));
        const k = nextScale / s;
        setTx((px) => cx - (cx - px) * k);
        setTy((py) => cy - (cy - py) * k);
        return nextScale;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const resetView = () => { setScale(1); setTx(0); setTy(0); };

  const renderDots = (s: DrawState, colors: DotPalette | string, _label?: string) => {
    const isStr = typeof colors === 'string';
    const coreC = isStr ? colors : colors.core;
    const t1C = isStr ? colors : colors.tail1;
    const t2C = isStr ? colors : colors.tail2;
    const isLight = (c: string) => {
      const v = c.toLowerCase();
      return v === '#ffffff' || v === '#fff' || v === 'white';
    };
    const innerForCore = isLight(coreC) ? '#111' : 'white';
    const dot = (p: { x: number; y: number } | null, color: string, name: string, isCore: boolean) => p && (
      <g key={name}>
        <circle cx={p.x * 100 + '%'} cy={p.y * 100 + '%'} r={isCore ? 2.8 : 2.4} fill={color} stroke="white" strokeWidth="0.8" />
        {isCore && <circle cx={p.x * 100 + '%'} cy={p.y * 100 + '%'} r="0.8" fill={innerForCore} />}
      </g>
    );
    const line = (a: { x: number; y: number } | null, b: { x: number; y: number } | null, color: string, key: string) =>
      a && b && (
        <line key={key} x1={a.x * 100 + '%'} y1={a.y * 100 + '%'} x2={b.x * 100 + '%'} y2={b.y * 100 + '%'} stroke={color} strokeWidth="1" />
      );
    return (
      <g key={(isStr ? colors : coreC + t1C + t2C) + (_label ?? '')} opacity={0.5} style={{ filter: 'drop-shadow(0 0 2px rgba(0,0,0,0.4))' }}>
        {line(s.core, s.tail1, t1C, 'l1')}
        {line(s.core, s.tail2, t2C, 'l2')}
        {dot(s.core, coreC, 'c', true)}
        {dot(s.tail1, t1C, 't1', false)}
        {dot(s.tail2, t2C, 't2', false)}
      </g>
    );
  };

  const pillStyle = (kind: DotKind, color: string) => ({
    borderColor: active === kind ? color : undefined,
    boxShadow: active === kind ? `inset 0 0 0 2px ${color}` : undefined
  });

  return (
    <div className="stack">
      {!readOnly && (
        <div className="draw-toolbar">
          <span className="eyebrow" style={{ marginRight: '0.25rem' }}>Place</span>
          <button
            type="button"
            className={'pill dot-core' + (active === 'core' ? ' active' : '')}
            onClick={() => setActive('core')}
            style={pillStyle('core', pal.core)}
            title="Shortcut: W"
          >
            <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: pal.core, border: '1px solid #555', marginRight: 6, verticalAlign: 'middle' }} />
            Core <span className="mono" style={{ opacity: 0.6, marginLeft: 4 }}>W</span>
          </button>
          <button
            type="button"
            className={'pill dot-tail' + (active === 'tail1' ? ' active' : '')}
            onClick={() => setActive('tail1')}
            style={pillStyle('tail1', pal.tail1)}
            title="Shortcut: Q"
          >
            <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: pal.tail1, border: '1px solid #555', marginRight: 6, verticalAlign: 'middle' }} />
            Tail 1 <span className="mono" style={{ opacity: 0.6, marginLeft: 4 }}>Q</span>
          </button>
          <button
            type="button"
            className={'pill dot-tail' + (active === 'tail2' ? ' active' : '')}
            onClick={() => setActive('tail2')}
            style={pillStyle('tail2', pal.tail2)}
            title="Shortcut: E"
          >
            <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: pal.tail2, border: '1px solid #555', marginRight: 6, verticalAlign: 'middle' }} />
            Tail 2 <span className="mono" style={{ opacity: 0.6, marginLeft: 4 }}>E</span>
          </button>
          {showInvert && (
            <button
              type="button"
              className={'pill' + (invert ? ' active' : '')}
              onClick={() => setInvert((v) => !v)}
              title="Invert image colours to inspect faint structure (Shortcut: Space)"
              style={{ marginLeft: '0.5rem' }}
            >
              {invert ? 'Revert colours' : 'Invert colours'}
            </button>
          )}
          <span style={{ marginLeft: 'auto' }} className="angle-readout tabular">
            {angle != null ? <>{angle.toFixed(1)}<sup>°</sup></> : <span className="muted">—</span>}
          </span>
        </div>
      )}
      <div
        ref={viewportRef}
        className={'draw-viewport ' + (scale > 1 ? 'grab' : 'crosshair')}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={() => { dragState.current = null; }}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={resetView}
      >
        <div className="draw-viewport-inner" style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})` }}>
          <img src={src} alt="object" draggable={false} style={invert ? { filter: 'invert(1)' } : undefined} />
          <svg className="draw-viewport-overlay">
            {overlays.map((o) => renderDots(o.state, o.color, o.label))}
            {renderDots(state, pal)}
          </svg>
        </div>
      </div>
      <div className="draw-zoom-bar">
        <span>Scroll to zoom · drag to pan · double-click to reset · zoom <span className="mono tabular">{scale.toFixed(2)}×</span></span>
        <button type="button" className="ghost" onClick={resetView} disabled={scale === 1 && tx === 0 && ty === 0}>Reset view</button>
      </div>
    </div>
  );
}
