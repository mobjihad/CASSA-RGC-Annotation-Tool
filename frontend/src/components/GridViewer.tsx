import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface GridItem { id: string; objectId: string; selectedTypeId: string; }
export interface GridType { _id: string; name: string; isActive: boolean; shortcutKey: number | null; }

const COLS = 6;
const ROWS = 3;

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}

export function GridViewer({ items, types, onChange, fullscreenFooter }: {
  items: GridItem[];
  types: GridType[];
  onChange: (next: GridItem[]) => void;
  fullscreenFooter?: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const typeByKey = useMemo(() => {
    const m = new Map<number, GridType>();
    for (const t of types) if (t.isActive && t.shortcutKey != null) m.set(t.shortcutKey, t);
    return m;
  }, [types]);
  const typeById = useMemo(() => new Map(types.map((t) => [t._id, t])), [types]);

  useEffect(() => { setFocusIdx((i) => Math.min(Math.max(i, 0), Math.max(items.length - 1, 0))); }, [items.length]);

  const goFullscreen = useCallback(() => {
    const el = document.getElementById('fs-root') ?? containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  }, []);

  useEffect(() => {
    const onChangeFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChangeFs);
    return () => document.removeEventListener('fullscreenchange', onChangeFs);
  }, []);

  const setItem = useCallback((idx: number, typeId: string) => {
    onChange(items.map((it, i) => (i === idx ? { ...it, selectedTypeId: typeId } : it)));
  }, [items, onChange]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'F11') { e.preventDefault(); goFullscreen(); return; }
      if (zoomId && e.key === 'Escape') { setZoomId(null); return; }
      if (isTypingTarget(e.target)) return;
      if (items.length === 0) return;

      if (/^[1-9]$/.test(e.key)) {
        const digit = Number(e.key);
        const type = typeByKey.get(digit);
        if (!type) return;
        e.preventDefault();
        setItem(focusIdx, type._id);
        if (focusIdx < items.length - 1) setFocusIdx(focusIdx + 1);
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        setItem(focusIdx, '');
        return;
      }
      if (e.key === 'ArrowRight') { e.preventDefault(); setFocusIdx(Math.min(focusIdx + 1, items.length - 1)); return; }
      if (e.key === 'ArrowLeft')  { e.preventDefault(); setFocusIdx(Math.max(focusIdx - 1, 0)); return; }
      if (e.key === 'ArrowDown')  { e.preventDefault(); const n = focusIdx + COLS; if (n < items.length) setFocusIdx(n); else setFocusIdx(items.length - 1); return; }
      if (e.key === 'ArrowUp')    { e.preventDefault(); const n = focusIdx - COLS; if (n >= 0) setFocusIdx(n); return; }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [items, focusIdx, typeByKey, setItem, zoomId, goFullscreen]);

  const totalSlots = COLS * ROWS;
  const filler = Math.max(0, Math.min(totalSlots, items.length) - items.length); // 0; placeholders sit *after* items

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div className="muted" style={{ fontSize: '0.85rem' }}>
          <span className="mono">1–9</span> classify ·{' '}
          <span className="mono">←↑→↓</span> move ·{' '}
          <span className="mono">Backspace</span> clear ·{' '}
          <span className="mono">F11</span> fullscreen ·{' '}
          right-click to maximise
        </div>
        <button className="ghost" onClick={goFullscreen}>{isFullscreen ? 'Exit fullscreen' : 'Fullscreen (F11)'}</button>
      </div>

      <div
        ref={containerRef}
        className={'researcher-grid' + (isFullscreen ? ' fullscreen' : '') + (isFullscreen && fullscreenFooter ? ' with-fs-bar' : '')}
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${COLS}, 1fr)`,
          gridTemplateRows: `repeat(${ROWS}, 1fr)`,
          gap: '0.6rem',
          aspectRatio: isFullscreen ? undefined : `${16} / ${9}`,
          width: '100%',
          height: isFullscreen ? '100%' : undefined,
          padding: isFullscreen ? '1.2rem' : undefined,
          background: 'var(--paper)'
        }}
      >
        {items.map((it, i) => {
          const t = it.selectedTypeId ? typeById.get(it.selectedTypeId) : null;
          const focused = i === focusIdx;
          const marked = !!it.selectedTypeId;
          return (
            <div
              key={it.id}
              className={'tile rg-tile' + (focused ? ' focused' : '') + (marked ? ' marked' : '')}
              onClick={() => setFocusIdx(i)}
              onContextMenu={(e) => { e.preventDefault(); setZoomId(it.id); }}
            >
              <span className="tile-label">{it.objectId}</span>
              {marked && t && <span className="rg-badge"><span className="rg-badge-num">{t.shortcutKey ?? '?'}</span>{t.name}</span>}
              <img src={`/api/images/${encodeURIComponent(it.id)}`} alt={it.objectId} loading="lazy" draggable={false} />
            </div>
          );
        })}
        {Array.from({ length: filler }).map((_, i) => (
          <div key={`ph-${i}`} className="rg-placeholder" />
        ))}
        {fullscreenFooter && <div className="sg-fs-actionbar">{fullscreenFooter}</div>}
      </div>

      {zoomId && (
        <div className="zoom-overlay" onClick={() => setZoomId(null)} title="click or Esc to close">
          <img src={`/api/images/${encodeURIComponent(zoomId)}`} alt="" />
        </div>
      )}
    </>
  );
}
