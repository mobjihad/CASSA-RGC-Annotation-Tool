import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, logout } = useAuth();
  return (
    <nav className="navbar">
      <div className="brand">
        <span className="brand-mark">CASSA</span>
        <span className="brand-sub">RGC · Atlas</span>
      </div>
      <div className="nav-links">
        {user?.role === 'Admin' && <NavLink to="/admin/users">Users</NavLink>}
        {user?.role === 'Admin' && <NavLink to="/admin/types">Types</NavLink>}
        {user?.role === 'Admin' && <NavLink to="/admin/paths">Paths</NavLink>}
        {(user?.role === 'Researcher' || user?.role === 'Admin') && <NavLink to="/researcher">Researcher</NavLink>}
        {user?.role === 'Supervisor' && <NavLink to="/supervisor">Supervisor</NavLink>}
        {user?.role === 'Admin' && <NavLink to="/admin/supervisor-stats">Supervisor stats</NavLink>}
        {(user?.role === 'Supervisor' || user?.role === 'Admin') && <NavLink to="/export">Export</NavLink>}
        {user && <NavLink to="/stats">Stats</NavLink>}
      </div>
      <div className="nav-user">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <span className="swatch" style={{ background: user?.colorHex ?? 'var(--ink)' }} />
          {user?.username}
          <span style={{ color: 'var(--ink-soft)' }}>·</span>
          <span>{user?.role}</span>
        </span>
        <button className="ghost" onClick={logout}>Sign out</button>
      </div>
    </nav>
  );
}
