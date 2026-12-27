import { useEffect, useMemo, useState } from 'react';
import {
  NAMA_BULAN,
  type MingguEfektifMonthlySummary,
  type PublicUser,
  type WorkspaceSnapshot,
} from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';

interface MingguEfektifPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
}

export function MingguEfektifPage({ currentUser, workspace }: MingguEfektifPageProps) {
  const [selectedSemId, setSelectedSemId] = useState('');
  const [jpPerMinggu, setJpPerMinggu] = useState(4);

  useEffect(() => {
    if (!selectedSemId && workspace.semester[0]) {
      setSelectedSemId(workspace.semester[0].id);
    }
  }, [selectedSemId, workspace.semester]);

  const currentSemester = workspace.semester.find((s) => s.id === selectedSemId);
  const currentTa = currentSemester
    ? workspace.tahun_ajaran.find((t) => t.id === currentSemester.tahun_ajaran_id)
    : undefined;

  const weeks = useMemo(
    () =>
      workspace.minggu_kalender
        .filter((w) => w.semester_id === selectedSemId)
        .sort((a, b) => a.minggu_ke_semester - b.minggu_ke_semester),
    [workspace.minggu_kalender, selectedSemId]
  );

  const monthlySummary = useMemo<MingguEfektifMonthlySummary[]>(() => {
    const map = new Map<string, { tahun: number; bulan: number; total: number; nonEfektif: number; reasons: Set<string> }>();
    for (const w of weeks) {
      const key = `${w.tahun}-${String(w.bulan).padStart(2, '0')}`;
      const existing = map.get(key) ?? {
        tahun: w.tahun,
        bulan: w.bulan,
        total: 0,
        nonEfektif: 0,
        reasons: new Set<string>(),
      };
      existing.total += 1;
      if (!w.is_efektif) {
        existing.nonEfektif += 1;
        if (w.keterangan_tidak_efektif) {
          for (const r of w.keterangan_tidak_efektif.split(',')) {
            const trimmed = r.trim();
            if (trimmed) existing.reasons.add(trimmed);
          }
        }
      }
      map.set(key, existing);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, val]) => ({
        bulan: val.bulan,
        namaBulan: NAMA_BULAN[val.bulan] ?? String(val.bulan),
        tahun: val.tahun,
        totalMinggu: val.total,
        mingguTidakEfektif: val.nonEfektif,
        mingguEfektif: val.total - val.nonEfektif,
        keterangan: val.reasons.size > 0 ? Array.from(val.reasons).join(', ') : '-',
      }));
  }, [weeks]);

  const totalMinggu = weeks.length;
  const mingguTidakEfektif = weeks.filter((w) => !w.is_efektif).length;
  const mingguEfektif = totalMinggu - mingguTidakEfektif;
  const totalJpEfektif = mingguEfektif * jpPerMinggu;

  return (
    <div className="space-y-6">
      <PrintHeaderF4
        title="Rincian Pekan / Minggu Efektif (RPE)"
        subtitle={
          currentSemester
            ? `Semester ${currentSemester.jenis.toUpperCase()} · Tahun Ajaran ${currentTa?.nama ?? '-'} · Alokasi ${jpPerMinggu} JP/Minggu`
            : 'Belum ada semester'
        }
        schoolProfile={workspace.school_profile}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <div className="no-print flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Minggu Efektif
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Dihitung otomatis dari cache tabel <code className="font-mono text-xs">minggu_kalender</code>{' '}
              setiap kali Kalender Pendidikan diperbarui.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Semester
              </label>
              <select
                value={selectedSemId}
                onChange={(e) => setSelectedSemId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {workspace.semester.length === 0 ? (
                  <option value="">Belum ada semester</option>
                ) : (
                  workspace.semester.map((s) => {
                    const ta = workspace.tahun_ajaran.find((t) => t.id === s.tahun_ajaran_id);
                    return (
                      <option key={s.id} value={s.id}>
                        {ta?.nama ?? '-'} — {s.jenis}
                      </option>
                    );
                  })
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                JP / Minggu
              </label>
              <input
                type="number"
                min={1}
                max={40}
                value={jpPerMinggu}
                onChange={(e) =>
                  setJpPerMinggu(Math.max(1, Number.parseInt(e.target.value || '1', 10)))
                }
                className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* 4 Langkah Perhitungan */}
        <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">1. Total Minggu (A)</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {totalMinggu}
            </p>
          </div>
          <div className="rounded-xl bg-rose-50/70 p-4">
            <p className="text-xs font-medium text-rose-700">2. Tidak Efektif (B)</p>
            <p className="mt-1 text-2xl font-bold text-rose-700 tabular-nums">
              {mingguTidakEfektif}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50/70 p-4">
            <p className="text-xs font-medium text-emerald-700">3. Minggu Efektif (A − B)</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
              {mingguEfektif}
            </p>
          </div>
          <div className="rounded-xl bg-sky-50/70 p-4">
            <p className="text-xs font-medium text-sky-700">
              4. Total JP Efektif (× {jpPerMinggu} JP)
            </p>
            <p className="mt-1 text-2xl font-bold text-sky-700 tabular-nums">
              {totalJpEfektif} JP
            </p>
          </div>
        </div>

        {/* Tabel Rekap Bulanan */}
        <h2 className="mt-8 text-base font-bold text-slate-900">
          Rekapitulasi Minggu Efektif per Bulan
        </h2>
        {monthlySummary.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Belum ada rentang minggu kalender. Tambahkan semester terlebih dahulu di Panel Admin.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <th className="px-3 py-2.5">Bulan</th>
                  <th className="px-3 py-2.5 text-center">Total Minggu</th>
                  <th className="px-3 py-2.5 text-center">Tidak Efektif</th>
                  <th className="px-3 py-2.5">Keterangan Tidak Efektif</th>
                  <th className="px-3 py-2.5 text-center">Minggu Efektif</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlySummary.map((row) => (
                  <tr key={`${row.tahun}-${row.bulan}`}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {row.namaBulan} {row.tahun}
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums">
                      {row.totalMinggu}
                    </td>
                    <td className="px-3 py-2.5 text-center text-rose-700 tabular-nums">
                      {row.mingguTidakEfektif}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">
                      {row.keterangan}
                    </td>
                    <td className="px-3 py-2.5 text-center font-bold text-emerald-700 tabular-nums">
                      {row.mingguEfektif}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900">
                  <td className="px-3 py-2.5">Total</td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{totalMinggu}</td>
                  <td className="px-3 py-2.5 text-center text-rose-700 tabular-nums">
                    {mingguTidakEfektif}
                  </td>
                  <td className="px-3 py-2.5 text-xs font-normal text-slate-600">
                    Total JP Efektif: {mingguEfektif} × {jpPerMinggu} = {totalJpEfektif} JP
                  </td>
                  <td className="px-3 py-2.5 text-center text-emerald-700 tabular-nums">
                    {mingguEfektif}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Tabel Detail per Minggu Kalender */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card print-avoid-break">
        <h2 className="text-base font-bold text-slate-900">
          Rincian Minggu Kalender (Hasil Generate Otomatis)
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Jika dalam 1 minggu hanya terdapat 1–2 hari libur, minggu tetap dihitung efektif
          dengan catatan pengurangan hari belajar. Jika ≥ 3 hari sekolah terpotong, minggu
          ditandai Tidak Efektif dan dikunci otomatis di halaman Promes.
        </p>

        {weeks.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="print-table w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th className="px-2.5 py-2">Mg ke-</th>
                  <th className="px-2.5 py-2">Bulan</th>
                  <th className="px-2.5 py-2">Rentang Tanggal</th>
                  <th className="px-2.5 py-2 text-center">Hari Efektif</th>
                  <th className="px-2.5 py-2">Status</th>
                  <th className="px-2.5 py-2">Keterangan Event</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {weeks.map((w) => (
                  <tr key={w.id} className={w.is_efektif ? '' : 'bg-rose-50/40'}>
                    <td className="px-2.5 py-2 font-semibold tabular-nums">
                      {w.minggu_ke_semester}
                    </td>
                    <td className="px-2.5 py-2">
                      {NAMA_BULAN[w.bulan]} (M{w.minggu_ke_bulan})
                    </td>
                    <td className="px-2.5 py-2 tabular-nums whitespace-nowrap">
                      {w.tanggal_mulai} s.d. {w.tanggal_selesai}
                    </td>
                    <td className="px-2.5 py-2 text-center tabular-nums">
                      {w.hari_sekolah_efektif} hari
                      {w.hari_libur_singkat > 0 ? ` (−${w.hari_libur_singkat})` : ''}
                    </td>
                    <td className="px-2.5 py-2 font-semibold">
                      <span className={w.is_efektif ? 'text-emerald-700' : 'text-rose-700'}>
                        {w.is_efektif ? 'Efektif' : 'Tidak Efektif'}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-slate-600">
                      {w.keterangan_tidak_efektif ?? '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <PrintSignatureF4 schoolProfile={workspace.school_profile} currentUser={currentUser} />
    </div>
  );
}
