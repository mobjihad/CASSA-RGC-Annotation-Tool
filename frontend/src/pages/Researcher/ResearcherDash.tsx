import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';

interface Card {
  catalogId: string;
  name: string;
  type: { name: string } | null;
  kind: 'primary' | 'confused' | 'unlabeled';
  roundNumber: number;
  total: number;
  reviewed: number;
  remaining: number;
}

export function ResearcherDash() {
  const [cards, setCards] = useState<Card[]>([]);

  useEffect(() => {
    let cancelled = false;
    const fetchCards = () => api.get('/researcher/dashboard').then((r) => { if (!cancelled) setCards(r.data); }).catch(() => {});
    void fetchCards();
    // Poll so admin's mid-round reviewer changes are reflected without manual refresh.
    const id = setInterval(fetchCards, 15_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const totalReviewed = cards.reduce((s, c) => s + c.reviewed, 0);
  const totalRemaining = cards.reduce((s, c) => s + c.remaining, 0);

  return (
    <>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div className="eyebrow">Researcher · Plate Review</div>
          <h1 style={{ marginTop: '0.4rem' }}>Catalogue overview</h1>
        </div>
        <div className="row" style={{ gap: '2.5rem' }}>
          <div>
            <div className="stat tabular">{totalReviewed}</div>
            <div className="stat-sub">Reviewed by you</div>
          </div>
          <div>
            <div className="stat tabular">{totalRemaining}</div>
            <div className="stat-sub">Remaining</div>
          </div>
        </div>
      </header>

      <hr className="rule-double" />

      {cards.length === 0 ? (
        <div className="empty-state">No catalogues yet — ask an admin to configure paths.</div>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
          {cards.map((c) => {
            const pct = c.total > 0 ? Math.round((c.reviewed / c.total) * 100) : 0;
            return (
              <article key={c.catalogId} className="plate-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span className={'chip ' + (c.kind === 'confused' ? 'chip-warn' : c.kind === 'unlabeled' ? '' : 'chip-accent')}>{c.kind === 'confused' ? 'CONFUSED' : c.kind === 'unlabeled' ? 'UNLABELED' : (c.type?.name ?? '—')}</span>
                  <span className="coordinate-mark">Round {c.roundNumber}</span>
                </div>
                <h3 style={{ fontSize: '1.35rem' }}>{c.name}</h3>
                <div className="progress"><span style={{ width: `${pct}%` }} /></div>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="mono tabular muted">{c.reviewed} / {c.total} reviewed</span>
                  <span className="mono tabular">{pct}%</span>
                </div>
                <div className="row-end">
                  {c.remaining > 0 ? (
                    <Link to={`/researcher/grid/${c.catalogId}`}><button className="primary">Continue review →</button></Link>
                  ) : (
                    <span className="chip chip-success">Done</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
