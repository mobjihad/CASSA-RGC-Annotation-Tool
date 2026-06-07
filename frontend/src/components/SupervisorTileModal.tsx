import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../services/api';
import { AnnotationOverlay, OverlayCoords, OverlayPoint, aggregateToCoords } from './AnnotationOverlay';
import { openingAngleDeg } from '../hooks/useDraw';

interface VoteBucket { typeId: string; typeName: string; shortcutKey: number | null; count: number; percentage: number; }
interface Aggregate { core: OverlayPoint | null; tails: OverlayPoint[]; openingAngle: number | null; voteBreakdown: VoteBucket[]; isTie: boolean; tailCountMismatch: boolean; contributorCount: number; }
interface Researcher {
  authorId: string;
  username: string;
  colorHex: string;
  proposedType: { id: string; name: string; shortcutKey: number | null };
  coordinates: { core: OverlayPoint; tail1: OverlayPoint | null; tail2: OverlayPoint | null } | null;
  openingAngle: number | null;
}
interface ObjectDetails {
  id: string;
  objectId: string;
  aggregate: Aggregate | null;
  finalTypeId: string | null;
  researchers: Researcher[];
}

export interface ResolutionPayload {
  objectDocId: string;
  finalTypeId: string;
  coordinates: { core: OverlayPoint; tail1: OverlayPoint | null; tail2: OverlayPoint | null } | null;
  comment: string | null;
  usedAverage: boolean;
}

interface Type { _id: string; name: string; isActive: boolean; shortcutKey: number | null; }

