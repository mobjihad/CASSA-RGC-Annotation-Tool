import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { PromptDialog } from '../../components/common/PromptDialog';
import { useToast } from '../../context/ToastContext';

interface User { _id: string; username: string; role: 'Researcher' | 'Supervisor' | 'Admin'; isActive: boolean; colorHex: string; }

export function UserManagement() {
  const { notify } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [form, setForm] = useState({ username: '', password: '', role: 'Researcher' as User['role'], colorHex: '#a64628' });
  const [confirmDel, setConfirmDel] = useState<User | null>(null);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [revealed, setRevealed] = useState<{ id: string; hash: string } | null>(null);

  const load = async () => setUsers((await api.get('/admin/users')).data);
  useEffect(() => { void load(); }, []);

  const create = async () => {
    if (!form.username || !form.password) { notify('username + password required'); return; }
    await api.post('/admin/users', form);
    setForm({ username: '', password: '', role: 'Researcher', colorHex: '#a64628' });
    await load();
    notify('user created');
  };
  const reveal = async (u: User) => { const { data } = await api.get(`/admin/users/${u._id}/password`); setRevealed({ id: u._id, hash: data.passwordHash }); };
  const doReset = async (pw: string) => {
    if (!resetUser) return;
    await api.put(`/admin/users/${resetUser._id}/password`, { password: pw });
    setResetUser(null);
    notify('Password reset');
  };
  const del = async () => { if (!confirmDel) return; await api.delete(`/admin/users/${confirmDel._id}`); setConfirmDel(null); await load(); };

  return (
    <>
      <header style={{ marginBottom: '1.5rem' }}>
        <div className="eyebrow">Admin</div>
        <h1 style={{ marginTop: '0.3rem' }}>User registry</h1>
      </header>
      <hr className="rule-double" />

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="card-head">
          <h3>Add a user</h3>
          <span className="coordinate-mark">{users.length} on register</span>
        </div>
        <div className="grid" style={{ gridTemplateColumns: '1.4fr 1.4fr 1fr auto auto', gap: '0.75rem', alignItems: 'end' }}>
          <label className="stack-tight">
            <span className="eyebrow">Username</span>
            <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          </label>
          <label className="stack-tight">
            <span className="eyebrow">Password</span>
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </label>
          <label className="stack-tight">
            <span className="eyebrow">Role</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as User['role'] })}>
              <option>Researcher</option><option>Supervisor</option><option>Admin</option>
            </select>
          </label>
          <label className="stack-tight">
            <span className="eyebrow" title="Color used when this user's annotations are overlaid for the supervisor.">Overlay color</span>
            <input type="color" value={form.colorHex} onChange={(e) => setForm({ ...form, colorHex: e.target.value })} />
          </label>
          <button className="primary" onClick={create}>Add user</button>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h3>Registered users</h3></div>
        <table className="atlas">
          <thead><tr>
            <th>Username</th><th>Role</th><th>Overlay</th><th style={{ textAlign: 'right' }}>Actions</th>
          </tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u._id}>
                <td className="mono">{u.username}</td>
                <td><span className="chip">{u.role}</span></td>
                <td><span className="swatch" style={{ background: u.colorHex }} title={u.colorHex} /></td>
                <td style={{ textAlign: 'right' }}>
                  <button onClick={() => reveal(u)}>View pw</button>{' '}
                  <button onClick={() => setResetUser(u)}>Reset pw</button>{' '}
                  <button className="danger" onClick={() => setConfirmDel(u)}>Delete</button>
                </td>
              </tr>
            ))}
            {users.length === 0 && <tr><td colSpan={4}><div className="empty-state">No users.</div></td></tr>}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: '0.78rem', marginTop: '0.75rem' }}>
          Reviewer assignment is now per-catalogue and lives on the Paths page.
        </p>
      </div>

      {revealed && (
        <div className="card" style={{ marginTop: '1.5rem', wordBreak: 'break-all' }}>
          <div className="card-head">
            <h3>Stored hash · {users.find((u) => u._id === revealed.id)?.username}</h3>
            <button onClick={() => setRevealed(null)}>Close</button>
          </div>
          <code className="mono" style={{ display: 'block', padding: '0.5rem', background: 'var(--paper-2)', border: '1px solid var(--rule)' }}>{revealed.hash}</code>
          <div className="muted" style={{ marginTop: '0.6rem', fontSize: '0.85rem' }}>
            Plaintext is not recoverable from this hash. Use Reset pw to set a new password.
          </div>
        </div>
      )}

      <ConfirmDialog open={!!confirmDel} title={`Delete ${confirmDel?.username ?? ''}?`} onConfirm={del} onCancel={() => setConfirmDel(null)} danger>
        Their account will be removed permanently. Existing annotations are preserved.
      </ConfirmDialog>

      <PromptDialog
        open={!!resetUser}
        title={`Reset password · ${resetUser?.username ?? ''}`}
        label="New password"
        type="text"
        placeholder="Enter a new password"
        confirmLabel="Reset password"
        onSubmit={doReset}
        onCancel={() => setResetUser(null)}
      >
        Set a new password for <strong>{resetUser?.username}</strong>. They can change it after logging in.
      </PromptDialog>
    </>
  );
}
