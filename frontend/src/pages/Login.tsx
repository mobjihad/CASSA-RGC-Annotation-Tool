import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function Login() {
  const { login, user } = useAuth();
  const nav = useNavigate();
  const { notify } = useToast();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [captcha, setCaptcha] = useState<{ token: string; question: string } | null>(null);
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCaptcha = async () => {
    const { data } = await api.get('/auth/captcha');
    setCaptcha(data);
    setAnswer('');
  };

  useEffect(() => { void loadCaptcha(); }, []);
  useEffect(() => { if (user) nav('/'); }, [user, nav]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!captcha) return;
    setSubmitting(true);
    try {
      await login(username, password, captcha.token, answer);
      nav('/');
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } };
      notify(e.response?.data?.error ?? 'login failed');
      void loadCaptcha();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="center-screen">
      <form className="login-card" onSubmit={onSubmit}>
        <div className="login-eyebrow">CASSA · Radio Galaxy Catalogue</div>
        <h1 className="login-title">Atlas</h1>
        <p className="login-sub">Sign in to continue your review.</p>

        <div className="stack">
          <label className="stack-tight">
            <span className="eyebrow">Username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
          </label>
          <label className="stack-tight">
            <span className="eyebrow">Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label className="stack-tight">
            <span className="eyebrow">Verify · {captcha?.question ?? '…'}</span>
            <div className="row">
              <input style={{ flex: 1 }} value={answer} onChange={(e) => setAnswer(e.target.value)} required />
              <button type="button" className="ghost" onClick={loadCaptcha} aria-label="new challenge" title="new challenge">↻</button>
            </div>
          </label>
        </div>

        <hr className="rule-double" />

        <button className="primary" type="submit" disabled={submitting} style={{ width: '100%' }}>
          {submitting ? 'Authenticating…' : 'Sign in'}
        </button>

        <div className="login-eyebrow" style={{ marginTop: '1.25rem', marginBottom: 0 }}>
          Built with ♥ by M.O.B. Jihad
        </div>
      </form>
    </div>
  );
}
