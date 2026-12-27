import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  createSession,
  extractBearerToken,
  getSessionUserId,
  hashPassword,
  revokeAllUserSessions,
  revokeSession,
  safeStringEqual,
  verifyPassword,
} from './server/auth.ts';
import { isValidIsoDate } from './server/calendarUtils.ts';
import { callDeepSeek, getAiStatus, sanitizeParsedCalendarEvents } from './server/deepseek.ts';
import {
  extractTextFromUploadedFile,
  normalizeImportedHari,
  parseScheduleFile,
} from './server/fileParser.ts';
import {
  buildWorkspaceSnapshot,
  generateId,
  getDb,
  recalculateMingguKalender,
  sanitizeLandingConfig,
  saveDb,
  toPublicUser,
  type StoredUser,
} from './server/store.ts';
import {
  DEFAULT_LANDING_CONFIG,
  type FaseKurikulum,
  type HariBelajar,
  type KalenderKategori,
  type PublicUser,
  type SemesterJenis,
  type UserStatus,
} from './src/types/domain.ts';

interface AuthenticatedRequest extends Request {
  currentUser?: PublicUser;
}

const VALID_FASE = new Set<FaseKurikulum>(['A', 'B', 'C', 'D', 'E', 'F']);
const VALID_SEMESTER = new Set<SemesterJenis>(['ganjil', 'genap']);
const VALID_KATEGORI = new Set<KalenderKategori>([
  'libur_nasional',
  'libur_semester',
  'asesmen',
  'kegiatan_sekolah',
]);
const VALID_HARI = new Set<HariBelajar>([
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
]);
const VALID_USER_STATUS = new Set<UserStatus>(['pending', 'approved', 'rejected']);

function envAdminCredentials(): { email: string; password: string } | null {
  const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  if (email.length > 0 && password.length >= 8) {
    return { email, password };
  }
  return null;
}

function getEnvAdminUser(): PublicUser {
  const creds = envAdminCredentials();
  return {
    id: 'usr_env_admin',
    name: 'Administrator Utama',
    email: creds?.email ?? 'admin@local',
    nip: '',
    mata_pelajaran_utama: 'Administrator',
    role: 'admin',
    status: 'approved',
    rejection_reason: null,
    created_at: new Date().toISOString(),
    approved_at: new Date().toISOString(),
  };
}

function resolveUserById(userId: string): PublicUser | null {
  if (userId === 'usr_env_admin' && envAdminCredentials()) {
    return getEnvAdminUser();
  }
  const db = getDb();
  const found = db.users.find((u) => u.id === userId);
  return found ? toPublicUser(found) : null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);
  const userId = getSessionUserId(token);
  if (!userId) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  const user = resolveUserById(userId);
  if (!user) {
    res.status(401).json({ error: 'Sesi tidak valid. Silakan masuk ulang.' });
    return;
  }
  req.currentUser = user;
  next();
}

function requireApproved(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    const user = req.currentUser;
    if (!user || (user.role !== 'admin' && user.status !== 'approved')) {
      res.status(403).json({
        error: 'Akun Anda belum disetujui oleh Admin. Mohon tunggu persetujuan.',
      });
      return;
    }
    next();
  });
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.currentUser || req.currentUser.role !== 'admin') {
      res.status(403).json({ error: 'Akses khusus Admin.' });
      return;
    }
    next();
  });
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 150;
}

function positiveInt(value: unknown, min: number, max: number): number | null {
  const num = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(num) || !Number.isInteger(num)) return null;
  if (num < min || num > max) return null;
  return num;
}

