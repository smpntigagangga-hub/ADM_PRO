import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Bot, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import type {
  AiStatus,
  FaseKurikulum,
  PublicUser,
  WorkspaceSnapshot,
} from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';
import { QuickAddMapel } from '../common/QuickAddMapel';

interface CpTpAtpPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly aiStatus: AiStatus;
  readonly onRefreshWorkspace: () => Promise<void>;
}

interface AtpDraftItem {
  tp_id: string;
  urutan: number;
  alokasi_jp: number;
  catatan_alur: string;
}

const FASE_OPTIONS: readonly FaseKurikulum[] = ['A', 'B', 'C', 'D', 'E', 'F'];

export function CpTpAtpPage({
  currentUser,
  workspace,
  aiStatus,
  onRefreshWorkspace,
}: CpTpAtpPageProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form CP
  const [mapelId, setMapelId] = useState('');
  const [fase, setFase] = useState<FaseKurikulum>('D');
  const [elemen, setElemen] = useState('');
  const [materiEsensial, setMateriEsensial] = useState('');
  const [cpDeskripsi, setCpDeskripsi] = useState('');

  // Form TP
  const [selectedCpId, setSelectedCpId] = useState('');
  const [kodeTp, setKodeTp] = useState('');
  const [kompetensi, setKompetensi] = useState('');
  const [lingkupMateri, setLingkupMateri] = useState('');
  const [tpDeskripsi, setTpDeskripsi] = useState('');

  // Form & AI ATP
  const [taId, setTaId] = useState('');
  const [kelasId, setKelasId] = useState('');
  const [semId, setSemId] = useState('');
  const [jpTersedia, setJpTersedia] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [draftAtp, setDraftAtp] = useState<AtpDraftItem[]>([]);

  useEffect(() => {
    if (!mapelId && workspace.mata_pelajaran[0]) setMapelId(workspace.mata_pelajaran[0].id);
    if (!selectedCpId && workspace.cp[0]) setSelectedCpId(workspace.cp[0].id);
    if (!taId && workspace.tahun_ajaran[0]) setTaId(workspace.tahun_ajaran[0].id);
    if (!kelasId && workspace.kelas_fase[0]) setKelasId(workspace.kelas_fase[0].id);
    if (!semId && workspace.semester[0]) setSemId(workspace.semester[0].id);
  }, [mapelId, selectedCpId, taId, kelasId, semId, workspace]);

  const activeCp = workspace.cp.find((c) => c.id === selectedCpId);
  const tpForSelectedCp = workspace.tp.filter((t) => t.cp_id === selectedCpId);

  const handleAddCp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ record: { id: string } }>('/api/cp', {
        method: 'POST',
        body: {
          mapel_id: mapelId,
          fase,
          elemen,
          materi_esensial: materiEsensial,
          deskripsi: cpDeskripsi,
        },
      });
      setElemen('');
      setMateriEsensial('');
      setCpDeskripsi('');
      setSelectedCpId(res.record.id);
      await onRefreshWorkspace();
      setMessage('Elemen, CP, dan Materi Esensial berhasil disimpan.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan CP.');
    }
  };

  const handleAddTp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/api/tp', {
        method: 'POST',
        body: {
          cp_id: selectedCpId,
          kode_tp: kodeTp,
          kompetensi,
          lingkup_materi: lingkupMateri,
          deskripsi_lengkap: tpDeskripsi,
        },
      });
      setKodeTp('');
      setKompetensi('');
      setLingkupMateri('');
      setTpDeskripsi('');
      await onRefreshWorkspace();
      setMessage('Tujuan Pembelajaran (TP) berhasil ditambahkan.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan TP.');
    }
  };

  const handleGenerateAtp = async () => {
    if (!activeCp || tpForSelectedCp.length === 0) {
      setError('Pastikan sudah memilih CP dan menambahkan minimal 1 TP.');
      return;
    }
    setError(null);
    setMessage(null);
    setIsGenerating(true);
    try {
      const mapel = workspace.mata_pelajaran.find((m) => m.id === activeCp.mapel_id);
      const res = await apiRequest<{ atp: AtpDraftItem[] }>('/api/ai/generate-atp', {
        method: 'POST',
        body: {
          elemen: activeCp.elemen,
          cp_deskripsi: activeCp.deskripsi,
          materi_esensial: activeCp.materi_esensial,
          tp_list: tpForSelectedCp,
          mapel: mapel?.nama ?? '',
          fase: activeCp.fase,
          jp_tersedia: jpTersedia,
        },
      });
      setDraftAtp(res.atp);
      setMessage(
        `AI DeepSeek menyusun ${res.atp.length} alur ATP berdasarkan Elemen + CP + Materi Esensial + TP. Periksa lalu klik Simpan ATP.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal generate ATP.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveDraftAtp = async () => {
    if (draftAtp.length === 0) return;
    setError(null);
    try {
      await apiRequest('/api/atp/batch-save', {
        method: 'POST',
        body: {
          items: draftAtp,
          tahun_ajaran_id: taId,
          kelas_fase_id: kelasId,
          semester_id: semId,
        },
      });
      setDraftAtp([]);
      await onRefreshWorkspace();
      setMessage('ATP berhasil disimpan dan siap didistribusikan ke Promes.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan ATP.');
    }
  };

  const handleAddManualAtp = async (tpId: string) => {
    if (!taId || !kelasId || !semId) {
      setError('Pilih Tahun Ajaran, Kelas, dan Semester terlebih dahulu.');
      return;
    }
    setError(null);
    const nextUrutan = workspace.atp.length + 1;
    try {
      await apiRequest('/api/atp', {
        method: 'POST',
        body: {
          tp_id: tpId,
          tahun_ajaran_id: taId,
          kelas_fase_id: kelasId,
          semester_id: semId,
          urutan: nextUrutan,
          alokasi_jp: 4,
          catatan_alur: activeCp
            ? `Acuan: ${activeCp.elemen} · ${activeCp.materi_esensial || '-'}`
            : '',
        },
      });
      await onRefreshWorkspace();
      setMessage('TP dimasukkan ke ATP.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah ke ATP.');
    }
  };

  const sortedAtp = [...workspace.atp].sort((a, b) => a.urutan - b.urutan);

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Capaian Pembelajaran, Tujuan Pembelajaran & Alur Tujuan Pembelajaran (CP–TP–ATP)"
        schoolProfile={workspace.school_profile}
      />

      <section className="no-print space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            CP–TP–ATP
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Alur penyusunan: masukkan <strong>Elemen</strong>, <strong>CP</strong>,{' '}
            <strong>Materi Esensial</strong>, dan <strong>TP</strong>, lalu generate{' '}
            <strong>ATP</strong> otomatis menggunakan AI DeepSeek.
          </p>
        </div>

        {message ? (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
        ) : null}

        {error ? (
          <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {/* Langkah 1: Input Elemen + CP + Materi Esensial */}
        <div className="space-y-3 rounded-xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-indigo-800">
              Langkah 1 — Input Elemen, CP, dan Materi Esensial
            </h2>
            <QuickAddMapel
              onCreated={async (mpl) => {
                await onRefreshWorkspace();
                setMapelId(mpl.id);
              }}
            />
          </div>
          <form onSubmit={handleAddCp}>
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                required
                value={mapelId}
                onChange={(e) => setMapelId(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Pilih Mata Pelajaran</option>
                {workspace.mata_pelajaran.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.kode} — {m.nama}
                  </option>
                ))}
              </select>
              <select
                value={fase}
                onChange={(e) => setFase(e.target.value as FaseKurikulum)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                {FASE_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    Fase {f}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={elemen}
                onChange={(e) => setElemen(e.target.value)}
                placeholder="Elemen (mis. Pemahaman IPA)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <input
              type="text"
              value={materiEsensial}
              onChange={(e) => setMateriEsensial(e.target.value)}
              placeholder="Materi Esensial (kata kunci pokok, pisahkan dengan koma)"
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={3}
              value={cpDeskripsi}
              onChange={(e) => setCpDeskripsi(e.target.value)}
              placeholder="Deskripsi resmi Capaian Pembelajaran (CP)..."
              className="mt-3 w-full rounded-xl border border-slate-300 p-3 text-xs"
            />
            <button
              type="submit"
              disabled={!mapelId}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Simpan CP</span>
            </button>
          </form>
        </div>

        {/* Langkah 2: Input TP */}
        <form onSubmit={handleAddTp} className="rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-indigo-800">
            Langkah 2 — Input Tujuan Pembelajaran (TP)
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              required
              value={selectedCpId}
              onChange={(e) => setSelectedCpId(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs lg:col-span-2"
            >
              <option value="">Pilih CP acuan</option>
              {workspace.cp.map((c) => {
                const m = workspace.mata_pelajaran.find((x) => x.id === c.mapel_id);
                return (
                  <option key={c.id} value={c.id}>
                    [{m?.kode ?? '-'} · Fase {c.fase}] {c.elemen}
                  </option>
                );
              })}
            </select>
            <input
              type="text"
              required
              value={kodeTp}
              onChange={(e) => setKodeTp(e.target.value)}
              placeholder="Kode TP (mis. 7.1)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={kompetensi}
              onChange={(e) => setKompetensi(e.target.value)}
              placeholder="Kompetensi (mis. Menganalisis)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <input
            type="text"
            value={lingkupMateri}
            onChange={(e) => setLingkupMateri(e.target.value)}
            placeholder="Lingkup materi TP"
            className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <textarea
            required
            rows={2}
            value={tpDeskripsi}
            onChange={(e) => setTpDeskripsi(e.target.value)}
            placeholder="Deskripsi lengkap Tujuan Pembelajaran..."
            className="mt-3 w-full rounded-xl border border-slate-300 p-3 text-xs"
          />
          <button
            type="submit"
            disabled={!selectedCpId}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah TP</span>
          </button>
        </form>

        {/* Langkah 3: Generate ATP dengan AI DeepSeek */}
        <div className="rounded-xl bg-indigo-50/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-indigo-900">
              <Bot className="h-4 w-4" />
              <span>Langkah 3 — Generate ATP (Elemen + CP + Materi Esensial + TP)</span>
            </h2>
            <span className="text-xs text-indigo-800">
              AI DeepSeek: {aiStatus.configured ? 'Siap' : 'DEEPSEEK_API_KEY belum diset'}
            </span>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={taId}
              onChange={(e) => setTaId(e.target.value)}
              className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Tahun Ajaran</option>
              {workspace.tahun_ajaran.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nama}
                </option>
              ))}
            </select>
            <select
              value={kelasId}
              onChange={(e) => setKelasId(e.target.value)}
              className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Kelas / Fase</option>
              {workspace.kelas_fase.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama_kelas} (Fase {k.fase})
                </option>
              ))}
            </select>
            <select
              value={semId}
              onChange={(e) => setSemId(e.target.value)}
              className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Semester</option>
              {workspace.semester.map((s) => (
                <option key={s.id} value={s.id}>
                  Semester {s.jenis}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              max={500}
              value={jpTersedia}
              onChange={(e) => setJpTersedia(Number(e.target.value))}
              placeholder="Kuota JP Efektif (opsional)"
              className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
            />
          </div>

          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={isGenerating || !activeCp || tpForSelectedCp.length === 0}
              onClick={() => void handleGenerateAtp()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Bot className="h-4 w-4" />
              <span>{isGenerating ? 'Menyusun ATP...' : 'Generate ATP dengan DeepSeek'}</span>
            </button>
          </div>

          {draftAtp.length > 0 ? (
            <div className="mt-4 rounded-xl border border-indigo-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900">
                  Draf ATP dari DeepSeek (ubah urutan/JP bila perlu)
                </p>
                <button
                  type="button"
                  onClick={() => void handleSaveDraftAtp()}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Simpan ATP
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {draftAtp.map((item, idx) => {
                  const tp = workspace.tp.find((t) => t.id === item.tp_id);
                  return (
                    <div
                      key={`${item.tp_id}-${idx}`}
                      className="grid gap-2 rounded-lg border border-slate-200 p-2.5 text-xs sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-1">
                        <input
                          type="number"
                          min={1}
                          value={item.urutan}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDraftAtp((prev) =>
                              prev.map((d, i) => (i === idx ? { ...d, urutan: val } : d))
                            );
                          }}
                          className="w-full rounded border border-slate-300 px-2 py-1 tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <p className="font-semibold text-slate-900">
                          {tp?.kode_tp ?? item.tp_id}
                        </p>
                        <p className="text-slate-600">{tp?.deskripsi_lengkap ?? '-'}</p>
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={1}
                          value={item.alokasi_jp}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDraftAtp((prev) =>
                              prev.map((d, i) => (i === idx ? { ...d, alokasi_jp: val } : d))
                            );
                          }}
                          className="w-full rounded border border-slate-300 px-2 py-1 tabular-nums"
                        />
                        <span className="text-[11px] text-slate-500">JP</span>
                      </div>
                      <div className="sm:col-span-5 text-slate-600">
                        {item.catatan_alur}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Tabel Hasil CP–TP–ATP (Siap Cetak F4) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <h2 className="text-base font-bold text-slate-900">
          Daftar CP, TP, dan Alur Tujuan Pembelajaran (ATP)
        </h2>

        <h3 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-600">
          Daftar CP ({workspace.cp.length})
        </h3>
        {workspace.cp.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">Belum ada data CP.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th className="px-2.5 py-2">Mapel / Fase</th>
                  <th className="px-2.5 py-2">Elemen</th>
                  <th className="px-2.5 py-2">Materi Esensial</th>
                  <th className="px-2.5 py-2">Deskripsi CP</th>
                  <th className="no-print px-2.5 py-2 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workspace.cp.map((c) => {
                  const m = workspace.mata_pelajaran.find((x) => x.id === c.mapel_id);
                  return (
                    <tr key={c.id}>
                      <td className="px-2.5 py-2 font-semibold whitespace-nowrap">
                        {m?.kode ?? '-'} · Fase {c.fase}
                      </td>
                      <td className="px-2.5 py-2 font-medium">{c.elemen}</td>
                      <td className="px-2.5 py-2 text-slate-600">{c.materi_esensial || '-'}</td>
                      <td className="px-2.5 py-2 text-slate-700">{c.deskripsi}</td>
                      <td className="no-print px-2.5 py-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void apiRequest(`/api/cp/${c.id}`, { method: 'DELETE' }).then(
                              onRefreshWorkspace
                            )
                          }
                          className="text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <h3 className="mt-6 text-xs font-bold uppercase tracking-wide text-slate-600">
          Daftar TP ({workspace.tp.length})
        </h3>
        {workspace.tp.length > 0 ? (
          <div className="mt-2 overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th className="px-2.5 py-2">Kode</th>
                  <th className="px-2.5 py-2">Kompetensi & Lingkup Materi</th>
                  <th className="px-2.5 py-2">Deskripsi TP</th>
                  <th className="no-print px-2.5 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workspace.tp.map((t) => (
                  <tr key={t.id}>
                    <td className="px-2.5 py-2 font-semibold tabular-nums">{t.kode_tp}</td>
                    <td className="px-2.5 py-2">
                      <strong>{t.kompetensi}</strong> · {t.lingkup_materi}
                    </td>
                    <td className="px-2.5 py-2 text-slate-700">{t.deskripsi_lengkap}</td>
                    <td className="no-print px-2.5 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleAddManualAtp(t.id)}
                        className="mr-2 rounded bg-indigo-50 px-2 py-1 font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        + ATP
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void apiRequest(`/api/tp/${t.id}`, { method: 'DELETE' }).then(
                            onRefreshWorkspace
                          )
                        }
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-1 text-xs text-slate-500">Belum ada data TP.</p>
        )}

        <h3 className="mt-6 text-xs font-bold uppercase tracking-wide text-slate-600">
          Susunan ATP ({sortedAtp.length})
        </h3>
        {sortedAtp.length > 0 ? (
          <div className="mt-2 overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th className="px-2.5 py-2 text-center">Urutan</th>
                  <th className="px-2.5 py-2">Kode TP & Deskripsi</th>
                  <th className="px-2.5 py-2 text-center">Alokasi JP</th>
                  <th className="px-2.5 py-2">Catatan Alur</th>
                  <th className="no-print px-2.5 py-2 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedAtp.map((a) => {
                  const tp = workspace.tp.find((t) => t.id === a.tp_id);
                  return (
                    <tr key={a.id}>
                      <td className="px-2.5 py-2 text-center font-bold tabular-nums">
                        {a.urutan}
                      </td>
                      <td className="px-2.5 py-2">
                        <strong className="text-slate-900">{tp?.kode_tp ?? '-'}</strong> —{' '}
                        {tp?.deskripsi_lengkap ?? '-'}
                      </td>
                      <td className="px-2.5 py-2 text-center font-semibold tabular-nums">
                        {a.alokasi_jp} JP
                      </td>
                      <td className="px-2.5 py-2 text-slate-600">{a.catatan_alur || '-'}</td>
                      <td className="no-print px-2.5 py-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void apiRequest(`/api/atp/${a.id}`, { method: 'DELETE' }).then(
                              onRefreshWorkspace
                            )
                          }
                          className="text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-1 text-xs text-slate-500">
            Belum ada susunan ATP. Gunakan tombol Generate ATP dengan DeepSeek atau tombol + ATP.
          </p>
        )}
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
