import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

interface TypeBucket { typeId: string; typeName: string; count: number; }

interface MeStats {
  totalAnnotations: number;
  resolvedSeen: number;
  agreedWithFinal: number;
  agreementRate: number | null;
  typeDistribution: TypeBucket[];
  perCard: { catalogId: string; name: string; kind: string; roundNumber: number; baseType: { name?: string } | string; reviewed: number }[];
}

interface Overview {
  byStatus: { status: string; count: number }[];
  totalCatalogs: number;
  primaryCatalogs: number;
  confusedCatalogs: number;
  ties: number;
  mismatches: number;
  totalAnnotations: number;
  activeResearchers: number;
}

interface PerCard {
  catalogId: string;
  name: string;
  kind: 'primary' | 'confused';
  roundNumber: number;
  baseType: { name?: string } | string;
  total: number;
  done: number;
  ties: number;
  mismatches: number;
  researcherCount: number;
  rosterSize: number;
  finalDistribution: TypeBucket[];
}

interface Researcher {
  userId: string;
  username: string;
  role: string;
  colorHex: string;
  isActive: boolean;
  totalAnnotations: number;
  resolvedSeen: number;
  agreedWithFinal: number;
  agreementRate: number | null;
  typeDistribution: TypeBucket[];
}

function Bars({ buckets, accent = 'var(--accent)' }: { buckets: TypeBucket[]; accent?: string }) {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  if (buckets.length === 0) return <span className="muted" style={{ fontSize: '0.85rem' }}>No data yet.</span>;
  return (
    <div className="stack-tight">
      {buckets.map((b) => (
        <div key={b.typeId} className="bar-row">
          <span className="mono">{b.typeName}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(b.count / max) * 100}%`, background: accent }} /></span>
          <span className="mono tabular" style={{ textAlign: 'right' }}>{b.count}</span>
        </div>
      ))}
    </div>
  );
}

export function Stats() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const isSupervisor = user?.role === 'Supervisor' || isAdmin;
  const isResearcher = user?.role === 'Researcher' || isAdmin;

  const [meData, setMeData] = useState<MeStats | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [perCard, setPerCard] = useState<PerCard[]>([]);
  const [researchers, setResearchers] = useState<Researcher[]>([]);

  useEffect(() => {
    if (isResearcher) void api.get('/stats/me').then((r) => setMeData(r.data));
    if (isSupervisor) {
      void api.get('/stats/overview').then((r) => setOverview(r.data));
      void api.get('/stats/per-card').then((r) => setPerCard(r.data));
      void api.get('/stats/researchers').then((r) => setResearchers(r.data));
    }
  }, [isResearcher, isSupervisor]);

  return (
    <>
      <header style={{ marginBottom: '1.5rem' }}>
        <div className="eyebrow">Stats</div>
        <h1 style={{ marginTop: '0.3rem' }}>Review analytics</h1>
        <p className="muted" style={{ marginTop: '0.4rem', maxWidth: 720 }}>
          Aggregated views over annotations, supervisor resolutions, and per-researcher behaviour. Used to track progress and to study annotator decisions for the paper.
        </p>
      </header>
      <hr className="rule-double" />

      {isResearcher && meData && (
        <section className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="card-head"><h3>Your activity</h3></div>
          <div className="row" style={{ gap: '2rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <div><div className="stat tabular">{meData.totalAnnotations}</div><div className="stat-sub">Annotations</div></div>
            <div><div className="stat tabular">{meData.resolvedSeen}</div><div className="stat-sub">Of yours resolved</div></div>
            <div><div className="stat tabular">{meData.agreementRate != null ? meData.agreementRate.toFixed(0) + '%' : '—'}</div><div className="stat-sub">Agree with final</div></div>
          </div>
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
            <div>
              <div className="eyebrow" style={{ marginBottom: '0.4rem' }}>Type distribution (you)</div>
              <Bars buckets={meData.typeDistribution} />
            </div>
            <div>
              <div className="eyebrow" style={{ marginBottom: '0.4rem' }}>By card</div>
              {meData.perCard.length === 0 ? <span className="muted" style={{ fontSize: '0.85rem' }}>No cards reviewed yet.</span> : (
                <table className="atlas">
                  <thead><tr><th>Card</th><th>Round</th><th style={{ textAlign: 'right' }}>Reviewed</th></tr></thead>
                  <tbody>
                    {meData.perCard.map((c) => (
                      <tr key={c.catalogId}>
                        <td>{c.name}{c.kind === 'confused' ? ' · confused' : ''}</td>
                        <td className="mono tabular">R{c.roundNumber}</td>
                        <td className="mono tabular" style={{ textAlign: 'right' }}>{c.reviewed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>
      )}

      {isSupervisor && overview && (
        <section className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="card-head"><h3>Project overview</h3></div>
          <div className="row" style={{ gap: '2rem', flexWrap: 'wrap' }}>
            <div><div className="stat tabular">{overview.totalCatalogs}</div><div className="stat-sub">Cards · {overview.primaryCatalogs}P / {overview.confusedCatalogs}C</div></div>
            <div><div className="stat tabular">{overview.totalAnnotations}</div><div className="stat-sub">Annotations</div></div>
            <div><div className="stat tabular">{overview.activeResearchers}</div><div className="stat-sub">Active researchers</div></div>
            <div><div className="stat tabular">{overview.ties}</div><div className="stat-sub">Tied objects</div></div>
            <div><div className="stat tabular">{overview.mismatches}</div><div className="stat-sub">Tail-mismatches</div></div>
          </div>
          <hr className="rule" />
          <div className="eyebrow" style={{ marginBottom: '0.4rem' }}>By status</div>
          <Bars buckets={overview.byStatus.map((s) => ({ typeId: s.status, typeName: s.status, count: s.count }))} accent="var(--ink-2)" />
        </section>
      )}

      {isSupervisor && perCard.length > 0 && (
        <section className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="card-head"><h3>Per card</h3></div>
          <table className="atlas">
            <thead><tr>
              <th>Card</th><th>Round</th><th style={{ textAlign: 'right' }}>Researchers</th><th style={{ textAlign: 'right' }}>Done / Total</th><th style={{ textAlign: 'right' }}>Ties</th><th style={{ textAlign: 'right' }}>Mismatch</th><th>Final distribution</th>
            </tr></thead>
            <tbody>
              {perCard.map((c) => (
                <tr key={c.catalogId}>
                  <td>
                    {c.name}
                    {c.kind === 'confused' && <span className="chip chip-warn" style={{ marginLeft: 6 }}>CONFUSED</span>}
                  </td>
                  <td className="mono tabular">R{c.roundNumber}</td>
                  <td className="mono tabular" style={{ textAlign: 'right' }} title={`${c.researcherCount} of ${c.rosterSize} assigned reviewer${c.rosterSize === 1 ? '' : 's'} have contributed`}>
                    {c.researcherCount}{c.rosterSize > 0 && c.rosterSize !== c.researcherCount ? <span className="muted"> / {c.rosterSize}</span> : null}
                  </td>
                  <td className="mono tabular" style={{ textAlign: 'right' }}>{c.done} / {c.total}</td>
                  <td className="mono tabular" style={{ textAlign: 'right' }}>{c.ties}</td>
                  <td className="mono tabular" style={{ textAlign: 'right' }}>{c.mismatches}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      {c.finalDistribution.map((d) => (
                        <span key={d.typeId} className="chip" style={{ fontSize: '0.7rem' }}>{d.typeName} · {d.count}</span>
                      ))}
                      {c.finalDistribution.length === 0 && <span className="muted" style={{ fontSize: '0.8rem' }}>—</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {isSupervisor && researchers.length > 0 && (
        <section className="card">
          <div className="card-head"><h3>Per researcher</h3></div>
          <table className="atlas">
            <thead><tr>
              <th>Researcher</th><th>Role</th><th style={{ textAlign: 'right' }}>Annotations</th><th style={{ textAlign: 'right' }}>Resolved</th><th style={{ textAlign: 'right' }}>Agreement</th><th>Type distribution</th>
            </tr></thead>
            <tbody>
              {researchers.map((r) => (
                <tr key={r.userId}>
                  <td>
                    <span className="row" style={{ gap: '0.4rem' }}>
                      <span className="swatch" style={{ background: r.colorHex }} />
                      {r.username}
                      {!r.isActive && <span className="muted" style={{ fontSize: '0.75rem' }}>(inactive)</span>}
                    </span>
                  </td>
                  <td className="mono">{r.role}</td>
                  <td className="mono tabular" style={{ textAlign: 'right' }}>{r.totalAnnotations}</td>
                  <td className="mono tabular" style={{ textAlign: 'right' }}>{r.resolvedSeen}</td>
                  <td className="mono tabular" style={{ textAlign: 'right' }}>{r.agreementRate != null ? r.agreementRate.toFixed(0) + '%' : '—'}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      {r.typeDistribution.slice(0, 6).map((d) => (
                        <span key={d.typeId} className="chip" style={{ fontSize: '0.7rem' }}>{d.typeName} · {d.count}</span>
                      ))}
                      {r.typeDistribution.length === 0 && <span className="muted" style={{ fontSize: '0.8rem' }}>—</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
