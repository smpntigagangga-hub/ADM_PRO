import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { createWorker } from 'tesseract.js';
import { extractFormFields, extractText } from 'unpdf';
import * as XLSX from 'xlsx';
import type { HariBelajar } from '../src/types/domain.ts';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_PARSED_ROWS = 500;
const MAX_TEXT_CHARS = 40_000;

export interface ParsedScheduleRow {
  readonly hari: HariBelajar;
  readonly jam_ke: string;
  readonly waktu_mulai: string;
  readonly waktu_selesai: string;
  readonly mapel_nama: string;
  readonly mapel_kode: string;
  readonly kelas_nama: string;
  readonly guru_nama: string;
  readonly ruang: string;
}

export interface FileExtractionResult {
  readonly format: string;
  readonly text: string;
  readonly warning: string | null;
}

export interface ScheduleFileParseResult {
  readonly format: string;
  readonly rows: readonly ParsedScheduleRow[];
  readonly teachers: readonly string[];
  readonly classes: readonly string[];
  readonly textPreview: string;
  readonly warning: string | null;
}

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().trim().split('.');
  return parts.length > 1 ? (parts[parts.length - 1] ?? '') : '';
}

function decodeBase64File(base64Data: string): Buffer {
  const cleaned = base64Data.includes(',')
    ? (base64Data.split(',')[1] ?? '')
    : base64Data;
  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.length === 0) {
    throw new Error('Isi file kosong atau tidak valid.');
  }
  if (buffer.length > MAX_FILE_BYTES) {
    throw new Error('Ukuran file melebihi batas maksimal 10 MB.');
  }
  return buffer;
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function cleanStr(val: unknown, maxLen = 120): string {
  if (val === undefined || val === null) return '';
  return String(val).trim().slice(0, maxLen);
}

function normalizeHari(raw: string): HariBelajar | null {
  const v = raw.toLowerCase().trim();
  if (!v) return null;
  if (v.startsWith('sen') || v.startsWith('mon') || v === 'mo' || v === '1') return 'Senin';
  if (v.startsWith('sel') || v.startsWith('tue') || v === 'tu' || v === '2') return 'Selasa';
  if (v.startsWith('rab') || v.startsWith('wed') || v === 'we' || v === '3') return 'Rabu';
  if (v.startsWith('kam') || v.startsWith('thu') || v === 'th' || v === '4') return 'Kamis';
  if (v.startsWith('jum') || v.startsWith('fri') || v === 'fr' || v === '5') return 'Jumat';
  if (v.startsWith('sab') || v.startsWith('sat') || v === 'sa' || v === '6') return 'Sabtu';
  return null;
}

function normalizeHariFromBitmask(bitmask: string): HariBelajar[] {
  const days: HariBelajar[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const result: HariBelajar[] = [];
  for (let i = 0; i < days.length; i += 1) {
    if (bitmask[i] === '1') {
      const day = days[i];
      if (day) result.push(day);
    }
  }
  return result;
}

function deriveKodeMapel(nama: string, fallbackShort = ''): string {
  const shortClean = fallbackShort.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
  if (shortClean.length >= 2) return shortClean;
  const words = nama
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 1) {
    return (words[0] ?? 'MPL').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'MPL';
  }
  return (
    words
      .map((w) => w[0] ?? '')
      .join('')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 8) || 'MPL'
  );
}

async function createOcrWorker(): Promise<Awaited<ReturnType<typeof createWorker>>> {
  // Coba Bahasa Indonesia + Inggris; jika paket 'ind' tidak tersedia, fallback ke 'eng'.
  try {
    return await createWorker(['ind', 'eng']);
  } catch {
    return await createWorker('eng');
  }
}

async function runOcrOnImage(buffer: Buffer): Promise<string> {
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createOcrWorker();
    const { data } = await worker.recognize(buffer);
    return (data.text ?? '').trim().slice(0, MAX_TEXT_CHARS);
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }
}

