/**
 * Definisi tipe data relasional ADM_PRO sesuai rancangan ERD:
 * - Pengguna (Admin & Guru)
 * - Master Data: tahun_ajaran, semester, mata_pelajaran, kelas_fase
 * - Waktu: kalender_event, minggu_kalender
 * - Kurikulum: cp, tp, atp
 * - Penghubung Promes: pengaturan_mapel_kelas, promes_distribusi
 * - Pelaksanaan: rpm_dokumen, jadwal_mengajar, school_profile
 */

export type UserRole = 'admin' | 'guru';
export type UserStatus = 'pending' | 'approved' | 'rejected';

export interface PublicUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly nip: string;
  readonly mata_pelajaran_utama: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly rejection_reason: string | null;
  readonly created_at: string;
  readonly approved_at: string | null;
}

export interface TahunAjaran {
  readonly id: string;
  readonly nama: string;
  readonly is_active: boolean;
}

export type SemesterJenis = 'ganjil' | 'genap';

export interface Semester {
  readonly id: string;
  readonly tahun_ajaran_id: string;
  readonly jenis: SemesterJenis;
  readonly tanggal_mulai: string;
  readonly tanggal_selesai: string;
}

export interface MataPelajaran {
  readonly id: string;
  readonly kode: string;
  readonly nama: string;
}

export type FaseKurikulum = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export interface KelasFase {
  readonly id: string;
  readonly fase: FaseKurikulum;
  readonly tingkat: number;
  readonly nama_kelas: string;
}

export type KalenderKategori =
  | 'libur_nasional'
  | 'libur_semester'
  | 'asesmen'
  | 'kegiatan_sekolah';

export interface KalenderEvent {
  readonly id: string;
  readonly semester_id: string;
  readonly judul: string;
  readonly tanggal_mulai: string;
  readonly tanggal_selesai: string;
  readonly kategori: KalenderKategori;
  readonly is_efektif: boolean;
}

export interface MingguKalender {
  readonly id: string;
  readonly semester_id: string;
  readonly bulan: number;
  readonly tahun: number;
  readonly minggu_ke_bulan: number;
  readonly minggu_ke_semester: number;
  readonly tanggal_mulai: string;
  readonly tanggal_selesai: string;
  readonly hari_sekolah_efektif: number;
  readonly hari_libur_singkat: number;
  readonly is_efektif: boolean;
  readonly keterangan_tidak_efektif: string | null;
}

export interface CapaianPembelajaran {
  readonly id: string;
  readonly owner_id: string;
  readonly mapel_id: string;
  readonly fase: FaseKurikulum;
  readonly elemen: string;
  readonly materi_esensial: string;
  readonly deskripsi: string;
}

export interface TujuanPembelajaran {
  readonly id: string;
  readonly owner_id: string;
  readonly cp_id: string;
  readonly kode_tp: string;
  readonly kompetensi: string;
  readonly lingkup_materi: string;
  readonly deskripsi_lengkap: string;
}

export interface AlurTujuanPembelajaran {
  readonly id: string;
  readonly owner_id: string;
  readonly tp_id: string;
  readonly tahun_ajaran_id: string;
  readonly kelas_fase_id: string;
  readonly semester_id: string;
  readonly urutan: number;
  readonly alokasi_jp: number;
  readonly catatan_alur: string;
}

export interface PengaturanMapelKelas {
  readonly id: string;
  readonly owner_id: string;
  readonly mapel_id: string;
  readonly kelas_fase_id: string;
  readonly semester_id: string;
  readonly jp_per_minggu: number;
}

export interface PromesDistribusi {
  readonly id: string;
  readonly owner_id: string;
  readonly atp_id: string;
  readonly minggu_kalender_id: string;
  readonly jp_digunakan: number;
}

export interface RpmDokumen {
  readonly id: string;
  readonly owner_id: string;
  readonly atp_id: string | null;
  readonly mapel_id: string;
  readonly kelas_fase_id: string;
  readonly semester_id: string;
  readonly judul: string;
  readonly model_pembelajaran: string;
  readonly alokasi_waktu: string;
  readonly tujuan_pembelajaran: string;
  readonly langkah_pembelajaran: string;
  readonly asesmen: string;
  readonly refleksi: string;
  readonly created_at: string;
}

export type HariBelajar = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';

export interface JadwalMengajar {
  readonly id: string;
  readonly owner_id: string;
  readonly semester_id: string;
  readonly mapel_id: string;
  readonly kelas_fase_id: string;
  readonly hari: HariBelajar;
  readonly jam_ke: string;
  readonly waktu_mulai: string;
  readonly waktu_selesai: string;
  readonly ruang: string;
}

