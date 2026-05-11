import { useEffect, useState, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../services/api';

interface BucketBreakdown { finalTypeId: string; finalTypeName: string; count: number; }
interface Card {
  catalogId: string;
  name: string;
  type: { name: string } | null;
  kind: 'primary' | 'confused' | 'unlabeled';
  roundNumber: number;
  ready: number;
  done: number;
  total: number;
  bucketBreakdown: BucketBreakdown[];
}

interface SearchHit {
  id: string;
  objectId: string;
  catalogId: string;
  catalogName: string;
  roundNumber: number | null;
  kind: 'primary' | 'confused' | 'unlabeled' | null;
  status: string;
  finalTypeName: string | null;
}

export function SupervisorDash() {
  const [cards, setCards] = useState<Card[]>([]);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const nav = useNavigate();

  useEffect(() => {
    let cancelled = false;
    const fetchCards = () => api.get('/supervisor/dashboard').then((r) => { if (!cancelled) setCards(r.data); }).catch(() => {});
    void fetchCards();
    const id = setInterval(fetchCards, 15_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    const { data } = await api.get('/supervisor/search', { params: { id: q.trim() } });
    setHits(data);
  };

  const totalReady = cards.reduce((s, c) => s + c.ready, 0);
  const totalDone = cards.reduce((s, c) => s + c.done, 0);

  return (
    <>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div className="eyebrow">Supervisor · Adjudication</div>
          <h1 style={{ marginTop: '0.4rem' }}>Awaiting your review</h1>
        </div>
        <div className="row" style={{ gap: '2.5rem' }}>
          <div>
            <div className="stat tabular">{totalReady}</div>
            <div className="stat-sub">In queue</div>
          </div>
          <div>
            <div className="stat tabular">{totalDone}</div>
            <div className="stat-sub">Resolved</div>
          </div>
        </div>
      </header>

      <hr className="rule-double" />

      <form onSubmit={search} className="row" style={{ gap: '0.5rem', marginBottom: '1.5rem', maxWidth: 520 }}>
        <input
          type="search"
          placeholder="Locate by object ID (e.g. sfr100999)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ flex: 1 }}
        />
        <button className="primary">Find</button>
      </form>

      {hits.length > 0 && (
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="eyebrow" style={{ marginBottom: '0.5rem' }}>{hits.length} match{hits.length === 1 ? '' : 'es'}</div>
          <table className="atlas">
            <thead><tr><th>Object ID</th><th>Card</th><th>Status</th><th>Final type</th><th></th></tr></thead>
            <tbody>
              {hits.map((h) => (
                <tr key={h.id}>
                  <td className="mono">{h.objectId}</td>
                  <td>
                    <span className={'chip ' + (h.kind === 'confused' ? 'chip-warn' : '')}>{h.catalogName}</span>
                    {h.roundNumber != null && <span className="coordinate-mark" style={{ marginLeft: '0.4rem' }}>R{h.roundNumber}</span>}
                  </td>
                  <td className="mono">{h.status}</td>
                  <td>{h.finalTypeName ?? '—'}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button onClick={() => nav(`/supervisor/review/${h.catalogId}/${h.id}`)}>{h.status === 'Done' ? 'Edit →' : 'Open →'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {cards.length === 0 ? (
        <div className="empty-state">No catalogues ready for adjudication.</div>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
          {cards.map((c) => {
            const pct = c.total > 0 ? Math.round((c.done / c.total) * 100) : 0;
            return (
              <article key={c.catalogId} className="plate-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span className={'chip ' + (c.kind === 'confused' ? 'chip-warn' : c.kind === 'unlabeled' ? '' : 'chip-accent')}>{c.kind === 'confused' ? 'CONFUSED' : c.kind === 'unlabeled' ? 'UNLABELED' : (c.type?.name ?? '—')}</span>
                  <span className="coordinate-mark">Round {c.roundNumber}</span>
                </div>
                <h3 style={{ fontSize: '1.35rem' }}>{c.name}</h3>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div className="stat tabular" style={{ fontSize: '1.5rem' }}>{c.ready}</div>
                    <div className="stat-sub">In queue</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="stat tabular muted" style={{ fontSize: '1.5rem' }}>{c.done}/{c.total}</div>
                    <div className="stat-sub">Resolved</div>
                  </div>
                </div>
                <div className="progress"><span style={{ width: `${pct}%` }} /></div>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <Link to={`/supervisor/review/${c.catalogId}`}>
                    <button className="primary" disabled={c.ready === 0}>Adjudicate →</button>
                  </Link>
                </div>
                {c.bucketBreakdown.length > 0 && (
                  <div className="card-buckets">
                    <div className="eyebrow" style={{ marginBottom: '0.3rem' }}>By final type</div>
                    {c.bucketBreakdown.map((b) => (
                      <div key={b.finalTypeId} className="row" style={{ justifyContent: 'space-between', fontSize: '0.85rem', alignItems: 'center' }}>
                        <span><span className="mono tabular">{b.count}</span> · {b.finalTypeName}</span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