const SUPERVISOR_COLOR = '#a64628';

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function SupervisorTileModal({
  objectDocId,
  defaultFinalTypeId,
  types,
  onClose,
  onConfirm
}: {
  objectDocId: string;
  defaultFinalTypeId: string | null;
  types: Type[];
  onClose: () => void;
  onConfirm: (r: ResolutionPayload) => void | Promise<void>;
}) {
  const [details, setDetails] = useState<ObjectDetails | null>(null);
  const [visible, setVisible] = useState<Set<string>>(new Set());
  const [showAvg, setShowAvg] = useState(true);
  const [supDraw, setSupDraw] = useState<OverlayCoords>({ core: null, tail1: null, tail2: null });
  const [activeDot, setActiveDot] = useState<'core' | 'tail1' | 'tail2'>('core');
  const [history, setHistory] = useState<OverlayCoords[]>([]);
  const [comment, setComment] = useState('');
  const [finalTypeId, setFinalTypeId] = useState<string>(defaultFinalTypeId ?? '');
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [invert, setInvert] = useState(false);
  const dragState = useRef<
    | { mode: 'pan'; x: number; y: number; tx: number; ty: number; moved: boolean }
    | { mode: 'dot'; kind: 'core' | 'tail1' | 'tail2'; moved: boolean }
    | null
  >(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const DOT_HIT_RADIUS_PX = 14;
  const dotAtClient = (clientX: number, clientY: number): 'core' | 'tail1' | 'tail2' | null => {
    if (!stageRef.current) return null;
    const rect = stageRef.current.getBoundingClientRect();
    const probe = (p: OverlayPoint | null): number => {
      if (!p) return Infinity;
      const sx = rect.left + tx + p.x * rect.width * scale;
      const sy = rect.top + ty + p.y * rect.height * scale;
      return Math.hypot(clientX - sx, clientY - sy);
    };
    const candidates: { kind: 'core' | 'tail1' | 'tail2'; d: number }[] = [
      { kind: 'core', d: probe(supDraw.core) },
      { kind: 'tail1', d: probe(supDraw.tail1) },
      { kind: 'tail2', d: probe(supDraw.tail2) }
    ];
    candidates.sort((a, b) => a.d - b.d);
    return candidates[0].d <= DOT_HIT_RADIUS_PX ? candidates[0].kind : null;
  };
  const clientToNormalized = (clientX: number, clientY: number): OverlayPoint | null => {
    if (!stageRef.current) return null;
    const rect = stageRef.current.getBoundingClientRect();
    const sx = (clientX - rect.left - tx) / (rect.width * scale);
    const sy = (clientY - rect.top - ty) / (rect.height * scale);
    if (sx < 0 || sx > 1 || sy < 0 || sy > 1) return null;
    return { x: sx, y: sy };
  };

  const drewSomething = !!(supDraw.core || supDraw.tail1 || supDraw.tail2);
  const usedAverage = !drewSomething;

  useEffect(() => {
    let cancelled = false;
    setInvert(false);
    api.get(`/supervisor/object/${encodeURIComponent(objectDocId)}/details`).then((r) => {
      if (cancelled) return;
      setDetails(r.data);
      if (!finalTypeId) {
        if (r.data.finalTypeId) setFinalTypeId(String(r.data.finalTypeId));
        else if (r.data.aggregate && !r.data.aggregate.isTie && r.data.aggregate.voteBreakdown[0]) {
          setFinalTypeId(r.data.aggregate.voteBreakdown[0].typeId);
        }
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objectDocId]);

  const typeByKey = useMemo(() => {
    const m = new Map<number, Type>();
    for (const t of types) if (t.isActive && t.shortcutKey != null) m.set(t.shortcutKey, t);
    return m;
  }, [types]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Modal must NOT close on Escape — only on ✕ or successful Confirm.
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return; }
      if (isTypingTarget(e.target)) return;
      if (/^[1-9]$/.test(e.key)) {
        const t = typeByKey.get(Number(e.key));
        if (t) { e.preventDefault(); setFinalTypeId(t._id); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoDot();
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setInvert((v) => !v);
        return;
      }
      const k = e.key.toLowerCase();
      if ((k === 'q' || k === 'w' || k === 'e') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setActiveDot(k === 'w' ? 'core' : k === 'q' ? 'tail1' : 'tail2');
      }
    };
    window.addEventListener('keydown', handler, { capture: true });
    return () => window.removeEventListener('keydown', handler, { capture: true } as EventListenerOptions);
  }, [typeByKey]);

  const [portalRoot, setPortalRoot] = useState<HTMLElement>(() => document.fullscreenElement as HTMLElement ?? document.body);
  useEffect(() => {
    const update = () => setPortalRoot((document.fullscreenElement as HTMLElement) ?? document.body);
    document.addEventListener('fullscreenchange', update);
    update();
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  const toggleResearcher = (id: string) => {
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const placeAt = useCallback((clientX: number, clientY: number) => {
    const p = clientToNormalized(clientX, clientY);
    if (!p) return;
    setHistory((h) => [...h, supDraw]);
    setSupDraw((cur) => ({ ...cur, [activeDot]: p }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDot, supDraw, scale, tx, ty]);

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const hit = dotAtClient(e.clientX, e.clientY);
    if (hit) {
      setHistory((h) => [...h, supDraw]);
      setActiveDot(hit);
      dragState.current = { mode: 'dot', kind: hit, moved: false };
    } else {
      dragState.current = { mode: 'pan', x: e.clientX, y: e.clientY, tx, ty, moved: false };
    }
  };
  const onMouseMove = (e: React.MouseEvent) => {
    const d = dragState.current;
    if (!d) return;
    if (d.mode === 'dot') {
      d.moved = true;
      const p = clientToNormalized(e.clientX, e.clientY);
      if (p) setSupDraw((cur) => ({ ...cur, [d.kind]: p }));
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
  const onMouseUp = (e: React.MouseEvent) => {
    const d = dragState.current;
    dragState.current = null;
    if (!d || d.moved) return;
    if (d.mode !== 'pan') return;
    placeAt(e.clientX, e.clientY);
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!stageRef.current) return;
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextScale = Math.min(8, Math.max(1, scale * factor));
    const k = nextScale / scale;
    setTx((px) => cx - (cx - px) * k);
    setTy((py) => cy - (cy - py) * k);
    setScale(nextScale);
  };

  const reset = () => { setScale(1); setTx(0); setTy(0); };
  const undoDot = () => {
    setHistory((h) => {
      if (!h.length) return h;
      setSupDraw(h[h.length - 1]);
      return h.slice(0, -1);
    });
  };
  const useAverage = () => {
    setHistory((h) => [...h, supDraw]);
    setSupDraw({ core: null, tail1: null, tail2: null });
  };

  const supAngle = openingAngleDeg(supDraw);
  const aggAngle = details?.aggregate?.openingAngle ?? null;

  const confirm = () => {
    if (!finalTypeId) return;
    const coords = drewSomething
      ? supDraw.core
        ? { core: supDraw.core, tail1: supDraw.tail1 ?? null, tail2: supDraw.tail2 ?? null }
        : null
      : null;
    onConfirm({ objectDocId, finalTypeId, coordinates: coords, comment: comment.trim() || null, usedAverage });
  };

  if (!details) {
    return createPortal(
      <div className="modal-backdrop">
        <div className="modal-frame">
          <div className="empty-state">Loading…</div>
        </div>
      </div>,
      portalRoot
    );
  }

  const aggCoords = aggregateToCoords(details.aggregate);
  const finalTypeName = types.find((t) => t._id === finalTypeId)?.name ?? '—';

  return createPortal(
    <div className="modal-backdrop">
      <div className="modal-frame supervisor-modal">
        <header className="modal-head">
          <div>
            <div className="eyebrow">Adjudicate · {details.objectId}</div>
            <h2 style={{ marginTop: '0.2rem' }}>{finalTypeName}</h2>
          </div>
          <button className="ghost" onClick={onClose} aria-label="Close">✕</button>
        </header>
        <div className="modal-body">
          <div className="supervisor-modal-stage-wrap">
            <div
              className="supervisor-modal-stage"
              ref={stageRef}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
              onMouseLeave={() => { dragState.current = null; }}
              onWheel={onWheel}
              onContextMenu={(e) => e.preventDefault()}
            >
              <div
                className="supervisor-modal-stage-inner"
                style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transformOrigin: '0 0', cursor: scale > 1 ? 'grab' : 'crosshair' }}
              >
                <img src={`/api/images/${encodeURIComponent(details.id)}`} alt={details.objectId} draggable={false} style={invert ? { filter: 'invert(1)' } : undefined} />
                <svg className="supervisor-modal-overlay">
                  {showAvg && <AnnotationOverlay coords={aggCoords} color="#f4ede0" />}
                  {details.researchers.filter((r) => visible.has(r.authorId) && r.coordinates).map((r) => (
                    <AnnotationOverlay
                      key={r.authorId}
                      coords={{ core: r.coordinates!.core, tail1: r.coordinates!.tail1 ?? null, tail2: r.coordinates!.tail2 ?? null }}
                      color={r.colorHex}
                    />
                  ))}
                  <AnnotationOverlay coords={supDraw} color={SUPERVISOR_COLOR} coreRadius={3.2} tailRadius={2.8} strokeWidth={1} />
                </svg>
              </div>
            </div>
            <div className="row" style={{ justifyContent: 'space-between', marginTop: '0.4rem' }}>
              <div className="muted" style={{ fontSize: '0.8rem' }}>
                Scroll to zoom · drag to pan · click to place {activeDot}
              </div>
              <div className="row" style={{ gap: '0.4rem' }}>
                <button className="ghost" onClick={reset} disabled={scale === 1 && tx === 0 && ty === 0}>Reset view</button>
              </div>
            </div>
          </div>
          <aside className="supervisor-modal-aside">
            <div className="card-head">
              <h3>Final type</h3>
              {details.aggregate?.isTie && <span className="chip" style={{ background: '#fde7e1', borderColor: 'var(--danger)', color: 'var(--danger)' }}>TIE — pick one</span>}
            </div>
            <div className="row" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
              {types.filter((t) => t.isActive).map((t) => (
                <button
                  key={t._id}
                  className={'pill' + (finalTypeId === t._id ? ' active' : '')}
                  onClick={() => setFinalTypeId(t._id)}
                >
                  {t.shortcutKey != null && <span className="mono" style={{ marginRight: 6, opacity: 0.7 }}>{t.shortcutKey}</span>}{t.name}
                </button>
              ))}
            </div>

            <hr className="rule" />
            <div className="eyebrow">Vote breakdown · {details.aggregate?.contributorCount ?? 0} researcher{details.aggregate?.contributorCount === 1 ? '' : 's'}</div>
            <div className="stack-tight">
              {(details.aggregate?.voteBreakdown ?? []).map((v) => (
                <div key={v.typeId} className="bar-row">
                  <span className="mono">{v.typeName}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ width: `${v.percentage}%` }} /></span>
                  <span className="mono tabular" style={{ textAlign: 'right' }}>{v.percentage.toFixed(0)}%</span>
                </div>
              ))}
            </div>

            <hr className="rule" />
            <div className="eyebrow">Overlays</div>
            <label className="row" style={{ gap: '0.5rem', fontSize: '0.85rem' }}>
              <input type="checkbox" checked={showAvg} onChange={(e) => setShowAvg(e.target.checked)} />
              <span className="swatch" style={{ background: '#f4ede0' }} /> Group average
            </label>
            {details.researchers.map((r) => (
              <label key={r.authorId} className="row" style={{ gap: '0.5rem', fontSize: '0.85rem' }}>
                <input type="checkbox" checked={visible.has(r.authorId)} onChange={() => toggleResearcher(r.authorId)} />
                <span className="swatch" style={{ background: r.colorHex }} /> {r.username} · {r.proposedType.name}
              </label>
            ))}

            <hr className="rule" />
            <div className="eyebrow">Your annotation</div>
            <div className="row" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
              {(['core', 'tail1', 'tail2'] as const).map((k) => {
                const shortcut = k === 'core' ? 'W' : k === 'tail1' ? 'Q' : 'E';
                return (
                  <button key={k} className={'pill' + (activeDot === k ? ' active' : '')} onClick={() => setActiveDot(k)} title={`Shortcut: ${shortcut}`}>
                    {k} <span className="mono" style={{ opacity: 0.6, marginLeft: 4 }}>{shortcut}</span>
                  </button>
                );
              })}
              <span style={{ marginLeft: 'auto' }} className="angle-readout tabular">
                {supAngle != null ? <>{supAngle.toFixed(1)}°</> : aggAngle != null ? <span className="muted">avg {aggAngle.toFixed(1)}°</span> : <span className="muted">—</span>}
              </span>
            </div>
            <div className="row" style={{ gap: '0.4rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
              <button onClick={undoDot} disabled={!history.length}>Undo</button>
              <button className="ghost" onClick={useAverage} disabled={!drewSomething}>Use averaged points</button>
              <button
                className={'pill' + (invert ? ' active' : '')}
                onClick={() => setInvert((v) => !v)}
                title="Invert image colours to inspect faint structure (Shortcut: Space)"
              >
                {invert ? 'Revert colours' : 'Invert colours'} <span className="mono" style={{ opacity: 0.6, marginLeft: 4 }}>Space</span>
              </button>
            </div>
            <div className="muted" style={{ fontSize: '0.8rem', marginTop: '0.3rem' }}>
              {drewSomething ? 'Saving your dots' : 'Saving the group average'}
            </div>

            <hr className="rule" />
            <div className="eyebrow">Comment (optional)</div>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={2000} />

            <div className="row-end" style={{ marginTop: '0.85rem' }}>
              <button className="primary" onClick={confirm} disabled={!finalTypeId}>Confirm ✓</button>
            </div>
          </aside>
        </div>
      </div>
    </div>,
    portalRoot
  );
}