function collectTextValues(value: unknown, out: string[], depth = 0): void {
  if (depth > 4 || out.length >= 200 || value === null || value === undefined) return;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed) out.push(trimmed);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectTextValues(item, out, depth + 1);
    }
    return;
  }
  if (typeof value === 'object') {
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'value' || key === 'fieldValue' || key === 'str' || key === 'text') {
        collectTextValues(val, out, depth + 1);
      } else if (typeof val === 'object' && val !== null) {
        collectTextValues(val, out, depth + 1);
      }
    }
  }
}

function pickLongest(candidates: readonly string[]): string {
  let best = '';
  for (const item of candidates) {
    if (item.length > best.length) best = item;
  }
  return best;
}

/**
 * Ekstraksi teks PDF 3 tahap otomatis agar PDF asli non-scan (Canva/CorelDRAW/vektor,
 * custom CID font tanpa ToUnicode CMap, formulir PDF, atau PDF berbasis gambar) tetap terbaca.
 */
async function extractTextFromPdf(buffer: Buffer): Promise<FileExtractionResult> {
  let stage1Text = '';
  let stage2Text = '';
  let stage3Text = '';

  // Tahap 1: Teks langsung & form fields menggunakan unpdf
  try {
    const extracted = await extractText(new Uint8Array(buffer), { mergePages: true });
    const baseText = (
      typeof extracted.text === 'string' ? extracted.text : extracted.text.join('\n')
    ).trim();
    const parts: string[] = [];
    if (baseText) parts.push(baseText);

    try {
      const formFields = await extractFormFields(new Uint8Array(buffer));
      const fieldValues: string[] = [];
      collectTextValues(formFields, fieldValues);
      if (fieldValues.length > 0) {
        parts.push(fieldValues.join('\n'));
      }
    } catch {
      // Abaikan jika PDF tidak memiliki AcroForm atau struktur form tidak didukung.
    }

    stage1Text = parts.join('\n\n').trim().slice(0, MAX_TEXT_CHARS);
    if (stage1Text.length >= 40) {
      return { format: 'PDF (teks langsung)', text: stage1Text, warning: null };
    }
  } catch {
    // Lanjut ke Tahap 2 (Ghostscript).
  }

  // Siapkan folder temp terisolasi di bawah os.tmpdir() untuk Tahap 2 & 3
  const tmpBase = fs.realpathSync(os.tmpdir());
  const tempDir = fs.mkdtempSync(path.join(tmpBase, 'adm-pdf-'));
  const isSafeTempDir = tempDir.startsWith(tmpBase + path.sep);
  const tempPdfPath = path.join(tempDir, `doc-${crypto.randomBytes(6).toString('hex')}.pdf`);

  try {
    if (!isSafeTempDir) {
      throw new Error('Lokasi direktori sementara tidak valid.');
    }
    fs.writeFileSync(tempPdfPath, buffer);

    // Tahap 2: Ghostscript txtwrite ke file terpisah agar pesan warning/error stdout tidak tercampur
    const txtOutPath = path.join(tempDir, 'out.txt');
    try {
      execFileSync(
        'gs',
        [
          '-q',
          '-dNOPAUSE',
          '-dBATCH',
          '-dSAFER',
          '-sDEVICE=txtwrite',
          `-sOutputFile=${txtOutPath}`,
          tempPdfPath,
        ],
        {
          encoding: 'utf8',
          timeout: 25_000,
          maxBuffer: 5 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );
      if (fs.existsSync(txtOutPath)) {
        const rawTxt = fs.readFileSync(txtOutPath, 'utf8');
        stage2Text = rawTxt
          .split(/\r?\n/)
          .filter((line) => !line.trimStart().startsWith('****'))
          .join('\n')
          .trim()
          .slice(0, MAX_TEXT_CHARS);
      }
      if (stage2Text.length >= 40) {
        return { format: 'PDF (Ghostscript)', text: stage2Text, warning: null };
      }
    } catch {
      // Lanjut ke Tahap 3 (OCR otomatis).
    }

    // Tahap 3: Render halaman 1–5 menjadi PNG (180 DPI) lalu jalankan OCR otomatis
    try {
      const pagePattern = path.join(tempDir, 'page-%d.png');
      execFileSync(
        'gs',
        [
          '-q',
          '-dNOPAUSE',
          '-dBATCH',
          '-dSAFER',
          '-sDEVICE=png16m',
          '-r180',
          '-dFirstPage=1',
          '-dLastPage=5',
          `-sOutputFile=${pagePattern}`,
          tempPdfPath,
        ],
        {
          timeout: 30_000,
          maxBuffer: 5 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );

      const pageFiles = fs
        .readdirSync(tempDir)
        .filter((f) => /^page-\d+\.png$/.test(f))
        .sort((a, b) => {
          const numA = Number(a.match(/\d+/)?.[0] ?? '0');
          const numB = Number(b.match(/\d+/)?.[0] ?? '0');
          return numA - numB;
        });

      if (pageFiles.length > 0) {
        let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
        try {
          worker = await createOcrWorker();
          const ocrParts: string[] = [];
          for (let i = 0; i < pageFiles.length; i += 1) {
            const fileName = pageFiles[i];
            if (!fileName) continue;
            const imgPath = path.join(tempDir, fileName);
            const imgBuffer = fs.readFileSync(imgPath);
            const { data } = await worker.recognize(imgBuffer);
            const pageText = (data.text ?? '').trim();
            if (pageText) {
              ocrParts.push(
                pageFiles.length > 1 ? `--- Halaman ${i + 1} ---\n${pageText}` : pageText
              );
            }
          }
          stage3Text = ocrParts.join('\n\n').trim().slice(0, MAX_TEXT_CHARS);
          if (stage3Text.length >= 20) {
            return { format: 'PDF (OCR otomatis)', text: stage3Text, warning: null };
          }
        } finally {
          if (worker) {
            await worker.terminate();
          }
        }
      }
    } catch {
      // Abaikan dan gunakan hasil terbaik yang tersedia di Tahap 4.
    }
  } finally {
    if (isSafeTempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }

  // Tahap 4: Kembalikan teks terpanjang yang berhasil dibaca dengan peringatan jujur
  const bestText = pickLongest([stage1Text, stage2Text, stage3Text]);
  const warning =
    bestText.length === 0
      ? 'Teks pada PDF tidak dapat dibaca otomatis (mungkin PDF terproteksi kata sandi, terenkripsi, atau berisi grafik vektor dengan resolusi sangat rendah). Coba buka PDF tersebut, ambil screenshot (PNG/JPG) yang tajam, atau tempel teksnya secara manual.'
      : 'Teks yang terbaca dari PDF sangat terbatas (mungkin sebagian halaman berupa grafik vektor, font khusus, atau hasil scan buram). Silakan periksa/lengkapi teks di bawah atau unggah screenshot (PNG/JPG) halaman yang kurang terbaca.';

  return { format: 'PDF', text: bestText, warning };
}

function workbookToText(buffer: Buffer): string {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames.slice(0, 8)) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
    if (csv.trim()) {
      parts.push(`=== Sheet: ${sheetName} ===\n${csv}`);
    }
  }
  return parts.join('\n\n').slice(0, MAX_TEXT_CHARS);
}

/**
 * Mengekstrak teks dari PDF, PNG, JPG, WEBP, Excel (.xlsx/.xls/.ods), CSV, XML, JSON, TXT, MD.
 */
export async function extractTextFromUploadedFile(
  fileName: string,
  base64Data: string,
  mimeType = ''
): Promise<FileExtractionResult> {
  const ext = getExtension(fileName);
  const buffer = decodeBase64File(base64Data);
  const lowerMime = mimeType.toLowerCase();

  if (ext === 'pdf' || lowerMime === 'application/pdf') {
    return extractTextFromPdf(buffer);
  }

  if (
    ext === 'png' ||
    ext === 'jpg' ||
    ext === 'jpeg' ||
    ext === 'webp' ||
    lowerMime.startsWith('image/')
  ) {
    const text = await runOcrOnImage(buffer);
    const warning =
      text.length < 15
        ? 'Teks pada gambar kurang terbaca jelas. Pastikan gambar tajam dan terang, lalu periksa/rapikan teks di bawah sebelum dianalisis AI.'
        : null;
    return { format: ext.toUpperCase() || 'IMAGE', text, warning };
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
    const text = workbookToText(buffer);
    return {
      format: `Excel (${ext.toUpperCase()})`,
      text,
      warning: text.length === 0 ? 'File spreadsheet kosong.' : null,
    };
  }

  if (['txt', 'csv', 'json', 'md', 'xml'].includes(ext) || lowerMime.startsWith('text/')) {
    const text = buffer.toString('utf-8').trim().slice(0, MAX_TEXT_CHARS);
    return {
      format: ext.toUpperCase() || 'TEXT',
      text,
      warning: text.length === 0 ? 'File teks kosong.' : null,
    };
  }

  throw new Error(
    `Format file .${ext || 'tidak diketahui'} belum didukung. Gunakan PDF, PNG, JPG, Excel (.xlsx/.xls), XML, CSV, JSON, atau TXT.`
  );
}

/**
 * Mengurai file XML hasil ekspor aSc Timetables (<timetable>).
 * Menonaktifkan pemrosesan entitas XML eksternal (processEntities: false) demi keamanan.
 */
function parseAscTimetablesXml(xmlText: string): ScheduleFileParseResult | null {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    processEntities: false,
    parseAttributeValue: false,
    trimValues: true,
  });

  const parsed = parser.parse(xmlText) as Record<string, unknown>;
  const root = (parsed.timetable ?? parsed.Timetable) as Record<string, unknown> | undefined;
  if (!root || typeof root !== 'object') return null;

  // Map Periods
  const periodMap = new Map<string, { name: string; start: string; end: string }>();
  const periodsNode = (root.periods as Record<string, unknown> | undefined)?.period;
  for (const p of asArray<Record<string, unknown>>(periodsNode as Record<string, unknown>)) {
    const id = cleanStr(p.period ?? p.id, 20);
    if (!id) continue;
    periodMap.set(id, {
      name: cleanStr(p.name ?? p.short ?? id, 20),
      start: cleanStr(p.starttime, 10),
      end: cleanStr(p.endtime, 10),
    });
  }

  // Map Daysdefs (opsional untuk nama hari lokal)
  const dayDefs: { days: string; hari: HariBelajar }[] = [];
  const daysNode = (root.daysdefs as Record<string, unknown> | undefined)?.daysdef;
  for (const d of asArray<Record<string, unknown>>(daysNode as Record<string, unknown>)) {
    const bits = cleanStr(d.days, 12);
    const label = cleanStr(d.name ?? d.short, 30);
    const mapped = normalizeHari(label);
    if (bits.length >= 5 && mapped) {
      dayDefs.push({ days: bits, hari: mapped });
    }
  }

  // Map Subjects
  const subjectMap = new Map<string, { nama: string; kode: string }>();
  const subjectsNode = (root.subjects as Record<string, unknown> | undefined)?.subject;
  for (const s of asArray<Record<string, unknown>>(subjectsNode as Record<string, unknown>)) {
    const id = cleanStr(s.id, 40);
    const nama = cleanStr(s.name ?? s.short, 100);
    const short = cleanStr(s.short, 20);
    if (id && nama) {
      subjectMap.set(id, { nama, kode: deriveKodeMapel(nama, short) });
    }
  }

  // Map Teachers
  const teacherMap = new Map<string, string>();
  const teachersNode = (root.teachers as Record<string, unknown> | undefined)?.teacher;
  for (const t of asArray<Record<string, unknown>>(teachersNode as Record<string, unknown>)) {
    const id = cleanStr(t.id, 40);
    const nama = cleanStr(t.name ?? t.short, 120);
    if (id && nama) {
      teacherMap.set(id, nama);
    }
  }

  // Map Classes
  const classMap = new Map<string, string>();
  const classesNode = (root.classes as Record<string, unknown> | undefined)?.class;
  for (const c of asArray<Record<string, unknown>>(classesNode as Record<string, unknown>)) {
    const id = cleanStr(c.id, 40);
    const nama = cleanStr(c.name ?? c.short, 80);
    if (id && nama) {
      classMap.set(id, nama);
    }
  }

  // Map Classrooms
  const roomMap = new Map<string, string>();
  const roomsNode = (root.classrooms as Record<string, unknown> | undefined)?.classroom;
  for (const r of asArray<Record<string, unknown>>(roomsNode as Record<string, unknown>)) {
    const id = cleanStr(r.id, 40);
    const nama = cleanStr(r.name ?? r.short, 60);
    if (id && nama) {
      roomMap.set(id, nama);
    }
  }

  // Map Lessons
  interface AscLesson {
    subjectid: string;
    classids: string[];
    teacherids: string[];
    classroomids: string[];
  }
  const lessonMap = new Map<string, AscLesson>();
  const lessonsNode = (root.lessons as Record<string, unknown> | undefined)?.lesson;
  for (const l of asArray<Record<string, unknown>>(lessonsNode as Record<string, unknown>)) {
    const id = cleanStr(l.id, 40);
    if (!id) continue;
    lessonMap.set(id, {
      subjectid: cleanStr(l.subjectid, 40),
      classids: cleanStr(l.classids, 200)
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      teacherids: cleanStr(l.teacherids, 200)
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      classroomids: cleanStr(l.classroomids, 200)
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    });
  }

  // Build rows from Cards
  const cardsNode = (root.cards as Record<string, unknown> | undefined)?.card;
  const rows: ParsedScheduleRow[] = [];
  const teacherSet = new Set<string>();
  const classSet = new Set<string>();

  for (const card of asArray<Record<string, unknown>>(cardsNode as Record<string, unknown>)) {
    if (rows.length >= MAX_PARSED_ROWS) break;
    const lessonId = cleanStr(card.lessonid, 40);
    const lesson = lessonMap.get(lessonId);
    if (!lesson) continue;

    const periodId = cleanStr(card.period, 20);
    const period = periodMap.get(periodId);
    const daysBits = cleanStr(card.days, 12);

    let mappedDays: HariBelajar[] = [];
    const exactDef = dayDefs.find((d) => d.days === daysBits);
    if (exactDef) {
      mappedDays = [exactDef.hari];
    } else if (/^[01]{5,7}$/.test(daysBits)) {
      mappedDays = normalizeHariFromBitmask(daysBits);
    } else {
      const direct = normalizeHari(daysBits);
      if (direct) mappedDays = [direct];
    }
    if (mappedDays.length === 0) mappedDays = ['Senin'];

    const subject = subjectMap.get(lesson.subjectid) ?? {
      nama: lesson.subjectid || 'Tanpa Mapel',
      kode: deriveKodeMapel(lesson.subjectid || 'MPL'),
    };
    const kelasNama =
      lesson.classids
        .map((cid) => classMap.get(cid) ?? cid)
        .filter(Boolean)
        .join(', ') || 'Umum';
    const guruNama = lesson.teacherids
      .map((tid) => teacherMap.get(tid) ?? tid)
      .filter(Boolean)
      .join(', ');

    const cardRoomIds = cleanStr(card.classroomids, 120)
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    const roomIds = cardRoomIds.length > 0 ? cardRoomIds : lesson.classroomids;
    const ruang = roomIds
      .map((rid) => roomMap.get(rid) ?? rid)
      .filter(Boolean)
      .join(', ');

    if (guruNama) {
      for (const t of lesson.teacherids) {
        const tn = teacherMap.get(t);
        if (tn) teacherSet.add(tn);
      }
    }
    classSet.add(kelasNama);

    for (const hari of mappedDays) {
      if (rows.length >= MAX_PARSED_ROWS) break;
      rows.push({
        hari,
        jam_ke: period?.name ?? (periodId || '1'),
        waktu_mulai: period?.start ?? '',
        waktu_selesai: period?.end ?? '',
        mapel_nama: subject.nama,
        mapel_kode: subject.kode,
        kelas_nama: kelasNama,
        guru_nama: guruNama,
        ruang,
      });
    }
  }

  return {
    format: 'aSc Timetables XML',
    rows,
    teachers: Array.from(teacherSet).sort((a, b) => a.localeCompare(b)),
    classes: Array.from(classSet).sort((a, b) => a.localeCompare(b)),
    textPreview: xmlText.slice(0, 2000),
    warning:
      rows.length === 0
        ? 'Format XML aSc Timetables terbaca, tetapi tidak ditemukan elemen <card> yang cocok dengan <lesson>.'
        : rows.length >= MAX_PARSED_ROWS
          ? `Menampilkan maksimal ${MAX_PARSED_ROWS} baris pertama. Gunakan filter Guru/Kelas untuk memilih jadwal Anda.`
          : null,
  };
}

