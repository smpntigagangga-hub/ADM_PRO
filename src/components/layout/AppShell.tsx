import { useState, type ReactNode } from 'react';
import type { PublicUser } from '../../types/domain';
import type { ModuleId } from '../../types/navigation';
import { Sidebar } from './Sidebar';
import { TopHeader } from './TopHeader';

interface AppShellProps {
  readonly user: PublicUser;
  readonly activeModule: ModuleId;
  readonly currentTitle: string;
  readonly onSelectModule: (id: ModuleId) => void;
  readonly onLogout: () => void;
  readonly children: ReactNode;
}

export function AppShell({
  user,
  activeModule,
  currentTitle,
  onSelectModule,
  onLogout,
  children,
}: AppShellProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        user={user}
        activeModule={activeModule}
        onSelectModule={onSelectModule}
        onLogout={onLogout}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopHeader
          currentTitle={currentTitle}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onNavigateDashboard={() => onSelectModule('dashboard')}
        />

        <main className="print-main mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>

        <footer className="no-print border-t border-slate-200/80 bg-white px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-medium text-slate-700">
              ADM_PRO — Administrasi Guru Profesional
            </p>
            <p>Format cetak otomatis: Kertas F4 (215 × 330 mm)</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
