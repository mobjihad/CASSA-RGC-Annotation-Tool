import { ReactNode } from 'react';
import { Navbar } from './Navbar';

export function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app-layout">
      <Navbar />
      <main className="app-main">{children}</main>
      <footer className="app-footer">
        Built with <span className="heart">♥</span> by M.O.B. Jihad
      </footer>
    </div>
  );
}
