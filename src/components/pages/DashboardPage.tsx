import { ArrowUpRight } from 'lucide-react';
import { APP_MODULES, MODULE_ACCENT_STYLES } from '../../data/modules';
import type { AiStatus, PublicUser, WorkspaceSnapshot } from '../../types/domain';
import type { ModuleId } from '../../types/navigation';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';

interface DashboardPageProps {
  readonly user: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly aiStatus: AiStatus;
  readonly onNavigate: (id: ModuleId) => void;
}

export function DashboardPage({
  user,
  workspace,
  aiStatus,
  onNavigate,
}: DashboardPageProps) {
  const activeTa = workspace.tahun_ajaran.find((t) => t.is_active) ?? workspace.tahun_ajaran[0];
  const activeSemesters = activeTa
    ? workspace.semester.filter((s) => s.tahun_ajaran_id === activeTa.id)
    : [];
  const firstSem = activeSemesters[0];
  const weeksInSem = firstSem
    ? workspace.minggu_kalender.filter((w) => w.semester_id === firstSem.id)
    : [];
  const effectiveWeeksCount = weeksInSem.filter((w) => w.is_efektif).length;

  const quickModules = APP_MODULES.filter(
    (m) => m.id !== 'dashboard' && (!m.adminOnly || user.role === 'admin')
  );

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Ringkasan Administrasi Guru (Dashboard)"
        subtitle={`Tahun Ajaran: ${activeTa?.nama ?? 'Belum diatur'} · Nama: ${user.name}`}
        schoolProfile={workspace.school_profile}
      />

      <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 print-card">
        <p className="text-sm font-semibold text-teal-700">
          Selamat datang, {user.name}
        </p>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Ringkasan ADM_PRO
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Seluruh angka di bawah dihitung langsung dari data yang tersimpan di server
          aplikasi ini. Silakan mulai dari Kalender Pendidikan & Minggu Efektif, lalu
          lanjutkan ke CP–TP–ATP, Promes, dan RPM.
        </p>

        <div className="mt-6 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Tahun Ajaran Aktif</p>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {activeTa?.nama ?? 'Belum diisi'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {activeSemesters.length} semester terdaftar
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Minggu Efektif</p>
            <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
              {firstSem ? `${effectiveWeeksCount} / ${weeksInSem.length}` : '0'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {firstSem ? `Semester ${firstSem.jenis}` : 'Atur semester dulu'}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Perangkat Kurikulum</p>
            <p className="mt-1 text-xl font-bold text-indigo-700 tabular-nums">
              {workspace.cp.length} CP · {workspace.tp.length} TP · {workspace.atp.length} ATP
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {workspace.rpm_dokumen.length} dokumen RPM
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Layanan AI DeepSeek</p>
            <p
              className={`mt-1 text-xl font-bold ${
                aiStatus.configured ? 'text-teal-700' : 'text-amber-700'
              }`}
            >
              {aiStatus.configured ? 'Siap' : 'Belum diatur'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {aiStatus.configured ? aiStatus.model : 'Set DEEPSEEK_API_KEY di server'}
            </p>
          </div>
        </div>
      </section>

      <section className="no-print space-y-4">
        <h2 className="text-lg font-bold tracking-tight text-slate-900">
          Alur Kerja & Modul
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quickModules.map((mod) => {
            const Icon = mod.icon;
            const accent = MODULE_ACCENT_STYLES[mod.accent];
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate(mod.id)}
                className={`group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xs focus-visible:outline-2 focus-visible:outline-sky-600 ${accent.hoverBorder}`}
              >
                <div className="flex w-full items-start justify-between gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${accent.iconBg} ${accent.iconText}`}
                    aria-hidden="true"
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-700" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">
                  {mod.label}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  {mod.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={user} />
    </div>
  );
}
