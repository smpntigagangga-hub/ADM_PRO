import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { readFileAsBase64, type EncodedFilePayload } from '../../lib/fileUpload';
import { formatFriendlyFirestoreError } from '../../lib/firebase';
import {
  createBulkKalenderEvents,
  createKalenderEvent,
  deleteKalenderEvent,
} from '../../lib/firestoreStore';
import {
  KATEGORI_KALENDER_LABELS,
  type AiStatus,
  type KalenderKategori,
  type PublicUser,
  type WorkspaceSnapshot,
} from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';

interface KalenderPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly aiStatus: AiStatus;
  readonly onRefreshWorkspace: () => Promise<void>;
}

interface AiEventDraft {
  readonly judul: string;
  readonly tanggal_mulai: string;
  readonly tanggal_selesai: string;
  readonly kategori: KalenderKategori;
  readonly is_efektif: boolean;
  selected: boolean;
}

export function KalenderPage({
  currentUser,
  workspace,
  aiStatus,
  onRefreshWorkspace,
}: KalenderPageProps) {
  const [selectedSemId, setSelectedSemId] = useState('');
  const [kaldikText, setKaldikText] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileAttachment, setFileAttachment] = useState<EncodedFilePayload | null>(null);
  const [aiSummary, setAiSummary] = useState<string>('');
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiDrafts, setAiDrafts] = useState<AiEventDraft[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form manual
  const [judul, setJudul] = useState('');
  const [tglMulai, setTglMulai] = useState('');
  const [tglSelesai, setTglSelesai] = useState('');
  const [kategori, setKategori] = useState<KalenderKategori>('libur_nasional');
  const [isEfektif, setIsEfektif] = useState(false);

  useEffect(() => {
    if (!selectedSemId && workspace.semester[0]) {
      setSelectedSemId(workspace.semester[0].id);
    }
  }, [selectedSemId, workspace.semester]);

  const currentSemester = workspace.semester.find((s) => s.id === selectedSemId);
  const currentTa = currentSemester
    ? workspace.tahun_ajaran.find((t) => t.id === currentSemester.tahun_ajaran_id)
    : undefined;

  const events = workspace.kalender_event
    .filter((ev) => ev.semester_id === selectedSemId)
    .sort((a, b) => a.tanggal_mulai.localeCompare(b.tanggal_mulai));

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    setAiSummary('');
    setFileName(file.name);
    setIsReadingFile(true);

    const isMultimodalDoc =
      file.type === 'application/pdf' ||
      file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      file.type === 'image/jpg' ||
      file.type === 'image/webp' ||
      /\.(pdf|png|jpe?g|webp)$/i.test(file.name);

    try {
      const payload = await readFileAsBase64(file);
      if (isMultimodalDoc && file.size <= 8 * 1024 * 1024) {
        setFileAttachment(payload);
      } else {
        setFileAttachment(null);
      }
      const res = await apiRequest<{
        format: string;
        text: string;
        warning: string | null;
      }>('/api/files/extract-text', {
        method: 'POST',
        body: payload,
      });
      setKaldikText(res.text);
      if (isMultimodalDoc && file.size <= 8 * 1024 * 1024) {
        setMessage(
          `File ${res.format} "${file.name}" siap dianalisis dalam mode baca visual langsung (PDF/gambar asli dikirim bersama teks ke AI Gemini agar tabel, warna merah & legenda terbaca lengkap).`
        );
      } else if (res.warning) {
        setError(res.warning);
      } else {
        setMessage(
          `File ${res.format} "${file.name}" berhasil dibaca. Periksa teks di bawah lalu klik "Analisis Kalender dengan AI Gemini".`
        );
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal membaca file Kalender Pendidikan.'
      );
    } finally {
      setIsReadingFile(false);
      e.target.value = '';
    }
  };

  const handleAnalyzeWithAi = async () => {
    setError(null);
    setMessage(null);
    setAiSummary('');

    if (!currentSemester) {
      setError(
        'Pilih atau buat Semester terlebih dahulu di menu Panel Admin → Master Data sebelum menganalisis kalender.'
      );
      return;
    }
    if (!fileAttachment && kaldikText.trim().length < 20) {
      setError(
        'Unggah file Kalender Pendidikan (PDF/PNG/JPG) atau tempel isi kalender (minimal 20 karakter) terlebih dahulu.'
      );
      return;
    }

    setIsAnalyzing(true);
    try {
      const res = await apiRequest<{
        events: Omit<AiEventDraft, 'selected'>[];
        summary?: string;
        usedMultimodal?: boolean;
      }>('/api/ai/analyze-calendar', {
        method: 'POST',
        body: {
          text: kaldikText,
          tahun_ajaran: currentTa?.nama ?? '',
          semester_label: `${currentSemester.jenis} (${currentSemester.tanggal_mulai} s.d. ${currentSemester.tanggal_selesai})`,
          ...(fileAttachment ? { fileAttachment } : {}),
        },
      });
      setAiDrafts(res.events.map((ev) => ({ ...ev, selected: true })));
      if (res.summary) setAiSummary(res.summary);
      if (res.events.length === 0) {
        setError(
          'AI Gemini belum menemukan tanggal agenda yang jelas. Pastikan file atau teks memuat bulan/tahun kegiatan secara jelas.'
        );
      } else {
        const modeNote = res.usedMultimodal ? ' (mode baca visual langsung)' : '';
        setMessage(
          `AI Gemini menemukan ${res.events.length} agenda${modeNote}. Silakan periksa daftar hasil analisis sebelum disimpan.`
        );
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menganalisis kalender.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveAiDrafts = async () => {
    const chosen = aiDrafts.filter((d) => d.selected);
    if (chosen.length === 0 || !currentSemester) return;
    setError(null);
    try {
      const added = await createBulkKalenderEvents(
        currentSemester,
        chosen.map((d) => ({
          judul: d.judul,
          tanggal_mulai: d.tanggal_mulai,
          tanggal_selesai: d.tanggal_selesai,
          kategori: d.kategori,
          is_efektif: d.is_efektif,
        })),
        { uid: currentUser.id, isAdmin: currentUser.role === 'admin' }
      );
      setAiDrafts([]);
      await onRefreshWorkspace();
      setMessage(
        `${added} agenda hasil analisis AI berhasil disimpan dan Minggu Efektif telah dihitung ulang.`
      );
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleAddManual = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentSemester) {
      setError('Pilih semester terlebih dahulu.');
      return;
    }
    setError(null);
    setMessage(null);
    try {
      await createKalenderEvent(
        {
          semester_id: currentSemester.id,
          judul,
          tanggal_mulai: tglMulai,
          tanggal_selesai: tglSelesai || tglMulai,
          kategori,
          is_efektif: isEfektif,
        },
        currentSemester,
        { uid: currentUser.id, isAdmin: currentUser.role === 'admin' }
      );
      setJudul('');
      setTglMulai('');
      setTglSelesai('');
      await onRefreshWorkspace();
      setMessage('Event kalender disimpan dan Minggu Efektif otomatis diperbarui.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await deleteKalenderEvent(id, currentSemester, {
        uid: currentUser.id,
        isAdmin: currentUser.role === 'admin',
      });
      await onRefreshWorkspace();
      setMessage('Event dihapus dan Minggu Efektif diperbarui.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Kalender Pendidikan"
        subtitle={
          currentSemester
            ? `Semester ${currentSemester.jenis.toUpperCase()} · Tahun Ajaran ${currentTa?.nama ?? '-'} (${currentSemester.tanggal_mulai} s.d. ${currentSemester.tanggal_selesai})`
            : 'Belum ada semester dipilih'
        }
        schoolProfile={workspace.school_profile}
      />

      <section className="no-print rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Kalender Pendidikan
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Unggah atau tempel isi Kalender Pendidikan Dinas Pendidikan untuk dianalisis
              AI Gemini menjadi MPLS, asesmen, libur semester, libur nasional, dan
              libur daerah.
            </p>
          </div>
          <div className="w-full sm:w-64">
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Semester Aktif
            </label>
            <select
              value={selectedSemId}
              onChange={(e) => setSelectedSemId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {workspace.semester.length === 0 ? (
                <option value="">Belum ada semester (atur di Panel Admin)</option>
              ) : (
                workspace.semester.map((s) => {
                  const ta = workspace.tahun_ajaran.find((t) => t.id === s.tahun_ajaran_id);
                  return (
                    <option key={s.id} value={s.id}>
                      {ta?.nama ?? '-'} — Semester {s.jenis}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </div>

        {message ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
        ) : null}

        {error ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {/* Panel Unggah & Analisis AI Gemini */}
        <div className="mt-6 rounded-2xl bg-teal-50/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-teal-900">
              <Bot className="h-4 w-4" aria-hidden="true" />
              <span>Analisis Kalender dengan AI Gemini</span>
            </div>
            <span className="text-xs font-medium text-teal-800">
              Status: {aiStatus.configured ? `Siap (${aiStatus.model})` : 'Belum aktif di server'}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-teal-300 bg-white px-4 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>
                {isReadingFile
                  ? 'Membaca file...'
                  : fileName || 'Unggah File (PDF / PNG / JPG / Excel / XML / TXT)'}
              </span>
              <input
                type="file"
                disabled={isReadingFile}
                accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.ods,.xml,.csv,.json,.txt,.md"
                onChange={(e) => void handleFileUpload(e)}
                className="sr-only"
              />
            </label>
            <span className="text-xs text-slate-600">
              File PDF/PNG/JPG (≤ 8 MB) dibaca langsung secara visual bersama teks agar tabel warna &amp; legenda tidak terlewat.
            </span>
          </div>

          {fileAttachment ? (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-white px-3.5 py-2 text-xs text-teal-900">
              <span>
                Mode baca visual aktif: <strong>{fileAttachment.fileName}</strong> akan dikirim langsung ke AI Gemini.
              </span>
              <button
                type="button"
                onClick={() => {
                  setFileAttachment(null);
                  setFileName('');
                }}
                className="font-semibold text-rose-700 hover:underline"
              >
                Lepas file
              </button>
            </div>
          ) : null}

          <textarea
            rows={5}
            value={kaldikText}
            onChange={(e) => setKaldikText(e.target.value)}
            placeholder="Tempelkan rincian tanggal dari Kalender Pendidikan Dinas Pendidikan (MPLS, libur nasional/keagamaan/daerah, ASTS/PTS, ASAS/PAS, Ujian Sekolah, pembagian rapor, dan libur semester)..."
            className="mt-3 w-full rounded-xl border border-teal-200 bg-white p-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />

          {!aiStatus.configured ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Layanan AI Gemini belum aktif di server. Periksa pengaturan kunci API pada
                panel <strong>Settings &gt; Secrets</strong>. Sementara itu Anda tetap
                dapat menginput agenda kalender melalui formulir manual di bawah.
              </span>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isAnalyzing || isReadingFile}
              onClick={() => void handleAnalyzeWithAi()}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-700 disabled:opacity-50"
            >
              <Bot className="h-4 w-4" aria-hidden="true" />
              <span>{isAnalyzing ? 'Menganalisis...' : 'Analisis Kalender dengan AI Gemini'}</span>
            </button>
            {!selectedSemId ? (
              <span className="text-xs font-medium text-amber-800">
                Belum ada semester aktif — tambahkan di menu Panel Admin → Master Data.
              </span>
            ) : kaldikText.trim().length > 0 && kaldikText.trim().length < 20 ? (
              <span className="text-xs text-slate-600">
                Minimal 20 karakter ({kaldikText.trim().length}/20).
              </span>
            ) : null}
          </div>

          {aiDrafts.length > 0 ? (
            <div className="mt-5 rounded-xl border border-teal-200 bg-white p-4">
              {aiSummary ? (
                <p className="mb-3 rounded-lg bg-teal-50/80 px-3 py-2 text-xs leading-relaxed text-teal-900">
                  <strong>Catatan AI:</strong> {aiSummary}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900">
                  Hasil Analisis AI (centang yang ingin disimpan)
                </p>
                <button
                  type="button"
                  onClick={() => void handleSaveAiDrafts()}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Simpan Event Terpilih
                </button>
              </div>
              <ul className="mt-3 divide-y divide-slate-100 text-xs">
                {aiDrafts.map((draft, idx) => (
                  <li key={`${draft.judul}-${idx}`} className="flex items-start gap-3 py-2">
                    <input
                      type="checkbox"
                      checked={draft.selected}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAiDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, selected: checked } : item
                          )
                        );
                      }}
                      className="mt-0.5"
                    />
                    <div className="flex-1">
                      <p className="font-semibold text-slate-900">{draft.judul}</p>
                      <p className="text-slate-600 tabular-nums">
                        {draft.tanggal_mulai} s.d. {draft.tanggal_selesai} ·{' '}
                        {KATEGORI_KALENDER_LABELS[draft.kategori]} ·{' '}
                        {draft.is_efektif ? 'Tetap efektif' : 'Memotong jam belajar'}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Form Tambah Event Manual */}
        <form onSubmit={handleAddManual} className="mt-6 rounded-2xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900">Tambah Agenda / Libur Manual</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              required
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Judul (mis. MPLS / ASTS)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs lg:col-span-2"
            />
            <input
              type="date"
              required
              value={tglMulai}
              onChange={(e) => setTglMulai(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="date"
              value={tglSelesai}
              onChange={(e) => setTglSelesai(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={kategori}
              onChange={(e) => setKategori(e.target.value as KalenderKategori)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              {(Object.keys(KATEGORI_KALENDER_LABELS) as KalenderKategori[]).map((k) => (
                <option key={k} value={k}>
                  {KATEGORI_KALENDER_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={isEfektif}
                onChange={(e) => setIsEfektif(e.target.checked)}
              />
              <span>Tetap dihitung hari efektif (tidak memotong jam belajar)</span>
            </label>
            <button
              type="submit"
              disabled={!selectedSemId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Simpan Event</span>
            </button>
          </div>
        </form>
      </section>

      {/* Tabel Daftar Kalender Event (Siap Cetak F4) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <h2 className="text-base font-bold text-slate-900">
          Daftar Agenda Kalender Pendidikan ({events.length})
        </h2>

        {events.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Belum ada agenda kalender pada semester ini. Gunakan form manual atau analisis
            AI Gemini di atas.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pr-3">No</th>
                  <th className="py-2.5 pr-3">Tanggal</th>
                  <th className="py-2.5 pr-3">Judul Agenda / Libur</th>
                  <th className="py-2.5 pr-3">Kategori</th>
                  <th className="py-2.5 pr-3">Pengaruh Jam Belajar</th>
                  <th className="no-print py-2.5 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((ev, index) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 pr-3 text-xs tabular-nums">{index + 1}</td>
                    <td className="py-2.5 pr-3 text-xs tabular-nums whitespace-nowrap">
                      {ev.tanggal_mulai === ev.tanggal_selesai
                        ? ev.tanggal_mulai
                        : `${ev.tanggal_mulai} s.d. ${ev.tanggal_selesai}`}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{ev.judul}</td>
                    <td className="py-2.5 pr-3 text-xs text-slate-700">
                      {KATEGORI_KALENDER_LABELS[ev.kategori]}
                    </td>
                    <td className="py-2.5 pr-3 text-xs font-semibold">
                      <span className={ev.is_efektif ? 'text-emerald-700' : 'text-rose-700'}>
                        {ev.is_efektif ? 'Efektif' : 'Non-Efektif'}
                      </span>
                    </td>
                    <td className="no-print py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteEvent(ev.id)}
                        className="text-rose-600 hover:text-rose-800"
                        aria-label={`Hapus ${ev.judul}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
