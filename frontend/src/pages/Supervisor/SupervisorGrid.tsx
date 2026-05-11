import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../services/api';
import { AnnotationOverlay, aggregateToCoords, OverlayPoint } from '../../components/AnnotationOverlay';
import { SupervisorTileModal, ResolutionPayload } from '../../components/SupervisorTileModal';
import { useToast } from '../../context/ToastContext';

interface VoteBucket { typeId: string; typeName: string; shortcutKey: number | null; count: number; percentage: number; }
interface Aggregate { core: OverlayPoint | null; tails: OverlayPoint[]; openingAngle: number | null; voteBreakdown: VoteBucket[]; isTie: boolean; tailCountMismatch: boolean; contributorCount: number; }
interface GridItem { id: string; objectId: string; aggregate: Aggregate | null; defaultFinalTypeId: string | null; }
interface Type { _id: string; name: string; isActive: boolean; shortcutKey: number | null; }

const TYPE_PALETTE = ['#a64628', '#3d6b3a', '#9a7a30', '#1a2647', '#7d2e16', '#5a4b3b', '#0f1730', '#6e1c4d', '#274b69'];

const COLS = 6;
const ROWS = 3;

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function SupervisorGrid() {
  const { catalogId, objectId } = useParams();
  const nav = useNavigate();
  const { notify } = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<GridItem[]>([]);
  const [types, setTypes] = useState<Type[]>([]);
  const [resolutions, setResolutions] = useState<Map<string, ResolutionPayload>>(new Map());
  const [openId, setOpenId] = useState<string | null>(objectId ?? null);
  const [isFs, setIsFs] = useState(false);
  const [loading, setLoading] = useState(true);

  const colorByType = useMemo(() => {
    const m = new Map<string, string>();
    types.forEach((t, i) => m.set(t._id, TYPE_PALETTE[i % TYPE_PALETTE.length]));
    return m;
  }, [types]);

  const load = useCallback(async () => {
    if (!catalogId) return;
    setLoading(true);
    const [grid, typesRes] = await Promise.all([
      api.get(`/supervisor/grid/${catalogId}`),
      api.get('/types').catch(() => ({ data: [] }))
    ]);
    setItems(grid.data.items);
    setTypes((typesRes.data as Type[]).filter((t) => t.isActive));
    setResolutions(new Map());
    setLoading(false);
  }, [catalogId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const onFs = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const goFs = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'F11') { e.preventDefault(); goFs(); return; }
      if (e.key === 'Escape' && openId) { setOpenId(null); return; }
      if (isTypingTarget(e.target)) return;
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [openId]);

  const onModalConfirm = async (r: ResolutionPayload) => {
    const inBatch = items.some((it) => it.id === r.objectDocId);
    if (!inBatch) {
      // Single-object edit reached via search-by-id: persist immediately so it flows through to export.
      try {
        await api.put(`/supervisor/objects/${encodeURIComponent(r.objectDocId)}/resolve`, {
          finalTypeId: r.finalTypeId,
          coordinates: r.coordinates
        });
        notify('Saved.');
      } catch (err) {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
        notify(msg ?? 'Failed to save.');
        return;
      }
      setOpenId(null);
      nav('/supervisor');
      return;
    }
    setResolutions((prev) => { const next = new Map(prev); next.set(r.objectDocId, r); return next; });
    setOpenId(null);
    notify('Saved locally — press “Confirm batch” to persist.');
  };

  const itemFinalTypeId = (it: GridItem): string | null => {
    const r = resolutions.get(it.id);
    if (r) return r.finalTypeId;
    return it.defaultFinalTypeId;
  };

  const unresolvedTies = items.filter((it) => it.aggregate?.isTie && !resolutions.get(it.id));

  const confirmBatch = async () => {
    if (!catalogId) return;
    if (unresolvedTies.length > 0) { notify(`${unresolvedTies.length} tied object${unresolvedTies.length === 1 ? '' : 's'} still need resolution.`); return; }

    const payload = items
      .map((it) => {
        const existing = resolutions.get(it.id);
        if (existing) return existing;
        if (!it.defaultFinalTypeId) return null;
        return {
          objectDocId: it.id,
          finalTypeId: it.defaultFinalTypeId,
          coordinates: null,
          comment: null,
          usedAverage: true
        } as ResolutionPayload;
      })
      .filter((r): r is ResolutionPayload => !!r);

    if (payload.length === 0) { notify('Nothing to confirm.'); return; }
    const { data } = await api.post('/supervisor/grid/confirm', { catalogId, resolutions: payload });
    if (data.errors?.length) {
      notify(`${data.saved} saved, ${data.errors.length} error${data.errors.length === 1 ? '' : 's'}.`);
    } else {
      notify(`${data.saved} object${data.saved === 1 ? '' : 's'} resolved.`);
    }
    await load();
  };

  if (loading) return <div className="empty-state">Loading grid…</div>;

  return (
    <>
      <header className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div className="eyebrow">Supervisor · Adjudicate batch</div>
          <h1 style={{ marginTop: '0.3rem' }}>Group review</h1>
          <p className="muted" style={{ margin: '0.3rem 0 0' }}>
            Click a tile to inspect. <span className="mono">F11</span> for fullscreen. Tied objects are blocked until you decide.
          </p>
        </div>
        <div className="row" style={{ gap: '1rem' }}>
          <button className="ghost" onClick={() => nav('/supervisor')}>← Dashboard</button>
          <button className="ghost" onClick={goFs}>{isFs ? 'Exit fullscreen' : 'Fullscreen (F11)'}</button>
        </div>
      </header>

      <hr className="rule-double" />

      {items.length === 0 ? (
        <div className="empty-state">No objects awaiting your review in this card.</div>
      ) : (
        <>
          <div
            ref={containerRef}
            className={'researcher-grid supervisor-grid' + (isFs ? ' fullscreen with-fs-bar' : '')}
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${COLS}, 1fr)`,
              gridTemplateRows: `repeat(${ROWS}, 1fr)`,
              gap: '0.6rem',
              aspectRatio: isFs ? undefined : `16 / 9`,
              width: '100%',
              height: isFs ? '100%' : undefined,
              padding: isFs ? '1.2rem' : undefined,
              background: 'var(--paper)',
              position: 'relative'
            }}
          >
            {items.map((it) => {
              const aggCoords = aggregateToCoords(it.aggregate);
              const isTie = !!it.aggregate?.isTie;
              const isMismatch = !!it.aggregate?.tailCountMismatch;
              const resolved = resolutions.has(it.id);
              const cls = 'tile rg-tile' + (isTie ? ' sg-tie' : '') + (!isTie && isMismatch ? ' sg-mismatch' : '') + (resolved ? ' sg-resolved' : '');
              const finalT = itemFinalTypeId(it);
              const finalName = finalT ? types.find((t) => t._id === finalT)?.name ?? null : null;
              return (
                <div key={it.id} className={cls} onClick={() => setOpenId(it.id)} onContextMenu={(e) => e.preventDefault()}>
                  <span className="tile-label">{it.objectId}</span>
                  <img src={`/api/images/${encodeURIComponent(it.id)}`} alt={it.objectId} loading="lazy" draggable={false} />
                  <svg className="sg-overlay">
                    <AnnotationOverlay coords={aggCoords} color="#f4ede0" />
                  </svg>
                  <div className="sg-votebar">
                    {(it.aggregate?.voteBreakdown ?? []).map((v) => (
                      <div key={v.typeId} className="sg-votebar-seg" style={{ width: `${v.percentage}%`, background: colorByType.get(v.typeId) ?? '#888' }} title={`${v.typeName} · ${v.percentage.toFixed(0)}%`}>
                        <span className="sg-votebar-label mono">{v.shortcutKey ?? ''}</span>
                      </div>
                    ))}
                  </div>
                  {finalName && <span className="sg-final-chip"><span className="mono">→</span>{finalName}</span>}
                </div>
              );
            })}

            {/* In-fullscreen action bar — only rendered visibly when fullscreen (CSS controlled). */}
            <div className="sg-fs-actionbar">
              <span className="coordinate-mark">
                {resolutions.size} edited · {items.length} in batch
                {unresolvedTies.length > 0 && <> · <span style={{ color: 'var(--danger-strong)' }}>{unresolvedTies.length} tie{unresolvedTies.length === 1 ? '' : 's'} blocking</span></>}
              </span>
              <button className="primary" onClick={confirmBatch} disabled={unresolvedTies.length > 0}>Confirm batch ✓</button>
            </div>
          </div>

          {!isFs && (
            <div style={{ position: 'sticky', bottom: 0, marginTop: '1.5rem', padding: '1rem 0', background: 'var(--paper)', borderTop: '1px solid var(--rule-strong)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span className="coordinate-mark">
                {resolutions.size} edited · {items.length} in batch
                {unresolvedTies.length > 0 && <> · <span style={{ color: 'var(--danger)' }}>{unresolvedTies.length} tie{unresolvedTies.length === 1 ? '' : 's'} blocking</span></>}
              </span>
              <button className="primary" onClick={confirmBatch} disabled={unresolvedTies.length > 0}>Confirm batch ✓</button>
            </div>
          )}
        </>
      )}

      {openId && (
        <SupervisorTileModal
          objectDocId={openId}
          defaultFinalTypeId={items.find((it) => it.id === openId)?.defaultFinalTypeId ?? null}
          types={types}
          onClose={() => setOpenId(null)}
          onConfirm={onModalConfirm}
        />
      )}
    </>
  );
}
