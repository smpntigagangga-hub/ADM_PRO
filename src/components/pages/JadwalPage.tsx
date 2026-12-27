import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import {
  HARI_BELAJAR_LIST,
  type HariBelajar,
  type PublicUser,
  type WorkspaceSnapshot,
} from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';

interface JadwalPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly onRefreshWorkspace: () => Promise<void>;
}

export function JadwalPage({
  currentUser,
  workspace,
  onRefreshWorkspace,
}: JadwalPageProps) {
  const [semId, setSemId] = useState('');
  const [mapelId, setMapelId] = useState('');
  const [kelasId, setKelasId] = useState('');
  const [hari, setHari] = useState<HariBelajar>('Senin');
  const [jamKe, setJamKe] = useState('1–2');
  const [mulai, setMulai] = useState('07:30');
  const [selesai, setSelesai] = useState('08:50');
  const [ruang, setRuang] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!semId && workspace.semester[0]) setSemId(workspace.semester[0].id);
    if (!mapelId && workspace.mata_pelajaran[0]) setMapelId(workspace.mata_pelajaran[0].id);
    if (!kelasId && workspace.kelas_fase[0]) setKelasId(workspace.kelas_fase[0].id);
  }, [semId, mapelId, kelasId, workspace]);

  const handleAddJadwal = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/api/jadwal', {
        method: 'POST',
        body: {
          semester_id: semId,
          mapel_id: mapelId,
          kelas_fase_id: kelasId,
          hari,
          jam_ke: jamKe,
          waktu_mulai: mulai,
          waktu_selesai: selesai,
          ruang,
        },
      });
      setRuang('');
      await onRefreshWorkspace();
      setMessage('Jadwal mengajar berhasil ditambahkan.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah jadwal.');
    }
  };

  const filteredJadwal = workspace.jadwal_mengajar.filter((j) =>
    semId ? j.semester_id === semId : true
  );

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Jadwal Pembelajaran / Mengajar"
        subtitle={`Guru: ${currentUser.name}`}
        schoolProfile={workspace.school_profile}
      />

      <section className="no-print rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Jadwal Pembelajaran
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Susun jadwal mengajar mingguan per kelas. Tampilan ini siap dicetak dalam ukuran F4.
        </p>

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

        <form onSubmit={handleAddJadwal} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
            value={hari}
            onChange={(e) => setHari(e.target.value as HariBelajar)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          >
            {HARI_BELAJAR_LIST.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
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
          <input
            type="text"
            required
            value={jamKe}
            onChange={(e) => setJamKe(e.target.value)}
            placeholder="Jam ke (mis. 1–2)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="time"
            value={mulai}
            onChange={(e) => setMulai(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="time"
            value={selesai}
            onChange={(e) => setSelesai(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={ruang}
            onChange={(e) => setRuang(e.target.value)}
            placeholder="Ruang (opsional)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="sm:col-span-2 lg:col-span-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Jadwal</span>
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <h2 className="text-base font-bold text-slate-900">Jadwal Mingguan</h2>
        {filteredJadwal.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Belum ada jadwal mengajar.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th className="px-3 py-2">Hari</th>
                  <th className="px-3 py-2">Jam Ke</th>
                  <th className="px-3 py-2">Waktu</th>
                  <th className="px-3 py-2">Mata Pelajaran</th>
                  <th className="px-3 py-2">Kelas</th>
                  <th className="px-3 py-2">Ruang</th>
                  <th className="no-print px-3 py-2 text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {HARI_BELAJAR_LIST.flatMap((h) =>
                  filteredJadwal
                    .filter((j) => j.hari === h)
                    .sort((a, b) => a.waktu_mulai.localeCompare(b.waktu_mulai))
                    .map((j) => {
                      const m = workspace.mata_pelajaran.find((x) => x.id === j.mapel_id);
                      const k = workspace.kelas_fase.find((x) => x.id === j.kelas_fase_id);
                      return (
                        <tr key={j.id}>
                          <td className="px-3 py-2 font-semibold">{j.hari}</td>
                          <td className="px-3 py-2 tabular-nums">{j.jam_ke}</td>
                          <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                            {j.waktu_mulai}–{j.waktu_selesai}
                          </td>
                          <td className="px-3 py-2">{m?.nama ?? '-'}</td>
                          <td className="px-3 py-2">{k?.nama_kelas ?? '-'}</td>
                          <td className="px-3 py-2">{j.ruang || '-'}</td>
                          <td className="no-print px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                void apiRequest(`/api/jadwal/${j.id}`, {
                                  method: 'DELETE',
                                }).then(onRefreshWorkspace)
                              }
                              className="text-rose-600 hover:text-rose-800"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
