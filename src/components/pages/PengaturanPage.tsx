import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Save, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import type { AiStatus, PublicUser, WorkspaceSnapshot } from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';
import { QuickAddMapel } from '../common/QuickAddMapel';

interface PengaturanPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly aiStatus: AiStatus;
  readonly onRefreshWorkspace: () => Promise<void>;
}

export function PengaturanPage({
  currentUser,
  workspace,
  aiStatus,
  onRefreshWorkspace,
}: PengaturanPageProps) {
  const [namaSekolah, setNamaSekolah] = useState(workspace.school_profile.nama_sekolah);
  const [npsn, setNpsn] = useState(workspace.school_profile.npsn);
  const [alamat, setAlamat] = useState(workspace.school_profile.alamat);
  const [kepsek, setKepsek] = useState(workspace.school_profile.kepala_sekolah);
  const [nipKepsek, setNipKepsek] = useState(workspace.school_profile.nip_kepala_sekolah);
  const [kotaTtd, setKotaTtd] = useState(workspace.school_profile.kota_ttd);
  const [tanggalTtd, setTanggalTtd] = useState(workspace.school_profile.tanggal_ttd);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = currentUser.role === 'admin';

  const handleSaveSchool = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/api/school-profile', {
        method: 'PUT',
        body: {
          nama_sekolah: namaSekolah,
          npsn,
          alamat,
          kepala_sekolah: kepsek,
          nip_kepala_sekolah: nipKepsek,
          kota_ttd: kotaTtd,
          tanggal_ttd: tanggalTtd,
        },
      });
      await onRefreshWorkspace();
      setMessage('Profil sekolah untuk kop & tanda tangan cetak F4 berhasil disimpan.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan profil sekolah.');
    }
  };

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Pengaturan Sekolah & Informasi Akun"
        schoolProfile={workspace.school_profile}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pengaturan</h1>
        <p className="mt-1 text-sm text-slate-600">
          Identitas sekolah digunakan otomatis pada kop dokumen dan tanda tangan di setiap
          halaman cetak ukuran kertas F4 (215 × 330 mm).
        </p>

        {message ? (
          <div className="no-print mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
        ) : null}
        {error ? (
          <div className="no-print mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <form onSubmit={handleSaveSchool} className="space-y-3 rounded-xl border border-slate-200 p-5">
            <h2 className="text-sm font-bold text-slate-900">
              Identitas Sekolah (Kop Cetak F4)
            </h2>
            <input
              type="text"
              disabled={!isAdmin}
              value={namaSekolah}
              onChange={(e) => setNamaSekolah(e.target.value)}
              placeholder="Nama Sekolah"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                disabled={!isAdmin}
                value={npsn}
                onChange={(e) => setNpsn(e.target.value)}
                placeholder="NPSN"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
              />
              <input
                type="text"
                disabled={!isAdmin}
                value={kotaTtd}
                onChange={(e) => setKotaTtd(e.target.value)}
                placeholder="Kota Tanda Tangan"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
              />
            </div>
            <input
              type="text"
              disabled={!isAdmin}
              value={alamat}
              onChange={(e) => setAlamat(e.target.value)}
              placeholder="Alamat Sekolah"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                disabled={!isAdmin}
                value={kepsek}
                onChange={(e) => setKepsek(e.target.value)}
                placeholder="Nama Kepala Sekolah"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
              />
              <input
                type="text"
                disabled={!isAdmin}
                value={nipKepsek}
                onChange={(e) => setNipKepsek(e.target.value)}
                placeholder="NIP Kepala Sekolah"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
              />
            </div>
            <input
              type="text"
              disabled={!isAdmin}
              value={tanggalTtd}
              onChange={(e) => setTanggalTtd(e.target.value)}
              placeholder="Tanggal Tanda Tangan (kosongkan untuk otomatis hari ini)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-50"
            />
            {isAdmin ? (
              <button
                type="submit"
                className="no-print inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Save className="h-4 w-4" />
                <span>Simpan Identitas Sekolah</span>
              </button>
            ) : (
              <p className="text-xs text-slate-500">
                Hanya Admin yang dapat mengubah identitas sekolah.
              </p>
            )}
          </form>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 p-5 text-xs">
              <h2 className="text-sm font-bold text-slate-900">Akun Saya</h2>
              <dl className="mt-3 space-y-2 text-slate-700">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Nama</dt>
                  <dd className="font-semibold">{currentUser.name}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="font-semibold">{currentUser.email}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">NIP</dt>
                  <dd className="font-semibold">{currentUser.nip || '-'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Peran</dt>
                  <dd className="font-semibold capitalize">{currentUser.role}</dd>
                </div>
              </dl>
              {isAdmin ? (
                <p className="mt-3 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-600">
                  Untuk mengundang guru baru, bagikan alamat{' '}
                  <code className="font-mono text-slate-900">/?mode=daftar</code> atau
                  salin tautannya dari menu <strong>Panel Admin</strong>.
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-200 p-5 text-xs">
              <h2 className="text-sm font-bold text-slate-900">
                Status Integrasi AI DeepSeek
              </h2>
              <p className="mt-2 leading-relaxed text-slate-600">
                Penyedia: <strong>{aiStatus.provider}</strong> · Model:{' '}
                <strong>{aiStatus.model}</strong> · Status:{' '}
                <strong
                  className={aiStatus.configured ? 'text-emerald-700' : 'text-amber-700'}
                >
                  {aiStatus.configured ? 'Terhubung' : 'Belum dikonfigurasi'}
                </strong>
              </p>
              <p className="mt-2 text-slate-500">
                Kunci API DeepSeek hanya dibaca oleh server dari variabel lingkungan{' '}
                <code className="font-mono">DEEPSEEK_API_KEY</code> agar tetap aman.
              </p>
            </div>
          </div>
        </div>

        {/* Bagian Daftar & Tambah Mata Pelajaran (mudah diakses guru & admin) */}
        <div className="mt-6 rounded-xl border border-slate-200 p-5">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Daftar Mata Pelajaran ({workspace.mata_pelajaran.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Guru dan Admin dapat menambahkan mata pelajaran baru untuk digunakan pada
                CP–TP–ATP, Promes, RPM, dan Jadwal Pembelajaran.
              </p>
            </div>
            <QuickAddMapel
              onCreated={async () => {
                await onRefreshWorkspace();
              }}
            />
          </div>

          {workspace.mata_pelajaran.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              Belum ada mata pelajaran. Klik tombol <strong>+ Tambah Mapel</strong> di atas.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="print-table w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                    <th className="px-3 py-2">No</th>
                    <th className="px-3 py-2">Kode</th>
                    <th className="px-3 py-2">Nama Mata Pelajaran</th>
                    {isAdmin ? <th className="no-print px-3 py-2 text-right">Hapus</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workspace.mata_pelajaran.map((m, idx) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2 tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-2 font-bold text-slate-900">{m.kode}</td>
                      <td className="px-3 py-2 text-slate-700">{m.nama}</td>
                      {isAdmin ? (
                        <td className="no-print px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              void apiRequest(`/api/master/mata-pelajaran/${m.id}`, {
                                method: 'DELETE',
                              }).then(onRefreshWorkspace)
                            }
                            className="text-rose-600 hover:text-rose-800"
                            aria-label={`Hapus ${m.nama}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
