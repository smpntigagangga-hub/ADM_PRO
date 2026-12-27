import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Wand2,
} from 'lucide-react';
import { formatFriendlyFirestoreError } from '../../lib/firebase';
import {
  autoFillPromesDistribution,
  upsertPengaturanJp,
  upsertPromesCell,
} from '../../lib/firestoreStore';
import {
  NAMA_BULAN,
  type PublicUser,
  type WorkspaceSnapshot,
} from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';
import { QuickAddMapel } from '../common/QuickAddMapel';

interface PromesPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly onRefreshWorkspace: () => Promise<void>;
}

export function PromesPage({
  currentUser,
  workspace,
  onRefreshWorkspace,
}: PromesPageProps) {
  const [mapelId, setMapelId] = useState('');
  const [kelasId, setKelasId] = useState('');
  const [semId, setSemId] = useState('');
  const [jpPerMinggu, setJpPerMinggu] = useState(4);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isAutoFilling, setIsAutoFilling] = useState(false);

  useEffect(() => {
    if (!mapelId && workspace.mata_pelajaran[0]) setMapelId(workspace.mata_pelajaran[0].id);
    if (!kelasId && workspace.kelas_fase[0]) setKelasId(workspace.kelas_fase[0].id);
    if (!semId && workspace.semester[0]) setSemId(workspace.semester[0].id);
  }, [mapelId, kelasId, semId, workspace]);

  useEffect(() => {
    const existing = workspace.pengaturan_mapel_kelas.find(
      (p) =>
        p.mapel_id === mapelId && p.kelas_fase_id === kelasId && p.semester_id === semId
    );
    if (existing) {
      setJpPerMinggu(existing.jp_per_minggu);
    }
  }, [mapelId, kelasId, semId, workspace.pengaturan_mapel_kelas]);

  const weeks = useMemo(
    () =>
      workspace.minggu_kalender
        .filter((w) => w.semester_id === semId)
        .sort((a, b) => a.minggu_ke_semester - b.minggu_ke_semester),
    [workspace.minggu_kalender, semId]
  );

  const cpIdsForMapel = useMemo(
    () => new Set(workspace.cp.filter((c) => c.mapel_id === mapelId).map((c) => c.id)),
    [workspace.cp, mapelId]
  );
  const tpIdsForMapel = useMemo(
    () => new Set(workspace.tp.filter((t) => cpIdsForMapel.has(t.cp_id)).map((t) => t.id)),
    [workspace.tp, cpIdsForMapel]
  );

  const orderedAtps = useMemo(
    () =>
      workspace.atp
        .filter(
          (a) =>
            a.semester_id === semId &&
            a.kelas_fase_id === kelasId &&
            tpIdsForMapel.has(a.tp_id)
        )
        .sort((a, b) => a.urutan - b.urutan),
    [workspace.atp, semId, kelasId, tpIdsForMapel]
  );

  const effectiveWeeksCount = weeks.filter((w) => w.is_efektif).length;
  const totalQuotaJp = effectiveWeeksCount * jpPerMinggu;
  const totalAtpJp = orderedAtps.reduce((sum, a) => sum + a.alokasi_jp, 0);
  const quotaDiff = totalQuotaJp - totalAtpJp;

  const cellValue = (atpId: string, weekId: string): number =>
    workspace.promes_distribusi.find(
      (d) => d.atp_id === atpId && d.minggu_kalender_id === weekId
    )?.jp_digunakan ?? 0;

  const handleSaveJpSetting = async (value: number) => {
    setJpPerMinggu(value);
    if (!mapelId || !kelasId || !semId) return;
    try {
      await upsertPengaturanJp(
        currentUser.id,
        {
          mapel_id: mapelId,
          kelas_fase_id: kelasId,
          semester_id: semId,
          jp_per_minggu: value,
        },
        workspace.pengaturan_mapel_kelas
      );
      await onRefreshWorkspace();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleUpdateCell = async (atpId: string, weekId: string, rawVal: string) => {
    const jp = Math.max(0, Math.min(40, Number.parseInt(rawVal || '0', 10) || 0));
    setError(null);
    setMessage(null);
    try {
      await upsertPromesCell(
        currentUser.id,
        { atp_id: atpId, minggu_kalender_id: weekId, jp_digunakan: jp },
        workspace.promes_distribusi
      );
      await onRefreshWorkspace();
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleAutoFill = async () => {
    if (!mapelId || !kelasId || !semId) return;
    const effectiveWeeks = weeks.filter((w) => w.is_efektif);
    setError(null);
    setMessage(null);
    setIsAutoFilling(true);
    try {
      await autoFillPromesDistribution(currentUser.id, {
        atpList: orderedAtps,
        effectiveWeeks,
        jpPerMinggu,
        existingPromes: workspace.promes_distribusi,
      });
      await onRefreshWorkspace();
      const overflowJp = Math.max(0, totalAtpJp - effectiveWeeks.length * jpPerMinggu);
      if (overflowJp > 0) {
        setError(
          `Distribusi otomatis selesai, tetapi masih terdapat kelebihan ${overflowJp} JP yang tidak muat di minggu efektif semester ini.`
        );
      } else {
        setMessage(
          `Susun Otomatis berhasil mengisi distribusi pada ${effectiveWeeks.length} minggu efektif (${jpPerMinggu} JP/minggu).`
        );
      }
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setIsAutoFilling(false);
    }
  };

  const currentMapel = workspace.mata_pelajaran.find((m) => m.id === mapelId);
  const currentKelas = workspace.kelas_fase.find((k) => k.id === kelasId);
  const currentSem = workspace.semester.find((s) => s.id === semId);

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Program Semester (Promes) & Distribusi JP"
        subtitle={`${currentMapel?.nama ?? '-'} · ${currentKelas?.nama_kelas ?? '-'} · Semester ${currentSem?.jenis ?? '-'} · ${jpPerMinggu} JP/Minggu`}
        schoolProfile={workspace.school_profile}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <div className="no-print flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Distribusi JP / Promes
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Titik temu antara <strong>ATP</strong> dan <strong>Minggu Efektif</strong>.
              Minggu tidak efektif otomatis dikunci agar tidak salah ditempati jam belajar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <QuickAddMapel
              onCreated={async (mpl) => {
                await onRefreshWorkspace();
                setMapelId(mpl.id);
              }}
            />
            <button
              type="button"
              disabled={isAutoFilling || orderedAtps.length === 0 || effectiveWeeksCount === 0}
              onClick={() => void handleAutoFill()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Wand2 className="h-4 w-4" />
              <span>{isAutoFilling ? 'Menyusun...' : 'Susun Otomatis'}</span>
            </button>
          </div>
        </div>

        {/* Filter & Pengaturan JP/Minggu */}
        <div className="no-print mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                {k.nama_kelas} (Fase {k.fase})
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
          <div className="flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-1.5 text-xs">
            <span className="text-slate-600 whitespace-nowrap">JP/Minggu:</span>
            <input
              type="number"
              min={1}
              max={40}
              value={jpPerMinggu}
              onChange={(e) =>
                void handleSaveJpSetting(
                  Math.max(1, Math.min(40, Number.parseInt(e.target.value || '1', 10) || 1))
                )
              }
              className="w-full text-right font-bold tabular-nums focus:outline-none"
            />
          </div>
        </div>

        {/* Peringatan Validasi Over-Quota JP */}
        <div
          className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-semibold ${
            quotaDiff < 0
              ? 'bg-rose-50 text-rose-800'
              : 'bg-emerald-50 text-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {quotaDiff < 0 ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>
              {quotaDiff < 0
                ? `Peringatan Over-Quota: Kekurangan ${Math.abs(quotaDiff)} JP! Total ATP (${totalAtpJp} JP) melebihi kuota efektif (${totalQuotaJp} JP).`
                : `Kuota aman: Total ATP ${totalAtpJp} JP dari kapasitas ${totalQuotaJp} JP (sisa ${quotaDiff} JP).`}
            </span>
          </div>
          <span className="tabular-nums">
            {effectiveWeeksCount} Mg Efektif × {jpPerMinggu} JP = {totalQuotaJp} JP
          </span>
        </div>

        {message ? (
          <div className="no-print mt-3 rounded-xl bg-emerald-50 px-4 py-2 text-xs text-emerald-800">
            {message}
          </div>
        ) : null}
        {error ? (
          <div className="no-print mt-3 rounded-xl bg-rose-50 px-4 py-2 text-xs text-rose-800">
            {error}
          </div>
        ) : null}

        {/* Matriks Promes */}
        {orderedAtps.length === 0 || weeks.length === 0 ? (
          <p className="mt-6 text-sm text-slate-500">
            Pastikan sudah terdapat <strong>Semester / Minggu Efektif</strong> serta{' '}
            <strong>ATP</strong> untuk kombinasi mata pelajaran, kelas, dan semester ini.
          </p>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <th className="sticky left-0 z-10 min-w-[200px] border-r border-slate-200 bg-slate-50 px-2.5 py-2">
                    TP / Alokasi
                  </th>
                  <th className="border-r border-slate-200 px-2 py-2 text-center">
                    Target
                  </th>
                  <th className="border-r border-slate-200 px-2 py-2 text-center">
                    Terisi
                  </th>
                  {weeks.map((w) => (
                    <th
                      key={w.id}
                      title={
                        w.is_efektif
                          ? `Minggu ${w.minggu_ke_semester}: ${w.tanggal_mulai} s.d. ${w.tanggal_selesai}`
                          : `Terkunci: ${w.keterangan_tidak_efektif ?? 'Tidak efektif'}`
                      }
                      className={`min-w-[52px] border-r border-slate-200 px-1 py-2 text-center tabular-nums ${
                        w.is_efektif
                          ? 'bg-emerald-50/50 text-slate-700'
                          : 'bg-rose-100/70 text-rose-800'
                      }`}
                    >
                      <div className="text-[10px] font-medium">
                        {(NAMA_BULAN[w.bulan] ?? '').slice(0, 3)}
                      </div>
                      <div className="flex items-center justify-center gap-0.5 font-bold">
                        {!w.is_efektif ? (
                          <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                        ) : null}
                        <span>M{w.minggu_ke_bulan}</span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orderedAtps.map((atp) => {
                  const tp = workspace.tp.find((t) => t.id === atp.tp_id);
                  const distributed = weeks.reduce(
                    (sum, w) => sum + cellValue(atp.id, w.id),
                    0
                  );
                  const mismatch = distributed !== atp.alokasi_jp;
                  return (
                    <tr key={atp.id}>
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2.5 py-2">
                        <span className="font-bold text-slate-900">
                          {atp.urutan}. {tp?.kode_tp ?? '-'}
                        </span>
                        <p className="line-clamp-1 text-[11px] text-slate-600">
                          {tp?.lingkup_materi || tp?.deskripsi_lengkap || '-'}
                        </p>
                      </td>
                      <td className="border-r border-slate-200 px-2 py-2 text-center font-semibold tabular-nums">
                        {atp.alokasi_jp}
                      </td>
                      <td
                        className={`border-r border-slate-200 px-2 py-2 text-center font-bold tabular-nums ${
                          mismatch ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {distributed}
                      </td>
                      {weeks.map((w) => {
                        const val = cellValue(atp.id, w.id);
                        if (!w.is_efektif) {
                          return (
                            <td
                              key={w.id}
                              title={w.keterangan_tidak_efektif ?? 'Minggu tidak efektif'}
                              className="border-r border-slate-200 bg-rose-50/80 px-1 py-1.5 text-center text-[10px] font-semibold text-rose-500"
                            >
                              ×
                            </td>
                          );
                        }
                        return (
                          <td
                            key={w.id}
                            className="border-r border-slate-100 p-1 text-center"
                          >
                            <input
                              type="number"
                              min={0}
                              max={40}
                              value={val === 0 ? '' : val}
                              placeholder="0"
                              onChange={(e) =>
                                void handleUpdateCell(atp.id, w.id, e.target.value)
                              }
                              className="w-10 rounded border border-slate-200 bg-white px-1 py-1 text-center text-xs font-semibold tabular-nums focus:border-sky-600 focus:outline-none"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
