import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../services/api';
import { GridViewer, GridItem, GridType } from '../../components/GridViewer';
import { useBatch } from '../../context/BatchContext';

interface BatchObject { id: string; objectId: string; csvData: Record<string, unknown>; }

export function GridBatch() {
  const { catalogId } = useParams();
  const nav = useNavigate();
  const { state, setBatch, replaceItems } = useBatch();
  const [types, setTypes] = useState<GridType[]>([]);
  const [loading, setLoading] = useState(true);

  const items: GridItem[] = useMemo(
    () => state.items.map((it) => ({ id: it.id, objectId: it.objectId, selectedTypeId: it.selectedTypeId })),
    [state.items]
  );

  useEffect(() => {
    if (!catalogId) return;
    (async () => {
      setLoading(true);
      const typesRes = await api.get('/types').catch(() => ({ data: [] }));
      setTypes((typesRes.data as GridType[]).filter((t) => t.isActive));
      // Reuse staged batch only if it belongs to this catalog
      if (state.catalogId === catalogId && state.items.length > 0) {
        setLoading(false);
        return;
      }
      const batch = await api.get(`/researcher/batch/${catalogId}`);
      const objs = batch.data.batch as BatchObject[];
      setBatch(
        catalogId,
        objs.map((b) => ({ id: b.id, objectId: b.objectId, selectedTypeId: '', coordinates: null }))
      );
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogId]);

  const onGridChange = (next: GridItem[]) => {
    replaceItems(
      next.map((it, i) => ({
        id: it.id,
        objectId: it.objectId,
        selectedTypeId: it.selectedTypeId,
        coordinates: state.items[i]?.coordinates ?? null
      }))
    );
  };

  const chosen = items.filter((i) => i.selectedTypeId).length;
  const allChosen = useMemo(() => items.length > 0 && chosen === items.length, [items, chosen]);

  const next = () => {
    if (!catalogId || !allChosen) return;
    nav(`/researcher/draw/${catalogId}`);
  };

  if (loading) return <div className="empty-state">Loading batch…</div>;
  if (items.length === 0) return <div className="empty-state">No images left to review in this catalogue.</div>;

  return (
    <>
      <header className="row gb-aux" style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div className="eyebrow">Stage 1 · Initial Classification</div>
          <h1 style={{ marginTop: '0.3rem' }}>Plate batch</h1>
          <p className="muted" style={{ margin: '0.3rem 0 0' }}>
            Press a shortcut digit to classify the focused plate. Use the arrow keys to move.
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="stat tabular">{chosen} <span style={{ color: 'var(--ink-3)' }}>/ {items.length}</span></div>
          <div className="stat-sub">Classified in batch</div>
        </div>
      </header>

      <hr className="rule-double gb-aux" />

      <GridViewer
        items={items}
        types={types}
        onChange={onGridChange}
        fullscreenFooter={
          <>
            <span className="coordinate-mark">{allChosen ? 'All plates classified' : `${items.length - chosen} plate${items.length - chosen === 1 ? '' : 's'} remaining`}</span>
            <button className="primary" disabled={!allChosen} onClick={next}>Proceed to annotation →</button>
          </>
        }
      />

      <div className="gb-aux" style={{ position: 'sticky', bottom: 0, marginTop: '1.5rem', padding: '1rem 0', background: 'var(--paper)', borderTop: '1px solid var(--rule-strong)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="coordinate-mark">{allChosen ? 'All plates classified' : `${items.length - chosen} plate${items.length - chosen === 1 ? '' : 's'} remaining`}</span>
        <button className="primary" disabled={!allChosen} onClick={next}>Proceed to annotation →</button>
      </div>
    </>
  );
}
