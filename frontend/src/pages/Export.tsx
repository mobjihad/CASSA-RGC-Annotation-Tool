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

interface Point { x: number; y: number; }
interface CardRow {
  id: string;
  objectId: string;
  csvData: Record<string, unknown>;
  finalTypeId: string | null;
  finalTypeName: string | null;
  finalCoordinates: { core: Point | null; tail1: Point | null; tail2: Point | null } | null;
  finalOpeningAngle: number | null;
  supervisorComment: string | null;
}

interface RowsPayload {
  total: number;
  rows: CardRow[];
}

const DEFAULT_PAGE_SIZE = 20;
const STEP = 20;
const MAX_SOURCE_COLS = 5;

function fmtPoint(p: Point | null): string {
  return p ? `${p.x.toFixed(3)}, ${p.y.toFixed(3)}` : '—';
}

function CardTable({ overview }: { overview: CatalogOverview }) {
  const { notify } = useToast();
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState('');
  const [payload, setPayload] = useState<RowsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(`/export/${overview.catalogId}/rows`, {
        params: { page: 0, pageSize, search }
      });
      setPayload(data);
    } finally { setLoading(false); }
  }, [overview.catalogId, pageSize, search]);

  useEffect(() => { void fetchRows(); }, [fetchRows]);

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  const filenameFromHeader = (cd: string, fallback: string): string => {
    const m = /filename="([^"]+)"/.exec(cd);
    return m?.[1] ?? fallback;
  };

  const doExport = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/export/${overview.catalogId}`, null, { responseType: 'blob' });
      const savedPath = res.headers['x-saved-path'];
      const fname = filenameFromHeader(res.headers['content-disposition'] ?? '', `${overview.name}.csv`);
      triggerDownload(res.data as Blob, fname);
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
      const res = await api.get(`/export/${overview.catalogId}/download`, { responseType: 'blob' });
      const fname = filenameFromHeader(res.headers['content-disposition'] ?? '', `${overview.name}.csv`);
      triggerDownload(res.data as Blob, fname);
      notify('Downloaded (not saved to server folder)');
    } finally { setBusy(false); }
  };

  const rows = payload?.rows ?? [];
  const total = payload?.total ?? overview.totalResolved;
  const firstRow = rows[0];
  const sourceColumns = firstRow ? Object.keys(firstRow.csvData) : [];
  const idCol = sourceColumns[0];
  const extraSourceCols = sourceColumns.filter((c) => c !== idCol).slice(0, MAX_SOURCE_COLS);
  const totalCols = 1 + extraSourceCols.length + 6;

  return (
    <div className="card" style={{ marginBottom: '1rem' }}>
      <div className="card-head" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}><span className="mono tabular">{overview.totalResolved}</span> resolved</h3>
          {overview.buckets.map((b) => (
            <span key={b.finalTypeId} className="chip chip-success" title={`${b.count} ${b.finalTypeName}`}>
              {b.finalTypeName} <span className="mono tabular" style={{ marginLeft: 4, opacity: 0.8 }}>{b.count}</span>
            </span>
          ))}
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
        <table className="atlas" style={{ minWidth: 720 }}>
          <thead>
            <tr>
              <th>Object ID</th>
              {extraSourceCols.map((c) => <th key={c}>{c}</th>)}
              <th>Final type</th>
              <th>Core (x, y)</th>
              <th>Tail 1 (x, y)</th>
              <th>Tail 2 (x, y)</th>
              <th>Angle°</th>
              <th>Comment</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={totalCols}><div className="empty-state">Loading…</div></td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={totalCols}><div className="empty-state">No rows match.</div></td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.objectId}</td>
                {extraSourceCols.map((c) => (
                  <td key={c} className="mono" style={{ fontSize: '0.8rem' }}>{String(r.csvData[c] ?? '')}</td>
                ))}
                <td><span className="chip chip-success" style={{ fontSize: '0.75rem' }}>{r.finalTypeName ?? '—'}</span></td>
                <td className="mono tabular" style={{ fontSize: '0.78rem' }}>{fmtPoint(r.finalCoordinates?.core ?? null)}</td>
                <td className="mono tabular" style={{ fontSize: '0.78rem' }}>{fmtPoint(r.finalCoordinates?.tail1 ?? null)}</td>
                <td className="mono tabular" style={{ fontSize: '0.78rem' }}>{fmtPoint(r.finalCoordinates?.tail2 ?? null)}</td>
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
          One table per card. Each export writes a timestamped CSV containing every resolved object in that catalogue —
          all final types in a single file, in source-CSV order.
        </p>
      </header>
      <hr className="rule-double" />

      <div className="row" style={{ justifyContent: 'flex-end', marginBottom: '1rem' }}>
        <button className="ghost" onClick={load}>Refresh</button>
      </div>

      {loading && <div className="empty-state">Loading…</div>}
      {!loading && overview.every((c) => c.totalResolved === 0) && (
        <div className="empty-state">Nothing has been resolved yet.</div>
      )}

      {overview.map((c) => (
        c.totalResolved === 0 ? null : (
          <section key={c.catalogId} style={{ marginBottom: '2rem' }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <span className={'chip ' + (c.kind === 'confused' ? 'chip-warn' : c.kind === 'unlabeled' ? '' : 'chip-accent')}>
                  {c.kind === 'confused' ? 'CONFUSED' : c.kind === 'unlabeled' ? 'UNLABELED' : (c.baseTypeName ?? '—')}
                </span>{' '}
                <span className="mono">{c.name}</span>{' '}
                <span className="coordinate-mark">R{c.roundNumber}</span>
              </div>
              <span className="mono muted" style={{ fontSize: '0.78rem' }}>
                {c.outputPath ? <>→ {c.outputPath}</> : <em>(no output path set)</em>}
              </span>
            </div>
            <CardTable overview={c} />
          </section>
        )
      ))}
    </>
  );
}
