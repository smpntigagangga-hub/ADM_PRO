import { Menu, Printer } from 'lucide-react';

interface TopHeaderProps {
  readonly currentTitle: string;
  readonly onOpenMobileMenu: () => void;
  readonly onNavigateDashboard: () => void;
  readonly onOpenPrintPreview: () => void;
}

/**
 * Header atas ringkas dengan tombol menu mobile, judul halaman aktif,
 * dan tombol Cetak F4 (215mm x 330mm) yang membuka mode pratinjau cetak F4.
 */
export function TopHeader({
  currentTitle,
  onOpenMobileMenu,
  onNavigateDashboard,
  onOpenPrintPreview,
}: TopHeaderProps) {
  return (
    <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-sky-600 lg:hidden"
          aria-label="Buka menu navigasi"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 items-center gap-2 text-sm">
          <button
            type="button"
            onClick={onNavigateDashboard}
            className="hidden shrink-0 font-semibold text-slate-500 transition-colors hover:text-slate-900 whitespace-nowrap sm:inline"
          >
            ADM_PRO
          </button>
          <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
            /
          </span>
          <span className="truncate font-semibold text-slate-900 whitespace-nowrap">
            {currentTitle}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenPrintPreview}
        className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-600 whitespace-nowrap"
      >
        <Printer className="h-4 w-4 text-sky-600" aria-hidden="true" />
        <span>Cetak F4</span>
      </button>
    </header>
  );
}
