import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

interface Bucket { finalTypeId: string; finalTypeName: string; count: number; }
interface CatalogOverview {
  catalogId: string;
  name: string;
  roundNumber: number;
  kind: string;
  outputPath: string;
  baseTypeName: string | null;
  totalResolved: number;
  buckets: Bucket[];
}

interface RowsPayload {
  total: number;
  rows: Array<{ id: string; objectId: string; csvData: Record<string, unknown>; finalOpeningAngle: number | null; supervisorComment: string | null }>;
}

const DEFAULT_PAGE_SIZE = 20;
const STEP = 20;

function BucketTable({ catalogId, bucket }: { catalogId: string; bucket: Bucket }) {
  const { notify } = useToast();
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [payload, setPayload] = useState<RowsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/export/${catalogId}/${encodeURIComponent(bucket.finalTypeName)}/rows`, {
        params: { page: 0, pageSize, search }
      });
      setPayload(data);
    } finally { setLoading(false); }
  }, [catalogId, bucket.finalTypeName, pageSize, search]);

  useEffect(() => { void fetchRows(); }, [fetchRows]);

  const doExport = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/export/${catalogId}/${encodeURIComponent(bucket.finalTypeName)}`, null, { responseType: 'blob' });
      const savedPath = res.headers['x-saved-path'];
      const blob = res.data as Blob;
      const cd = res.headers['content-disposition'] ?? '';
      const m = /filename="([^"]+)"/.exec(cd);
      const fname = m?.[1] ?? `${bucket.finalTypeName}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      notify(savedPath ? `Saved to ${savedPath}` : 'CSV downloaded');
    } catch (err: unknown) {
      const e = err as { response?: { data?: Blob } };
      try {
        const text = await e.response?.data?.text();
        const parsed = text ? JSON.parse(text) : null;
        notify(parsed?.error ?? 'Export failed.');
      } catch { notify('Export failed.'); }
    } finally { setBusy(false); }
  };

  const downloadOnly = async () => {
    setBusy(true);
    try {
      const res = await api.get(`/export/${catalogId}/${encodeURIComponent(bucket.finalTypeName)}/download`, { responseType: 'blob' });
      const blob = res.data as Blob;
      const cd = res.headers['content-disposition'] ?? '';
      const m = /filename="([^"]+)"/.exec(cd);
      const fname = m?.[1] ?? `${bucket.finalTypeName}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      notify('Downloaded (not saved to server folder)');
    } finally { setBusy(false); }
  };

  const rows = payload?.rows ?? [];
  const total = payload?.total ?? bucket.count;
  const columns = rows.length > 0 ? Object.keys(rows[0].csvData) : [];

  return (
    <div className="card" style={{ marginBottom: '1rem' }}>
      <div className="card-head">
        <div className="row" style={{ gap: '0.75rem' }}>
          <span className="chip chip-success">{bucket.finalTypeName}</span>
          <h3 style={{ margin: 0 }}><span className="mono tabular">{bucket.count}</span> object{bucket.count === 1 ? '' : 's'}</h3>
        </div>
        <div className="row" style={{ gap: '0.4rem' }}>
          <input
            type="search"
            placeholder="search by ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ fontSize: '0.85rem', minWidth: 200 }}
          />
          <button className="primary" disabled={busy} onClick={doExport}>{busy ? 'Working…' : 'Export CSV'}</button>
          <button className="ghost" disabled={busy} onClick={downloadOnly} title="Download without writing to server outputPath">Download only</button>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="atlas" style={{ minWidth: 600 }}>
          <thead>
            <tr>
              <th>Object ID</th>
              {columns.filter((c) => c !== Object.keys(rows[0]?.csvData ?? {})[0]).slice(0, 5).map((c) => <th key={c}>{c}</th>)}
              <th>Angle°</th>
              <th>Comment</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8}><div className="empty-state">Loading…</div></td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={8}><div className="empty-state">No rows match.</div></td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.objectId}</td>
                {columns.filter((c) => c !== Object.keys(r.csvData)[0]).slice(0, 5).map((c) => (
                  <td key={c} className="mono" style={{ fontSize: '0.8rem' }}>{String(r.csvData[c] ?? '')}</td>
                ))}
                <td className="mono tabular">{r.finalOpeningAngle != null ? r.finalOpeningAngle.toFixed(1) : '—'}</td>
                <td className="muted" style={{ fontSize: '0.8rem' }}>{r.supervisorComment ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="row" style={{ justifyContent: 'space-between', marginTop: '0.75rem', fontSize: '0.85rem' }}>
        <span className="coordinate-mark">Showing {rows.length} of {total}</span>
        {pageSize < total && (
          <button onClick={() => setPageSize((s) => s + STEP)}>Show {STEP} more</button>
        )}
      </div>
    </div>
  );
}

export function ExportPage() {
  const [overview, setOverview] = useState<CatalogOverview[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setOverview((await api.get('/export/overview')).data); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <>
      <header style={{ marginBottom: '1.5rem' }}>
        <div className="eyebrow">Export</div>
        <h1 style={{ marginTop: '0.3rem' }}>Final resolutions</h1>
        <p className="muted" style={{ marginTop: '0.4rem', maxWidth: 720 }}>
          One table per <em>(catalogue · round · final type)</em>. Export writes a timestamped CSV to that catalogue's output folder
          and downloads a copy to your computer. Sources are never merged — column schemas differ.
        </p>
      </header>
      <hr className="rule-double" />

      <div className="row" style={{ justifyContent: 'flex-end', marginBottom: '1rem' }}>
        <button className="ghost" onClick={load}>Refresh</button>
      </div>

      {loading && <div className="empty-state">Loading…</div>}
      {!loading && overview.every((c) => c.buckets.length === 0) && (
        <div className="empty-state">Nothing has been resolved yet.</div>
      )}

      {overview.map((c) => (
        c.buckets.length === 0 ? null : (
          <section key={c.catalogId} style={{ marginBottom: '2rem' }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <span className={'chip ' + (c.kind === 'confused' ? 'chip-warn' : c.kind === 'unlabeled' ? '' : 'chip-accent')}>
                  {c.kind === 'confused' ? 'CONFUSED' : c.kind === 'unlabeled' ? 'UNLABELED' : (c.baseTypeName ?? '—')}
                </span>{' '}
                <span className="mono">{c.name}</span>{' '}
                <span className="coordinate-mark">R{c.roundNumber}</span>{' '}
                <span className="muted" style={{ fontSize: '0.85rem' }}>· {c.totalResolved} resolved</span>
              </div>
              <span className="mono muted" style={{ fontSize: '0.78rem' }}>
                {c.outputPath ? <>→ {c.outputPath}</> : <em>(no output path set)</em>}
              </span>
            </div>
            {c.buckets.map((b) => <BucketTable key={b.finalTypeId} catalogId={c.catalogId} bucket={b} />)}
          </section>
        )
      ))}
    </>
  );
}
