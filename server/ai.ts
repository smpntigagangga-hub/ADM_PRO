import { GoogleGenAI } from '@google/genai';
import type { AiStatus, KalenderKategori } from '../src/types/domain.ts';

export const GEMINI_MODEL = 'gemini-4-hydrogen';

function cleanKey(raw: string | undefined): string {
  return (raw ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function getCandidateApiKeys(): string[] {
  const candidates = [
    cleanKey(process.env.GEMINI_API_KEY_CUSTOM),
    cleanKey(process.env.CUSTOM_GEMINI_API_KEY),
    cleanKey(process.env.GOOGLE_AI_API_KEY),
    cleanKey(process.env.GEMINI_API_KEY),
  ].filter((k) => k.length > 0);
  return Array.from(new Set(candidates));
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function getAiStatus(): AiStatus {
  const configured = getCandidateApiKeys().length > 0;
  return {
    configured,
    provider: 'Gemini',
    model: GEMINI_MODEL,
  };
}

type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

function isTransientError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes('503') ||
    message.includes('502') ||
    message.includes('504') ||
    message.includes('500') ||
    message.includes('unavailable') ||
    message.includes('timeout') ||
    message.includes('econnreset') ||
    message.includes('fetch failed')
  );
}

interface ExtractedApiError {
  readonly status: number | null;
  readonly reason: string;
  readonly detailMessage: string;
}

function parseGoogleErrorJson(text: string): { reason: string; message: string } | null {
  const candidates = [text];
  const firstObj = text.indexOf('{');
  const lastObj = text.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    candidates.push(text.slice(firstObj, lastObj + 1));
  }

  for (const snippet of candidates) {
    try {
      const rawParsed = JSON.parse(snippet) as unknown;
      const parsed = (
        Array.isArray(rawParsed) ? rawParsed[0] : rawParsed
      ) as {
        error?: {
          message?: string;
          status?: string;
          details?: readonly { reason?: string; '@type'?: string }[];
        };
        message?: string;
      } | null;
      const errObj = parsed?.error;
      const msg =
        (typeof errObj?.message === 'string' && errObj.message.trim()) ||
        (typeof parsed?.message === 'string' && parsed.message.trim()) ||
        '';
      const detailReason = Array.isArray(errObj?.details)
        ? errObj.details.find((d) => typeof d?.reason === 'string')?.reason ?? ''
        : '';
      const statusStr = typeof errObj?.status === 'string' ? errObj.status : '';
      const reason = detailReason || statusStr;
      if (msg || reason) {
        return { reason, message: msg };
      }
    } catch {
      // coba ekstraksi regex di bawah
    }
  }

  const reasonMatch = text.match(/"reason"\s*:\s*"([^"]+)"/);
  const msgMatch = text.match(/"message"\s*:\s*"([^"]+)"/);
  if (reasonMatch?.[1] || msgMatch?.[1]) {
    return {
      reason: reasonMatch?.[1] ?? '',
      message: msgMatch?.[1] ?? '',
    };
  }

  return null;
}

