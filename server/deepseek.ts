import type { AiStatus, KalenderKategori } from '../src/types/domain.ts';

function getDeepSeekConfig() {
  const apiKey = (process.env.DEEPSEEK_API_KEY ?? '').trim();
  const baseUrlRaw = (process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com').trim();
  const baseUrl = baseUrlRaw.replace(/\/+$/, '');
  const model = (process.env.DEEPSEEK_MODEL ?? 'deepseek-chat').trim() || 'deepseek-chat';
  return { apiKey, baseUrl, model };
}

export function getAiStatus(): AiStatus {
  const { apiKey, model } = getDeepSeekConfig();
  return {
    configured: apiKey.length > 0,
    provider: 'DeepSeek',
    model,
  };
}

interface DeepSeekChatMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

interface DeepSeekResponse {
  readonly choices?: readonly {
    readonly message?: {
      readonly content?: string;
    };
  }[];
  readonly error?: {
    readonly message?: string;
  };
}

function validateAllowedBaseUrl(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    // Blokir alamat privat / loopback untuk keamanan
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function callDeepSeek(
  messages: readonly DeepSeekChatMessage[],
  options: { readonly jsonMode?: boolean; readonly temperature?: number } = {}
): Promise<string> {
  const { apiKey, baseUrl, model } = getDeepSeekConfig();

  if (!apiKey) {
    throw new Error(
      'DEEPSEEK_API_KEY belum dikonfigurasi di server. Tambahkan variabel DEEPSEEK_API_KEY pada file .env atau pengaturan Secrets server.'
    );
  }

  if (!validateAllowedBaseUrl(baseUrl)) {
    throw new Error('DEEPSEEK_BASE_URL tidak valid.');
  }

  const endpoint = `${baseUrl}/chat/completions`;
  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: options.temperature ?? 0.3,
  };
  if (options.jsonMode) {
    payload.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawBody = await response.text();
    let data: DeepSeekResponse | null = null;
    try {
      data = JSON.parse(rawBody) as DeepSeekResponse;
    } catch {
      data = null;
    }

    if (!response.ok) {
      const msg =
        data?.error?.message ??
        (rawBody.trim().slice(0, 200) || `HTTP ${response.status}`);
      throw new Error(`Permintaan ke DeepSeek gagal (${response.status}): ${msg}`);
    }

    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('Respons dari DeepSeek kosong.');
    }

    return content;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(
        'Waktu tunggu ke DeepSeek habis (45 detik). Coba persingkat teks dokumen atau ulangi beberapa saat lagi.'
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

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
      'Format balasan dari DeepSeek belum sesuai JSON kalender. Silakan klik analisis ulang atau periksa isi teks dokumen.'
    );
  }

  if (!Array.isArray(parsed.events)) return [];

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
      results.push({
        judul,
        tanggal_mulai: tglMulai,
        tanggal_selesai: tglSelesai,
        kategori,
        is_efektif: isEfektif,
      });
    }
  }
  return results;
}
