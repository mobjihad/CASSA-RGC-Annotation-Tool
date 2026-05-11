import { useEffect, useState } from 'react';
import { AxiosError } from 'axios';
import { api } from '../../services/api';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useToast } from '../../context/ToastContext';

interface Type { _id: string; name: string; isPathValid: boolean; isActive: boolean; shortcutKey: number | null; }

const SHORTCUT_OPTIONS = [null, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function shortcutLabel(v: number | null): string {
  return v == null ? '—' : String(v);
}

function errMessage(err: unknown): string {
  const ax = err as AxiosError<{ error?: string }>;
  return ax?.response?.data?.error ?? (err instanceof Error ? err.message : 'Request failed');
}

export function TypeManagement() {
  const [types, setTypes] = useState<Type[]>([]);
  const [name, setName] = useState('');
  const [isPathValid, setIsPathValid] = useState(true);
  const [shortcutKey, setShortcutKey] = useState<number | null>(null);
  const [confirmDel, setConfirmDel] = useState<Type | null>(null);
  const { notify } = useToast();

  const load = async () => setTypes((await api.get('/admin/types')).data);
  useEffect(() => { void load(); }, []);

  const usedShortcuts = new Set(types.filter((t) => t.isActive && t.shortcutKey != null).map((t) => t.shortcutKey as number));

  const add = async () => {
    if (!name.trim()) return;
    try {
      await api.post('/admin/types', { name: name.trim(), isPathValid, isActive: true, shortcutKey });
      setName(''); setIsPathValid(true); setShortcutKey(null);
      await load();
    } catch (err) {
      notify(errMessage(err));
    }
  };
  const toggleActive = async (t: Type) => {
    try { await api.put(`/admin/types/${t._id}`, { isActive: !t.isActive }); await load(); }
    catch (err) { notify(errMessage(err)); }
  };
  const togglePathValid = async (t: Type) => {
    try { await api.put(`/admin/types/${t._id}`, { isPathValid: !t.isPathValid }); await load(); }
    catch (err) { notify(errMessage(err)); }
  };
  const updateShortcut = async (t: Type, value: number | null) => {
    if (value === t.shortcutKey) return;
    try { await api.put(`/admin/types/${t._id}`, { shortcutKey: value }); await load(); }
    catch (err) { notify(errMessage(err)); await load(); }
  };
  const del = async () => { if (!confirmDel) return; await api.delete(`/admin/types/${confirmDel._id}`); setConfirmDel(null); await load(); };

  return (
    <>
      <header style={{ marginBottom: '1.5rem' }}>
        <div className="eyebrow">Admin</div>
        <h1 style={{ marginTop: '0.3rem' }}>Morphology types</h1>
      </header>
      <hr className="rule-double" />

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="card-head">
          <h3>Add a type</h3>
          <span className="coordinate-mark">{types.length} defined</span>
        </div>
        <div className="row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
          <input placeholder="e.g. HT" value={name} onChange={(e) => setName(e.target.value)} style={{ minWidth: 160 }} />
          <label className="row" style={{ gap: '0.4rem', fontSize: '0.9rem' }}>
            Shortcut
            <select value={shortcutKey ?? ''} onChange={(e) => setShortcutKey(e.target.value === '' ? null : Number(e.target.value))}>
              {SHORTCUT_OPTIONS.map((v) => (
                <option key={v ?? 'none'} value={v ?? ''} disabled={v != null && usedShortcuts.has(v)}>{shortcutLabel(v)}</option>
              ))}
            </select>
          </label>
          <label className="row" style={{ gap: '0.4rem', fontSize: '0.9rem' }}>
            <input type="checkbox" checked={isPathValid} onChange={(e) => setIsPathValid(e.target.checked)} />
            Available in Path Setup
          </label>
          <button className="primary" onClick={add}>Add type</button>
        </div>
        <p style={{ fontSize: '0.8rem', color: 'var(--muted, #6b7280)', marginTop: '0.6rem' }}>
          Shortcut keys 1–9 drive the researcher and supervisor keyboard flow. Each digit can be used by at most one active type.
        </p>
      </div>

      <div className="card">
        <div className="card-head"><h3>All types</h3></div>
        <table className="atlas">
          <thead><tr>
            <th>Name</th><th>Shortcut</th><th>Active</th><th>Path-valid</th><th style={{ textAlign: 'right' }}>Actions</th>
          </tr></thead>
          <tbody>
            {types.map((t) => (
              <tr key={t._id}>
                <td><span className="chip chip-accent">{t.name}</span></td>
                <td>
                  <select
                    value={t.shortcutKey ?? ''}
                    onChange={(e) => updateShortcut(t, e.target.value === '' ? null : Number(e.target.value))}
                    disabled={!t.isActive}
                    style={{ minWidth: 70 }}
                  >
                    {SHORTCUT_OPTIONS.map((v) => (
                      <option
                        key={v ?? 'none'}
                        value={v ?? ''}
                        disabled={v != null && v !== t.shortcutKey && usedShortcuts.has(v)}
                      >
                        {shortcutLabel(v)}
                      </option>
                    ))}
                  </select>
                </td>
                <td><input type="checkbox" checked={t.isActive} onChange={() => toggleActive(t)} /></td>
                <td><input type="checkbox" checked={t.isPathValid} onChange={() => togglePathValid(t)} /></td>
                <td style={{ textAlign: 'right' }}>
                  <button className="danger" onClick={() => setConfirmDel(t)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog open={!!confirmDel} title={`Delete type ${confirmDel?.name ?? ''}?`} onConfirm={del} onCancel={() => setConfirmDel(null)} danger>
        Existing annotations referencing this type will be orphaned. Consider deactivating instead.
      </ConfirmDialog>
    </>
  );
}