async function extractApiErrorDetails(error: unknown): Promise<ExtractedApiError> {
  const fallbackMsg = error instanceof Error ? error.message : String(error);
  if (!error || typeof error !== 'object') {
    return { status: null, reason: '', detailMessage: fallbackMsg };
  }

  const obj = error as Record<string, unknown>;
  const rawStatus = obj.statusCode ?? obj.status;
  const status =
    typeof rawStatus === 'number' && Number.isFinite(rawStatus)
      ? rawStatus
      : (() => {
          const m = fallbackMsg.match(/\b([45]\d{2})\b/);
          return m?.[1] ? Number.parseInt(m[1], 10) : null;
        })();

  const candidates: string[] = [];
  if (typeof obj.body === 'string' && obj.body.trim()) {
    candidates.push(obj.body.trim());
  } else if (obj.body && typeof obj.body === 'object') {
    try {
      candidates.push(JSON.stringify(obj.body));
    } catch {
      // abaikan
    }
  }
  if (typeof obj.rawValue === 'string' && obj.rawValue.trim()) {
    candidates.push(obj.rawValue.trim());
  }
  if (typeof obj.responseText === 'string' && obj.responseText.trim()) {
    candidates.push(obj.responseText.trim());
  }

  const httpMeta = obj.httpMeta;
  if (httpMeta && typeof httpMeta === 'object') {
    const resp = (httpMeta as Record<string, unknown>).response;
    if (resp && typeof (resp as Response).text === 'function') {
      try {
        const resObj = resp as Response;
        if (!resObj.bodyUsed) {
          const bodyText = (await resObj.clone().text()).trim();
          if (bodyText) candidates.push(bodyText);
        }
      } catch {
        // abaikan jika stream sudah terbaca
      }
    }
  }

  for (const cand of candidates) {
    const parsed = parseGoogleErrorJson(cand);
    if (parsed) {
      return {
        status,
        reason: parsed.reason,
        detailMessage: parsed.message || cand.slice(0, 300),
      };
    }
  }

  if (candidates[0]) {
    return { status, reason: '', detailMessage: candidates[0].slice(0, 300) };
  }

  return {
    status,
    reason: '',
    detailMessage: fallbackMsg.replace(/:\s*\{"httpMeta":[\s\S]*$/, '').trim() || fallbackMsg,
  };
}

async function mapGeminiError(error: unknown): Promise<Error> {
  const details = await extractApiErrorDetails(error);
  const singleLineDetail = details.detailMessage.replace(/\s+/g, ' ').trim().slice(0, 240);
  console.warn(
    `[ADM_PRO][Gemini] status=${details.status ?? '-'} reason=${details.reason || '-'} detail=${singleLineDetail}`
  );

  const combined = `${details.reason} ${details.detailMessage}`.toLowerCase();

  if (
    combined.includes('api_key_service_blocked') ||
    combined.includes('service_disabled') ||
    combined.includes('api_key_http_referrer_blocked') ||
    combined.includes('requests from referer')
  ) {
    return new Error(
      'Kunci API ini belum mengizinkan akses ke Gemini API (Generative Language API). Gunakan kunci API Gemini langsung dari Google AI Studio (bukan kunci Firebase atau kunci yang dibatasi domain) di panel Settings > Secrets.'
    );
  }

  if (combined.includes('access_token_type_unsupported')) {
    return new Error(
      'Kunci API pada GEMINI_API_KEY di panel Settings > Secrets belum terpilih, sudah kedaluwarsa, atau belum didukung (kemungkinan terbatasi akun sekolah/organisasi). Pilih kunci Gemini yang aktif di dropdown GEMINI_API_KEY, atau buat API key gratis dari akun Gmail pribadi di aistudio.google.com/apikey lalu simpan di Settings > Secrets dengan nama GEMINI_API_KEY_CUSTOM.'
    );
  }

  if (
    combined.includes('api_key_invalid') ||
    combined.includes('api key not valid') ||
    combined.includes('api_key_expired') ||
    combined.includes('invalid api key') ||
    combined.includes('permission_denied') ||
    details.status === 403 ||
    details.status === 401
  ) {
    return new Error(
      'Kunci API Gemini tidak valid atau belum memiliki izin. Pilih kunci yang valid pada GEMINI_API_KEY di Settings > Secrets, atau tambahkan secret baru bernama GEMINI_API_KEY_CUSTOM dengan API key dari Google AI Studio (tanpa spasi/tanda kutip).'
    );
  }

  if (
    combined.includes('resource_exhausted') ||
    combined.includes('quota') ||
    details.status === 429
  ) {
    return new Error(
      'Batas permintaan gratis Gemini sedang penuh sementara (429). Tunggu beberapa saat lalu coba lagi, atau tingkatkan paket kunci API di panel Settings > Secrets.'
    );
  }

  if (combined.includes('not_found') || details.status === 404) {
    return new Error(
      `Model AI (${GEMINI_MODEL}) tidak ditemukan (404). Silakan coba ulang atau periksa konfigurasi model di server.`
    );
  }

  if (details.status === 400) {
    return new Error(
      `Permintaan ke AI Gemini ditolak (400): ${details.detailMessage || 'Format permintaan tidak diterima server AI.'}`
    );
  }

  return new Error(details.detailMessage || 'Gagal menghubungi layanan AI Gemini.');
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function isAuthKeyError(error: unknown): Promise<boolean> {
  const details = await extractApiErrorDetails(error);
  const combined = `${details.reason} ${details.detailMessage}`.toLowerCase();
  return (
    details.status === 401 ||
    details.status === 403 ||
    combined.includes('api_key_invalid') ||
    combined.includes('access_token_type_unsupported') ||
    combined.includes('api key not valid')
  );
}

async function executeWithRetry<T>(fn: (ai: GoogleGenAI) => Promise<T>): Promise<T> {
  const keys = getCandidateApiKeys();
  if (keys.length === 0) {
    throw new Error(
      'Layanan AI Gemini belum aktif di server. Pilih kunci pada GEMINI_API_KEY atau tambahkan GEMINI_API_KEY_CUSTOM di panel Settings > Secrets.'
    );
  }

  let lastError: unknown;
  for (let keyIdx = 0; keyIdx < keys.length; keyIdx += 1) {
    const ai = createGeminiClient(keys[keyIdx]!);
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await fn(ai);
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts && isTransientError(error)) {
          await sleep(800 * attempt);
          continue;
        }
        if (keyIdx < keys.length - 1 && (await isAuthKeyError(error))) {
          break;
        }
        throw await mapGeminiError(error);
      }
    }
  }
  throw await mapGeminiError(lastError);
}

