import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import {
  callDeepSeek,
  getAiStatus,
  sanitizeParsedCalendarEvents,
} from './server/deepseek.ts';
import {
  extractTextFromUploadedFile,
  normalizeImportedHari,
  parseScheduleFile,
} from './server/fileParser.ts';

interface FirebaseConfigFile {
  projectId?: string;
}

function loadFirebaseProjectId(): string {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseConfigFile;
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        return parsed.projectId;
      }
    } catch (err) {
      console.error('[ADM_PRO] Gagal membaca firebase-applet-config.json:', err);
    }
  }
  return process.env.GOOGLE_CLOUD_PROJECT ?? '';
}

const projectId = loadFirebaseProjectId();
const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp(projectId ? { projectId } : undefined);
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  firebaseToken?: DecodedIdToken;
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  try {
    // Verifikasi ID Token stateless (tanpa checkRevoked / tanpa IAM / tanpa Firestore Admin SDK).
    // Otorisasi data & persetujuan guru tetap ditegakkan secara ketat oleh firestore.rules.
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseToken = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Sesi login tidak valid atau kedaluwarsa. Silakan masuk ulang.' });
  }
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function positiveInt(value: unknown, min: number, max: number): number | null {
  const num =
    typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(num) || !Number.isInteger(num)) return null;
  if (num < min || num > max) return null;
  return num;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // --- STATUS AI DEEPSEEK (hanya butuh login Firebase valid) ---
  app.get('/api/ai/status', requireFirebaseAuth, (_req, res) => {
    res.json(getAiStatus());
  });

  // --- EKSTRAKSI FILE (PDF 3-tahap, PNG/JPG OCR, Excel, XML, CSV, JSON, TXT) ---
  app.post('/api/files/extract-text', requireFirebaseAuth, async (req, res) => {
    const fileName = cleanText(req.body?.fileName, 180);
    const mimeType = cleanText(req.body?.mimeType, 100);
    const dataBase64 =
      typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';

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

  app.post('/api/jadwal/parse-file', requireFirebaseAuth, async (req, res) => {
    const fileName = cleanText(req.body?.fileName, 180);
    const mimeType = cleanText(req.body?.mimeType, 100);
    const dataBase64 =
      typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';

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

  // --- AI DEEPSEEK SERVER PROXY ---
  app.post('/api/ai/analyze-schedule', requireFirebaseAuth, async (req, res) => {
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

  app.post('/api/ai/analyze-calendar', requireFirebaseAuth, async (req, res) => {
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

  app.post('/api/ai/generate-atp', requireFirebaseAuth, async (req, res) => {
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

  app.post('/api/ai/generate-rpm', requireFirebaseAuth, async (req, res) => {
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

  app.post('/api/ai/chat', requireFirebaseAuth, async (req, res) => {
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