function findColumnValue(row: Record<string, unknown>, aliases: readonly string[]): string {
  const entries = Object.entries(row);
  for (const [key, val] of entries) {
    const lk = key.toLowerCase().trim();
    if (aliases.some((alias) => lk === alias || lk.includes(alias))) {
      return cleanStr(val, 140);
    }
  }
  return '';
}

function parseSpreadsheetRows(buffer: Buffer): {
  rows: ParsedScheduleRow[];
  teachers: string[];
  classes: string[];
  textPreview: string;
} {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const rows: ParsedScheduleRow[] = [];
  const teacherSet = new Set<string>();
  const classSet = new Set<string>();

  for (const sheetName of wb.SheetNames.slice(0, 5)) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    for (const raw of jsonRows) {
      if (rows.length >= MAX_PARSED_ROWS) break;
      const hariRaw = findColumnValue(raw, ['hari', 'day']);
      const hari = normalizeHari(hariRaw);
      const mapelNama = findColumnValue(raw, [
        'mata pelajaran',
        'mapel',
        'subject',
        'pelajaran',
      ]);
      if (!hari || !mapelNama) continue;

      const kodeRaw = findColumnValue(raw, ['kode mapel', 'kode', 'short', 'singkatan']);
      const jamKe =
        findColumnValue(raw, ['jam ke', 'jam_ke', 'period', 'jam pelajaran', 'jam']) || '1';
      const waktuMulai = findColumnValue(raw, ['mulai', 'start', 'waktu_mulai']);
      const waktuSelesai = findColumnValue(raw, ['selesai', 'end', 'waktu_selesai']);
      const kelasNama = findColumnValue(raw, ['kelas', 'class', 'rombel']) || 'Umum';
      const guruNama = findColumnValue(raw, ['guru', 'teacher', 'pengajar']);
      const ruang = findColumnValue(raw, ['ruang', 'room', 'classroom']);

      if (guruNama) teacherSet.add(guruNama);
      classSet.add(kelasNama);

      rows.push({
        hari,
        jam_ke: jamKe,
        waktu_mulai: waktuMulai,
        waktu_selesai: waktuSelesai,
        mapel_nama: mapelNama,
        mapel_kode: deriveKodeMapel(mapelNama, kodeRaw),
        kelas_nama: kelasNama,
        guru_nama: guruNama,
        ruang,
      });
    }
  }

  return {
    rows,
    teachers: Array.from(teacherSet).sort((a, b) => a.localeCompare(b)),
    classes: Array.from(classSet).sort((a, b) => a.localeCompare(b)),
    textPreview: workbookToText(buffer),
  };
}

