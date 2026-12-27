import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  DEFAULT_LANDING_CONFIG,
  type AlurTujuanPembelajaran,
  type CapaianPembelajaran,
  type FaseKurikulum,
  type HariBelajar,
  type JadwalMengajar,
  type KalenderEvent,
  type KalenderKategori,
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
  type SemesterJenis,
  type TahunAjaran,
  type TujuanPembelajaran,
  type UserRole,
  type UserStatus,
  type WorkspaceSnapshot,
} from '../types/domain';
import { generateMingguKalenderForSemester, isValidIsoDate } from './calendarUtils';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  db,
  handleFirestoreError,
} from './firebase';

const EMPTY_SCHOOL_PROFILE: SchoolProfile = {
  nama_sekolah: '',
  npsn: '',
  alamat: '',
  kepala_sekolah: '',
  nip_kepala_sekolah: '',
  kota_ttd: '',
  tanggal_ttd: '',
};

const VALID_LANDING_THEMES = new Set<LandingThemeKey>([
  'ocean',
  'indigo',
  'emerald',
  'sunset',
]);

function makeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'id';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${rand}`;
}

function asString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function asNullableString(val: unknown): string | null {
  return typeof val === 'string' ? val : null;
}

function asBool(val: unknown, fallback = false): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function asInt(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.trunc(val) : fallback;
}

function sanitizeImageUrl(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (
    trimmed.length <= maxLen &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return trimmed;
  }
  if (trimmed.length <= 500 && /^https?:\/\/[^\s]+$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function clip(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function mapUserDoc(id: string, raw: Record<string, unknown>): PublicUser {
  const role: UserRole = raw.role === 'admin' ? 'admin' : 'guru';
  const status: UserStatus =
    raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending';
  return {
    id: asString(raw.id, id),
    name: asString(raw.name, 'Pengguna'),
    email: asString(raw.email, ''),
    nip: asString(raw.nip, ''),
    mata_pelajaran_utama: asString(raw.mata_pelajaran_utama, ''),
    role,
    status,
    rejection_reason: asNullableString(raw.rejection_reason),
    created_at: asString(raw.created_at, new Date().toISOString()),
    approved_at: asNullableString(raw.approved_at),
  };
}

function mapLandingDoc(raw: Record<string, unknown> | undefined): LandingPageConfig {
  if (!raw) return DEFAULT_LANDING_CONFIG;
  const rawHighlights = Array.isArray(raw.highlights)
    ? raw.highlights
        .filter((h): h is string => typeof h === 'string')
        .map((h) => h.trim().slice(0, 160))
        .filter((h) => h.length > 0)
        .slice(0, 6)
    : [...DEFAULT_LANDING_CONFIG.highlights];
  const rawTheme = raw.theme as LandingThemeKey;
  return {
    brand_title: asString(raw.brand_title, DEFAULT_LANDING_CONFIG.brand_title) || 'ADM_PRO',
    hero_title:
      asString(raw.hero_title, DEFAULT_LANDING_CONFIG.hero_title) ||
      DEFAULT_LANDING_CONFIG.hero_title,
    hero_subtitle: asString(raw.hero_subtitle, DEFAULT_LANDING_CONFIG.hero_subtitle),
    highlights: rawHighlights,
    logo_url: sanitizeImageUrl(raw.logo_url, 120000),
    banner_url: sanitizeImageUrl(raw.banner_url, 350000),
    show_banner: asBool(raw.show_banner, true),
    theme: VALID_LANDING_THEMES.has(rawTheme) ? rawTheme : 'ocean',
    login_title:
      asString(raw.login_title, DEFAULT_LANDING_CONFIG.login_title) ||
      DEFAULT_LANDING_CONFIG.login_title,
    login_subtitle: asString(raw.login_subtitle, DEFAULT_LANDING_CONFIG.login_subtitle),
    register_title:
      asString(raw.register_title, DEFAULT_LANDING_CONFIG.register_title) ||
      DEFAULT_LANDING_CONFIG.register_title,
    register_subtitle: asString(
      raw.register_subtitle,
      DEFAULT_LANDING_CONFIG.register_subtitle
    ),
    setup_title:
      asString(raw.setup_title, DEFAULT_LANDING_CONFIG.setup_title) ||
      DEFAULT_LANDING_CONFIG.setup_title,
    setup_subtitle: asString(raw.setup_subtitle, DEFAULT_LANDING_CONFIG.setup_subtitle),
    developer_name: asString(raw.developer_name, ''),
    developer_role: asString(raw.developer_role, ''),
    developer_contact: asString(raw.developer_contact, ''),
    developer_bio: asString(raw.developer_bio, ''),
    developer_photo_url: sanitizeImageUrl(raw.developer_photo_url, 120000),
    footer_note: asString(raw.footer_note, ''),
  };
}

function mapSchoolDoc(raw: Record<string, unknown> | undefined): SchoolProfile {
  if (!raw) return EMPTY_SCHOOL_PROFILE;
  return {
    nama_sekolah: asString(raw.nama_sekolah, ''),
    npsn: asString(raw.npsn, ''),
    alamat: asString(raw.alamat, ''),
    kepala_sekolah: asString(raw.kepala_sekolah, ''),
    nip_kepala_sekolah: asString(raw.nip_kepala_sekolah, ''),
    kota_ttd: asString(raw.kota_ttd, ''),
    tanggal_ttd: asString(raw.tanggal_ttd, ''),
  };
}

function sanitizeLandingInput(input: LandingPageConfig): Record<string, unknown> {
  const cleanHighlights = input.highlights
    .map((h) => clip(h, 160))
    .filter((h) => h.length > 0)
    .slice(0, 6);
  const theme: LandingThemeKey = VALID_LANDING_THEMES.has(input.theme)
    ? input.theme
    : 'ocean';
  return {
    brand_title: clip(input.brand_title || 'ADM_PRO', 40),
    hero_title: clip(input.hero_title || DEFAULT_LANDING_CONFIG.hero_title, 120),
    hero_subtitle: clip(input.hero_subtitle, 400),
    highlights: cleanHighlights,
    logo_url: sanitizeImageUrl(input.logo_url, 120000),
    banner_url: sanitizeImageUrl(input.banner_url, 350000),
    show_banner: Boolean(input.show_banner),
    theme,
    login_title: clip(input.login_title || DEFAULT_LANDING_CONFIG.login_title, 100),
    login_subtitle: clip(input.login_subtitle, 240),
    register_title: clip(
      input.register_title || DEFAULT_LANDING_CONFIG.register_title,
      100
    ),
    register_subtitle: clip(input.register_subtitle, 240),
    setup_title: clip(input.setup_title || DEFAULT_LANDING_CONFIG.setup_title, 100),
    setup_subtitle: clip(input.setup_subtitle, 320),
    developer_name: clip(input.developer_name, 100),
    developer_role: clip(input.developer_role, 120),
    developer_contact: clip(input.developer_contact, 120),
    developer_bio: clip(input.developer_bio, 300),
    developer_photo_url: sanitizeImageUrl(input.developer_photo_url, 120000),
    footer_note: clip(input.footer_note, 200),
    updatedAt: serverTimestamp(),
  };
}

async function listCollection<T>(
  path: string,
  mapper: (id: string, raw: Record<string, unknown>) => T,
  constraints: QueryConstraint[]
): Promise<T[]> {
  try {
    const q = query(collection(db, path), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapper(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function commitInChunks(
  operations: readonly ((batch: ReturnType<typeof writeBatch>) => void)[]
): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = operations.slice(i, i + CHUNK_SIZE);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

// --- PUBLIC LANDING CONFIG ---
export async function getLandingConfig(): Promise<LandingPageConfig> {
  try {
    const snap = await getDoc(doc(db, 'public_config', 'landing'));
    if (!snap.exists()) return DEFAULT_LANDING_CONFIG;
    return mapLandingDoc(snap.data() as Record<string, unknown>);
  } catch (error) {
    console.warn('Gagal memuat landing config publik, memakai default:', error);
    return DEFAULT_LANDING_CONFIG;
  }
}

export async function saveLandingConfig(
  config: LandingPageConfig
): Promise<LandingPageConfig> {
  const path = 'public_config/landing';
  const payload = sanitizeLandingInput(config);
  try {
    await setDoc(doc(db, 'public_config', 'landing'), payload);
    return mapLandingDoc(payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetLandingConfig(): Promise<LandingPageConfig> {
  return saveLandingConfig(DEFAULT_LANDING_CONFIG);
}

// --- AUTH / USER PROFILE ---
export async function getUserProfile(uid: string): Promise<PublicUser | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

const inFlightAdminBootstrap = new Map<string, Promise<PublicUser>>();

function isPermissionDeniedError(error: unknown): boolean {
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code?: unknown }).code) === 'permission-denied';
  }
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('permission') || msg.includes('insufficient');
}

async function runBootstrappedAdminEnsure(
  fbUser: FirebaseUser
): Promise<PublicUser> {
  // Pastikan token JWT terbaru (termasuk klaim email_verified & email) dikirim ke Firestore
  const tokenResult = await fbUser.getIdTokenResult(true);
  const tokenEmail =
    typeof tokenResult.claims.email === 'string' && tokenResult.claims.email.length > 0
      ? tokenResult.claims.email
      : (fbUser.email ?? '');
  const tokenEmailVerified = tokenResult.claims.email_verified === true;

  const isBootstrappedEmail =
    tokenEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  if (!isBootstrappedEmail) {
    throw new Error('Akun ini bukan email Admin utama.');
  }
  if (!tokenEmailVerified) {
    throw new Error(
      'Email Admin belum terverifikasi di token sesi. Silakan keluar lalu masuk kembali menggunakan tombol "Masuk dengan Google (Admin)".'
    );
  }

  const uid = fbUser.uid;
  const email = tokenEmail;
  const nowIso = new Date().toISOString();
  const adminPath = `admins/${uid}`;
  const adminRef = doc(db, 'admins', uid);

  // 1. Cek apakah dokumen /admins/{uid} sudah ada
  let adminExists = false;
  try {
    const adminSnap = await getDoc(adminRef);
    adminExists = adminSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }

  // 2. Jika belum ada, buat dokumen /admins/{uid} (hindari overwrite agar tidak terkena aturan update createdAt)
  if (!adminExists) {
    try {
      await setDoc(adminRef, {
        uid,
        email,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      // Tangani race lintas tab/sesi: bila dokumen ternyata sudah ada di server, lanjutkan dengan aman
      if (isPermissionDeniedError(error)) {
        try {
          const verifySnap = await getDocFromServer(adminRef);
          if (verifySnap.exists()) {
            adminExists = true;
          }
        } catch {
          // Jatuh ke handler error di bawah
        }
      }
      if (!adminExists) {
        handleFirestoreError(error, OperationType.CREATE, adminPath);
      }
    }
  }

  // 3. Pastikan dokumen /users/{uid} tersedia sebagai admin approved
  const existing = await getUserProfile(uid);
  if (existing) {
    return existing;
  }

  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const payload = {
    id: uid,
    name: clip(fbUser.displayName || 'Administrator ADM_PRO', 100),
    email,
    nip: '',
    mata_pelajaran_utama: 'Administrator',
    role: 'admin' as const,
    status: 'approved' as const,
    rejection_reason: null,
    created_at: nowIso,
    approved_at: nowIso,
    approved_by: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, payload);
    return mapUserDoc(uid, payload);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        const verifyUser = await getDocFromServer(userRef);
        if (verifyUser.exists()) {
          return mapUserDoc(verifyUser.id, verifyUser.data() as Record<string, unknown>);
        }
      } catch {
        // Jatuh ke handler error di bawah
      }
    }
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }
}

export async function ensureBootstrappedAdminProfile(
  fbUser: FirebaseUser
): Promise<PublicUser> {
  const existingPromise = inFlightAdminBootstrap.get(fbUser.uid);
  if (existingPromise) {
    return existingPromise;
  }
  const promise = runBootstrappedAdminEnsure(fbUser).finally(() => {
    inFlightAdminBootstrap.delete(fbUser.uid);
  });
  inFlightAdminBootstrap.set(fbUser.uid, promise);
  return promise;
}

export async function createTeacherProfile(
  fbUser: FirebaseUser,
  input: {
    readonly name: string;
    readonly nip: string;
    readonly mata_pelajaran_utama: string;
  }
): Promise<PublicUser> {
  const uid = fbUser.uid;
  const email = fbUser.email ?? '';
  const nowIso = new Date().toISOString();
  const payload = {
    id: uid,
    name: clip(input.name, 100),
    email,
    nip: clip(input.nip, 40),
    mata_pelajaran_utama: clip(input.mata_pelajaran_utama, 100),
    role: 'guru' as const,
    status: 'pending' as const,
    rejection_reason: null,
    created_at: nowIso,
    approved_at: null,
    approved_by: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid), payload);
    return mapUserDoc(uid, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
  }
}

export async function updateOwnUserProfile(
  uid: string,
  input: {
    readonly name: string;
    readonly nip: string;
    readonly mata_pelajaran_utama: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      name: clip(input.name, 100),
      nip: clip(input.nip, 40),
      mata_pelajaran_utama: clip(input.mata_pelajaran_utama, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- ADMIN: USER MANAGEMENT ---
export async function listAllUsers(): Promise<PublicUser[]> {
  const users = await listCollection('users', mapUserDoc, [limit(300)]);
  return users.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function approveTeacherUser(
  userId: string,
  adminUid: string
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      status: 'approved',
      rejection_reason: null,
      approved_at: new Date().toISOString(),
      approved_by: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rejectTeacherUser(
  userId: string,
  reason: string
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      status: 'rejected',
      rejection_reason: clip(reason, 250) || null,
      approved_at: null,
      approved_by: null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherUser(userId: string): Promise<void> {
  const path = `users/${userId}`;
  try {
    await deleteDoc(doc(db, 'users', userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- SCHOOL PROFILE ---
export async function getSchoolProfile(): Promise<SchoolProfile> {
  const path = 'public_config/school';
  try {
    const snap = await getDoc(doc(db, 'public_config', 'school'));
    if (!snap.exists()) return EMPTY_SCHOOL_PROFILE;
    return mapSchoolDoc(snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSchoolProfile(
  profile: SchoolProfile
): Promise<SchoolProfile> {
  const path = 'public_config/school';
  const payload = {
    nama_sekolah: clip(profile.nama_sekolah, 160),
    npsn: clip(profile.npsn, 20),
    alamat: clip(profile.alamat, 240),
    kepala_sekolah: clip(profile.kepala_sekolah, 120),
    nip_kepala_sekolah: clip(profile.nip_kepala_sekolah, 40),
    kota_ttd: clip(profile.kota_ttd, 80),
    tanggal_ttd: clip(profile.tanggal_ttd, 40),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'public_config', 'school'), payload);
    return mapSchoolDoc(payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- WORKSPACE SNAPSHOT LOADER ---
export async function loadWorkspaceSnapshot(
  user: PublicUser
): Promise<WorkspaceSnapshot> {
  const isAdmin = user.role === 'admin';
  const ownerFilter = isAdmin ? [] : [where('owner_id', '==', user.id)];

  const [
    tahun_ajaran,
    semester,
    mata_pelajaran,
    kelas_fase,
    kalender_event,
    minggu_kalender,
    cp,
    tp,
    atp,
    pengaturan_mapel_kelas,
    promes_distribusi,
    rpm_dokumen,
    jadwal_mengajar,
    school_profile,
    landing_config,
  ] = await Promise.all([
    listCollection<TahunAjaran>(
      'tahun_ajaran',
      (id, r) => ({
        id: asString(r.id, id),
        nama: asString(r.nama, ''),
        is_active: asBool(r.is_active, false),
      }),
      [limit(50)]
    ),
    listCollection<Semester>(
      'semester',
      (id, r) => ({
        id: asString(r.id, id),
        tahun_ajaran_id: asString(r.tahun_ajaran_id, ''),
        jenis: r.jenis === 'genap' ? 'genap' : 'ganjil',
        tanggal_mulai: asString(r.tanggal_mulai, ''),
        tanggal_selesai: asString(r.tanggal_selesai, ''),
      }),
      [limit(100)]
    ),
    listCollection<MataPelajaran>(
      'mata_pelajaran',
      (id, r) => ({
        id: asString(r.id, id),
        kode: asString(r.kode, ''),
        nama: asString(r.nama, ''),
      }),
      [limit(200)]
    ),
    listCollection<KelasFase>(
      'kelas_fase',
      (id, r) => ({
        id: asString(r.id, id),
        fase: (asString(r.fase, 'D') as FaseKurikulum),
        tingkat: asInt(r.tingkat, 7),
        nama_kelas: asString(r.nama_kelas, ''),
      }),
      [limit(100)]
    ),
    listCollection<KalenderEvent>(
      'kalender_event',
      (id, r) => ({
        id: asString(r.id, id),
        semester_id: asString(r.semester_id, ''),
        judul: asString(r.judul, ''),
        tanggal_mulai: asString(r.tanggal_mulai, ''),
        tanggal_selesai: asString(r.tanggal_selesai, ''),
        kategori: asString(r.kategori, 'kegiatan_sekolah') as KalenderKategori,
        is_efektif: asBool(r.is_efektif, false),
      }),
      [limit(500)]
    ),
    listCollection<MingguKalender>(
      'minggu_kalender',
      (id, r) => ({
        id: asString(r.id, id),
        semester_id: asString(r.semester_id, ''),
        bulan: asInt(r.bulan, 1),
        tahun: asInt(r.tahun, 2026),
        minggu_ke_bulan: asInt(r.minggu_ke_bulan, 1),
        minggu_ke_semester: asInt(r.minggu_ke_semester, 1),
        tanggal_mulai: asString(r.tanggal_mulai, ''),
        tanggal_selesai: asString(r.tanggal_selesai, ''),
        hari_sekolah_efektif: asInt(r.hari_sekolah_efektif, 5),
        hari_libur_singkat: asInt(r.hari_libur_singkat, 0),
        is_efektif: asBool(r.is_efektif, true),
        keterangan_tidak_efektif: asNullableString(r.keterangan_tidak_efektif),
      }),
      [limit(500)]
    ),
    listCollection<CapaianPembelajaran>(
      'cp',
      (id, r) => ({
        id: asString(r.id, id),
        owner_id: asString(r.owner_id, ''),
        mapel_id: asString(r.mapel_id, ''),
        fase: asString(r.fase, 'D') as FaseKurikulum,
        elemen: asString(r.elemen, ''),
        materi_esensial: asString(r.materi_esensial, ''),
        deskripsi: asString(r.deskripsi, ''),
      }),
      [...ownerFilter, limit(300)]
    ),
    listCollection<TujuanPembelajaran>(
      'tp',
      (id, r) => ({
        id: asString(r.id, id),
        owner_id: asString(r.owner_id, ''),
        cp_id: asString(r.cp_id, ''),
        kode_tp: asString(r.kode_tp, ''),
        kompetensi: asString(r.kompetensi, ''),
        lingkup_materi: asString(r.lingkup_materi, ''),
        deskripsi_lengkap: asString(r.deskripsi_lengkap, ''),
      }),
      [...ownerFilter, limit(500)]
    ),
    listCollection<AlurTujuanPembelajaran>(
      'atp',
      (id, r) => ({
        id: asString(r.id, id),
        owner_id: asString(r.owner_id, ''),
        tp_id: asString(r.tp_id, ''),
        tahun_ajaran_id: asString(r.tahun_ajaran_id, ''),
        kelas_fase_id: asString(r.kelas_fase_id, ''),
        semester_id: asString(r.semester_id, ''),
        urutan: asInt(r.urutan, 1),
        alokasi_jp: asInt(r.alokasi_jp, 2),
        catatan_alur: asString(r.catatan_alur, ''),
      }),
      [...ownerFilter, limit(500)]
    ),
    listCollection<PengaturanMapelKelas>(
      'pengaturan_mapel_kelas',
      (id, r) => ({
        id: asString(r.id, id),
        owner_id: asString(r.owner_id, ''),
        mapel_id: asString(r.mapel_id, ''),
        kelas_fase_id: asString(r.kelas_fase_id, ''),
        semester_id: asString(r.semester_id, ''),
        jp_per_minggu: asInt(r.jp_per_minggu, 2),
      }),
      [...ownerFilter, limit(300)]
    ),
    listCollection<PromesDistribusi>(
      'promes_distribusi',
      (id, r) => ({
        id: asString(r.id, id),
        owner_id: asString(r.owner_id, ''),
        atp_id: asString(r.atp_id, ''),
        minggu_kalender_id: asString(r.minggu_kalender_id, ''),
        jp_digunakan: asInt(r.jp_digunakan, 1),
      }),
      [...ownerFilter, limit(500)]
    ),
    listCollection<RpmDokumen>(
      'rpm_dokumen',
      (id, r) => ({
        id: asString(r.id, id),
        owner_id: asString(r.owner_id, ''),
        atp_id: asNullableString(r.atp_id),
        mapel_id: asString(r.mapel_id, ''),
        kelas_fase_id: asString(r.kelas_fase_id, ''),
        semester_id: asString(r.semester_id, ''),
        judul: asString(r.judul, ''),
        model_pembelajaran: asString(r.model_pembelajaran, ''),
        alokasi_waktu: asString(r.alokasi_waktu, ''),
        tujuan_pembelajaran: asString(r.tujuan_pembelajaran, ''),
        langkah_pembelajaran: asString(r.langkah_pembelajaran, ''),
        asesmen: asString(r.asesmen, ''),
        refleksi: asString(r.refleksi, ''),
        created_at: asString(r.created_at, new Date().toISOString()),
      }),
      [...ownerFilter, limit(300)]
    ),
    listCollection<JadwalMengajar>(
      'jadwal_mengajar',
      (id, r) => ({
        id: asString(r.id, id),
        owner_id: asString(r.owner_id, ''),
        semester_id: asString(r.semester_id, ''),
        mapel_id: asString(r.mapel_id, ''),
        kelas_fase_id: asString(r.kelas_fase_id, ''),
        hari: asString(r.hari, 'Senin') as HariBelajar,
        jam_ke: asString(r.jam_ke, '1'),
        waktu_mulai: asString(r.waktu_mulai, ''),
        waktu_selesai: asString(r.waktu_selesai, ''),
        ruang: asString(r.ruang, ''),
      }),
      [...ownerFilter, limit(500)]
    ),
    getSchoolProfile(),
    getLandingConfig(),
  ]);

  minggu_kalender.sort((a, b) => a.minggu_ke_semester - b.minggu_ke_semester);
  atp.sort((a, b) => a.urutan - b.urutan);
  mata_pelajaran.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  kelas_fase.sort((a, b) => a.tingkat - b.tingkat || a.nama_kelas.localeCompare(b.nama_kelas, 'id'));

  return {
    tahun_ajaran,
    semester,
    mata_pelajaran,
    kelas_fase,
    kalender_event,
    minggu_kalender,
    cp,
    tp,
    atp,
    pengaturan_mapel_kelas,
    promes_distribusi,
    rpm_dokumen,
    jadwal_mengajar,
    school_profile,
    landing_config,
  };
}

// --- RECALCULATE MINGGU KALENDER ---
export async function recalculateMingguKalender(
  semester: Semester,
  ownerScope: { readonly uid: string; readonly isAdmin: boolean },
  overrideEvents?: readonly KalenderEvent[]
): Promise<void> {
  const path = 'minggu_kalender';
  try {
    const events =
      overrideEvents ??
      (await listCollection<KalenderEvent>(
        'kalender_event',
        (id, r) => ({
          id: asString(r.id, id),
          semester_id: asString(r.semester_id, ''),
          judul: asString(r.judul, ''),
          tanggal_mulai: asString(r.tanggal_mulai, ''),
          tanggal_selesai: asString(r.tanggal_selesai, ''),
          kategori: asString(r.kategori, 'kegiatan_sekolah') as KalenderKategori,
          is_efektif: asBool(r.is_efektif, false),
        }),
        [where('semester_id', '==', semester.id), limit(300)]
      ));

    const existingWeeks = await listCollection<MingguKalender>(
      'minggu_kalender',
      (id, r) => ({
        id: asString(r.id, id),
        semester_id: asString(r.semester_id, ''),
        bulan: asInt(r.bulan, 1),
        tahun: asInt(r.tahun, 2026),
        minggu_ke_bulan: asInt(r.minggu_ke_bulan, 1),
        minggu_ke_semester: asInt(r.minggu_ke_semester, 1),
        tanggal_mulai: asString(r.tanggal_mulai, ''),
        tanggal_selesai: asString(r.tanggal_selesai, ''),
        hari_sekolah_efektif: asInt(r.hari_sekolah_efektif, 5),
        hari_libur_singkat: asInt(r.hari_libur_singkat, 0),
        is_efektif: asBool(r.is_efektif, true),
        keterangan_tidak_efektif: asNullableString(r.keterangan_tidak_efektif),
      }),
      [where('semester_id', '==', semester.id), limit(100)]
    );

    const newWeeks = generateMingguKalenderForSemester(semester, events);
    const newWeekIds = new Set(newWeeks.map((w) => w.id));
    const effectiveWeekIds = new Set(
      newWeeks.filter((w) => w.is_efektif).map((w) => w.id)
    );
    const staleWeekIds = new Set(
      existingWeeks
        .filter((w) => !newWeekIds.has(w.id) || !effectiveWeekIds.has(w.id))
        .map((w) => w.id)
    );

    const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

    for (const oldWeek of existingWeeks) {
      if (!newWeekIds.has(oldWeek.id)) {
        ops.push((b) => b.delete(doc(db, 'minggu_kalender', oldWeek.id)));
      }
    }

    for (const wk of newWeeks) {
      ops.push((b) =>
        b.set(doc(db, 'minggu_kalender', wk.id), {
          id: wk.id,
          semester_id: wk.semester_id,
          bulan: wk.bulan,
          tahun: wk.tahun,
          minggu_ke_bulan: wk.minggu_ke_bulan,
          minggu_ke_semester: wk.minggu_ke_semester,
          tanggal_mulai: wk.tanggal_mulai,
          tanggal_selesai: wk.tanggal_selesai,
          hari_sekolah_efektif: wk.hari_sekolah_efektif,
          hari_libur_singkat: wk.hari_libur_singkat,
          is_efektif: wk.is_efektif,
          keterangan_tidak_efektif: wk.keterangan_tidak_efektif,
          updatedAt: serverTimestamp(),
        })
      );
    }

    if (staleWeekIds.size > 0) {
      const promesFilter = ownerScope.isAdmin
        ? [limit(500)]
        : [where('owner_id', '==', ownerScope.uid), limit(500)];
      const existingPromes = await listCollection<PromesDistribusi>(
        'promes_distribusi',
        (id, r) => ({
          id: asString(r.id, id),
          owner_id: asString(r.owner_id, ''),
          atp_id: asString(r.atp_id, ''),
          minggu_kalender_id: asString(r.minggu_kalender_id, ''),
          jp_digunakan: asInt(r.jp_digunakan, 1),
        }),
        promesFilter
      );
      for (const p of existingPromes) {
        if (staleWeekIds.has(p.minggu_kalender_id)) {
          ops.push((b) => b.delete(doc(db, 'promes_distribusi', p.id)));
        }
      }
    }

    await commitInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- MASTER DATA ---
export async function createTahunAjaran(input: {
  readonly nama: string;
  readonly is_active: boolean;
}): Promise<TahunAjaran> {
  const id = makeId('ta');
  const payload = {
    id,
    nama: clip(input.nama, 30),
    is_active: Boolean(input.is_active),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tahun_ajaran', id), payload);
    return { id, nama: payload.nama, is_active: payload.is_active };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tahun_ajaran/${id}`);
  }
}