export interface SchoolProfile {
  readonly nama_sekolah: string;
  readonly npsn: string;
  readonly alamat: string;
  readonly kepala_sekolah: string;
  readonly nip_kepala_sekolah: string;
  readonly kota_ttd: string;
  readonly tanggal_ttd: string;
}

export type LandingThemeKey = 'ocean' | 'indigo' | 'emerald' | 'sunset';

export interface LandingPageConfig {
  readonly brand_title: string;
  readonly hero_title: string;
  readonly hero_subtitle: string;
  readonly highlights: readonly string[];
  readonly logo_url: string;
  readonly banner_url: string;
  readonly show_banner: boolean;
  readonly theme: LandingThemeKey;
  readonly login_title: string;
  readonly login_subtitle: string;
  readonly register_title: string;
  readonly register_subtitle: string;
  readonly setup_title: string;
  readonly setup_subtitle: string;
  readonly developer_name: string;
  readonly developer_role: string;
  readonly developer_contact: string;
  readonly developer_bio: string;
  readonly developer_photo_url: string;
  readonly footer_note: string;
}

export const DEFAULT_LANDING_CONFIG: LandingPageConfig = {
  brand_title: 'ADM_PRO',
  hero_title: 'Administrasi Guru Profesional',
  hero_subtitle:
    'Platform perencanaan kurikulum, kalender pendidikan, minggu efektif, CP–TP–ATP, Promes, dan RPM siap cetak F4 dengan dukungan AI DeepSeek.',
  highlights: [
    'Pendaftaran guru manual tanpa akun Google',
    'Akses diaktifkan setelah disetujui oleh Admin',
    'Seluruh dokumen siap cetak ukuran kertas F4',
  ],
  logo_url: '',
  banner_url: '',
  show_banner: true,
  theme: 'ocean',
  login_title: 'Masuk ke ADM_PRO',
  login_subtitle: 'Gunakan email dan password yang telah terdaftar.',
  register_title: 'Pendaftaran Akun Guru',
  register_subtitle:
    'Daftar secara manual tanpa akun Google. Akun akan aktif setelah disetujui Admin.',
  setup_title: 'Buat Akun Admin Utama',
  setup_subtitle:
    'Belum ada akun Admin yang terdaftar. Buat akun Admin pertama Anda untuk mengelola persetujuan guru dan master data sekolah. Formulir ini otomatis terkunci setelah Admin dibuat.',
  developer_name: '',
  developer_role: '',
  developer_contact: '',
  developer_bio: '',
  developer_photo_url: '',
  footer_note: '',
};

export interface WorkspaceSnapshot {
  readonly tahun_ajaran: readonly TahunAjaran[];
  readonly semester: readonly Semester[];
  readonly mata_pelajaran: readonly MataPelajaran[];
  readonly kelas_fase: readonly KelasFase[];
  readonly kalender_event: readonly KalenderEvent[];
  readonly minggu_kalender: readonly MingguKalender[];
  readonly cp: readonly CapaianPembelajaran[];
  readonly tp: readonly TujuanPembelajaran[];
  readonly atp: readonly AlurTujuanPembelajaran[];
  readonly pengaturan_mapel_kelas: readonly PengaturanMapelKelas[];
  readonly promes_distribusi: readonly PromesDistribusi[];
  readonly rpm_dokumen: readonly RpmDokumen[];
  readonly jadwal_mengajar: readonly JadwalMengajar[];
  readonly school_profile: SchoolProfile;
  readonly landing_config: LandingPageConfig;
}

export interface AiStatus {
  readonly configured: boolean;
  readonly provider: 'DeepSeek';
  readonly model: string;
}

export interface AuthSetupStatus {
  readonly needsAdminSetup: boolean;
  readonly envAdminConfigured: boolean;
}

export interface MingguEfektifMonthlySummary {
  readonly bulan: number;
  readonly namaBulan: string;
  readonly tahun: number;
  readonly totalMinggu: number;
  readonly mingguTidakEfektif: number;
  readonly mingguEfektif: number;
  readonly keterangan: string;
}

export const NAMA_BULAN: Record<number, string> = {
  1: 'Januari',
  2: 'Februari',
  3: 'Maret',
  4: 'April',
  5: 'Mei',
  6: 'Juni',
  7: 'Juli',
  8: 'Agustus',
  9: 'September',
  10: 'Oktober',
  11: 'November',
  12: 'Desember',
};

export const KATEGORI_KALENDER_LABELS: Record<KalenderKategori, string> = {
  libur_nasional: 'Libur Nasional / Keagamaan / Daerah',
  libur_semester: 'Libur Semester',
  asesmen: 'Asesmen / Ujian / Rapor',
  kegiatan_sekolah: 'Kegiatan Sekolah / MPLS',
};

export const HARI_BELAJAR_LIST: readonly HariBelajar[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];
