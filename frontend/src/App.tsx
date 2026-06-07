import { Navigate, Route, Routes } from 'react-router-dom';
import { Login } from './pages/Login';
import { DashboardLayout } from './layouts/DashboardLayout';
import { useAuth, Role } from './context/AuthContext';
import { ResearcherDash } from './pages/Researcher/ResearcherDash';
import { GridBatch } from './pages/Researcher/GridBatch';
import { IndividualDraw } from './pages/Researcher/IndividualDraw';
import { SupervisorDash } from './pages/Supervisor/SupervisorDash';
import { SupervisorGrid } from './pages/Supervisor/SupervisorGrid';
import { UserManagement } from './pages/Admin/UserManagement';
import { TypeManagement } from './pages/Admin/TypeManagement';
import { PathSetup } from './pages/Admin/PathSetup';
import { SupervisorStats } from './pages/Admin/SupervisorStats';
import { ExportPage } from './pages/Export';
import { Stats } from './pages/Stats';
import { ReactNode } from 'react';
import { BatchProvider } from './context/BatchContext';

function Guard({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="app-main">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <DashboardLayout>{children}</DashboardLayout>;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <div className="app-main">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'Researcher') return <Navigate to="/researcher" replace />;
  if (user.role === 'Supervisor') return <Navigate to="/supervisor" replace />;
  return <Navigate to="/admin/users" replace />;
}

export function App() {
  return (
    <BatchProvider>
    <div id="fs-root">
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Home />} />
      <Route path="/researcher" element={<Guard roles={['Researcher', 'Admin']}><ResearcherDash /></Guard>} />
      <Route path="/researcher/grid/:catalogId" element={<Guard roles={['Researcher', 'Admin']}><GridBatch /></Guard>} />
      <Route path="/researcher/draw/:catalogId" element={<Guard roles={['Researcher', 'Admin']}><IndividualDraw /></Guard>} />
      {/* Supervisor work is now Supervisor-only — admins observe via /admin/supervisor-stats and /export. */}
      <Route path="/supervisor" element={<Guard roles={['Supervisor']}><SupervisorDash /></Guard>} />
      <Route path="/supervisor/review/:catalogId" element={<Guard roles={['Supervisor']}><SupervisorGrid /></Guard>} />
      <Route path="/supervisor/review/:catalogId/:objectId" element={<Guard roles={['Supervisor']}><SupervisorGrid /></Guard>} />
      <Route path="/admin/users" element={<Guard roles={['Admin']}><UserManagement /></Guard>} />
      <Route path="/admin/types" element={<Guard roles={['Admin']}><TypeManagement /></Guard>} />
      <Route path="/admin/paths" element={<Guard roles={['Admin']}><PathSetup /></Guard>} />
      <Route path="/admin/supervisor-stats" element={<Guard roles={['Admin']}><SupervisorStats /></Guard>} />
      <Route path="/export" element={<Guard roles={['Supervisor', 'Admin']}><ExportPage /></Guard>} />
      <Route path="/stats" element={<Guard roles={['Researcher', 'Supervisor', 'Admin']}><Stats /></Guard>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </div>
    </BatchProvider>
  );
}