export async function createSemester(
  input: {
    readonly tahun_ajaran_id: string;
    readonly jenis: SemesterJenis;
    readonly tanggal_mulai: string;
    readonly tanggal_selesai: string;
  },
  ownerScope: { readonly uid: string; readonly isAdmin: boolean }
): Promise<Semester> {
  if (!isValidIsoDate(input.tanggal_mulai) || !isValidIsoDate(input.tanggal_selesai)) {
    throw new Error('Format tanggal semester harus YYYY-MM-DD.');
  }
  if (input.tanggal_selesai < input.tanggal_mulai) {
    throw new Error('Tanggal selesai semester harus setelah tanggal mulai.');
  }
  const id = makeId('sem');
  const semester: Semester = {
    id,
    tahun_ajaran_id: input.tahun_ajaran_id,
    jenis: input.jenis,
    tanggal_mulai: input.tanggal_mulai,
    tanggal_selesai: input.tanggal_selesai,
  };
  try {
    await setDoc(doc(db, 'semester', id), {
      ...semester,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recalculateMingguKalender(semester, ownerScope, []);
    return semester;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `semester/${id}`);
  }
}

export async function deleteTahunAjaranCascade(
  id: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  const semIds = new Set(
    snapshot.semester.filter((s) => s.tahun_ajaran_id === id).map((s) => s.id)
  );
  const eventIds = snapshot.kalender_event
    .filter((e) => semIds.has(e.semester_id))
    .map((e) => e.id);
  const weekIds = snapshot.minggu_kalender
    .filter((w) => semIds.has(w.semester_id))
    .map((w) => w.id);

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [
    ...eventIds.map((eid) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'kalender_event', eid))),
    ...weekIds.map((wid) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'minggu_kalender', wid))),
    ...Array.from(semIds).map((sid) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'semester', sid))),
    (b) => b.delete(doc(db, 'tahun_ajaran', id)),
  ];
  try {
    await commitInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tahun_ajaran/${id}`);
  }
}

export async function deleteSemesterCascade(
  id: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  const eventIds = snapshot.kalender_event
    .filter((e) => e.semester_id === id)
    .map((e) => e.id);
  const weekIds = snapshot.minggu_kalender
    .filter((w) => w.semester_id === id)
    .map((w) => w.id);

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [
    ...eventIds.map((eid) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'kalender_event', eid))),
    ...weekIds.map((wid) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'minggu_kalender', wid))),
    (b) => b.delete(doc(db, 'semester', id)),
  ];
  try {
    await commitInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `semester/${id}`);
  }
}

export async function createMataPelajaran(input: {
  readonly kode: string;
  readonly nama: string;
}): Promise<MataPelajaran> {
  const id = makeId('mpl');
  const kode = clip(input.kode.toUpperCase(), 20);
  const nama = clip(input.nama, 100);
  try {
    await setDoc(doc(db, 'mata_pelajaran', id), {
      id,
      kode,
      nama,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, kode, nama };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `mata_pelajaran/${id}`);
  }
}

export async function deleteMataPelajaran(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'mata_pelajaran', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `mata_pelajaran/${id}`);
  }
}

export async function createKelasFase(input: {
  readonly fase: FaseKurikulum;
  readonly tingkat: number;
  readonly nama_kelas: string;
}): Promise<KelasFase> {
  const id = makeId('kls');
  const tingkat = Math.min(12, Math.max(1, Math.trunc(input.tingkat)));
  const nama_kelas = clip(input.nama_kelas, 60);
  try {
    await setDoc(doc(db, 'kelas_fase', id), {
      id,
      fase: input.fase,
      tingkat,
      nama_kelas,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, fase: input.fase, tingkat, nama_kelas };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `kelas_fase/${id}`);
  }
}

export async function deleteKelasFase(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'kelas_fase', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `kelas_fase/${id}`);
  }
}

export async function initSmpStructure(
  existingSnapshot: WorkspaceSnapshot,
  adminUid: string
): Promise<{ readonly createdMapel: number; readonly createdKelas: number; readonly createdTahun: boolean }> {
  const defaultMapel: readonly { kode: string; nama: string }[] = [
    { kode: 'PAI', nama: 'Pendidikan Agama dan Budi Pekerti' },
    { kode: 'PPKN', nama: 'Pendidikan Pancasila' },
    { kode: 'BIN', nama: 'Bahasa Indonesia' },
    { kode: 'MTK', nama: 'Matematika' },
    { kode: 'IPA', nama: 'Ilmu Pengetahuan Alam (IPA)' },
    { kode: 'IPS', nama: 'Ilmu Pengetahuan Sosial (IPS)' },
    { kode: 'BIG', nama: 'Bahasa Inggris' },
    { kode: 'PJOK', nama: 'PJOK' },
    { kode: 'INF', nama: 'Informatika' },
    { kode: 'SBD', nama: 'Seni Budaya dan Prakarya' },
  ];
  const defaultKelas: readonly { fase: FaseKurikulum; tingkat: number; nama_kelas: string }[] = [
    { fase: 'D', tingkat: 7, nama_kelas: 'Kelas 7' },
    { fase: 'D', tingkat: 8, nama_kelas: 'Kelas 8' },
    { fase: 'D', tingkat: 9, nama_kelas: 'Kelas 9' },
  ];

  const existingCodes = new Set(existingSnapshot.mata_pelajaran.map((m) => m.kode.toUpperCase()));
  const existingKelas = new Set(
    existingSnapshot.kelas_fase.map((k) => k.nama_kelas.trim().toLowerCase())
  );

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  let createdMapel = 0;
  let createdKelas = 0;
  let createdTahun = false;
  const newSemesters: Semester[] = [];

  if (existingSnapshot.tahun_ajaran.length === 0) {
    const year = new Date().getFullYear();
    const taId = makeId('ta');
    ops.push((b) =>
      b.set(doc(db, 'tahun_ajaran', taId), {
        id: taId,
        nama: `${year}/${year + 1}`,
        is_active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const semGanjil: Semester = {
      id: makeId('sem'),
      tahun_ajaran_id: taId,
      jenis: 'ganjil',
      tanggal_mulai: `${year}-07-01`,
      tanggal_selesai: `${year}-12-31`,
    };
    const semGenap: Semester = {
      id: makeId('sem'),
      tahun_ajaran_id: taId,
      jenis: 'genap',
      tanggal_mulai: `${year + 1}-01-01`,
      tanggal_selesai: `${year + 1}-06-30`,
    };
    for (const sem of [semGanjil, semGenap]) {
      newSemesters.push(sem);
      ops.push((b) =>
        b.set(doc(db, 'semester', sem.id), {
          ...sem,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    createdTahun = true;
  }

  for (const m of defaultMapel) {
    if (!existingCodes.has(m.kode)) {
      const id = makeId('mpl');
      ops.push((b) =>
        b.set(doc(db, 'mata_pelajaran', id), {
          id,
          kode: m.kode,
          nama: m.nama,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      createdMapel += 1;
    }
  }

  for (const k of defaultKelas) {
    if (!existingKelas.has(k.nama_kelas.toLowerCase())) {
      const id = makeId('kls');
      ops.push((b) =>
        b.set(doc(db, 'kelas_fase', id), {
          id,
          fase: k.fase,
          tingkat: k.tingkat,
          nama_kelas: k.nama_kelas,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      createdKelas += 1;
    }
  }

  try {
    if (ops.length > 0) {
      await commitInChunks(ops);
    }
    for (const sem of newSemesters) {
      await recalculateMingguKalender(sem, { uid: adminUid, isAdmin: true }, []);
    }
    return { createdMapel, createdKelas, createdTahun };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'master_init_smp');
  }
}

// --- KALENDER EVENT ---
export async function createKalenderEvent(
  input: Omit<KalenderEvent, 'id'>,
  semester: Semester,
  ownerScope: { readonly uid: string; readonly isAdmin: boolean }
): Promise<KalenderEvent> {
  if (!isValidIsoDate(input.tanggal_mulai) || !isValidIsoDate(input.tanggal_selesai)) {
    throw new Error('Format tanggal kegiatan harus YYYY-MM-DD.');
  }
  const id = makeId('kev');
  const event: KalenderEvent = {
    id,
    semester_id: input.semester_id,
    judul: clip(input.judul, 140),
    tanggal_mulai: input.tanggal_mulai,
    tanggal_selesai: input.tanggal_selesai,
    kategori: input.kategori,
    is_efektif: Boolean(input.is_efektif),
  };
  try {
    await setDoc(doc(db, 'kalender_event', id), {
      ...event,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recalculateMingguKalender(semester, ownerScope);
    return event;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `kalender_event/${id}`);
  }
}

export async function createBulkKalenderEvents(
  semester: Semester,
  events: readonly Omit<KalenderEvent, 'id' | 'semester_id'>[],
  ownerScope: { readonly uid: string; readonly isAdmin: boolean }
): Promise<number> {
  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const ev of events) {
    if (!isValidIsoDate(ev.tanggal_mulai) || !isValidIsoDate(ev.tanggal_selesai)) continue;
    if (ev.tanggal_selesai < ev.tanggal_mulai) continue;
    const id = makeId('kev');
    ops.push((b) =>
      b.set(doc(db, 'kalender_event', id), {
        id,
        semester_id: semester.id,
        judul: clip(ev.judul, 140),
        tanggal_mulai: ev.tanggal_mulai,
        tanggal_selesai: ev.tanggal_selesai,
        kategori: ev.kategori,
        is_efektif: Boolean(ev.is_efektif),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }
  try {
    if (ops.length > 0) {
      await commitInChunks(ops);
      await recalculateMingguKalender(semester, ownerScope);
    }
    return ops.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'kalender_event');
  }
}

export async function deleteKalenderEvent(
  eventId: string,
  semester: Semester | undefined,
  ownerScope: { readonly uid: string; readonly isAdmin: boolean }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'kalender_event', eventId));
    if (semester) {
      await recalculateMingguKalender(semester, ownerScope);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `kalender_event/${eventId}`);
  }
}

// --- CP, TP, ATP ---
export async function createCp(
  ownerId: string,
  input: {
    readonly mapel_id: string;
    readonly fase: FaseKurikulum;
    readonly elemen: string;
    readonly materi_esensial: string;
    readonly deskripsi: string;
  }
): Promise<CapaianPembelajaran> {
  const id = makeId('cp');
  const record: CapaianPembelajaran = {
    id,
    owner_id: ownerId,
    mapel_id: input.mapel_id,
    fase: input.fase,
    elemen: clip(input.elemen, 140),
    materi_esensial: clip(input.materi_esensial, 600),
    deskripsi: clip(input.deskripsi, 4000),
  };
  try {
    await setDoc(doc(db, 'cp', id), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `cp/${id}`);
  }
}

export async function deleteCpCascade(
  cpId: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  const tpIds = new Set(snapshot.tp.filter((t) => t.cp_id === cpId).map((t) => t.id));
  const atpIds = new Set(snapshot.atp.filter((a) => tpIds.has(a.tp_id)).map((a) => a.id));
  const promesIds = snapshot.promes_distribusi
    .filter((p) => atpIds.has(p.atp_id))
    .map((p) => p.id);

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [
    ...promesIds.map((id) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'promes_distribusi', id))),
    ...Array.from(atpIds).map((id) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'atp', id))),
    ...Array.from(tpIds).map((id) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'tp', id))),
    (b) => b.delete(doc(db, 'cp', cpId)),
  ];

  try {
    await commitInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `cp/${cpId}`);
  }
}

export async function createTp(
  ownerId: string,
  input: {
    readonly cp_id: string;
    readonly kode_tp: string;
    readonly kompetensi: string;
    readonly lingkup_materi: string;
    readonly deskripsi_lengkap: string;
  }
): Promise<TujuanPembelajaran> {
  const id = makeId('tp');
  const record: TujuanPembelajaran = {
    id,
    owner_id: ownerId,
    cp_id: input.cp_id,
    kode_tp: clip(input.kode_tp, 30),
    kompetensi: clip(input.kompetensi, 120),
    lingkup_materi: clip(input.lingkup_materi, 200),
    deskripsi_lengkap: clip(input.deskripsi_lengkap, 2000),
  };
  try {
    await setDoc(doc(db, 'tp', id), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tp/${id}`);
  }
}

