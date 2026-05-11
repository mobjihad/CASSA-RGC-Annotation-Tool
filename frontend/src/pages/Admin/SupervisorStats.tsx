import { useEffect, useState } from 'react';
import { api } from '../../services/api';

interface PerCardRow {
  catalogId: string;
  name: string;
  roundNumber: number;
  kind: string;
  baseTypeName: string | null;
  totalResolved: number;
  buckets: Array<{ finalTypeId: string; finalTypeName: string; count: number }>;
}

export function SupervisorStats() {
  const [rows, setRows] = useState<PerCardRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    // Reuse the export overview endpoint — it already carries per-card resolved totals.
    api.get('/export/overview').then((r) => { if (!cancel) { setRows(r.data); setLoading(false); } }).catch(() => setLoading(false));
    return () => { cancel = true; };
  }, []);

  const total = rows.reduce((s, r) => s + r.totalResolved, 0);

  return (
    <>
      <header style={{ marginBottom: '1.5rem' }}>
        <div className="eyebrow">Admin · Observation</div>
        <h1 style={{ marginTop: '0.3rem' }}>Supervisor activity</h1>
        <p className="muted" style={{ marginTop: '0.4rem', maxWidth: 640 }}>
          Per-card supervisor progress. Read-only — adjudication itself happens from the Supervisor portal.
        </p>
      </header>
      <hr className="rule-double" />

      <div className="row" style={{ gap: '2.5rem', marginBottom: '1.5rem' }}>
        <div>
          <div className="stat tabular">{total}</div>
          <div className="stat-sub">Resolved · all cards</div>
        </div>
        <div>
          <div className="stat tabular">{rows.length}</div>
          <div className="stat-sub">Catalogues</div>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">Loading…</div>
      ) : (
        <div className="card">
          <div className="card-head"><h3>By catalogue</h3></div>
          <table className="atlas">
            <thead><tr>
              <th>Catalogue</th><th>Round</th><th>Kind</th><th>Base type</th><th style={{ textAlign: 'right' }}>Resolved</th><th>By final type</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.catalogId}>
                  <td className="mono">{r.name}</td>
                  <td className="mono tabular">R{r.roundNumber}</td>
                  <td>{r.kind}</td>
                  <td>{r.baseTypeName ?? '—'}</td>
                  <td className="mono tabular" style={{ textAlign: 'right' }}>{r.totalResolved}</td>
                  <td style={{ fontSize: '0.85rem' }}>
                    {r.buckets.length === 0 ? <span className="muted">—</span> :
                      r.buckets.map((b) => (
                        <span key={b.finalTypeId} className="chip" style={{ marginRight: 4 }}>
                          {b.finalTypeName} · <span className="mono tabular">{b.count}</span>
                        </span>
                      ))}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6}><div className="empty-state">No catalogues.</div></td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
