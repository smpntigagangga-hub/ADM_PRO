import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AlurTujuanPembelajaran,
  CapaianPembelajaran,
  JadwalMengajar,
  KalenderEvent,
  KelasFase,
  MataPelajaran,
  MingguKalender,
  PengaturanMapelKelas,
  PromesDistribusi,
  PublicUser,
  RpmDokumen,
  SchoolProfile,
  Semester,
  TahunAjaran,
  TujuanPembelajaran,
  UserRole,
  UserStatus,
  WorkspaceSnapshot,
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
  };
}