export async function callGeminiText(
  prompt: string,
  options: {
    readonly systemInstruction: string;
    readonly thinkingLevel?: ThinkingLevel;
  }
): Promise<string> {
  const explicitThinking =
    options.thinkingLevel && options.thinkingLevel !== 'high'
      ? options.thinkingLevel
      : undefined;
  return executeWithRetry(async (ai) => {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: prompt,
      system_instruction: options.systemInstruction,
      ...(explicitThinking
        ? { generation_config: { thinking_level: explicitThinking } }
        : {}),
      store: false,
    });
    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Respons dari AI Gemini kosong. Silakan coba ulang.');
    }
    return text;
  });
}

export interface GeminiMediaPart {
  readonly type: 'image' | 'document';
  readonly mime_type: string;
  readonly data: string;
}

export async function callGeminiJson(
  prompt: string,
  options: {
    readonly systemInstruction: string;
    readonly schema: Record<string, unknown>;
    readonly thinkingLevel?: ThinkingLevel;
    readonly media?: readonly GeminiMediaPart[];
  }
): Promise<string> {
  const explicitThinking =
    options.thinkingLevel && options.thinkingLevel !== 'high'
      ? options.thinkingLevel
      : undefined;
  const inputPayload =
    options.media && options.media.length > 0
      ? [
          ...options.media.map((m) => ({
            type: m.type,
            mime_type: m.mime_type,
            data: m.data,
          })),
          { type: 'text' as const, text: prompt },
        ]
      : prompt;
  return executeWithRetry(async (ai) => {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: inputPayload,
      system_instruction: options.systemInstruction,
      ...(explicitThinking
        ? { generation_config: { thinking_level: explicitThinking } }
        : {}),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: options.schema,
      },
      store: false,
    });
    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Respons JSON dari AI Gemini kosong. Silakan coba ulang.');
    }
    return text;
  });
}

export const SCHEDULE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          hari: {
            type: 'string',
            enum: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
          },
          jam_ke: { type: 'string' },
          waktu_mulai: { type: 'string' },
          waktu_selesai: { type: 'string' },
          mapel_nama: { type: 'string' },
          mapel_kode: { type: 'string' },
          kelas_nama: { type: 'string' },
          guru_nama: { type: 'string' },
          ruang: { type: 'string' },
        },
        required: ['hari', 'jam_ke', 'mapel_nama', 'kelas_nama'],
      },
    },
  },
  required: ['rows'],
};

