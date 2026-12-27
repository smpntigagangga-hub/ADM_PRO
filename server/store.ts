import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_LANDING_CONFIG,
  type AlurTujuanPembelajaran,
  type CapaianPembelajaran,
  type JadwalMengajar,
  type KalenderEvent,
  type KelasFase,
  type LandingPageConfig,
  type LandingThemeKey,
  type MataPelajaran,
  type MingguKalender,
  type PengaturanMapelKelas,
  type PromesDistribusi,
  type PublicUser,
  type RpmDokumen,
  type SchoolProfile,
  type Semester,
  type TahunAjaran,
  type TujuanPembelajaran,
  type UserRole,
  type UserStatus,
  type WorkspaceSnapshot,
} from '../src/types/domain.ts';
import { generateMingguKalenderForSemester } from './calendarUtils.ts';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  nip: string;
  mata_pelajaran_utama: string;
  password_hash: string;
  role: UserRole;
  status: UserStatus;
  rejection_reason: string | null;
  created_at: string;
  approved_at: string | null;
  approved_by: string | null;
}

export interface DatabaseSchema {
  users: StoredUser[];
  tahun_ajaran: TahunAjaran[];
  semester: Semester[];
  mata_pelajaran: MataPelajaran[];
  kelas_fase: KelasFase[];
  kalender_event: KalenderEvent[];
  minggu_kalender: MingguKalender[];
  cp: CapaianPembelajaran[];
  tp: TujuanPembelajaran[];
  atp: AlurTujuanPembelajaran[];
  pengaturan_mapel_kelas: PengaturanMapelKelas[];
  promes_distribusi: PromesDistribusi[];
  rpm_dokumen: RpmDokumen[];
  jadwal_mengajar: JadwalMengajar[];
  school_profile: SchoolProfile;
  landing_config: LandingPageConfig;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'adm-pro-db.json');

function ensureSafeDbPath(): string {
  if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Lokasi file database tidak valid.');
  }
  return DB_FILE;
}

function createEmptyDatabase(): DatabaseSchema {
  return {
    users: [],
    tahun_ajaran: [],
    semester: [],
    mata_pelajaran: [],
    kelas_fase: [],
    kalender_event: [],
    minggu_kalender: [],
    cp: [],
    tp: [],
    atp: [],
    pengaturan_mapel_kelas: [],
    promes_distribusi: [],
    rpm_dokumen: [],
    jadwal_mengajar: [],
    school_profile: {
      nama_sekolah: '',
      npsn: '',
      alamat: '',
      kepala_sekolah: '',
      nip_kepala_sekolah: '',
      kota_ttd: '',
      tanggal_ttd: '',
    },
    landing_config: {
      ...DEFAULT_LANDING_CONFIG,
      highlights: [...DEFAULT_LANDING_CONFIG.highlights],
    },
  };
}

const VALID_THEMES = new Set<LandingThemeKey>(['ocean', 'indigo', 'emerald', 'sunset']);
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_DATA_IMAGE_LEN = 2_000_000;

