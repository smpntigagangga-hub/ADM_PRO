import type { LucideIcon } from 'lucide-react';

/**
 * Daftar ID seluruh halaman/modul di dalam ADM_PRO.
 */
export type ModuleId =
  | 'dashboard'
  | 'kalender-pendidikan'
  | 'minggu-efektif'
  | 'cp-tp-atp'
  | 'promes'
  | 'rpm'
  | 'jadwal-pembelajaran'
  | 'ai-assistant'
  | 'admin-panel'
  | 'pengaturan';

export type ModuleAccent =
  | 'sky'
  | 'teal'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'indigo'
  | 'orange';

export type ModuleGroup = 'utama' | 'perencanaan' | 'pembelajaran' | 'sistem';

export interface AppModule {
  readonly id: ModuleId;
  readonly code: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly group: ModuleGroup;
  readonly accent: ModuleAccent;
  readonly icon: LucideIcon;
  readonly description: string;
  readonly adminOnly?: boolean;
}

export const MODULE_GROUP_LABELS: Record<ModuleGroup, string> = {
  utama: 'Ringkasan',
  perencanaan: 'Perencanaan Kurikulum',
  pembelajaran: 'Pelaksanaan & AI',
  sistem: 'Manajemen & Sistem',
};
