import {
  Bot,
  CalendarClock,
  CalendarDays,
  FileSpreadsheet,
  GitBranch,
  Grid3X3,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  TableProperties,
} from 'lucide-react';
import type { AppModule, ModuleAccent, ModuleId } from '../types/navigation';

export const APP_MODULES: readonly AppModule[] = [
  {
    id: 'dashboard',
    code: '01',
    label: 'Dashboard',
    shortLabel: 'Dashboard',
    group: 'utama',
    accent: 'sky',
    icon: LayoutDashboard,
    description:
      'Ringkasan langsung data semester aktif, minggu efektif, dan kesiapan perangkat ajar Anda.',
  },
  {
    id: 'kalender-pendidikan',
    code: '02',
    label: 'Kalender Pendidikan',
    shortLabel: 'Kalender',
    group: 'perencanaan',
    accent: 'teal',
    icon: CalendarDays,
    description:
      'Unggah kalender Dinas Pendidikan (PDF, PNG, JPG, Excel, XML, TXT) untuk dianalisis AI DeepSeek.',
  },
  {
    id: 'minggu-efektif',
    code: '03',
    label: 'Minggu Efektif',
    shortLabel: 'Minggu Efektif',
    group: 'perencanaan',
    accent: 'emerald',
    icon: CalendarClock,
    description:
      'Perhitungan otomatis minggu efektif, minggu tidak efektif, dan total JP efektif per semester.',
  },
  {
    id: 'cp-tp-atp',
    code: '04',
    label: 'CP–TP–ATP',
    shortLabel: 'CP–TP–ATP',
    group: 'perencanaan',
    accent: 'indigo',
    icon: GitBranch,
    description:
      'Input Elemen, CP, Materi Esensial, dan TP, lalu susun urutan ATP otomatis bersama AI DeepSeek.',
  },
  {
    id: 'promes',
    code: '05',
    label: 'Distribusi JP / Promes',
    shortLabel: 'Promes',
    group: 'perencanaan',
    accent: 'sky',
    icon: Grid3X3,
    description:
      'Pemetaan ATP ke minggu efektif dengan peringatan over-quota JP, blokir minggu libur, dan Susun Otomatis.',
  },
  {
    id: 'rpm',
    code: '06',
    label: 'RPM',
    shortLabel: 'RPM',
    group: 'pembelajaran',
    accent: 'violet',
    icon: FileSpreadsheet,
    description:
      'Penyusunan Rencana Pembelajaran Mendalam (RPM) manual maupun berbantuan AI DeepSeek, siap cetak F4.',
  },
  {
    id: 'jadwal-pembelajaran',
    code: '07',
    label: 'Jadwal Pembelajaran',
    shortLabel: 'Jadwal',
    group: 'pembelajaran',
    accent: 'amber',
    icon: TableProperties,
    description:
      'Impor jadwal dari aSc Timetables (XML/Excel), CSV, JSON, PDF, PNG/JPG, atau input manual siap cetak F4.',
  },
  {
    id: 'ai-assistant',
    code: '08',
    label: 'AI Teaching Assistant',
    shortLabel: 'AI Assistant',
    group: 'pembelajaran',
    accent: 'rose',
    icon: Bot,
    description:
      'Ruang konsultasi kurikulum dan penyusunan perangkat ajar menggunakan DeepSeek di sisi server.',
  },
  {
    id: 'admin-panel',
    code: '09',
    label: 'Panel Admin',
    shortLabel: 'Panel Admin',
    group: 'sistem',
    accent: 'rose',
    icon: ShieldCheck,
    description:
      'Persetujuan pendaftaran guru manual serta pengelolaan master data tahun ajaran, semester, mapel, dan kelas.',
    adminOnly: true,
  },
  {
    id: 'pengaturan',
    code: '10',
    label: 'Pengaturan',
    shortLabel: 'Pengaturan',
    group: 'sistem',
    accent: 'orange',
    icon: Settings,
    description:
      'Identitas sekolah untuk kop cetak F4, informasi akun, dan status integrasi AI DeepSeek.',
  },
];

export function findModuleById(id: ModuleId): AppModule | undefined {
  return APP_MODULES.find((item) => item.id === id);
}

export interface AccentStyles {
  readonly iconBg: string;
  readonly iconText: string;
  readonly hoverBorder: string;
  readonly activeNavBg: string;
  readonly activeNavText: string;
  readonly softPanelBg: string;
}

export const MODULE_ACCENT_STYLES: Record<ModuleAccent, AccentStyles> = {
  sky: {
    iconBg: 'bg-sky-100',
    iconText: 'text-sky-700',
    hoverBorder: 'hover:border-sky-300',
    activeNavBg: 'bg-sky-50',
    activeNavText: 'text-sky-800',
    softPanelBg: 'bg-sky-50/70',
  },
  teal: {
    iconBg: 'bg-teal-100',
    iconText: 'text-teal-700',
    hoverBorder: 'hover:border-teal-300',
    activeNavBg: 'bg-teal-50',
    activeNavText: 'text-teal-800',
    softPanelBg: 'bg-teal-50/70',
  },
  emerald: {
    iconBg: 'bg-emerald-100',
    iconText: 'text-emerald-700',
    hoverBorder: 'hover:border-emerald-300',
    activeNavBg: 'bg-emerald-50',
    activeNavText: 'text-emerald-800',
    softPanelBg: 'bg-emerald-50/70',
  },
  indigo: {
    iconBg: 'bg-indigo-100',
    iconText: 'text-indigo-700',
    hoverBorder: 'hover:border-indigo-300',
    activeNavBg: 'bg-indigo-50',
    activeNavText: 'text-indigo-800',
    softPanelBg: 'bg-indigo-50/70',
  },
  violet: {
    iconBg: 'bg-violet-100',
    iconText: 'text-violet-700',
    hoverBorder: 'hover:border-violet-300',
    activeNavBg: 'bg-violet-50',
    activeNavText: 'text-violet-800',
    softPanelBg: 'bg-violet-50/70',
  },
  amber: {
    iconBg: 'bg-amber-100',
    iconText: 'text-amber-700',
    hoverBorder: 'hover:border-amber-300',
    activeNavBg: 'bg-amber-50',
    activeNavText: 'text-amber-800',
    softPanelBg: 'bg-amber-50/70',
  },
  rose: {
    iconBg: 'bg-rose-100',
    iconText: 'text-rose-700',
    hoverBorder: 'hover:border-rose-300',
    activeNavBg: 'bg-rose-50',
    activeNavText: 'text-rose-800',
    softPanelBg: 'bg-rose-50/70',
  },
  orange: {
    iconBg: 'bg-orange-100',
    iconText: 'text-orange-700',
    hoverBorder: 'hover:border-orange-300',
    activeNavBg: 'bg-orange-50',
    activeNavText: 'text-orange-800',
    softPanelBg: 'bg-orange-50/70',
  },
};