function sanitizeText(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function sanitizeImageUrl(val: unknown, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (SAFE_DATA_IMAGE_RE.test(trimmed) && trimmed.length <= MAX_DATA_IMAGE_LEN) {
    return trimmed;
  }
  if (trimmed.length <= 500) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function sanitizeLandingConfig(raw: unknown, current?: LandingPageConfig): LandingPageConfig {
  const base = current ?? DEFAULT_LANDING_CONFIG;
  if (!raw || typeof raw !== 'object') {
    return { ...base, highlights: [...base.highlights] };
  }
  const obj = raw as Record<string, unknown>;
  const themeRaw = typeof obj.theme === 'string' ? obj.theme.trim() : '';
  const theme: LandingThemeKey = VALID_THEMES.has(themeRaw as LandingThemeKey)
    ? (themeRaw as LandingThemeKey)
    : base.theme;

  let highlights: string[] = [...base.highlights];
  if (Array.isArray(obj.highlights)) {
    highlights = obj.highlights
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, 6);
  }

  return {
    brand_title: sanitizeText(obj.brand_title, base.brand_title, 40) || DEFAULT_LANDING_CONFIG.brand_title,
    hero_title: sanitizeText(obj.hero_title, base.hero_title, 120) || DEFAULT_LANDING_CONFIG.hero_title,
    hero_subtitle: sanitizeText(obj.hero_subtitle, base.hero_subtitle, 400),
    highlights,
    logo_url: sanitizeImageUrl(obj.logo_url, base.logo_url),
    banner_url: sanitizeImageUrl(obj.banner_url, base.banner_url),
    show_banner: typeof obj.show_banner === 'boolean' ? obj.show_banner : base.show_banner,
    theme,
    login_title: sanitizeText(obj.login_title, base.login_title, 100) || DEFAULT_LANDING_CONFIG.login_title,
    login_subtitle: sanitizeText(obj.login_subtitle, base.login_subtitle, 240),
    register_title: sanitizeText(obj.register_title, base.register_title, 100) || DEFAULT_LANDING_CONFIG.register_title,
    register_subtitle: sanitizeText(obj.register_subtitle, base.register_subtitle, 240),
    setup_title: sanitizeText(obj.setup_title, base.setup_title, 100) || DEFAULT_LANDING_CONFIG.setup_title,
    setup_subtitle: sanitizeText(obj.setup_subtitle, base.setup_subtitle, 320),
    developer_name: sanitizeText(obj.developer_name, base.developer_name, 100),
    developer_role: sanitizeText(obj.developer_role, base.developer_role, 120),
    developer_contact: sanitizeText(obj.developer_contact, base.developer_contact, 120),
    developer_bio: sanitizeText(obj.developer_bio, base.developer_bio, 300),
    developer_photo_url: sanitizeImageUrl(obj.developer_photo_url, base.developer_photo_url),
    footer_note: sanitizeText(obj.footer_note, base.footer_note, 200),
  };
}

let cachedDb: DatabaseSchema | null = null;

export function getDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  const safePath = ensureSafeDbPath();

  try {
    if (fs.existsSync(safePath)) {
      const raw = fs.readFileSync(safePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      const base = createEmptyDatabase();
      cachedDb = {
        ...base,
        ...parsed,
        school_profile: {
          ...base.school_profile,
          ...(parsed.school_profile ?? {}),
        },
        landing_config: sanitizeLandingConfig(parsed.landing_config, base.landing_config),
      };
      return cachedDb;
    }
  } catch {
    // Jika file korup atau belum ada, mulai dari database kosong
  }

  cachedDb = createEmptyDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: DatabaseSchema): void {
  const safePath = ensureSafeDbPath();
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = path.resolve(DATA_DIR, `.tmp-${crypto.randomBytes(6).toString('hex')}.json`);
  if (!tempPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Lokasi file sementara tidak valid.');
  }
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tempPath, safePath);
  cachedDb = db;
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    nip: user.nip,
    mata_pelajaran_utama: user.mata_pelajaran_utama,
    role: user.role,
    status: user.status,
    rejection_reason: user.rejection_reason,
    created_at: user.created_at,
    approved_at: user.approved_at,
  };
}

/**
 * Menghitung ulang cache tabel minggu_kalender untuk satu semester atau seluruh semester.
 * Juga membersihkan promes_distribusi jika sebuah minggu berubah menjadi tidak efektif
 * atau ID minggu sudah tidak ada.
 */
export function recalculateMingguKalender(db: DatabaseSchema, semesterId?: string): void {
  const targetSemesters = semesterId
    ? db.semester.filter((s) => s.id === semesterId)
    : db.semester;

  const targetIds = new Set(targetSemesters.map((s) => s.id));
  const preservedWeeks = db.minggu_kalender.filter((w) => !targetIds.has(w.semester_id));
  const generatedWeeks: MingguKalender[] = [];

  for (const sem of targetSemesters) {
    generatedWeeks.push(...generateMingguKalenderForSemester(sem, db.kalender_event));
  }

  db.minggu_kalender = [...preservedWeeks, ...generatedWeeks];

  // Validasi ulang promes_distribusi agar tidak ada JP tersimpan di minggu tidak efektif
  const effectiveWeekIds = new Set(
    db.minggu_kalender.filter((w) => w.is_efektif).map((w) => w.id)
  );
  const allWeekIds = new Set(db.minggu_kalender.map((w) => w.id));
  db.promes_distribusi = db.promes_distribusi.filter(
    (d) => allWeekIds.has(d.minggu_kalender_id) && effectiveWeekIds.has(d.minggu_kalender_id)
  );
}

/**
 * Mengembalikan snapshot workspace terfilter berdasarkan kepemilikan data:
 * - Admin melihat seluruh data kurikulum.
 * - Guru hanya melihat data kurikulum (CP/TP/ATP/Pengaturan/Promes/RPM/Jadwal) miliknya sendiri,
 *   sedangkan master data & kalender pendidikan dibagi bersama satu sekolah.
 */
export function buildWorkspaceSnapshot(db: DatabaseSchema, user: PublicUser): WorkspaceSnapshot {
  const isAdmin = user.role === 'admin';
  const filterOwned = <T extends { owner_id: string }>(items: readonly T[]): readonly T[] =>
    isAdmin ? items : items.filter((item) => item.owner_id === user.id);

  return {
    tahun_ajaran: db.tahun_ajaran,
    semester: db.semester,
    mata_pelajaran: db.mata_pelajaran,
    kelas_fase: db.kelas_fase,
    kalender_event: db.kalender_event,
    minggu_kalender: db.minggu_kalender,
    cp: filterOwned(db.cp),
    tp: filterOwned(db.tp),
    atp: filterOwned(db.atp),
    pengaturan_mapel_kelas: filterOwned(db.pengaturan_mapel_kelas),
    promes_distribusi: filterOwned(db.promes_distribusi),
    rpm_dokumen: filterOwned(db.rpm_dokumen),
    jadwal_mengajar: filterOwned(db.jadwal_mengajar),
    school_profile: db.school_profile,
    landing_config: db.landing_config,
  };
}
