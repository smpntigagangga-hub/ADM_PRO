import { useEffect, useState, type ReactNode } from 'react';
import { Printer, X } from 'lucide-react';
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
  const [isPrintPreview, setIsPrintPreview] = useState(false);
  const [printHintVisible, setPrintHintVisible] = useState(false);

  useEffect(() => {
    if (!isPrintPreview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPrintPreview(false);
        setPrintHintVisible(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPrintPreview]);

  const handleOpenPrintPreview = () => {
    setIsPrintPreview(true);
    setPrintHintVisible(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleTriggerPrint = () => {
    let dialogOpened = false;
    const onBeforePrint = () => {
      dialogOpened = true;
      setPrintHintVisible(false);
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });

    try {
      window.print();
    } catch {
      setPrintHintVisible(true);
      window.removeEventListener('beforeprint', onBeforePrint);
      return;
    }

    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!dialogOpened) {
        setPrintHintVisible(true);
      }
    }, 600);
  };

  return (
    <div
      className={`flex min-h-screen bg-slate-50 text-slate-900 ${
        isPrintPreview ? 'print-preview-mode flex-col' : ''
      }`}
    >
      {isPrintPreview ? (
        <div className="print-preview-bar sticky top-0 z-50 flex-col gap-2 border-b border-slate-700 bg-slate-900 px-4 py-3 text-white shadow-md sm:px-6">
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-bold">Pratinjau Cetak F4 (215 × 330 mm) — {currentTitle}</p>
              <p className="text-slate-300">
                Kop sekolah, tabel bergaris, dan tanda tangan ditampilkan persis seperti
                hasil cetak.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTriggerPrint}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 whitespace-nowrap"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>Cetak / Simpan PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPrintPreview(false);
                  setPrintHintVisible(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700 whitespace-nowrap"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Tutup Pratinjau</span>
              </button>
            </div>
          </div>
          {printHintVisible ? (
            <div className="mx-auto w-full max-w-5xl rounded-xl bg-amber-500/20 px-3.5 py-2 text-xs text-amber-100">
              Dialog cetak browser diblokir oleh bingkai pratinjau. Tekan{' '}
              <strong>Ctrl + P</strong> (Windows) atau <strong>Cmd + P</strong> (Mac),
              atau buka URL aplikasi di tab browser baru, lalu pilih ukuran kertas{' '}
              <strong>F4 / Folio (215 × 330 mm)</strong>.
            </div>
          ) : null}
        </div>
      ) : null}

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
          onOpenPrintPreview={handleOpenPrintPreview}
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
