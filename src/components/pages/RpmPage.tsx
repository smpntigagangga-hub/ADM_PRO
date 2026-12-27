import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Bot, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import type { AiStatus, PublicUser, WorkspaceSnapshot } from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';
import { QuickAddMapel } from '../common/QuickAddMapel';

interface RpmPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly aiStatus: AiStatus;
  readonly onRefreshWorkspace: () => Promise<void>;
}

export function RpmPage({
  currentUser,
  workspace,
  aiStatus,
  onRefreshWorkspace,
}: RpmPageProps) {
  const [mapelId, setMapelId] = useState('');
  const [kelasId, setKelasId] = useState('');
  const [semId, setSemId] = useState('');
  const [atpId, setAtpId] = useState('');
  const [judul, setJudul] = useState('');
  const [model, setModel] = useState('');
  const [alokasi, setAlokasi] = useState('2 JP');
  const [tujuan, setTujuan] = useState('');
  const [langkah, setLangkah] = useState('');
  const [asesmen, setAsesmen] = useState('');
  const [refleksi, setRefleksi] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mapelId && workspace.mata_pelajaran[0]) setMapelId(workspace.mata_pelajaran[0].id);
    if (!kelasId && workspace.kelas_fase[0]) setKelasId(workspace.kelas_fase[0].id);
    if (!semId && workspace.semester[0]) setSemId(workspace.semester[0].id);
  }, [mapelId, kelasId, semId, workspace]);

  const handleSelectAtp = (id: string) => {
    setAtpId(id);
    const atp = workspace.atp.find((a) => a.id === id);
    if (!atp) return;
    const tp = workspace.tp.find((t) => t.id === atp.tp_id);
    if (tp) {
      setJudul(`RPM ${tp.kode_tp} — ${tp.lingkup_materi || tp.kompetensi}`);
      setTujuan(tp.deskripsi_lengkap);
      setAlokasi(`${atp.alokasi_jp} JP`);
    }
  };

  const handleGenerateWithAi = async () => {
    setError(null);
    setMessage(null);
    setIsGenerating(true);
    try {
      const m = workspace.mata_pelajaran.find((x) => x.id === mapelId);
      const k = workspace.kelas_fase.find((x) => x.id === kelasId);
      const res = await apiRequest<{
        rpm: {
          judul: string;
          model_pembelajaran: string;
          tujuan_pembelajaran: string;
          langkah_pembelajaran: string;
          asesmen: string;
          refleksi: string;
        };
      }>('/api/ai/generate-rpm', {
        method: 'POST',
        body: {
          mapel: m?.nama ?? '',
          kelas: k?.nama_kelas ?? '',
          topik: judul,
          tujuan_pembelajaran: tujuan,
          alokasi_waktu: alokasi,
        },
      });
      setJudul(res.rpm.judul || judul);
      setModel(res.rpm.model_pembelajaran);
      setTujuan(res.rpm.tujuan_pembelajaran || tujuan);
      setLangkah(res.rpm.langkah_pembelajaran);
      setAsesmen(res.rpm.asesmen);
      setRefleksi(res.rpm.refleksi);
      setMessage('Draf RPM berhasil disusun AI DeepSeek. Silakan tinjau sebelum disimpan.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyusun draf RPM.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveRpm = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/api/rpm', {
        method: 'POST',
        body: {
          mapel_id: mapelId,
          kelas_fase_id: kelasId,
          semester_id: semId,
          atp_id: atpId || null,
          judul,
          model_pembelajaran: model,
          alokasi_waktu: alokasi,
          tujuan_pembelajaran: tujuan,
          langkah_pembelajaran: langkah,
          asesmen,
          refleksi,
        },
      });
      setJudul('');
      setModel('');
      setTujuan('');
      setLangkah('');
      setAsesmen('');
      setRefleksi('');
      await onRefreshWorkspace();
      setMessage('Dokumen RPM berhasil disimpan.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan RPM.');
    }
  };

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Rencana Pembelajaran Mendalam (RPM)"
        schoolProfile={workspace.school_profile}
      />

      <section className="no-print rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">RPM</h1>
            <p className="mt-1 text-sm text-slate-600">
              Susun Rencana Pembelajaran Mendalam secara manual atau berbantuan AI DeepSeek.
            </p>
          </div>
          <span className="text-xs font-medium text-violet-700">
            AI DeepSeek: {aiStatus.configured ? 'Siap' : 'DEEPSEEK_API_KEY belum diset'}
          </span>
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-600">Formulir RPM</span>
          <QuickAddMapel
            onCreated={async (mpl) => {
              await onRefreshWorkspace();
              setMapelId(mpl.id);
            }}
          />
        </div>

        <form onSubmit={handleSaveRpm} className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={mapelId}
              onChange={(e) => setMapelId(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Mata Pelajaran</option>
              {workspace.mata_pelajaran.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.kode} — {m.nama}
                </option>
              ))}
            </select>
            <select
              value={kelasId}
              onChange={(e) => setKelasId(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Kelas / Fase</option>
              {workspace.kelas_fase.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama_kelas}
                </option>
              ))}
            </select>
            <select
              value={semId}
              onChange={(e) => setSemId(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Semester</option>
              {workspace.semester.map((s) => (
                <option key={s.id} value={s.id}>
                  Semester {s.jenis}
                </option>
              ))}
            </select>
            <select
              value={atpId}
              onChange={(e) => handleSelectAtp(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Ambil acuan dari ATP (opsional)</option>
              {workspace.atp.map((a) => {
                const tp = workspace.tp.find((t) => t.id === a.tp_id);
                return (
                  <option key={a.id} value={a.id}>
                    {a.urutan}. {tp?.kode_tp ?? '-'} ({a.alokasi_jp} JP)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Judul / Topik RPM"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:col-span-2"
            />
            <input
              type="text"
              value={alokasi}
              onChange={(e) => setAlokasi(e.target.value)}
              placeholder="Alokasi waktu (mis. 2 JP)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="Model / Pendekatan Pembelajaran"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />

          <textarea
            rows={2}
            value={tujuan}
            onChange={(e) => setTujuan(e.target.value)}
            placeholder="Tujuan Pembelajaran..."
            className="w-full rounded-xl border border-slate-300 p-3 text-xs"
          />
          <textarea
            rows={4}
            value={langkah}
            onChange={(e) => setLangkah(e.target.value)}
            placeholder="Langkah Pembelajaran (Pendahuluan, Inti, Penutup)..."
            className="w-full rounded-xl border border-slate-300 p-3 text-xs"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <textarea
              rows={3}
              value={asesmen}
              onChange={(e) => setAsesmen(e.target.value)}
              placeholder="Asesmen / Penilaian..."
              className="w-full rounded-xl border border-slate-300 p-3 text-xs"
            />
            <textarea
              rows={3}
              value={refleksi}
              onChange={(e) => setRefleksi(e.target.value)}
              placeholder="Refleksi Guru & Peserta Didik..."
              className="w-full rounded-xl border border-slate-300 p-3 text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={isGenerating || (!judul && !tujuan)}
              onClick={() => void handleGenerateWithAi()}
              className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
            >
              <Bot className="h-4 w-4" />
              <span>{isGenerating ? 'Menyusun...' : 'Bantu Susun dengan DeepSeek'}</span>
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Simpan RPM</span>
            </button>
          </div>
        </form>
      </section>

      {/* Daftar Dokumen RPM (Siap Cetak F4) */}
      <section className="space-y-4">
        {workspace.rpm_dokumen.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 print-card">
            Belum ada dokumen RPM yang disimpan.
          </div>
        ) : (
          workspace.rpm_dokumen.map((rpm) => {
            const m = workspace.mata_pelajaran.find((x) => x.id === rpm.mapel_id);
            const k = workspace.kelas_fase.find((x) => x.id === rpm.kelas_fase_id);
            return (
              <article
                key={rpm.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 print-card print-avoid-break"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{rpm.judul}</h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {m?.nama ?? '-'} · {k?.nama_kelas ?? '-'} · {rpm.alokasi_waktu || '-'} ·{' '}
                      {rpm.model_pembelajaran || '-'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void apiRequest(`/api/rpm/${rpm.id}`, { method: 'DELETE' }).then(
                        onRefreshWorkspace
                      )
                    }
                    className="no-print text-rose-600 hover:text-rose-800"
                    aria-label={`Hapus ${rpm.judul}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                  <div>
                    <strong className="text-slate-900">Tujuan Pembelajaran:</strong>
                    <p>{rpm.tujuan_pembelajaran || '-'}</p>
                  </div>
                  <div>
                    <strong className="text-slate-900">Langkah Pembelajaran:</strong>
                    <p>{rpm.langkah_pembelajaran || '-'}</p>
                  </div>
                  <div>
                    <strong className="text-slate-900">Asesmen:</strong>
                    <p>{rpm.asesmen || '-'}</p>
                  </div>
                  <div>
                    <strong className="text-slate-900">Refleksi:</strong>
                    <p>{rpm.refleksi || '-'}</p>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