/**
 * Mengurai file jadwal berbagai format:
 * - XML (termasuk ekspor aSc Timetables)
 * - Excel (.xlsx, .xls, .ods) & CSV
 * - JSON
 * - PDF, PNG, JPG, WEBP, TXT (mengembalikan textPreview agar bisa dianalisis AI Gemini)
 */
export async function parseScheduleFile(
  fileName: string,
  base64Data: string,
  mimeType = ''
): Promise<ScheduleFileParseResult> {
  const ext = getExtension(fileName);
  const buffer = decodeBase64File(base64Data);

  if (ext === 'xml') {
    const xmlText = buffer.toString('utf-8');
    const ascResult = parseAscTimetablesXml(xmlText);
    if (ascResult) return ascResult;
    return {
      format: 'XML',
      rows: [],
      teachers: [],
      classes: [],
      textPreview: xmlText.slice(0, MAX_TEXT_CHARS),
      warning:
        'File XML bukan struktur standar aSc Timetables (<timetable>). Anda tetap dapat menganalisis teksnya menggunakan AI Gemini.',
    };
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'ods' || ext === 'csv') {
    const { rows, teachers, classes, textPreview } = parseSpreadsheetRows(buffer);
    return {
      format: ext === 'csv' ? 'CSV' : `Excel (${ext.toUpperCase()})`,
      rows,
      teachers,
      classes,
      textPreview,
      warning:
        rows.length === 0
          ? 'Format kolom spreadsheet tidak langsung cocok dengan kolom Hari/Mapel (mis. format matriks). Klik "Analisis Jadwal dengan AI Gemini" agar AI mengekstrak jadwal dari isi tabel ini.'
          : null,
    };
  }

  if (ext === 'json') {
    const text = buffer.toString('utf-8');
    try {
      const parsed = JSON.parse(text) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { rows?: unknown }).rows)
          ? (parsed as { rows: unknown[] }).rows
          : [];
      const rows: ParsedScheduleRow[] = [];
      const teacherSet = new Set<string>();
      const classSet = new Set<string>();
      for (const item of arr.slice(0, MAX_PARSED_ROWS)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const hari = normalizeHari(cleanStr(obj.hari ?? obj.day, 20));
        const mapelNama = cleanStr(obj.mapel_nama ?? obj.mapel ?? obj.subject, 100);
        if (!hari || !mapelNama) continue;
        const guruNama = cleanStr(obj.guru_nama ?? obj.guru ?? obj.teacher, 120);
        const kelasNama = cleanStr(obj.kelas_nama ?? obj.kelas ?? obj.class, 80) || 'Umum';
        if (guruNama) teacherSet.add(guruNama);
        classSet.add(kelasNama);
        rows.push({
          hari,
          jam_ke: cleanStr(obj.jam_ke ?? obj.period, 20) || '1',
          waktu_mulai: cleanStr(obj.waktu_mulai ?? obj.start, 10),
          waktu_selesai: cleanStr(obj.waktu_selesai ?? obj.end, 10),
          mapel_nama: mapelNama,
          mapel_kode: deriveKodeMapel(mapelNama, cleanStr(obj.mapel_kode ?? obj.kode, 20)),
          kelas_nama: kelasNama,
          guru_nama: guruNama,
          ruang: cleanStr(obj.ruang ?? obj.room, 60),
        });
      }
      return {
        format: 'JSON',
        rows,
        teachers: Array.from(teacherSet).sort((a, b) => a.localeCompare(b)),
        classes: Array.from(classSet).sort((a, b) => a.localeCompare(b)),
        textPreview: text.slice(0, MAX_TEXT_CHARS),
        warning:
          rows.length === 0
            ? 'JSON belum cocok dengan daftar jadwal. Anda bisa menggunakan tombol Analisis Jadwal dengan AI Gemini.'
            : null,
      };
    } catch {
      return {
        format: 'JSON',
        rows: [],
        teachers: [],
        classes: [],
        textPreview: text.slice(0, MAX_TEXT_CHARS),
        warning: 'Format JSON tidak valid.',
      };
    }
  }

  // Fallback untuk PDF, PNG, JPG, WEBP, TXT, MD
  const extracted = await extractTextFromUploadedFile(fileName, base64Data, mimeType);
  return {
    format: extracted.format,
    rows: [],
    teachers: [],
    classes: [],
    textPreview: extracted.text,
    warning:
      extracted.warning ??
      'Teks berhasil dibaca dari file. Klik "Analisis Jadwal dengan AI Gemini" untuk mengubahnya menjadi tabel jadwal otomatis.',
  };
}

export function normalizeImportedHari(raw: string): HariBelajar {
  return normalizeHari(raw) ?? 'Senin';
}
