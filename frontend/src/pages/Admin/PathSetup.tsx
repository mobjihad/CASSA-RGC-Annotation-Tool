import { useEffect, useState, useMemo } from 'react';
import { api } from '../../services/api';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useToast } from '../../context/ToastContext';

interface Type { _id: string; name: string; isActive: boolean; isPathValid: boolean; }
interface ReviewerUser { _id: string; username: string; role: 'Researcher' | 'Admin'; colorHex: string; }
interface Catalog {
  _id: string;
  name: string;
  csvPath: string;
  imagePath: string;
  outputPath: string;
  roundNumber: number;
  kind: 'primary' | 'confused' | 'unlabeled';
  parentCatalogId: string | null;
  sourceCatalogId: string | null;
  baseTypeId: { _id: string; name: string } | string | null;
  reviewerIds: string[];
  lockedAdditions: boolean;
}

interface NewCatalogForm { name: string; csvPath: string; imagePath: string; outputPath: string; reviewerIds: string[]; }

const blankForm: NewCatalogForm = { name: '', csvPath: '', imagePath: '', outputPath: '', reviewerIds: [] };

function ReviewerPicker({
  pool, selected, lockedAdditions, onChange
}: {
  pool: ReviewerUser[];
  selected: Set<string>;
  lockedAdditions: boolean;
  onChange: (next: Set<string>) => void;
}) {
  const allSelected = pool.length > 0 && pool.every((u) => selected.has(u._id));
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else if (!lockedAdditions) next.add(id);
    onChange(next);
  };
  const selectAll = () => {
    if (lockedAdditions) return;
    onChange(allSelected ? new Set() : new Set(pool.map((u) => u._id)));
  };
  return (
    <div className="stack-tight" style={{ width: '100%' }}>
      <label className="row" style={{ gap: '0.4rem', fontSize: '0.85rem', fontWeight: 500 }}>
        <input type="checkbox" checked={allSelected} onChange={selectAll} disabled={lockedAdditions && !allSelected} />
        <span>Select all</span>
        {lockedAdditions && <span className="muted" style={{ fontStyle: 'italic' }}>· additions locked (review in progress)</span>}
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '0.25rem 0.75rem' }}>
        {pool.map((u) => {
          const checked = selected.has(u._id);
          const cannotAdd = lockedAdditions && !checked;
          return (
            <label key={u._id} className="row" style={{ gap: '0.4rem', fontSize: '0.85rem', opacity: cannotAdd ? 0.5 : 1 }}>
              <input type="checkbox" checked={checked} onChange={() => toggle(u._id)} disabled={cannotAdd} />
              <span className="swatch" style={{ background: u.colorHex }} />
              <span className="mono">{u.username}</span>
              <span className="muted" style={{ fontSize: '0.75rem' }}>· {u.role}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

export function PathSetup() {
  const { notify } = useToast();
  const [types, setTypes] = useState<Type[]>([]);
  const [catalogs, setCatalogs] = useState<Catalog[]>([]);
  const [pool, setPool] = useState<ReviewerUser[]>([]);
  const [forms, setForms] = useState<Record<string, NewCatalogForm>>({});
  const [unlabeledForm, setUnlabeledForm] = useState<NewCatalogForm>(blankForm);
  const [confirmDel, setConfirmDel] = useState<Catalog | null>(null);
  const [confirmRound, setConfirmRound] = useState<Catalog | null>(null);
  const [roundForm, setRoundForm] = useState<{ reviewerIds: string[]; outputPath: string }>({ reviewerIds: [], outputPath: '' });

  const load = async () => {
    const [t, c, p] = await Promise.all([
      api.get('/admin/types'),
      api.get('/admin/catalogs'),
      api.get('/admin/reviewer-pool')
    ]);
    setTypes((t.data as Type[]).filter((x) => x.isActive && x.isPathValid));
    setCatalogs(c.data);
    setPool(p.data);
  };
  useEffect(() => { void load(); }, []);

  const formFor = (key: string) => forms[key] ?? blankForm;
  const setForm = (key: string, patch: Partial<NewCatalogForm>) => {
    setForms((f) => ({ ...f, [key]: { ...formFor(key), ...patch } }));
  };

  const submitPrimary = async (typeId: string) => {
    const f = formFor(typeId);
    if (!f.name || !f.csvPath || !f.imagePath) { notify('catalogue name, CSV and image path are required'); return; }
    try {
      const { data } = await api.post('/admin/catalogs', {
        name: f.name, csvPath: f.csvPath, imagePath: f.imagePath, outputPath: f.outputPath,
        baseTypeId: typeId, kind: 'primary', reviewerIds: f.reviewerIds
      });
      notify(`ingested ${data.stats.inserted}, skipped ${data.stats.skippedMissing}`);
      setForms((fs) => ({ ...fs, [typeId]: blankForm }));
      await load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      notify(e.response?.data?.error ?? 'failed');
    }
  };

  const submitUnlabeled = async () => {
    const f = unlabeledForm;
    if (!f.name || !f.csvPath || !f.imagePath) { notify('catalogue name, CSV and image path are required'); return; }
    try {
      const { data } = await api.post('/admin/catalogs', {
        name: f.name, csvPath: f.csvPath, imagePath: f.imagePath, outputPath: f.outputPath,
        baseTypeId: null, kind: 'unlabeled', reviewerIds: f.reviewerIds
      });
      notify(`ingested ${data.stats.inserted}, skipped ${data.stats.skippedMissing}`);
      setUnlabeledForm(blankForm);
      await load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      notify(e.response?.data?.error ?? 'failed');
    }
  };

  const persistReviewers = async (c: Catalog, nextSet: Set<string>) => {
    const current = new Set(c.reviewerIds);
    const add = [...nextSet].filter((id) => !current.has(id));
    const remove = [...current].filter((id) => !nextSet.has(id));
    if (add.length === 0 && remove.length === 0) return;
    try {
      const { data } = await api.put(`/admin/catalogs/${c._id}/reviewers`, { add, remove });
      if (data.warning) notify(data.warning);
      else if (remove.length > 0) notify(`removed ${remove.length} reviewer${remove.length === 1 ? '' : 's'} · ${data.affectedObjects} object${data.affectedObjects === 1 ? '' : 's'} affected`);
      else notify(`added ${add.length} reviewer${add.length === 1 ? '' : 's'}`);
      await load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      notify(e.response?.data?.error ?? 'failed to update reviewers');
    }
  };

  const persistOutputPath = async (c: Catalog, outputPath: string) => {
    try {
      await api.put(`/admin/catalogs/${c._id}`, { outputPath });
      notify('output path saved');
      await load();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      notify(e.response?.data?.error ?? 'failed');
    }
  };

  const del = async () => { if (!confirmDel) return; await api.delete(`/admin/catalogs/${confirmDel._id}`); setConfirmDel(null); await load(); };

  const newRound = async () => {
    if (!confirmRound) return;
    const { data } = await api.post(`/admin/catalogs/${confirmRound._id}/new-review`, roundForm);
    notify(`spawned round ${data.roundNumber}`);
    setConfirmRound(null);
    setRoundForm({ reviewerIds: [], outputPath: '' });
    await load();
  };

  const primaryByType = useMemo(() => {
    const out = new Map<string, Catalog[][]>();
    for (const c of catalogs) {
      if (c.kind !== 'primary') continue;
      const tId = !c.baseTypeId ? '' : typeof c.baseTypeId === 'string' ? c.baseTypeId : c.baseTypeId._id;
      const groups = out.get(tId) ?? [];
      let group = groups.find((g) => g[0].sourceCatalogId === c.sourceCatalogId);
      if (!group) { group = []; groups.push(group); }
      group.push(c);
      out.set(tId, groups);
    }
    for (const [, groups] of out) for (const g of groups) g.sort((a, b) => a.roundNumber - b.roundNumber);
    return out;
  }, [catalogs]);

  const unlabeledGroups = useMemo(() => {
    const groups: Catalog[][] = [];
    for (const c of catalogs.filter((x) => x.kind === 'unlabeled')) {
      let g = groups.find((grp) => grp[0].sourceCatalogId === c.sourceCatalogId);
      if (!g) { g = []; groups.push(g); }
      g.push(c);
    }
    for (const g of groups) g.sort((a, b) => a.roundNumber - b.roundNumber);
    return groups;
  }, [catalogs]);

  const renderCatalogRow = (g: Catalog[]) => {
    return g.map((c) => {
      const reviewerSet = new Set(c.reviewerIds);
      return (
        <tr key={c._id}>
          <td><span className="mono">{c.name}</span> · <span className="coordinate-mark">R{c.roundNumber}</span></td>
          <td>
            <details>
              <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
                {reviewerSet.size}/{pool.length} reviewer{reviewerSet.size === 1 ? '' : 's'}
                {c.lockedAdditions && <span className="muted"> · locked</span>}
              </summary>
              <div style={{ marginTop: '0.5rem' }}>
                <ReviewerPicker
                  pool={pool}
                  selected={reviewerSet}
                  lockedAdditions={c.lockedAdditions}
                  onChange={(next) => persistReviewers(c, next)}
                />
              </div>
            </details>
          </td>
          <td>
            <input
              className="mono"
              style={{ width: '100%', fontSize: '0.78rem' }}
              defaultValue={c.outputPath}
              placeholder="/media/plato/rgc/exports/foo/"
              onBlur={(e) => { if (e.target.value !== c.outputPath) void persistOutputPath(c, e.target.value); }}
            />
          </td>
          <td className="mono muted" style={{ fontSize: '0.78rem' }}>{c.csvPath}</td>
          <td className="mono muted" style={{ fontSize: '0.78rem' }}>{c.imagePath}</td>
          <td style={{ textAlign: 'right' }}>
            <button onClick={() => { setRoundForm({ reviewerIds: c.reviewerIds, outputPath: c.outputPath }); setConfirmRound(c); }}>+ Round</button>{' '}
            <button className="danger" onClick={() => setConfirmDel(c)}>Delete</button>
          </td>
        </tr>
      );
    });
  };

  return (
    <>
      <header style={{ marginBottom: '1.5rem' }}>
        <div className="eyebrow">Admin</div>
        <h1 style={{ marginTop: '0.3rem' }}>Catalogue paths</h1>
        <p className="muted" style={{ marginTop: '0.4rem', maxWidth: 720 }}>
          Each catalogue maps a CSV manifest to a directory of <span className="mono">&lt;ID&gt;.png</span> images on the HPC, plus a list of reviewers who will inspect it
          and an output folder where final CSVs are written on export. New rounds inherit the reviewer list and output path of the previous round unless you change them.
          Reviewers can be removed at any time; <strong>adding</strong> a reviewer is only permitted before any annotation exists for the round.
        </p>
      </header>
      <hr className="rule-double" />

      {types.length === 0 && <div className="empty-state">No path-valid active types yet — define them on the Types page first.</div>}

      <div className="grid" style={{ gap: '2rem' }}>
        {types.map((t) => {
          const f = formFor(t._id);
          const selected = new Set(f.reviewerIds);
          const groups = primaryByType.get(t._id) ?? [];
          return (
            <section key={t._id} className="card">
              <div className="card-head">
                <div className="row" style={{ gap: '0.75rem' }}>
                  <span className="chip chip-accent" style={{ fontSize: '0.85rem' }}>{t.name}</span>
                  <h3 style={{ margin: 0 }}>{groups.length} catalogue{groups.length === 1 ? '' : 's'}</h3>
                </div>
              </div>

              {groups.length > 0 && (
                <table className="atlas" style={{ marginBottom: '1rem' }}>
                  <thead><tr>
                    <th>Name · Round</th><th>Reviewers</th><th>Output path</th><th>CSV</th><th>Images</th><th style={{ textAlign: 'right' }}>Actions</th>
                  </tr></thead>
                  <tbody>
                    {groups.flatMap((g) => renderCatalogRow(g))}
                  </tbody>
                </table>
              )}

              <div className="stack-tight" style={{ borderTop: '1px dashed var(--rule)', paddingTop: '0.85rem' }}>
                <div className="eyebrow">Add a new catalogue under {t.name}</div>
                <div className="grid" style={{ gridTemplateColumns: '1fr 1.5fr 1.5fr 1.5fr', gap: '0.6rem', alignItems: 'end' }}>
                  <label className="stack-tight">
                    <span className="eyebrow">Name</span>
                    <input placeholder="e.g. Sasmal" value={f.name} onChange={(e) => setForm(t._id, { name: e.target.value })} />
                  </label>
                  <label className="stack-tight">
                    <span className="eyebrow">CSV path</span>
                    <input className="mono" placeholder="/media/plato/rgc/objects/csvs/foo.csv" value={f.csvPath} onChange={(e) => setForm(t._id, { csvPath: e.target.value })} />
                  </label>
                  <label className="stack-tight">
                    <span className="eyebrow">Image directory</span>
                    <input className="mono" placeholder="/media/plato/rgc/objects/pngs/foo/" value={f.imagePath} onChange={(e) => setForm(t._id, { imagePath: e.target.value })} />
                  </label>
                  <label className="stack-tight">
                    <span className="eyebrow">Output path</span>
                    <input className="mono" placeholder="/media/plato/rgc/exports/foo/" value={f.outputPath} onChange={(e) => setForm(t._id, { outputPath: e.target.value })} />
                  </label>
                </div>
                <div style={{ marginTop: '0.6rem' }}>
                  <div className="eyebrow" style={{ marginBottom: '0.3rem' }}>Reviewers for this catalogue</div>
                  <ReviewerPicker
                    pool={pool}
                    selected={selected}
                    lockedAdditions={false}
                    onChange={(next) => setForm(t._id, { reviewerIds: [...next] })}
                  />
                </div>
                <div className="row-end" style={{ marginTop: '0.6rem' }}>
                  <button className="primary" onClick={() => submitPrimary(t._id)}>+ Add catalogue</button>
                </div>
              </div>
            </section>
          );
        })}

        {/* Unlabeled catalogues */}
        <section className="card">
          <div className="card-head">
            <div className="row" style={{ gap: '0.75rem' }}>
              <span className="chip">UNLABELED</span>
              <h3 style={{ margin: 0 }}>{unlabeledGroups.length} catalogue{unlabeledGroups.length === 1 ? '' : 's'}</h3>
            </div>
          </div>
          <p className="muted" style={{ fontSize: '0.85rem', marginTop: 0, marginBottom: '0.85rem' }}>
            Unlabeled catalogues have no expected morphology. Researchers still classify each image with a type during the grid stage.
          </p>

          {unlabeledGroups.length > 0 && (
            <table className="atlas" style={{ marginBottom: '1rem' }}>
              <thead><tr>
                <th>Name · Round</th><th>Reviewers</th><th>Output path</th><th>CSV</th><th>Images</th><th style={{ textAlign: 'right' }}>Actions</th>
              </tr></thead>
              <tbody>{unlabeledGroups.flatMap((g) => renderCatalogRow(g))}</tbody>
            </table>
          )}

          <div className="stack-tight" style={{ borderTop: '1px dashed var(--rule)', paddingTop: '0.85rem' }}>
            <div className="eyebrow">Add an unlabeled catalogue</div>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1.5fr 1.5fr 1.5fr', gap: '0.6rem', alignItems: 'end' }}>
              <label className="stack-tight">
                <span className="eyebrow">Name</span>
                <input value={unlabeledForm.name} onChange={(e) => setUnlabeledForm({ ...unlabeledForm, name: e.target.value })} />
              </label>
              <label className="stack-tight">
                <span className="eyebrow">CSV path</span>
                <input className="mono" value={unlabeledForm.csvPath} onChange={(e) => setUnlabeledForm({ ...unlabeledForm, csvPath: e.target.value })} />
              </label>
              <label className="stack-tight">
                <span className="eyebrow">Image directory</span>
                <input className="mono" value={unlabeledForm.imagePath} onChange={(e) => setUnlabeledForm({ ...unlabeledForm, imagePath: e.target.value })} />
              </label>
              <label className="stack-tight">
                <span className="eyebrow">Output path</span>
                <input className="mono" value={unlabeledForm.outputPath} onChange={(e) => setUnlabeledForm({ ...unlabeledForm, outputPath: e.target.value })} />
              </label>
            </div>
            <div style={{ marginTop: '0.6rem' }}>
              <div className="eyebrow" style={{ marginBottom: '0.3rem' }}>Reviewers</div>
              <ReviewerPicker
                pool={pool}
                selected={new Set(unlabeledForm.reviewerIds)}
                lockedAdditions={false}
                onChange={(next) => setUnlabeledForm({ ...unlabeledForm, reviewerIds: [...next] })}
              />
            </div>
            <div className="row-end" style={{ marginTop: '0.6rem' }}>
              <button className="primary" onClick={submitUnlabeled}>+ Add unlabeled</button>
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog open={!!confirmDel} title={`Delete ${confirmDel?.name ?? ''} R${confirmDel?.roundNumber ?? 1}?`} onConfirm={del} onCancel={() => setConfirmDel(null)} danger>
        The catalogue mapping is removed. Annotations remain in the database.
      </ConfirmDialog>
      <ConfirmDialog
        open={!!confirmRound}
        title={`Start round ${(confirmRound?.roundNumber ?? 0) + 1} for ${confirmRound?.name ?? ''}?`}
        onConfirm={newRound}
        onCancel={() => { setConfirmRound(null); setRoundForm({ reviewerIds: [], outputPath: '' }); }}
      >
        <div className="stack">
          <p style={{ margin: 0, fontSize: '0.9rem' }}>A new sibling card is created. Prior rounds remain untouched and remain exportable.</p>
          <label className="stack-tight">
            <span className="eyebrow">Output path for this round</span>
            <input className="mono" value={roundForm.outputPath} onChange={(e) => setRoundForm({ ...roundForm, outputPath: e.target.value })} />
          </label>
          <div>
            <div className="eyebrow" style={{ marginBottom: '0.3rem' }}>Reviewers for this round</div>
            <ReviewerPicker
              pool={pool}
              selected={new Set(roundForm.reviewerIds)}
              lockedAdditions={false}
              onChange={(next) => setRoundForm({ ...roundForm, reviewerIds: [...next] })}
            />
          </div>
        </div>
      </ConfirmDialog>
    </>
  );
}
