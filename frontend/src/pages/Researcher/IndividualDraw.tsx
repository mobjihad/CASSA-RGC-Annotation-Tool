import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../services/api';
import { DrawCanvas } from '../../components/DrawCanvas';
import { useDraw, openingAngleDeg, DotKind } from '../../hooks/useDraw';

const RESEARCHER_PALETTE = { core: '#ffffff', tail1: '#ef4444', tail2: '#22c55e' };
const KEY_TO_DOT: Record<string, DotKind> = { w: 'core', q: 'tail1', e: 'tail2' };
import { useToast } from '../../context/ToastContext';
import { useBatch } from '../../context/BatchContext';

interface Type { _id: string; name: string; isActive: boolean; shortcutKey: number | null; }

export function IndividualDraw() {
  const { catalogId } = useParams();
  const nav = useNavigate();
  const { notify } = useToast();
  const { state, updateItem, clear } = useBatch();

  const items = state.items;
  const [idx, setIdx] = useState(0);
  const [types, setTypes] = useState<Type[]>([]);
  const [activeDot, setActiveDot] = useState<DotKind>('core');
  const draw = useDraw();
  const fsRef = useRef<HTMLDivElement>(null);
  const [isFs, setIsFs] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onFs = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFs = useCallback(() => {
    const el = document.getElementById('fs-root') ?? fsRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  }, []);

  useEffect(() => { void api.get('/types').then((r) => setTypes((r.data as Type[]).filter((t) => t.isActive))).catch(() => {}); }, []);
  useEffect(() => {
    const c = items[idx]?.coordinates;
    if (c) draw.reset({ core: c.core, tail1: c.tail1, tail2: c.tail2 });
    else draw.reset({});
    setActiveDot('core');
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [idx]);

  useEffect(() => {
    if (!catalogId) return;
    if (state.catalogId !== catalogId || items.length === 0) {
      nav(`/researcher/grid/${catalogId}`, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const typeByKey = useMemo(() => {
    const m = new Map<number, Type>();
    for (const t of types) if (t.shortcutKey != null) m.set(t.shortcutKey, t);
    return m;
  }, [types]);

  const updateCurrentType = useCallback((typeId: string) => {
    updateItem(idx, { selectedTypeId: typeId });
  }, [idx, updateItem]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'F11') { e.preventDefault(); toggleFs(); return; }
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        draw.undo();
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const type = typeByKey.get(Number(e.key));
        if (type) { e.preventDefault(); updateCurrentType(type._id); }
        return;
      }
      const dot = KEY_TO_DOT[e.key.toLowerCase()];
      if (dot && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setActiveDot(dot);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [typeByKey, updateCurrentType, toggleFs, draw]);

  if (!catalogId || items.length === 0) {
    return (
      <div className="empty-state">
        No batch in progress.{' '}
        <button onClick={() => nav(`/researcher/grid/${catalogId}`)}>Restart batch</button>
      </div>
    );
  }

  const current = items[idx];
  const angle = openingAngleDeg(draw.state);
  const hasDot = !!(draw.state.core || draw.state.tail1 || draw.state.tail2);
  const selectedTypeName = useMemo(() => {
    if (!current?.selectedTypeId) return null;
    return types.find((t) => t._id === current.selectedTypeId)?.name ?? null;
  }, [current?.selectedTypeId, types]);
  const reminder: string | null = useMemo(() => {
    if (angle == null || !selectedTypeName) return null;
    const inNAT = angle <= 90;
    const inWAT = angle >= 95 && angle <= 170;
    const inStraight = angle > 170;
    const isStraightType = selectedTypeName === 'sFR1' || selectedTypeName === 'sFR2';
    if (inNAT && selectedTypeName !== 'NAT') return 'Friendly reminder: It might be NAT.';
    if (inWAT && selectedTypeName !== 'WAT') return 'Friendly reminder: It might be WAT.';
    if (inStraight && !isStraightType) return 'Friendly reminder: It might be sFR1 or sFR2.';
    if (!inNAT && !inWAT && !inStraight) {
      if (selectedTypeName === 'NAT') return `Friendly reminder: a ${angle.toFixed(1)}° opening is wider than typical NAT — double-check.`;
      if (selectedTypeName === 'WAT') return `Friendly reminder: a ${angle.toFixed(1)}° opening sits outside the WAT range — double-check.`;
      if (isStraightType) return `Friendly reminder: a ${angle.toFixed(1)}° opening is below the typical ${selectedTypeName} range — double-check.`;
    }
    return null;
  }, [angle, selectedTypeName]);

  const annotatedCount = items.reduce((acc, it, i) => {
    const done = i === idx
      ? !!(current.selectedTypeId && draw.state.core)
      : !!(it.selectedTypeId && it.coordinates?.core);
    return acc + (done ? 1 : 0);
  }, 0);
  const annotatedPct = items.length > 0 ? Math.round((annotatedCount / items.length) * 100) : 0;

  const persistAndAdvance = async (delta: number) => {
    if (delta > 0) {
      if (!hasDot) { notify('Place at least one dot before continuing.'); return; }
      if (!current.selectedTypeId) { notify('Pick a type for this plate before continuing.'); return; }
    }
    if (hasDot) {
      updateItem(idx, {
        coordinates: { core: draw.state.core, tail1: draw.state.tail1, tail2: draw.state.tail2 }
      });
    }
    const nextIdx = idx + delta;
    if (nextIdx < 0) return;
    if (nextIdx >= items.length) {
      const stagedItems = items.map((it, i) =>
        i === idx
          ? { ...it, coordinates: { core: draw.state.core, tail1: draw.state.tail1, tail2: draw.state.tail2 } }
          : it
      );
      const incomplete = stagedItems.find((it) => !it.selectedTypeId || !it.coordinates || !it.coordinates.core);
      if (incomplete) { notify('Every plate needs a type and at least a Core dot.'); return; }
      setSubmitting(true);
      try {
        await api.post('/researcher/batch/confirm', {
          catalogId,
          annotations: stagedItems.map((it) => ({
            objectDocId: it.id,
            proposedTypeId: it.selectedTypeId,
            coordinates: it.coordinates
          }))
        });
        clear();
        notify('Batch saved.');
        nav(`/researcher/grid/${catalogId}`, { replace: true });
      } catch (err) {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
        notify(msg ?? 'Failed to save batch.');
      } finally {
        setSubmitting(false);
      }
      return;
    }
    setIdx(nextIdx);
  };

  const isLast = idx === items.length - 1;

  return (
    <div ref={fsRef} className={'draw-fs-host' + (isFs ? ' fullscreen' : '')} style={isFs ? { background: 'var(--paper)', padding: '0.9rem 1.2rem', height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column' } : undefined}>
      <header className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div className="eyebrow draw-fs-eyebrow">Stage 2 · Annotation</div>
          <h1 style={{ marginTop: '0.3rem' }}>Mark the core{angle != null ? ' and opening axis' : ''}</h1>
          <p className="muted draw-fs-help" style={{ margin: '0.3rem 0 0', fontSize: '0.8rem' }}>
            <span className="mono">F11</span> fullscreen · <span className="mono">1–9</span> set type · <span className="mono">W</span> core / <span className="mono">Q</span> tail&nbsp;1 / <span className="mono">E</span> tail&nbsp;2 · <span className="mono">Space</span> invert · scroll to zoom
          </p>
        </div>
        <div className="row" style={{ gap: '1.5rem', alignItems: 'flex-end' }}>
          <div>
            <div className="coordinate-mark">Object</div>
            <div className="mono" style={{ fontSize: '1rem' }}>{current.objectId}</div>
          </div>
          <div>
            <div className="coordinate-mark">Plate</div>
            <div className="stat tabular" style={{ fontSize: '1.4rem' }}>{idx + 1}/{items.length}</div>
          </div>
          <button className="ghost" onClick={toggleFs}>{isFs ? 'Exit fullscreen' : 'Fullscreen (F11)'}</button>
        </div>
      </header>

      <div className="draw-fs-progress" style={{ margin: '1rem 0 0' }}>
        <div className="progress"><span style={{ width: `${annotatedPct}%` }} /></div>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: '0.35rem' }}>
          <span className="mono tabular muted" style={{ fontSize: '0.8rem' }}>{annotatedCount} / {items.length} annotated</span>
          <span className="mono tabular" style={{ fontSize: '0.8rem' }}>{annotatedPct}%</span>
        </div>
      </div>

      <hr className="rule-double" />

      <div className="card draw-fs-typecard" style={{ marginBottom: '1.5rem' }}>
        <div className="card-head">
          <div>
            <div className="eyebrow">Type for this plate</div>
            <div className="muted" style={{ fontSize: '0.8rem' }}>Change here if you've reconsidered after annotating. Press 1–9 to switch.</div>
          </div>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
          {types.map((t) => {
            const isActive = current.selectedTypeId === t._id;
            return (
              <button
                key={t._id}
                onClick={() => updateCurrentType(t._id)}
                style={{
                  padding: '0.4rem 0.8rem',
                  border: '1px solid var(--rule-strong)',
                  background: isActive ? 'var(--ink)' : 'var(--paper)',
                  color: isActive ? 'var(--paper)' : 'var(--ink)',
                  borderRadius: 999,
                  fontFamily: "'IBM Plex Mono', monospace",
                  fontSize: '0.82rem',
                  cursor: 'pointer'
                }}
              >
                {t.shortcutKey != null && <span className="mono" style={{ marginRight: 6, opacity: 0.7 }}>{t.shortcutKey}</span>}{t.name}
              </button>
            );
          })}
        </div>
      </div>

      {reminder && (
        <div className="reminder-banner" role="status" aria-live="polite">
          <span className="reminder-dot" />
          <span className="reminder-text">{reminder}</span>
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 600px) 280px', gap: isFs ? '1rem' : '2rem', alignItems: 'flex-start', justifyContent: 'flex-start' }}>
        <DrawCanvas
          src={`/api/images/${encodeURIComponent(current.id)}`}
          state={draw.state}
          onPlace={(k, p) => draw.place(k, p)}
          onMoveQuiet={(k, p) => draw.placeQuiet(k, p)}
          onBeginMove={() => draw.pushHistory()}
          active={activeDot}
          onActiveChange={setActiveDot}
          palette={RESEARCHER_PALETTE}
          showInvert
        />
        <aside className="card" style={{ position: 'sticky', top: '1rem' }}>
          <div className="eyebrow">Annotation</div>
          <h3 style={{ marginTop: '0.3rem' }}>Opening angle</h3>
          <div className="angle-readout tabular" style={{ fontSize: '2.4rem', color: reminder ? 'var(--danger)' : undefined }}>
            {angle != null ? <>{angle.toFixed(1)}<sup>°</sup></> : <span className="muted">—</span>}
          </div>
          <div className="muted" style={{ fontSize: '0.85rem' }}>
            {!hasDot && 'Place a Core dot to begin. FR0-class objects only need a Core.'}
            {hasDot && !draw.state.tail1 && draw.state.core && 'Add Tail 1 if the morphology has lobes.'}
            {draw.state.core && draw.state.tail1 && !draw.state.tail2 && 'Add Tail 2 to compute the angle.'}
          </div>
          <hr className="rule" />
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button onClick={draw.undo}>Undo</button>
            <button onClick={draw.clear} className="ghost">Clear all</button>
          </div>
          <hr className="rule" />
          <div className="row-end">
            <button onClick={() => persistAndAdvance(-1)} disabled={idx === 0 || submitting}>← Previous</button>
            <button className="primary" onClick={() => persistAndAdvance(1)} disabled={!current.selectedTypeId || submitting}>
              {submitting ? 'Saving…' : isLast ? 'Confirm batch ✓' : 'Next →'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
