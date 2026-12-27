import { GraduationCap } from 'lucide-react';

interface BrandLogoProps {
  /** Menampilkan teks keterangan singkat di bawah nama merek (opsional). */
  readonly showTagline?: boolean;
}

/**
 * Identitas visual ADM_PRO yang digunakan di sidebar dan header.
 */
export function BrandLogo({ showTagline = false }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-teal-500 text-white shadow-sm"
        aria-hidden="true"
      >
        <GraduationCap className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <span className="block text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          ADM_PRO
        </span>
        {showTagline ? (
          <span className="block truncate text-xs text-slate-500">
            Administrasi Guru Profesional
          </span>
        ) : null}
      </div>
    </div>
  );
}