export async function deleteTpCascade(
  tpId: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  const atpIds = new Set(snapshot.atp.filter((a) => a.tp_id === tpId).map((a) => a.id));
  const promesIds = snapshot.promes_distribusi
    .filter((p) => atpIds.has(p.atp_id))
    .map((p) => p.id);

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [
    ...promesIds.map((id) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'promes_distribusi', id))),
    ...Array.from(atpIds).map((id) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'atp', id))),
    (b) => b.delete(doc(db, 'tp', tpId)),
  ];
  try {
    await commitInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tp/${tpId}`);
  }
}

export async function saveAtpBatch(
  ownerId: string,
  input: {
    readonly tahun_ajaran_id: string;
    readonly kelas_fase_id: string;
    readonly semester_id: string;
    readonly items: readonly {
      readonly tp_id: string;
      readonly urutan: number;
      readonly alokasi_jp: number;
      readonly catatan_alur: string;
    }[];
  },
  existingAtp: readonly AlurTujuanPembelajaran[]
): Promise<void> {
  const existingMap = new Map<string, AlurTujuanPembelajaran>();
  for (const a of existingAtp) {
    if (
      a.owner_id === ownerId &&
      a.kelas_fase_id === input.kelas_fase_id &&
      a.semester_id === input.semester_id
    ) {
      existingMap.set(a.tp_id, a);
    }
  }

  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const item of input.items) {
    const urutan = Math.min(200, Math.max(1, Math.trunc(item.urutan)));
    const alokasi_jp = Math.min(200, Math.max(1, Math.trunc(item.alokasi_jp)));
    const catatan_alur = clip(item.catatan_alur, 1000);
    const found = existingMap.get(item.tp_id);
    if (found) {
      ops.push((b) =>
        b.update(doc(db, 'atp', found.id), {
          tahun_ajaran_id: input.tahun_ajaran_id,
          kelas_fase_id: input.kelas_fase_id,
          semester_id: input.semester_id,
          urutan,
          alokasi_jp,
          catatan_alur,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      const id = makeId('atp');
      ops.push((b) =>
        b.set(doc(db, 'atp', id), {
          id,
          owner_id: ownerId,
          tp_id: item.tp_id,
          tahun_ajaran_id: input.tahun_ajaran_id,
          kelas_fase_id: input.kelas_fase_id,
          semester_id: input.semester_id,
          urutan,
          alokasi_jp,
          catatan_alur,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
  }
  try {
    await commitInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'atp');
  }
}

export async function deleteAtpCascade(
  atpId: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  const promesIds = snapshot.promes_distribusi
    .filter((p) => p.atp_id === atpId)
    .map((p) => p.id);
  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [
    ...promesIds.map((id) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'promes_distribusi', id))),
    (b) => b.delete(doc(db, 'atp', atpId)),
  ];
  try {
    await commitInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `atp/${atpId}`);
  }
}

// --- PENGATURAN JP & PROMES ---
export async function upsertPengaturanJp(
  ownerId: string,
  input: {
    readonly mapel_id: string;
    readonly kelas_fase_id: string;
    readonly semester_id: string;
    readonly jp_per_minggu: number;
  },
  existingList: readonly PengaturanMapelKelas[]
): Promise<void> {
  const jp = Math.min(40, Math.max(1, Math.trunc(input.jp_per_minggu)));
  const found = existingList.find(
    (p) =>
      p.owner_id === ownerId &&
      p.mapel_id === input.mapel_id &&
      p.kelas_fase_id === input.kelas_fase_id &&
      p.semester_id === input.semester_id
  );
  try {
    if (found) {
      await updateDoc(doc(db, 'pengaturan_mapel_kelas', found.id), {
        jp_per_minggu: jp,
        updatedAt: serverTimestamp(),
      });
    } else {
      const id = makeId('pjp');
      await setDoc(doc(db, 'pengaturan_mapel_kelas', id), {
        id,
        owner_id: ownerId,
        mapel_id: input.mapel_id,
        kelas_fase_id: input.kelas_fase_id,
        semester_id: input.semester_id,
        jp_per_minggu: jp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'pengaturan_mapel_kelas');
  }
}

export async function upsertPromesCell(
  ownerId: string,
  input: {
    readonly atp_id: string;
    readonly minggu_kalender_id: string;
    readonly jp_digunakan: number;
  },
  existingPromes: readonly PromesDistribusi[]
): Promise<void> {
  const found = existingPromes.find(
    (p) =>
      p.owner_id === ownerId &&
      p.atp_id === input.atp_id &&
      p.minggu_kalender_id === input.minggu_kalender_id
  );
  try {
    if (input.jp_digunakan <= 0) {
      if (found) {
        await deleteDoc(doc(db, 'promes_distribusi', found.id));
      }
      return;
    }
    const jp = Math.min(40, Math.max(1, Math.trunc(input.jp_digunakan)));
    if (found) {
      await updateDoc(doc(db, 'promes_distribusi', found.id), {
        jp_digunakan: jp,
        updatedAt: serverTimestamp(),
      });
    } else {
      const id = makeId('prm');
      await setDoc(doc(db, 'promes_distribusi', id), {
        id,
        owner_id: ownerId,
        atp_id: input.atp_id,
        minggu_kalender_id: input.minggu_kalender_id,
        jp_digunakan: jp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'promes_distribusi');
  }
}

export async function autoFillPromesDistribution(
  ownerId: string,
  input: {
    readonly atpList: readonly AlurTujuanPembelajaran[];
    readonly effectiveWeeks: readonly MingguKalender[];
    readonly jpPerMinggu: number;
    readonly existingPromes: readonly PromesDistribusi[];
  }
): Promise<void> {
  const atpIds = new Set(input.atpList.map((a) => a.id));
  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

  for (const old of input.existingPromes) {
    if (old.owner_id === ownerId && atpIds.has(old.atp_id)) {
      ops.push((b) => b.delete(doc(db, 'promes_distribusi', old.id)));
    }
  }

  let weekIndex = 0;
  let remainingInWeek = input.jpPerMinggu;

  for (const atp of input.atpList) {
    let remainingForAtp = atp.alokasi_jp;
    while (remainingForAtp > 0 && weekIndex < input.effectiveWeeks.length) {
      const week = input.effectiveWeeks[weekIndex];
      if (!week) break;
      const take = Math.min(remainingForAtp, remainingInWeek);
      if (take > 0) {
        const id = makeId('prm');
        ops.push((b) =>
          b.set(doc(db, 'promes_distribusi', id), {
            id,
            owner_id: ownerId,
            atp_id: atp.id,
            minggu_kalender_id: week.id,
            jp_digunakan: take,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        remainingForAtp -= take;
        remainingInWeek -= take;
      }
      if (remainingInWeek <= 0) {
        weekIndex += 1;
        remainingInWeek = input.jpPerMinggu;
      }
    }
  }

  try {
    await commitInChunks(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'promes_distribusi');
  }
}

// --- RPM DOKUMEN ---
export async function createRpmDokumen(
  ownerId: string,
  input: Omit<RpmDokumen, 'id' | 'owner_id' | 'created_at'>
): Promise<RpmDokumen> {
  const id = makeId('rpm');
  const created_at = new Date().toISOString();
  const record: RpmDokumen = {
    id,
    owner_id: ownerId,
    atp_id: input.atp_id || null,
    mapel_id: input.mapel_id,
    kelas_fase_id: input.kelas_fase_id,
    semester_id: input.semester_id,
    judul: clip(input.judul, 200),
    model_pembelajaran: clip(input.model_pembelajaran, 160),
    alokasi_waktu: clip(input.alokasi_waktu, 80),
    tujuan_pembelajaran: clip(input.tujuan_pembelajaran, 4000),
    langkah_pembelajaran: clip(input.langkah_pembelajaran, 8000),
    asesmen: clip(input.asesmen, 4000),
    refleksi: clip(input.refleksi, 3000),
    created_at,
  };
  try {
    await setDoc(doc(db, 'rpm_dokumen', id), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rpm_dokumen/${id}`);
  }
}