function canMutateOwned(user: PublicUser, ownerId: string): boolean {
  return user.role === 'admin' || user.id === ownerId;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // Header keamanan dasar tanpa merusak embedding iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // --- PUBLIC LANDING CONFIG (Branding halaman Login/Daftar) ---
  app.get('/api/public/landing-config', (_req, res) => {
    const db = getDb();
    res.json({ landing_config: db.landing_config });
  });

  // --- AUTH & FIRST-RUN ADMIN SETUP ---
  app.get('/api/auth/setup-status', (_req, res) => {
    const db = getDb();
    const envAdminConfigured = envAdminCredentials() !== null;
    const hasSavedAdmin = db.users.some((u) => u.role === 'admin');
    res.json({
      needsAdminSetup: !envAdminConfigured && !hasSavedAdmin,
      envAdminConfigured,
    });
  });

  app.post('/api/auth/setup-admin', (req, res) => {
    const db = getDb();
    if (envAdminCredentials() || db.users.some((u) => u.role === 'admin')) {
      res.status(409).json({ error: 'Akun Admin sudah dikonfigurasi.' });
      return;
    }

    const name = cleanText(req.body?.name, 100);
    const email = cleanText(req.body?.email, 150).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Nama Admin minimal 2 karakter.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password minimal 8 karakter.' });
      return;
    }

    const now = new Date().toISOString();
    const adminUser: StoredUser = {
      id: generateId('usr'),
      name,
      email,
      nip: cleanText(req.body?.nip, 40),
      mata_pelajaran_utama: 'Administrator',
      password_hash: hashPassword(password),
      role: 'admin',
      status: 'approved',
      rejection_reason: null,
      created_at: now,
      approved_at: now,
      approved_by: 'first-run-setup',
    };

    db.users.push(adminUser);
    saveDb(db);

    const token = createSession(adminUser.id);
    res.status(201).json({ token, user: toPublicUser(adminUser) });
  });

  app.post('/api/auth/register', (req, res) => {
    const name = cleanText(req.body?.name, 100);
    const email = cleanText(req.body?.email, 150).toLowerCase();
    const nip = cleanText(req.body?.nip, 40);
    const mapel = cleanText(req.body?.mata_pelajaran_utama, 100);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password minimal 8 karakter.' });
      return;
    }

    const db = getDb();
    const envAdmin = envAdminCredentials();
    if (
      (envAdmin && envAdmin.email === email) ||
      db.users.some((u) => u.email.toLowerCase() === email)
    ) {
      res.status(409).json({ error: 'Email sudah terdaftar. Silakan gunakan email lain.' });
      return;
    }

    const newTeacher: StoredUser = {
      id: generateId('usr'),
      name,
      email,
      nip,
      mata_pelajaran_utama: mapel || 'Umum',
      password_hash: hashPassword(password),
      role: 'guru',
      status: 'pending',
      rejection_reason: null,
      created_at: new Date().toISOString(),
      approved_at: null,
      approved_by: null,
    };

    db.users.push(newTeacher);
    saveDb(db);

    res.status(201).json({
      message:
        'Pendaftaran berhasil dikirim. Akun Anda menunggu persetujuan Admin sebelum dapat digunakan.',
      user: toPublicUser(newTeacher),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = cleanText(req.body?.email, 150).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || password.length === 0) {
      res.status(400).json({ error: 'Email dan password wajib diisi.' });
      return;
    }

    // Prioritaskan Admin dari environment variable jika dikonfigurasi
    const envAdmin = envAdminCredentials();
    if (envAdmin && safeStringEqual(email, envAdmin.email)) {
      if (safeStringEqual(password, envAdmin.password)) {
        const user = getEnvAdminUser();
        const token = createSession(user.id);
        res.json({ token, user });
        return;
      }
      res.status(401).json({ error: 'Email atau password salah.' });
      return;
    }

    const db = getDb();
    const found = db.users.find((u) => u.email.toLowerCase() === email);
    if (!found || !verifyPassword(password, found.password_hash)) {
      res.status(401).json({ error: 'Email atau password salah.' });
      return;
    }

    const token = createSession(found.id);
    res.json({ token, user: toPublicUser(found) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.currentUser });
  });

  app.post('/api/auth/logout', (req, res) => {
    revokeSession(extractBearerToken(req.headers.authorization));
    res.json({ ok: true });
  });

  // --- ADMIN: PERSETUJUAN GURU ---
  app.get('/api/admin/users', requireAdmin, (_req, res) => {
    const db = getDb();
    const sorted = [...db.users]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(toPublicUser);
    res.json({ users: sorted });
  });

  app.patch('/api/admin/users/:id/status', requireAdmin, (req: AuthenticatedRequest, res) => {
    const targetId = req.params.id ?? '';
    const statusRaw = cleanText(req.body?.status, 20) as UserStatus;
    const reason = cleanText(req.body?.rejection_reason, 250);

    if (!VALID_USER_STATUS.has(statusRaw)) {
      res.status(400).json({ error: 'Status tidak valid.' });
      return;
    }

    const db = getDb();
    const target = db.users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (target.role === 'admin') {
      res.status(400).json({ error: 'Status akun Admin tidak dapat diubah di sini.' });
      return;
    }

    target.status = statusRaw;
    if (statusRaw === 'approved') {
      target.approved_at = new Date().toISOString();
      target.approved_by = req.currentUser?.id ?? null;
      target.rejection_reason = null;
    } else if (statusRaw === 'rejected') {
      target.rejection_reason = reason || 'Ditolak oleh Admin.';
      revokeAllUserSessions(target.id);
    } else {
      target.approved_at = null;
      target.approved_by = null;
      target.rejection_reason = null;
      revokeAllUserSessions(target.id);
    }

    saveDb(db);
    res.json({ user: toPublicUser(target) });
  });

  // --- ADMIN: KELOLA HALAMAN DEPAN (LOGIN / DAFTAR) ---
  app.put('/api/admin/landing-config', requireAdmin, (req, res) => {
    const db = getDb();
    db.landing_config = sanitizeLandingConfig(req.body, db.landing_config);
    saveDb(db);
    res.json({ landing_config: db.landing_config });
  });

  app.post('/api/admin/landing-config/reset', requireAdmin, (_req, res) => {
    const db = getDb();
    db.landing_config = {
      ...DEFAULT_LANDING_CONFIG,
      highlights: [...DEFAULT_LANDING_CONFIG.highlights],
    };
    saveDb(db);
    res.json({ landing_config: db.landing_config });
  });

  // --- WORKSPACE SNAPSHOT ---
  app.get('/api/workspace', requireApproved, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.currentUser!;
    res.json({
      workspace: buildWorkspaceSnapshot(db, user),
      ai: getAiStatus(),
    });
  });

  // --- PROFIL SEKOLAH (Admin edit) ---
  app.put('/api/school-profile', requireAdmin, (req, res) => {
    const db = getDb();
    db.school_profile = {
      nama_sekolah: cleanText(req.body?.nama_sekolah, 160),
      npsn: cleanText(req.body?.npsn, 20),
      alamat: cleanText(req.body?.alamat, 240),
      kepala_sekolah: cleanText(req.body?.kepala_sekolah, 120),
      nip_kepala_sekolah: cleanText(req.body?.nip_kepala_sekolah, 40),
      kota_ttd: cleanText(req.body?.kota_ttd, 80),
      tanggal_ttd: cleanText(req.body?.tanggal_ttd, 40),
    };
    saveDb(db);
    res.json({ school_profile: db.school_profile });
  });

  // --- MASTER DATA (Admin CRUD) ---
  app.post('/api/master/tahun-ajaran', requireAdmin, (req, res) => {
    const nama = cleanText(req.body?.nama, 30);
    const isActive = Boolean(req.body?.is_active);
    if (nama.length < 4) {
      res.status(400).json({ error: 'Nama tahun ajaran wajib diisi (contoh: 2026/2027).' });
      return;
    }
    const db = getDb();
    if (isActive) {
      db.tahun_ajaran = db.tahun_ajaran.map((t) => ({ ...t, is_active: false }));
    }
    const record = { id: generateId('ta'), nama, is_active: isActive || db.tahun_ajaran.length === 0 };
    db.tahun_ajaran.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.delete('/api/master/tahun-ajaran/:id', requireAdmin, (req, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    db.tahun_ajaran = db.tahun_ajaran.filter((t) => t.id !== id);
    const removedSemIds = new Set(
      db.semester.filter((s) => s.tahun_ajaran_id === id).map((s) => s.id)
    );
    db.semester = db.semester.filter((s) => s.tahun_ajaran_id !== id);
    db.kalender_event = db.kalender_event.filter((e) => !removedSemIds.has(e.semester_id));
    db.minggu_kalender = db.minggu_kalender.filter((w) => !removedSemIds.has(w.semester_id));
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/master/semester', requireAdmin, (req, res) => {
    const tahunAjaranId = cleanText(req.body?.tahun_ajaran_id, 60);
    const jenis = cleanText(req.body?.jenis, 10) as SemesterJenis;
    const tanggalMulai = cleanText(req.body?.tanggal_mulai, 10);
    const tanggalSelesai = cleanText(req.body?.tanggal_selesai, 10);

    const db = getDb();
    if (!db.tahun_ajaran.some((t) => t.id === tahunAjaranId)) {
      res.status(400).json({ error: 'Tahun ajaran tidak ditemukan.' });
      return;
    }
    if (!VALID_SEMESTER.has(jenis)) {
      res.status(400).json({ error: 'Jenis semester harus ganjil atau genap.' });
      return;
    }
    if (!isValidIsoDate(tanggalMulai) || !isValidIsoDate(tanggalSelesai)) {
      res.status(400).json({ error: 'Tanggal mulai dan selesai harus format YYYY-MM-DD.' });
      return;
    }
    if (tanggalSelesai < tanggalMulai) {
      res.status(400).json({ error: 'Tanggal selesai tidak boleh sebelum tanggal mulai.' });
      return;
    }

    const record = {
      id: generateId('sem'),
      tahun_ajaran_id: tahunAjaranId,
      jenis,
      tanggal_mulai: tanggalMulai,
      tanggal_selesai: tanggalSelesai,
    };
    db.semester.push(record);
    recalculateMingguKalender(db, record.id);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.delete('/api/master/semester/:id', requireAdmin, (req, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    db.semester = db.semester.filter((s) => s.id !== id);
    db.kalender_event = db.kalender_event.filter((e) => e.semester_id !== id);
    db.minggu_kalender = db.minggu_kalender.filter((w) => w.semester_id !== id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/master/mata-pelajaran', requireApproved, (req, res) => {
    const kode = cleanText(req.body?.kode, 20).toUpperCase();
    const nama = cleanText(req.body?.nama, 100);
    if (!kode || !nama) {
      res.status(400).json({ error: 'Kode dan nama mata pelajaran wajib diisi.' });
      return;
    }
    const db = getDb();
    const duplicate = db.mata_pelajaran.find(
      (m) => m.kode.toUpperCase() === kode || m.nama.toLowerCase() === nama.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({
        error: `Mata pelajaran "${duplicate.kode} — ${duplicate.nama}" sudah ada.`,
      });
      return;
    }
    const record = { id: generateId('mpl'), kode, nama };
    db.mata_pelajaran.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.delete('/api/master/mata-pelajaran/:id', requireAdmin, (req, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    db.mata_pelajaran = db.mata_pelajaran.filter((m) => m.id !== id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/master/kelas-fase', requireAdmin, (req, res) => {
    const fase = cleanText(req.body?.fase, 2).toUpperCase() as FaseKurikulum;
    const tingkat = positiveInt(req.body?.tingkat, 1, 12);
    const namaKelas = cleanText(req.body?.nama_kelas, 60);

    if (!VALID_FASE.has(fase) || tingkat === null || !namaKelas) {
      res.status(400).json({ error: 'Fase (A–F), tingkat (1–12), dan nama kelas wajib valid.' });
      return;
    }
    const db = getDb();
    const record = { id: generateId('kls'), fase, tingkat, nama_kelas: namaKelas };
    db.kelas_fase.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.delete('/api/master/kelas-fase/:id', requireAdmin, (req, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    db.kelas_fase = db.kelas_fase.filter((k) => k.id !== id);
    saveDb(db);
    res.json({ ok: true });
  });

  // Template struktur kosong opsional (hanya dipicu manual oleh Admin)
  app.post('/api/master/init-smp-structure', requireAdmin, (_req, res) => {
    const db = getDb();
    if (db.tahun_ajaran.length === 0) {
      const taId = generateId('ta');
      db.tahun_ajaran.push({ id: taId, nama: '2026/2027', is_active: true });
      const semGanjil = {
        id: generateId('sem'),
        tahun_ajaran_id: taId,
        jenis: 'ganjil' as const,
        tanggal_mulai: '2026-07-13',
        tanggal_selesai: '2026-12-31',
      };
      const semGenap = {
        id: generateId('sem'),
        tahun_ajaran_id: taId,
        jenis: 'genap' as const,
        tanggal_mulai: '2027-01-04',
        tanggal_selesai: '2027-06-30',
      };
      db.semester.push(semGanjil, semGenap);
      recalculateMingguKalender(db);
    }
    if (db.kelas_fase.length === 0) {
      db.kelas_fase.push(
        { id: generateId('kls'), fase: 'D', tingkat: 7, nama_kelas: 'Kelas 7' },
        { id: generateId('kls'), fase: 'D', tingkat: 8, nama_kelas: 'Kelas 8' },
        { id: generateId('kls'), fase: 'D', tingkat: 9, nama_kelas: 'Kelas 9' }
      );
    }
    if (db.mata_pelajaran.length === 0) {
      db.mata_pelajaran.push(
        { id: generateId('mpl'), kode: 'BIN', nama: 'Bahasa Indonesia' },
        { id: generateId('mpl'), kode: 'MTK', nama: 'Matematika' },
        { id: generateId('mpl'), kode: 'IPA', nama: 'Ilmu Pengetahuan Alam' },
        { id: generateId('mpl'), kode: 'IPS', nama: 'Ilmu Pengetahuan Sosial' },
        { id: generateId('mpl'), kode: 'BIG', nama: 'Bahasa Inggris' },
        { id: generateId('mpl'), kode: 'INF', nama: 'Informatika' }
      );
    }
    saveDb(db);
    res.json({ ok: true });
  });

  // --- KALENDER EVENT & MINGGU EFEKTIF ---
  app.post('/api/kalender-event', requireApproved, (req, res) => {
    const semesterId = cleanText(req.body?.semester_id, 60);
    const judul = cleanText(req.body?.judul, 140);
    const tanggalMulai = cleanText(req.body?.tanggal_mulai, 10);
    const tanggalSelesai = cleanText(req.body?.tanggal_selesai, 10) || tanggalMulai;
    const kategori = cleanText(req.body?.kategori, 30) as KalenderKategori;
    const isEfektif = Boolean(req.body?.is_efektif);

    const db = getDb();
    if (!db.semester.some((s) => s.id === semesterId)) {
      res.status(400).json({ error: 'Semester tidak ditemukan.' });
      return;
    }
    if (!judul) {
      res.status(400).json({ error: 'Judul agenda/libur wajib diisi.' });
      return;
    }
    if (!isValidIsoDate(tanggalMulai) || !isValidIsoDate(tanggalSelesai)) {
      res.status(400).json({ error: 'Format tanggal harus YYYY-MM-DD.' });
      return;
    }
    if (tanggalSelesai < tanggalMulai) {
      res.status(400).json({ error: 'Tanggal selesai tidak boleh sebelum tanggal mulai.' });
      return;
    }
    if (!VALID_KATEGORI.has(kategori)) {
      res.status(400).json({ error: 'Kategori kalender tidak valid.' });
      return;
    }

    const record = {
      id: generateId('ev'),
      semester_id: semesterId,
      judul,
      tanggal_mulai: tanggalMulai,
      tanggal_selesai: tanggalSelesai,
      kategori,
      is_efektif: isEfektif,
    };
    db.kalender_event.push(record);
    recalculateMingguKalender(db, semesterId);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.post('/api/kalender-event/bulk', requireApproved, (req, res) => {
    const semesterId = cleanText(req.body?.semester_id, 60);
    const eventsRaw = req.body?.events;

    const db = getDb();
    if (!db.semester.some((s) => s.id === semesterId)) {
      res.status(400).json({ error: 'Semester tidak ditemukan.' });
      return;
    }
    if (!Array.isArray(eventsRaw) || eventsRaw.length === 0) {
      res.status(400).json({ error: 'Daftar event kosong.' });
      return;
    }

    let added = 0;
    for (const item of eventsRaw.slice(0, 100)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const judul = cleanText(obj.judul, 140);
      const tglMulai = cleanText(obj.tanggal_mulai, 10);
      const tglSelesai = cleanText(obj.tanggal_selesai, 10) || tglMulai;
      const kategori = cleanText(obj.kategori, 30) as KalenderKategori;
      if (
        judul &&
        isValidIsoDate(tglMulai) &&
        isValidIsoDate(tglSelesai) &&
        tglSelesai >= tglMulai &&
        VALID_KATEGORI.has(kategori)
      ) {
        db.kalender_event.push({
          id: generateId('ev'),
          semester_id: semesterId,
          judul,
          tanggal_mulai: tglMulai,
          tanggal_selesai: tglSelesai,
          kategori,
          is_efektif: Boolean(obj.is_efektif),
        });
        added += 1;
      }
    }

    recalculateMingguKalender(db, semesterId);
    saveDb(db);
    res.status(201).json({ added });
  });

  app.delete('/api/kalender-event/:id', requireApproved, (req, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    const target = db.kalender_event.find((e) => e.id === id);
    if (!target) {
      res.status(404).json({ error: 'Event kalender tidak ditemukan.' });
      return;
    }
    db.kalender_event = db.kalender_event.filter((e) => e.id !== id);
    recalculateMingguKalender(db, target.semester_id);
    saveDb(db);
    res.json({ ok: true });
  });

  // --- KURIKULUM: CP, TP, ATP ---
  app.post('/api/cp', requireApproved, (req: AuthenticatedRequest, res) => {
    const mapelId = cleanText(req.body?.mapel_id, 60);
    const fase = cleanText(req.body?.fase, 2).toUpperCase() as FaseKurikulum;
    const elemen = cleanText(req.body?.elemen, 140);
    const materiEsensial = cleanText(req.body?.materi_esensial, 600);
    const deskripsi = cleanText(req.body?.deskripsi, 4000);

    const db = getDb();
    if (!db.mata_pelajaran.some((m) => m.id === mapelId)) {
      res.status(400).json({ error: 'Mata pelajaran tidak ditemukan.' });
      return;
    }
    if (!VALID_FASE.has(fase) || !elemen || !deskripsi) {
      res.status(400).json({ error: 'Fase, Elemen, dan Deskripsi CP wajib diisi.' });
      return;
    }

    const record = {
      id: generateId('cp'),
      owner_id: req.currentUser!.id,
      mapel_id: mapelId,
      fase,
      elemen,
      materi_esensial: materiEsensial,
      deskripsi,
    };
    db.cp.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.delete('/api/cp/:id', requireApproved, (req: AuthenticatedRequest, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    const target = db.cp.find((c) => c.id === id);
    if (!target) {
      res.status(404).json({ error: 'CP tidak ditemukan.' });
      return;
    }
    if (!canMutateOwned(req.currentUser!, target.owner_id)) {
      res.status(403).json({ error: 'Anda tidak berhak menghapus data ini.' });
      return;
    }
    const removedTpIds = new Set(db.tp.filter((t) => t.cp_id === id).map((t) => t.id));
    const removedAtpIds = new Set(
      db.atp.filter((a) => removedTpIds.has(a.tp_id)).map((a) => a.id)
    );
    db.cp = db.cp.filter((c) => c.id !== id);
    db.tp = db.tp.filter((t) => t.cp_id !== id);
    db.atp = db.atp.filter((a) => !removedTpIds.has(a.tp_id));
    db.promes_distribusi = db.promes_distribusi.filter((d) => !removedAtpIds.has(d.atp_id));
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/tp', requireApproved, (req: AuthenticatedRequest, res) => {
    const cpId = cleanText(req.body?.cp_id, 60);
    const kodeTp = cleanText(req.body?.kode_tp, 30);
    const kompetensi = cleanText(req.body?.kompetensi, 120);
    const lingkupMateri = cleanText(req.body?.lingkup_materi, 200);
    const deskripsiLengkap = cleanText(req.body?.deskripsi_lengkap, 2000);

    const db = getDb();
    const cp = db.cp.find((c) => c.id === cpId);
    if (!cp || !canMutateOwned(req.currentUser!, cp.owner_id)) {
      res.status(400).json({ error: 'CP tidak ditemukan atau bukan milik Anda.' });
      return;
    }
    if (!kodeTp || !deskripsiLengkap) {
      res.status(400).json({ error: 'Kode TP dan deskripsi lengkap wajib diisi.' });
      return;
    }

    const record = {
      id: generateId('tp'),
      owner_id: req.currentUser!.id,
      cp_id: cpId,
      kode_tp: kodeTp,
      kompetensi,
      lingkup_materi: lingkupMateri,
      deskripsi_lengkap: deskripsiLengkap,
    };
    db.tp.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.delete('/api/tp/:id', requireApproved, (req: AuthenticatedRequest, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    const target = db.tp.find((t) => t.id === id);
    if (!target) {
      res.status(404).json({ error: 'TP tidak ditemukan.' });
      return;
    }
    if (!canMutateOwned(req.currentUser!, target.owner_id)) {
      res.status(403).json({ error: 'Anda tidak berhak menghapus data ini.' });
      return;
    }
    const removedAtpIds = new Set(db.atp.filter((a) => a.tp_id === id).map((a) => a.id));
    db.tp = db.tp.filter((t) => t.id !== id);
    db.atp = db.atp.filter((a) => a.tp_id !== id);
    db.promes_distribusi = db.promes_distribusi.filter((d) => !removedAtpIds.has(d.atp_id));
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/atp', requireApproved, (req: AuthenticatedRequest, res) => {
    const tpId = cleanText(req.body?.tp_id, 60);
    const tahunAjaranId = cleanText(req.body?.tahun_ajaran_id, 60);
    const kelasFaseId = cleanText(req.body?.kelas_fase_id, 60);
    const semesterId = cleanText(req.body?.semester_id, 60);
    const urutan = positiveInt(req.body?.urutan, 1, 200);
    const alokasiJp = positiveInt(req.body?.alokasi_jp, 1, 200);
    const catatanAlur = cleanText(req.body?.catatan_alur, 1000);

    const db = getDb();
    const tp = db.tp.find((t) => t.id === tpId);
    if (!tp || !canMutateOwned(req.currentUser!, tp.owner_id)) {
      res.status(400).json({ error: 'TP tidak ditemukan atau bukan milik Anda.' });
      return;
    }
    if (
      !db.tahun_ajaran.some((t) => t.id === tahunAjaranId) ||
      !db.kelas_fase.some((k) => k.id === kelasFaseId) ||
      !db.semester.some((s) => s.id === semesterId)
    ) {
      res.status(400).json({ error: 'Master data tahun ajaran / kelas / semester tidak valid.' });
      return;
    }
    if (urutan === null || alokasiJp === null) {
      res.status(400).json({ error: 'Urutan dan alokasi JP harus bilangan bulat positif.' });
      return;
    }

    const record = {
      id: generateId('atp'),
      owner_id: req.currentUser!.id,
      tp_id: tpId,
      tahun_ajaran_id: tahunAjaranId,
      kelas_fase_id: kelasFaseId,
      semester_id: semesterId,
      urutan,
      alokasi_jp: alokasiJp,
      catatan_alur: catatanAlur,
    };
    db.atp.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.post('/api/atp/batch-save', requireApproved, (req: AuthenticatedRequest, res) => {
    const itemsRaw = req.body?.items;
    const tahunAjaranId = cleanText(req.body?.tahun_ajaran_id, 60);
    const kelasFaseId = cleanText(req.body?.kelas_fase_id, 60);
    const semesterId = cleanText(req.body?.semester_id, 60);

    if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) {
      res.status(400).json({ error: 'Daftar ATP kosong.' });
      return;
    }

    const db = getDb();
    if (
      !db.tahun_ajaran.some((t) => t.id === tahunAjaranId) ||
      !db.kelas_fase.some((k) => k.id === kelasFaseId) ||
      !db.semester.some((s) => s.id === semesterId)
    ) {
      res.status(400).json({ error: 'Master data tidak valid.' });
      return;
    }

    let saved = 0;
    for (const raw of itemsRaw) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const tpId = cleanText(obj.tp_id, 60);
      const urutan = positiveInt(obj.urutan, 1, 200);
      const alokasiJp = positiveInt(obj.alokasi_jp, 1, 200);
      const catatan = cleanText(obj.catatan_alur, 1000);
      const tp = db.tp.find((t) => t.id === tpId);
      if (!tp || !canMutateOwned(req.currentUser!, tp.owner_id)) continue;
      if (urutan === null || alokasiJp === null) continue;

      const existing = db.atp.find(
        (a) =>
          a.owner_id === req.currentUser!.id &&
          a.tp_id === tpId &&
          a.semester_id === semesterId &&
          a.kelas_fase_id === kelasFaseId
      );
      if (existing) {
        existing.urutan = urutan;
        existing.alokasi_jp = alokasiJp;
        existing.catatan_alur = catatan;
      } else {
        db.atp.push({
          id: generateId('atp'),
          owner_id: req.currentUser!.id,
          tp_id: tpId,
          tahun_ajaran_id: tahunAjaranId,
          kelas_fase_id: kelasFaseId,
          semester_id: semesterId,
          urutan,
          alokasi_jp: alokasiJp,
          catatan_alur: catatan,
        });
      }
      saved += 1;
    }

    saveDb(db);
    res.json({ saved });
  });

  app.delete('/api/atp/:id', requireApproved, (req: AuthenticatedRequest, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    const target = db.atp.find((a) => a.id === id);
    if (!target) {
      res.status(404).json({ error: 'ATP tidak ditemukan.' });
      return;
    }
    if (!canMutateOwned(req.currentUser!, target.owner_id)) {
      res.status(403).json({ error: 'Anda tidak berhak menghapus data ini.' });
      return;
    }
    db.atp = db.atp.filter((a) => a.id !== id);
    db.promes_distribusi = db.promes_distribusi.filter((d) => d.atp_id !== id);
    saveDb(db);
    res.json({ ok: true });
  });

  // --- PENGATURAN JP PER MINGGU & PROMES DISTRIBUSI ---
  app.put('/api/pengaturan-jp', requireApproved, (req: AuthenticatedRequest, res) => {
    const mapelId = cleanText(req.body?.mapel_id, 60);
    const kelasFaseId = cleanText(req.body?.kelas_fase_id, 60);
    const semesterId = cleanText(req.body?.semester_id, 60);
    const jpPerMinggu = positiveInt(req.body?.jp_per_minggu, 1, 40);

    if (jpPerMinggu === null) {
      res.status(400).json({ error: 'JP per minggu harus antara 1 dan 40.' });
      return;
    }
    const db = getDb();
    const existing = db.pengaturan_mapel_kelas.find(
      (p) =>
        p.owner_id === req.currentUser!.id &&
        p.mapel_id === mapelId &&
        p.kelas_fase_id === kelasFaseId &&
        p.semester_id === semesterId
    );
    if (existing) {
      existing.jp_per_minggu = jpPerMinggu;
      saveDb(db);
      res.json({ record: existing });
      return;
    }
    const record = {
      id: generateId('pmk'),
      owner_id: req.currentUser!.id,
      mapel_id: mapelId,
      kelas_fase_id: kelasFaseId,
      semester_id: semesterId,
      jp_per_minggu: jpPerMinggu,
    };
    db.pengaturan_mapel_kelas.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.put('/api/promes/cell', requireApproved, (req: AuthenticatedRequest, res) => {
    const atpId = cleanText(req.body?.atp_id, 60);
    const mingguId = cleanText(req.body?.minggu_kalender_id, 60);
    const jpNum = Number.parseInt(String(req.body?.jp_digunakan ?? '0'), 10);

    if (!Number.isFinite(jpNum) || jpNum < 0 || jpNum > 40) {
      res.status(400).json({ error: 'Nilai JP harus 0 sampai 40.' });
      return;
    }

    const db = getDb();
    const atp = db.atp.find((a) => a.id === atpId);
    if (!atp || !canMutateOwned(req.currentUser!, atp.owner_id)) {
      res.status(404).json({ error: 'Item ATP tidak ditemukan.' });
      return;
    }
    const week = db.minggu_kalender.find((w) => w.id === mingguId);
    if (!week) {
      res.status(404).json({ error: 'Minggu kalender tidak ditemukan.' });
      return;
    }
    if (!week.is_efektif) {
      res.status(400).json({
        error: `Penempatan diblokir: Minggu ke-${week.minggu_ke_semester} tidak efektif (${week.keterangan_tidak_efektif ?? 'libur/asesmen'}).`,
      });
      return;
    }

    db.promes_distribusi = db.promes_distribusi.filter(
      (d) => !(d.atp_id === atpId && d.minggu_kalender_id === mingguId)
    );
    if (jpNum > 0) {
      db.promes_distribusi.push({
        id: generateId('prm'),
        owner_id: atp.owner_id,
        atp_id: atpId,
        minggu_kalender_id: mingguId,
        jp_digunakan: jpNum,
      });
    }
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/promes/auto-fill', requireApproved, (req: AuthenticatedRequest, res) => {
    const mapelId = cleanText(req.body?.mapel_id, 60);
    const kelasFaseId = cleanText(req.body?.kelas_fase_id, 60);
    const semesterId = cleanText(req.body?.semester_id, 60);

    const db = getDb();
    const user = req.currentUser!;
    const setting = db.pengaturan_mapel_kelas.find(
      (p) =>
        p.owner_id === user.id &&
        p.mapel_id === mapelId &&
        p.kelas_fase_id === kelasFaseId &&
        p.semester_id === semesterId
    );
    const jpPerMinggu = setting?.jp_per_minggu ?? 4;

    const cpIdsForMapel = new Set(db.cp.filter((c) => c.mapel_id === mapelId).map((c) => c.id));
    const tpIdsForMapel = new Set(
      db.tp.filter((t) => cpIdsForMapel.has(t.cp_id)).map((t) => t.id)
    );

    const orderedAtps = db.atp
      .filter(
        (a) =>
          canMutateOwned(user, a.owner_id) &&
          a.semester_id === semesterId &&
          a.kelas_fase_id === kelasFaseId &&
          tpIdsForMapel.has(a.tp_id)
      )
      .sort((a, b) => a.urutan - b.urutan);

    const effectiveWeeks = db.minggu_kalender
      .filter((w) => w.semester_id === semesterId && w.is_efektif)
      .sort((a, b) => a.minggu_ke_semester - b.minggu_ke_semester);

    const targetAtpIds = new Set(orderedAtps.map((a) => a.id));
    db.promes_distribusi = db.promes_distribusi.filter((d) => !targetAtpIds.has(d.atp_id));

    const remainingPerWeek = new Map<string, number>();
    for (const w of effectiveWeeks) {
      remainingPerWeek.set(w.id, jpPerMinggu);
    }

    let overflowJp = 0;
    let allocatedCount = 0;

    for (const atp of orderedAtps) {
      let need = atp.alokasi_jp;
      for (const week of effectiveWeeks) {
        if (need <= 0) break;
        const available = remainingPerWeek.get(week.id) ?? 0;
        if (available <= 0) continue;
        const take = Math.min(available, need);
        db.promes_distribusi.push({
          id: generateId('prm'),
          owner_id: atp.owner_id,
          atp_id: atp.id,
          minggu_kalender_id: week.id,
          jp_digunakan: take,
        });
        remainingPerWeek.set(week.id, available - take);
        need -= take;
        allocatedCount += 1;
      }
      if (need > 0) {
        overflowJp += need;
      }
    }

    saveDb(db);
    res.json({ allocatedCount, overflowJp, jpPerMinggu });
  });

  // --- RPM DOKUMEN ---
  app.post('/api/rpm', requireApproved, (req: AuthenticatedRequest, res) => {
    const mapelId = cleanText(req.body?.mapel_id, 60);
    const kelasFaseId = cleanText(req.body?.kelas_fase_id, 60);
    const semesterId = cleanText(req.body?.semester_id, 60);
    const atpId = cleanText(req.body?.atp_id, 60) || null;
    const judul = cleanText(req.body?.judul, 200);
    if (!judul) {
      res.status(400).json({ error: 'Judul RPM wajib diisi.' });
      return;
    }

    const db = getDb();
    const record = {
      id: generateId('rpm'),
      owner_id: req.currentUser!.id,
      atp_id: atpId,
      mapel_id: mapelId,
      kelas_fase_id: kelasFaseId,
      semester_id: semesterId,
      judul,
      model_pembelajaran: cleanText(req.body?.model_pembelajaran, 160),
      alokasi_waktu: cleanText(req.body?.alokasi_waktu, 80),
      tujuan_pembelajaran: cleanText(req.body?.tujuan_pembelajaran, 4000),
      langkah_pembelajaran: cleanText(req.body?.langkah_pembelajaran, 8000),
      asesmen: cleanText(req.body?.asesmen, 4000),
      refleksi: cleanText(req.body?.refleksi, 3000),
      created_at: new Date().toISOString(),
    };
    db.rpm_dokumen.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.delete('/api/rpm/:id', requireApproved, (req: AuthenticatedRequest, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    const target = db.rpm_dokumen.find((r) => r.id === id);
    if (!target) {
      res.status(404).json({ error: 'Dokumen RPM tidak ditemukan.' });
      return;
    }
    if (!canMutateOwned(req.currentUser!, target.owner_id)) {
      res.status(403).json({ error: 'Anda tidak berhak menghapus dokumen ini.' });
      return;
    }
    db.rpm_dokumen = db.rpm_dokumen.filter((r) => r.id !== id);
    saveDb(db);
    res.json({ ok: true });
  });

  // --- JADWAL MENGAJAR ---
  app.post('/api/jadwal', requireApproved, (req: AuthenticatedRequest, res) => {
    const semesterId = cleanText(req.body?.semester_id, 60);
    const mapelId = cleanText(req.body?.mapel_id, 60);
    const kelasFaseId = cleanText(req.body?.kelas_fase_id, 60);
    const hari = cleanText(req.body?.hari, 15) as HariBelajar;
    const jamKe = cleanText(req.body?.jam_ke, 20);
    const waktuMulai = cleanText(req.body?.waktu_mulai, 10);
    const waktuSelesai = cleanText(req.body?.waktu_selesai, 10);
    const ruang = cleanText(req.body?.ruang, 60);

    if (!VALID_HARI.has(hari) || !jamKe) {
      res.status(400).json({ error: 'Hari dan jam ke wajib valid.' });
      return;
    }
    const db = getDb();
    const record = {
      id: generateId('jdw'),
      owner_id: req.currentUser!.id,
      semester_id: semesterId,
      mapel_id: mapelId,
      kelas_fase_id: kelasFaseId,
      hari,
      jam_ke: jamKe,
      waktu_mulai: waktuMulai,
      waktu_selesai: waktuSelesai,
      ruang,
    };
    db.jadwal_mengajar.push(record);
    saveDb(db);
    res.status(201).json({ record });
  });

  app.delete('/api/jadwal/:id', requireApproved, (req: AuthenticatedRequest, res) => {
    const id = req.params.id ?? '';
    const db = getDb();
    const target = db.jadwal_mengajar.find((j) => j.id === id);
    if (!target) {
      res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
      return;
    }
    if (!canMutateOwned(req.currentUser!, target.owner_id)) {
      res.status(403).json({ error: 'Anda tidak berhak menghapus jadwal ini.' });
      return;
    }
    db.jadwal_mengajar = db.jadwal_mengajar.filter((j) => j.id !== id);
    saveDb(db);
    res.json({ ok: true });
  });

  // --- EKSTRAKSI FILE (PDF, PNG, JPG, Excel, XML, CSV, JSON, TXT) ---
  app.post('/api/files/extract-text', requireApproved, async (req, res) => {
    const fileName = cleanText(req.body?.fileName, 180);
    const mimeType = cleanText(req.body?.mimeType, 100);
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';

    if (!fileName || !dataBase64) {
      res.status(400).json({ error: 'Nama file dan isi file wajib disertakan.' });
      return;
    }

    try {
      const result = await extractTextFromUploadedFile(fileName, dataBase64, mimeType);
      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal membaca file.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/jadwal/parse-file', requireApproved, async (req, res) => {
    const fileName = cleanText(req.body?.fileName, 180);
    const mimeType = cleanText(req.body?.mimeType, 100);
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';

    if (!fileName || !dataBase64) {
      res.status(400).json({ error: 'Nama file dan isi file wajib disertakan.' });
      return;
    }

    try {
      const result = await parseScheduleFile(fileName, dataBase64, mimeType);
      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengurai file jadwal.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/jadwal/bulk', requireApproved, (req: AuthenticatedRequest, res) => {
    const semesterId = cleanText(req.body?.semester_id, 60);
    const rowsRaw = req.body?.rows;
    const autoCreateMaster = req.body?.auto_create_master !== false;

    const db = getDb();
    if (!semesterId || !db.semester.some((s) => s.id === semesterId)) {
      res.status(400).json({ error: 'Semester aktif belum dipilih atau tidak ditemukan.' });
      return;
    }
    if (!Array.isArray(rowsRaw) || rowsRaw.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris jadwal yang dipilih.' });
      return;
    }

    let addedJadwal = 0;
    let createdMapel = 0;
    let createdKelas = 0;

    for (const raw of rowsRaw.slice(0, 500)) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const hariRaw = cleanText(obj.hari, 20);
      const hari = normalizeImportedHari(hariRaw);
      if (!VALID_HARI.has(hari)) continue;

      const mapelNama = cleanText(obj.mapel_nama, 100);
      const mapelKodeRaw = cleanText(obj.mapel_kode, 20).toUpperCase();
      const kelasNama = cleanText(obj.kelas_nama, 80) || 'Umum';
      const jamKe = cleanText(obj.jam_ke, 20) || '1';
      const waktuMulai = cleanText(obj.waktu_mulai, 10);
      const waktuSelesai = cleanText(obj.waktu_selesai, 10);
      const ruang = cleanText(obj.ruang, 60);

      if (!mapelNama) continue;

      // Cari atau buat mata pelajaran secara otomatis
      let mapel = db.mata_pelajaran.find(
        (m) =>
          m.nama.toLowerCase() === mapelNama.toLowerCase() ||
          (mapelKodeRaw.length > 0 && m.kode.toUpperCase() === mapelKodeRaw)
      );
      if (!mapel && autoCreateMaster) {
        const kode =
          mapelKodeRaw ||
          mapelNama
            .split(/\s+/)
            .map((w) => w[0] ?? '')
            .join('')
            .replace(/[^a-zA-Z0-9]/g, '')
            .toUpperCase()
            .slice(0, 8) ||
          'MPL';
        mapel = { id: generateId('mpl'), kode, nama: mapelNama };
        db.mata_pelajaran.push(mapel);
        createdMapel += 1;
      }

      // Cari atau buat kelas_fase secara otomatis
      let kelas = db.kelas_fase.find(
        (k) => k.nama_kelas.toLowerCase() === kelasNama.toLowerCase()
      );
      if (!kelas && autoCreateMaster) {
        const numMatch = kelasNama.match(/\b(\d{1,2})\b/);
        const tingkat = numMatch ? Math.max(1, Math.min(12, Number.parseInt(numMatch[1] ?? '7', 10))) : 7;
        const fase: FaseKurikulum =
          tingkat <= 2 ? 'A' : tingkat <= 4 ? 'B' : tingkat <= 6 ? 'C' : tingkat <= 9 ? 'D' : tingkat === 10 ? 'E' : 'F';
        kelas = { id: generateId('kls'), fase, tingkat, nama_kelas: kelasNama };
        db.kelas_fase.push(kelas);
        createdKelas += 1;
      }

      db.jadwal_mengajar.push({
        id: generateId('jdw'),
        owner_id: req.currentUser!.id,
        semester_id: semesterId,
        mapel_id: mapel?.id ?? '',
        kelas_fase_id: kelas?.id ?? '',
        hari,
        jam_ke: jamKe,
        waktu_mulai: waktuMulai,
        waktu_selesai: waktuSelesai,
        ruang,
      });
      addedJadwal += 1;
    }

    saveDb(db);
    res.status(201).json({ addedJadwal, createdMapel, createdKelas });
  });

  app.post('/api/ai/analyze-schedule', requireApproved, async (req, res) => {
    const text = cleanText(req.body?.text, 30000);
    if (text.length < 15) {
      res.status(400).json({ error: 'Isi teks jadwal minimal 15 karakter.' });
      return;
    }

    try {
      const rawJson = await callDeepSeek(
        [
          {
            role: 'system',
            content:
              'Anda adalah analis jadwal pelajaran sekolah Indonesia (termasuk format aSc Timetables, Excel, PDF, atau hasil OCR gambar). Ekstrak jadwal mengajar ke JSON valid: {"rows":[{"hari":"Senin|Selasa|Rabu|Kamis|Jumat|Sabtu","jam_ke":"1","waktu_mulai":"07:30","waktu_selesai":"08:10","mapel_nama":"...","mapel_kode":"...","kelas_nama":"...","guru_nama":"...","ruang":"..."}]}. Hanya kembalikan JSON.',
          },
          { role: 'user', content: `Data jadwal:\n${text}` },
        ],
        { jsonMode: true, temperature: 0.1 }
      );
      const parsed = JSON.parse(rawJson) as { rows?: unknown };
      const rows = Array.isArray(parsed.rows)
        ? parsed.rows
            .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
            .slice(0, 300)
            .map((x) => {
              const mapelNama = cleanText(x.mapel_nama, 100);
              return {
                hari: normalizeImportedHari(cleanText(x.hari, 20)),
                jam_ke: cleanText(x.jam_ke, 20) || '1',
                waktu_mulai: cleanText(x.waktu_mulai, 10),
                waktu_selesai: cleanText(x.waktu_selesai, 10),
                mapel_nama: mapelNama,
                mapel_kode: cleanText(x.mapel_kode, 20).toUpperCase(),
                kelas_nama: cleanText(x.kelas_nama, 80) || 'Umum',
                guru_nama: cleanText(x.guru_nama, 120),
                ruang: cleanText(x.ruang, 60),
              };
            })
            .filter((x) => x.mapel_nama.length > 0)
        : [];
      res.json({ rows });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menganalisis jadwal.';
      res.status(getAiStatus().configured ? 502 : 503).json({ error: msg });
    }
  });

  // --- AI DEEPSEEK SERVER PROXY ---
  app.get('/api/ai/status', requireApproved, (_req, res) => {
    res.json(getAiStatus());
  });

  app.post('/api/ai/analyze-calendar', requireApproved, async (req, res) => {
    const text = cleanText(req.body?.text, 25000);
    const tahunAjaran = cleanText(req.body?.tahun_ajaran, 30);
    const semesterLabel = cleanText(req.body?.semester_label, 80);

    if (text.length < 20) {
      res.status(400).json({ error: 'Isi teks Kalender Pendidikan minimal 20 karakter.' });
      return;
    }

    try {
      const rawJson = await callDeepSeek(
        [
          {
            role: 'system',
            content:
              'Anda adalah analis Kalender Pendidikan Indonesia. Konversikan seluruh tanggal berbahasa Indonesia (contoh: "13–15 Juli 2026" menjadi "2026-07-13" s.d. "2026-07-15") ke JSON valid berbentuk {"events":[{"judul":"...","tanggal_mulai":"YYYY-MM-DD","tanggal_selesai":"YYYY-MM-DD","kategori":"libur_nasional|libur_semester|asesmen|kegiatan_sekolah","is_efektif":false}]}. Pastikan menangkap: permulaan tahun ajaran & MPLS, asesmen sumatif/PTS/ASTS/PAS/ASAS/ujian sekolah/pembagian rapor, libur semester, libur nasional, libur keagamaan, dan libur khusus daerah. Hanya kembalikan JSON.',
          },
          {
            role: 'user',
            content: `Tahun Ajaran: ${tahunAjaran || '-'}\nSemester: ${semesterLabel || '-'}\n\nIsi dokumen Kalender Pendidikan:\n${text}`,
          },
        ],
        { jsonMode: true, temperature: 0.1 }
      );
      const events = sanitizeParsedCalendarEvents(rawJson);
      res.json({ events });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menganalisis kalender.';
      res.status(getAiStatus().configured ? 502 : 503).json({ error: msg });
    }
  });

  app.post('/api/ai/generate-atp', requireApproved, async (req, res) => {
    const elemen = cleanText(req.body?.elemen, 200);
    const cpDeskripsi = cleanText(req.body?.cp_deskripsi, 4000);
    const materiEsensial = cleanText(req.body?.materi_esensial, 1000);
    const tpList = Array.isArray(req.body?.tp_list) ? req.body.tp_list : [];
    const mapel = cleanText(req.body?.mapel, 100);
    const fase = cleanText(req.body?.fase, 5);
    const jpTersedia = positiveInt(req.body?.jp_tersedia, 1, 500) ?? 0;

    if (!elemen || !cpDeskripsi || tpList.length === 0) {
      res.status(400).json({ error: 'Elemen, CP, dan daftar TP wajib tersedia.' });
      return;
    }

    try {
      const tpLines = tpList
        .map((t: unknown) => {
          const obj = (t ?? {}) as Record<string, unknown>;
          return `- id="${cleanText(obj.id, 60)}" | kode="${cleanText(obj.kode_tp, 30)}" | kompetensi="${cleanText(obj.kompetensi, 100)}" | lingkup="${cleanText(obj.lingkup_materi, 160)}" | deskripsi="${cleanText(obj.deskripsi_lengkap, 600)}"`;
        })
        .join('\n');

      const rawJson = await callDeepSeek(
        [
          {
            role: 'system',
            content:
              'Anda adalah ahli Kurikulum Merdeka Indonesia. Susun Alur Tujuan Pembelajaran (ATP) dari mudah ke sulit mengacu pada kata kunci Elemen + CP + Materi Esensial + TP. Kembalikan JSON valid: {"atp":[{"tp_id":"...","urutan":1,"alokasi_jp":4,"catatan_alur":"penjelasan singkat kaitan elemen, CP, materi esensial, dan alasan urutan"}]}. Total alokasi_jp sebaiknya mendekati atau tidak melebihi kuota JP tersedia bila diberikan.',
          },
          {
            role: 'user',
            content: `Mata Pelajaran: ${mapel}\nFase: ${fase}\nKuota JP Efektif Semester: ${jpTersedia > 0 ? jpTersedia : 'belum ditentukan'}\nElemen: ${elemen}\nCP: ${cpDeskripsi}\nMateri Esensial: ${materiEsensial}\nDaftar TP:\n${tpLines}`,
          },
        ],
        { jsonMode: true, temperature: 0.2 }
      );

      const parsed = JSON.parse(rawJson) as { atp?: unknown };
      const items = Array.isArray(parsed.atp)
        ? parsed.atp
            .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
            .map((x, idx) => ({
              tp_id: cleanText(x.tp_id, 60),
              urutan: positiveInt(x.urutan, 1, 200) ?? idx + 1,
              alokasi_jp: positiveInt(x.alokasi_jp, 1, 200) ?? 4,
              catatan_alur: cleanText(x.catatan_alur, 1000),
            }))
            .filter((x) => x.tp_id.length > 0)
        : [];

      res.json({ atp: items });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menyusun ATP.';
      res.status(getAiStatus().configured ? 502 : 503).json({ error: msg });
    }
  });

  app.post('/api/ai/generate-rpm', requireApproved, async (req, res) => {
    const mapel = cleanText(req.body?.mapel, 100);
    const kelas = cleanText(req.body?.kelas, 60);
    const topik = cleanText(req.body?.topik, 300);
    const tpText = cleanText(req.body?.tujuan_pembelajaran, 1500);
    const alokasi = cleanText(req.body?.alokasi_waktu, 80);

    if (!topik && !tpText) {
      res.status(400).json({ error: 'Topik atau tujuan pembelajaran wajib diisi.' });
      return;
    }

    try {
      const rawJson = await callDeepSeek(
        [
          {
            role: 'system',
            content:
              'Anda adalah pendamping penyusunan Rencana Pembelajaran Mendalam (RPM) untuk guru di Indonesia. Kembalikan JSON valid: {"judul":"...","model_pembelajaran":"...","tujuan_pembelajaran":"...","langkah_pembelajaran":"...","asesmen":"...","refleksi":"..."} menggunakan bahasa Indonesia yang profesional, jelas, dan aplikatif.',
          },
          {
            role: 'user',
            content: `Mapel: ${mapel}\nKelas: ${kelas}\nAlokasi Waktu: ${alokasi}\nTopik/Materi: ${topik}\nTP Acuan: ${tpText}`,
          },
        ],
        { jsonMode: true, temperature: 0.4 }
      );
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      res.json({
        rpm: {
          judul: cleanText(parsed.judul, 200),
          model_pembelajaran: cleanText(parsed.model_pembelajaran, 160),
          tujuan_pembelajaran: cleanText(parsed.tujuan_pembelajaran, 4000),
          langkah_pembelajaran: cleanText(parsed.langkah_pembelajaran, 8000),
          asesmen: cleanText(parsed.asesmen, 4000),
          refleksi: cleanText(parsed.refleksi, 3000),
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menyusun draf RPM.';
      res.status(getAiStatus().configured ? 502 : 503).json({ error: msg });
    }
  });

  app.post('/api/ai/chat', requireApproved, async (req, res) => {
    const prompt = cleanText(req.body?.prompt, 4000);
    if (!prompt) {
      res.status(400).json({ error: 'Pertanyaan tidak boleh kosong.' });
      return;
    }

    try {
      const reply = await callDeepSeek(
        [
          {
            role: 'system',
            content:
              'Anda adalah AI Teaching Assistant untuk ADM_PRO (Administrasi Guru Profesional) di Indonesia. Bantu guru menyusun perencanaan kurikulum, ide pembelajaran bermakna, asesmen, dan administrasi kelas dalam bahasa Indonesia yang sopan, terstruktur, dan praktis.',
          },
          { role: 'user', content: prompt },
        ],
        { temperature: 0.5 }
      );
      res.json({ reply });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menghubungi DeepSeek.';
      res.status(getAiStatus().configured ? 502 : 503).json({ error: msg });
    }
  });

  // --- VITE / STATIC SERVING ---
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ADM_PRO] Server berjalan di http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[ADM_PRO] Gagal memulai server:', err);
  process.exit(1);
});
