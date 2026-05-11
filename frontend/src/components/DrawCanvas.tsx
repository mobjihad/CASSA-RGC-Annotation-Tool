import { useEffect, useRef, useState, MouseEvent } from 'react';
import { DrawState, DotKind, openingAngleDeg } from '../hooks/useDraw';

export function DrawCanvas({ src, state, onPlace, readOnly = false, overlays = [] }: {
  src: string;
  state: DrawState;
  onPlace?: (kind: DotKind, p: { x: number; y: number }) => void;
  readOnly?: boolean;
  overlays?: { color: string; state: DrawState; label?: string }[];
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<DotKind>('core');
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const dragState = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null);

  const angle = openingAngleDeg(state);

  const onMouseDown = (e: MouseEvent) => {
    if (readOnly || e.button !== 0) return;
    dragState.current = { x: e.clientX, y: e.clientY, tx, ty, moved: false };
  };
  const onMouseMove = (e: MouseEvent) => {
    const d = dragState.current;
    if (!d) return;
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
    if (readOnly || !d || d.moved || !onPlace || !viewportRef.current) return;
    const rect = viewportRef.current.getBoundingClientRect();
    const sx = (e.clientX - rect.left - tx) / (rect.width * scale);
    const sy = (e.clientY - rect.top - ty) / (rect.height * scale);
    if (sx < 0 || sx > 1 || sy < 0 || sy > 1) return;
    onPlace(active, { x: sx, y: sy });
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

  const renderDots = (s: DrawState, color: string, _label?: string) => {
    const dot = (p: { x: number; y: number } | null, name: string, isCore: boolean) => p && (
      <g key={name}>
        <circle cx={p.x * 100 + '%'} cy={p.y * 100 + '%'} r={isCore ? 7 : 6} fill={color} stroke="white" strokeWidth="2" />
        {isCore && <circle cx={p.x * 100 + '%'} cy={p.y * 100 + '%'} r="2" fill="white" />}
      </g>
    );
    const line = (a: { x: number; y: number } | null, b: { x: number; y: number } | null, key: string) => a && b && (
      <line key={key} x1={a.x * 100 + '%'} y1={a.y * 100 + '%'} x2={b.x * 100 + '%'} y2={b.y * 100 + '%'} stroke={color} strokeWidth="2" />
    );
    return (
      <g key={color + (_label ?? '')} style={{ filter: 'drop-shadow(0 0 2px rgba(0,0,0,0.4))' }}>
        {line(s.core, s.tail1, 'l1')}
        {line(s.core, s.tail2, 'l2')}
        {dot(s.core, 'c', true)}
        {dot(s.tail1, 't1', false)}
        {dot(s.tail2, 't2', false)}
      </g>
    );
  };

  return (
    <div className="stack">
      {!readOnly && (
        <div className="draw-toolbar">
          <span className="eyebrow" style={{ marginRight: '0.25rem' }}>Place</span>
          <button type="button" className={'pill dot-core' + (active === 'core' ? ' active' : '')} onClick={() => setActive('core')}>Core</button>
          <button type="button" className={'pill dot-tail' + (active === 'tail1' ? ' active' : '')} onClick={() => setActive('tail1')}>Tail 1</button>
          <button type="button" className={'pill dot-tail' + (active === 'tail2' ? ' active' : '')} onClick={() => setActive('tail2')}>Tail 2</button>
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
          <img src={src} alt="object" draggable={false} />
          <svg className="draw-viewport-overlay">
            {overlays.map((o) => renderDots(o.state, o.color, o.label))}
            {renderDots(state, '#f4ede0')}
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