export async function deleteRpmDokumen(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'rpm_dokumen', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rpm_dokumen/${id}`);
  }
}

// --- JADWAL MENGAJAR ---
export async function createJadwalMengajar(
  ownerId: string,
  input: Omit<JadwalMengajar, 'id' | 'owner_id'>
): Promise<JadwalMengajar> {
  const id = makeId('jdw');
  const record: JadwalMengajar = {
    id,
    owner_id: ownerId,
    semester_id: input.semester_id,
    mapel_id: input.mapel_id,
    kelas_fase_id: input.kelas_fase_id,
    hari: input.hari,
    jam_ke: clip(input.jam_ke, 20),
    waktu_mulai: clip(input.waktu_mulai, 10),
    waktu_selesai: clip(input.waktu_selesai, 10),
    ruang: clip(input.ruang, 60),
  };
  try {
    await setDoc(doc(db, 'jadwal_mengajar', id), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `jadwal_mengajar/${id}`);
  }
}

export async function createBulkJadwalMengajar(
  ownerId: string,
  items: readonly Omit<JadwalMengajar, 'id' | 'owner_id'>[]
): Promise<number> {
  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const item of items) {
    const id = makeId('jdw');
    ops.push((b) =>
      b.set(doc(db, 'jadwal_mengajar', id), {
        id,
        owner_id: ownerId,
        semester_id: item.semester_id,
        mapel_id: item.mapel_id,
        kelas_fase_id: item.kelas_fase_id,
        hari: item.hari,
        jam_ke: clip(item.jam_ke, 20),
        waktu_mulai: clip(item.waktu_mulai, 10),
        waktu_selesai: clip(item.waktu_selesai, 10),
        ruang: clip(item.ruang, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }
  try {
    await commitInChunks(ops);
    return ops.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'jadwal_mengajar');
  }
}

export async function deleteJadwalMengajar(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'jadwal_mengajar', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `jadwal_mengajar/${id}`);
  }
}
