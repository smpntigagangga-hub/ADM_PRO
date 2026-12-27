import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Link2,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatFriendlyFirestoreError } from '../../lib/firebase';
import {
  approveTeacherUser,
  createKelasFase,
  createMataPelajaran,
  createSemester,
  createTahunAjaran,
  deleteKelasFase,
  deleteMataPelajaran,
  deleteSemesterCascade,
  deleteTahunAjaranCascade,
  initSmpStructure,
  listAllUsers,
  rejectTeacherUser,
} from '../../lib/firestoreStore';
import { updateDoc, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import type {
  FaseKurikulum,
  LandingPageConfig,
  PublicUser,
  SemesterJenis,
  WorkspaceSnapshot,
} from '../../types/domain';
import { LandingConfigEditor } from '../admin/LandingConfigEditor';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';

interface AdminPanelPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly onRefreshWorkspace: () => Promise<void>;
  readonly onLandingConfigSaved: (config: LandingPageConfig) => void;
}

type AdminTab = 'guru' | 'master' | 'landing';

const FASE_OPTIONS: readonly FaseKurikulum[] = ['A', 'B', 'C', 'D', 'E', 'F'];

export function AdminPanelPage({
  currentUser,
  workspace,
  onRefreshWorkspace,
  onLandingConfigSaved,
}: AdminPanelPageProps) {
  const [tab, setTab] = useState<AdminTab>('guru');
  const [users, setUsers] = useState<readonly PublicUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const registerUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?mode=daftar` : '/?mode=daftar';

  const handleCopyRegisterUrl = async () => {
    try {
      await navigator.clipboard.writeText(registerUrl);
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus('idle'), 2500);
    } catch {
      setCopyStatus('failed');
      window.setTimeout(() => setCopyStatus('idle'), 3500);
    }
  };

  // Form Master Data
  const [taNama, setTaNama] = useState('');
  const [taActive, setTaActive] = useState(true);

  const [semTaId, setSemTaId] = useState('');
  const [semJenis, setSemJenis] = useState<SemesterJenis>('ganjil');
  const [semMulai, setSemMulai] = useState('2026-07-13');
  const [semSelesai, setSemSelesai] = useState('2026-12-31');

  const [mapelKode, setMapelKode] = useState('');
  const [mapelNama, setMapelNama] = useState('');

  const [kelasFase, setKelasFase] = useState<FaseKurikulum>('D');
  const [kelasTingkat, setKelasTingkat] = useState(7);
  const [kelasNama, setKelasNama] = useState('');

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const list = await listAllUsers();
      setUsers(list);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (!semTaId && workspace.tahun_ajaran[0]) {
      setSemTaId(workspace.tahun_ajaran[0].id);
    }
  }, [semTaId, workspace.tahun_ajaran]);

  const showFeedback = (msg: string) => {
    setError(null);
    setMessage(msg);
  };

  const handleUpdateUserStatus = async (
    userId: string,
    status: 'approved' | 'rejected' | 'pending',
    reason?: string
  ) => {
    setError(null);
    setMessage(null);
    try {
      if (status === 'approved') {
        await approveTeacherUser(userId, currentUser.id);
      } else if (status === 'rejected') {
        await rejectTeacherUser(userId, reason ?? '');
      } else {
        await updateDoc(doc(db, 'users', userId), {
          status: 'pending',
          rejection_reason: null,
          approved_at: null,
          approved_by: null,
          updatedAt: serverTimestamp(),
        });
      }
      setRejectingId(null);
      setRejectReason('');
      await loadUsers();
      showFeedback(
        status === 'approved'
          ? 'Akun guru berhasil disetujui.'
          : status === 'rejected'
            ? 'Pendaftaran guru telah ditolak.'
            : 'Status akun dikembalikan ke menunggu persetujuan.'
      );
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleAddTa = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createTahunAjaran({ nama: taNama, is_active: taActive });
      setTaNama('');
      await onRefreshWorkspace();
      showFeedback('Tahun ajaran ditambahkan.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleAddSemester = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createSemester(
        {
          tahun_ajaran_id: semTaId,
          jenis: semJenis,
          tanggal_mulai: semMulai,
          tanggal_selesai: semSelesai,
        },
        { uid: currentUser.id, isAdmin: true }
      );
      await onRefreshWorkspace();
      showFeedback('Semester ditambahkan dan minggu kalender otomatis dihitung.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleAddMapel = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createMataPelajaran({ kode: mapelKode, nama: mapelNama });
      setMapelKode('');
      setMapelNama('');
      await onRefreshWorkspace();
      showFeedback('Mata pelajaran ditambahkan.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleAddKelas = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createKelasFase({
        fase: kelasFase,
        tingkat: kelasTingkat,
        nama_kelas: kelasNama,
      });
      setKelasNama('');
      await onRefreshWorkspace();
      showFeedback('Kelas / Fase ditambahkan.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleInitTemplate = async () => {
    try {
      await initSmpStructure(workspace, currentUser.id);
      await onRefreshWorkspace();
      showFeedback(
        'Struktur dasar SMP (Tahun Ajaran, Semester Ganjil/Genap, Kelas 7–9 Fase D, dan Mapel Umum) berhasil dibuat.'
      );
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleDeleteTa = async (id: string) => {
    try {
      await deleteTahunAjaranCascade(id, workspace);
      await onRefreshWorkspace();
      showFeedback('Tahun ajaran beserta semester terkait berhasil dihapus.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleDeleteSemester = async (id: string) => {
    try {
      await deleteSemesterCascade(id, workspace);
      await onRefreshWorkspace();
      showFeedback('Semester berhasil dihapus.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleDeleteMapel = async (id: string) => {
    try {
      await deleteMataPelajaran(id);
      await onRefreshWorkspace();
      showFeedback('Mata pelajaran berhasil dihapus.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleDeleteKelas = async (id: string) => {
    try {
      await deleteKelasFase(id);
      await onRefreshWorkspace();
      showFeedback('Kelas / Fase berhasil dihapus.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const teacherUsers = users.filter((u) => u.role === 'guru');
  const pendingCount = teacherUsers.filter((u) => u.status === 'pending').length;

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title={
          tab === 'guru'
            ? 'Daftar Akun Guru Terdaftar'
            : 'Rekap Master Data Akademik'
        }
        schoolProfile={workspace.school_profile}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <div className="no-print flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Panel Khusus Admin
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Setujui pendaftaran guru manual dan kelola tabel master data (Tahun Ajaran,
              Semester, Mata Pelajaran, Kelas & Fase).
            </p>
          </div>

          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('guru')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'guru'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Persetujuan Guru ({pendingCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('master')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'master'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Master Data</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('landing')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'landing'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Halaman Depan</span>
            </button>
          </div>
        </div>

        {message ? (
          <div className="no-print mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
        ) : null}

        {error ? (
          <div className="no-print mt-4 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {tab === 'guru' ? (
          <div className="mt-6 space-y-4">
            <div className="no-print flex flex-col gap-3 rounded-xl border border-teal-200/80 bg-teal-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
                  <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Tautan Halaman Pendaftaran Guru (Non-Admin)</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-teal-800">
                  Bagikan tautan berikut agar guru dapat mendaftar secara manual tanpa
                  akun Google. Akun yang mendaftar akan muncul di tabel bawah untuk Anda
                  setujui.
                </p>
                <p className="mt-1.5 truncate font-mono text-xs text-teal-950">
                  {registerUrl}
                </p>
                {copyStatus === 'failed' ? (
                  <p className="mt-1 text-xs text-amber-800">
                    Browser menolak salin otomatis — silakan blok dan salin tautan di atas
                    secara manual.
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyRegisterUrl()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
              >
                {copyStatus === 'copied' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Salin Tautan</span>
                  </>
                )}
              </button>
            </div>

            {loadingUsers ? (
              <p className="text-sm text-slate-500">Memuat daftar akun guru...</p>
            ) : teacherUsers.length === 0 ? (
              <div className="rounded-xl bg-slate-50 px-5 py-8 text-center text-sm text-slate-600">
                Belum ada guru yang mendaftar secara manual. Bagikan tautan{' '}
                <strong className="font-mono text-xs">/?mode=daftar</strong> di atas atau
                arahkan guru menekan tab <strong>Daftar Guru</strong> pada halaman masuk.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="print-table w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 pr-4">Nama Guru</th>
                      <th className="py-3 pr-4">Email & NIP</th>
                      <th className="py-3 pr-4">Mapel Utama</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="no-print py-3 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teacherUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 pr-4 font-medium text-slate-900">{u.name}</td>
                        <td className="py-3 pr-4 text-xs text-slate-600">
                          <div>{u.email}</div>
                          <div>NIP: {u.nip || '-'}</div>
                        </td>
                        <td className="py-3 pr-4 text-slate-700">
                          {u.mata_pelajaran_utama}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`text-xs font-semibold ${
                              u.status === 'approved'
                                ? 'text-emerald-700'
                                : u.status === 'rejected'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {u.status === 'approved'
                              ? 'Disetujui'
                              : u.status === 'rejected'
                                ? 'Ditolak'
                                : 'Menunggu'}
                          </span>
                          {u.rejection_reason ? (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {u.rejection_reason}
                            </p>
                          ) : null}
                        </td>
                        <td className="no-print py-3 text-right">
                          {rejectingId === u.id ? (
                            <div className="flex items-center justify-end gap-2">
                              <input
                                type="text"
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="Alasan penolakan (opsional)"
                                className="w-44 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateUserStatus(u.id, 'rejected', rejectReason)
                                }
                                className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                              >
                                Konfirmasi
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingId(null);
                                  setRejectReason('');
                                }}
                                className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-600"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {u.status !== 'approved' ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateUserStatus(u.id, 'approved')
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Setujui</span>
                                </button>
                              ) : null}
                              {u.status !== 'rejected' ? (
                                <button
                                  type="button"
                                  onClick={() => setRejectingId(u.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span>Tolak</span>
                                </button>
                              ) : null}
                              {u.status !== 'pending' ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateUserStatus(u.id, 'pending')
                                  }
                                  title="Kembalikan ke menunggu persetujuan"
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === 'landing' ? (
          <LandingConfigEditor
            initialConfig={workspace.landing_config}
            onSaved={async (updated) => {
              onLandingConfigSaved(updated);
              await onRefreshWorkspace();
            }}
          />
        ) : (
          <div className="mt-6 space-y-6">
            <div className="no-print flex flex-col gap-3 rounded-xl bg-sky-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-slate-700">
                Ingin mempercepat persiapan awal? Tombol ini membuat struktur dasar
                kosong (Tahun Ajaran 2026/2027, Semester Ganjil & Genap, Kelas 7–9 Fase
                D, dan daftar mapel umum SMP).
              </p>
              <button
                type="button"
                onClick={() => void handleInitTemplate()}
                className="shrink-0 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
              >
                Buat Struktur Dasar SMP
              </button>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Tahun Ajaran */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h2 className="text-sm font-bold text-slate-900">Tahun Ajaran</h2>
                <form onSubmit={handleAddTa} className="no-print mt-3 flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    value={taNama}
                    onChange={(e) => setTaNama(e.target.value)}
                    placeholder="Contoh: 2026/2027"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={taActive}
                      onChange={(e) => setTaActive(e.target.checked)}
                    />
                    Aktif
                  </label>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah
                  </button>
                </form>
                <ul className="mt-3 divide-y divide-slate-100 text-xs">
                  {workspace.tahun_ajaran.map((ta) => (
                    <li key={ta.id} className="flex items-center justify-between py-2">
                      <span>
                        <strong className="text-slate-900">{ta.nama}</strong>{' '}
                        {ta.is_active ? '· Aktif' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTa(ta.id)}
                        className="no-print text-rose-600 hover:text-rose-800"
                        aria-label={`Hapus ${ta.nama}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Semester */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h2 className="text-sm font-bold text-slate-900">Semester</h2>
                <form onSubmit={handleAddSemester} className="no-print mt-3 grid gap-2 sm:grid-cols-2">
                  <select
                    required
                    value={semTaId}
                    onChange={(e) => setSemTaId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Pilih Tahun Ajaran</option>
                    {workspace.tahun_ajaran.map((ta) => (
                      <option key={ta.id} value={ta.id}>
                        {ta.nama}
                      </option>
                    ))}
                  </select>
                  <select
                    value={semJenis}
                    onChange={(e) => setSemJenis(e.target.value as SemesterJenis)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="ganjil">Ganjil</option>
                    <option value="genap">Genap</option>
                  </select>
                  <input
                    type="date"
                    required
                    value={semMulai}
                    onChange={(e) => setSemMulai(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="date"
                    required
                    value={semSelesai}
                    onChange={(e) => setSemSelesai(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Semester & Hitung Minggu
                  </button>
                </form>
                <ul className="mt-3 divide-y divide-slate-100 text-xs">
                  {workspace.semester.map((s) => {
                    const ta = workspace.tahun_ajaran.find((t) => t.id === s.tahun_ajaran_id);
                    return (
                      <li key={s.id} className="flex items-center justify-between py-2">
                        <span>
                          <strong className="capitalize text-slate-900">{s.jenis}</strong> (
                          {ta?.nama ?? '-'}) · {s.tanggal_mulai} s.d. {s.tanggal_selesai}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSemester(s.id)}
                          className="no-print text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Mata Pelajaran */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h2 className="text-sm font-bold text-slate-900">Mata Pelajaran</h2>
                <form onSubmit={handleAddMapel} className="no-print mt-3 flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    value={mapelKode}
                    onChange={(e) => setMapelKode(e.target.value)}
                    placeholder="Kode (IPA)"
                    className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                  <input
                    type="text"
                    required
                    value={mapelNama}
                    onChange={(e) => setMapelNama(e.target.value)}
                    placeholder="Nama Mata Pelajaran"
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah
                  </button>
                </form>
                <ul className="mt-3 divide-y divide-slate-100 text-xs">
                  {workspace.mata_pelajaran.map((m) => (
                    <li key={m.id} className="flex items-center justify-between py-2">
                      <span>
                        <strong className="text-slate-900">{m.kode}</strong> · {m.nama}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMapel(m.id)}
                        className="no-print text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Kelas & Fase */}
              <div className="rounded-xl border border-slate-200 p-4">
                <h2 className="text-sm font-bold text-slate-900">Kelas & Fase</h2>
                <form onSubmit={handleAddKelas} className="no-print mt-3 grid gap-2 sm:grid-cols-3">
                  <select
                    value={kelasFase}
                    onChange={(e) => setKelasFase(e.target.value as FaseKurikulum)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    {FASE_OPTIONS.map((f) => (
                      <option key={f} value={f}>
                        Fase {f}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    required
                    value={kelasTingkat}
                    onChange={(e) => setKelasTingkat(Number(e.target.value))}
                    placeholder="Tingkat"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={kelasNama}
                    onChange={(e) => setKelasNama(e.target.value)}
                    placeholder="Kelas 7"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-3 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Kelas
                  </button>
                </form>
                <ul className="mt-3 divide-y divide-slate-100 text-xs">
                  {workspace.kelas_fase.map((k) => (
                    <li key={k.id} className="flex items-center justify-between py-2">
                      <span>
                        <strong className="text-slate-900">{k.nama_kelas}</strong> · Fase{' '}
                        {k.fase} · Tingkat {k.tingkat}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteKelas(k.id)}
                        className="no-print text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