export const CALENDAR_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    ringkasan: {
      type: 'string',
      description:
        'Ringkasan singkat bahasa Indonesia mengenai bulan yang berhasil dipindai, cakupan agenda, dan catatan bila ada bagian kalender yang kurang terbaca.',
    },
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          judul: { type: 'string' },
          tanggal_mulai: {
            type: 'string',
            description: 'Format YYYY-MM-DD',
          },
          tanggal_selesai: {
            type: 'string',
            description: 'Format YYYY-MM-DD',
          },
          kategori: {
            type: 'string',
            enum: ['libur_nasional', 'libur_semester', 'asesmen', 'kegiatan_sekolah'],
          },
          is_efektif: {
            type: 'boolean',
            description: 'true jika masih kegiatan efektif belajar, false jika memotong jam belajar',
          },
        },
        required: ['judul', 'tanggal_mulai', 'tanggal_selesai', 'kategori', 'is_efektif'],
      },
    },
  },
  required: ['events'],
};

export const ATP_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    atp: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tp_id: { type: 'string' },
          urutan: { type: 'integer' },
          alokasi_jp: { type: 'integer' },
          catatan_alur: { type: 'string' },
        },
        required: ['tp_id', 'urutan', 'alokasi_jp', 'catatan_alur'],
      },
    },
  },
  required: ['atp'],
};

export const RPM_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    judul: { type: 'string' },
    model_pembelajaran: { type: 'string' },
    tujuan_pembelajaran: { type: 'string' },
    langkah_pembelajaran: { type: 'string' },
    asesmen: { type: 'string' },
    refleksi: { type: 'string' },
  },
  required: [
    'judul',
    'model_pembelajaran',
    'tujuan_pembelajaran',
    'langkah_pembelajaran',
    'asesmen',
    'refleksi',
  ],
};

export interface ParsedCalendarEventDraft {
  readonly judul: string;
  readonly tanggal_mulai: string;
  readonly tanggal_selesai: string;
  readonly kategori: KalenderKategori;
  readonly is_efektif: boolean;
}

const VALID_KATEGORI = new Set<KalenderKategori>([
  'libur_nasional',
  'libur_semester',
  'asesmen',
  'kegiatan_sekolah',
]);

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function sanitizeParsedCalendarEvents(rawJson: string): ParsedCalendarEventDraft[] {
  let parsed: { events?: unknown };
  try {
    parsed = JSON.parse(extractJsonObject(rawJson)) as { events?: unknown };
  } catch {
    throw new Error(
      'Format balasan dari AI Gemini belum sesuai JSON kalender. Silakan klik analisis ulang atau periksa isi teks dokumen.'
    );
  }

  if (!Array.isArray(parsed.events)) return [];

  const seen = new Set<string>();
  const results: ParsedCalendarEventDraft[] = [];
  for (const item of parsed.events) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const judul = typeof obj.judul === 'string' ? obj.judul.trim().slice(0, 140) : '';
    const tglMulai = typeof obj.tanggal_mulai === 'string' ? obj.tanggal_mulai.trim() : '';
    const tglSelesai =
      typeof obj.tanggal_selesai === 'string' && obj.tanggal_selesai.trim()
        ? obj.tanggal_selesai.trim()
        : tglMulai;
    const kategoriRaw = typeof obj.kategori === 'string' ? obj.kategori.trim() : '';
    const kategori: KalenderKategori = VALID_KATEGORI.has(kategoriRaw as KalenderKategori)
      ? (kategoriRaw as KalenderKategori)
      : 'kegiatan_sekolah';
    const isEfektif = typeof obj.is_efektif === 'boolean' ? obj.is_efektif : false;

    if (
      judul.length > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(tglMulai) &&
      /^\d{4}-\d{2}-\d{2}$/.test(tglSelesai) &&
      tglSelesai >= tglMulai
    ) {
      const dedupeKey = `${tglMulai}|${tglSelesai}|${judul.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      results.push({
        judul,
        tanggal_mulai: tglMulai,
        tanggal_selesai: tglSelesai,
        kategori,
        is_efektif: isEfektif,
      });
    }
  }

  results.sort((a, b) =>
    a.tanggal_mulai.localeCompare(b.tanggal_mulai) ||
    a.tanggal_selesai.localeCompare(b.tanggal_selesai) ||
    a.judul.localeCompare(b.judul)
  );
  return results;
}
