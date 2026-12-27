import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import { readFileAsBase64 } from '../../lib/fileUpload';
import { formatFriendlyFirestoreError } from '../../lib/firebase';
import {
  createBulkJadwalMengajar,
  createJadwalMengajar,
  createKelasFase,
  createMataPelajaran,
  deleteJadwalMengajar,
} from '../../lib/firestoreStore';
import {
  HARI_BELAJAR_LIST,
  type FaseKurikulum,
  type HariBelajar,
  type PublicUser,
  type WorkspaceSnapshot,
} from '../../types/domain';
import { PrintHeaderF4, PrintSignatureF4 } from '../common/PrintShellF4';
import { QuickAddMapel } from '../common/QuickAddMapel';

interface JadwalPageProps {
  readonly currentUser: PublicUser;
  readonly workspace: WorkspaceSnapshot;
  readonly onRefreshWorkspace: () => Promise<void>;
}

interface ImportedScheduleRow {
  readonly hari: HariBelajar;
  readonly jam_ke: string;
  readonly waktu_mulai: string;
  readonly waktu_selesai: string;
  readonly mapel_nama: string;
  readonly mapel_kode: string;
  readonly kelas_nama: string;
  readonly guru_nama: string;
  readonly ruang: string;
  selected: boolean;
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

  // State impor file Excel / XML aSc Timetables / PDF / PNG / JPG
  const [importFileName, setImportFileName] = useState('');
  const [importFormat, setImportFormat] = useState('');
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [isSavingBulk, setIsSavingBulk] = useState(false);
  const [rawTextPreview, setRawTextPreview] = useState('');
  const [importedRows, setImportedRows] = useState<ImportedScheduleRow[]>([]);
  const [teacherOptions, setTeacherOptions] = useState<readonly string[]>([]);
  const [classOptions, setClassOptions] = useState<readonly string[]>([]);
  const [filterTeacher, setFilterTeacher] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [autoCreateMaster, setAutoCreateMaster] = useState(true);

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
      await createJadwalMengajar(currentUser.id, {
        semester_id: semId,
        mapel_id: mapelId,
        kelas_fase_id: kelasId,
        hari,
        jam_ke: jamKe,
        waktu_mulai: mulai,
        waktu_selesai: selesai,
        ruang,
      });
      setRuang('');
      await onRefreshWorkspace();
      setMessage('Jadwal mengajar berhasil ditambahkan permanen.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    setImportFileName(file.name);
    setIsParsingFile(true);
    setImportedRows([]);
    setTeacherOptions([]);
    setClassOptions([]);
    setFilterTeacher('');
    setFilterClass('');

    try {
      const payload = await readFileAsBase64(file);
      const res = await apiRequest<{
        format: string;
        rows: Omit<ImportedScheduleRow, 'selected'>[];
        teachers: string[];
        classes: string[];
        textPreview: string;
        warning: string | null;
      }>('/api/jadwal/parse-file', {
        method: 'POST',
        body: payload,
      });

      setImportFormat(res.format);
      setRawTextPreview(res.textPreview);
      setTeacherOptions(res.teachers);
      setClassOptions(res.classes);
      setImportedRows(res.rows.map((row) => ({ ...row, selected: true })));

      if (res.warning) {
        setError(res.warning);
      } else if (res.rows.length > 0) {
        setMessage(
          `Berhasil membaca ${res.rows.length} baris jadwal dari ${res.format} "${file.name}". Gunakan filter Guru/Kelas jika perlu lalu klik Impor.`
        );
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal mengurai file jadwal.'
      );
    } finally {
      setIsParsingFile(false);
      e.target.value = '';
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (rawTextPreview.trim().length < 15) return;
    setError(null);
    setMessage(null);
    setIsAnalyzingAi(true);
    try {
      const res = await apiRequest<{
        rows: Omit<ImportedScheduleRow, 'selected'>[];
      }>('/api/ai/analyze-schedule', {
        method: 'POST',
        body: { text: rawTextPreview },
      });
      setImportedRows(res.rows.map((r) => ({ ...r, selected: true })));
      const teachers = Array.from(
        new Set(res.rows.map((r) => r.guru_nama).filter(Boolean))
      ).sort();
      const classes = Array.from(
        new Set(res.rows.map((r) => r.kelas_nama).filter(Boolean))
      ).sort();
      setTeacherOptions(teachers);
      setClassOptions(classes);
      setMessage(
        `AI DeepSeek berhasil mengekstrak ${res.rows.length} baris jadwal. Periksa lalu klik Impor Jadwal Terpilih.`
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Gagal menganalisis teks jadwal dengan AI.'
      );
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  const visibleImportRows = useMemo(
    () =>
      importedRows
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => {
          if (filterTeacher && !row.guru_nama.toLowerCase().includes(filterTeacher.toLowerCase())) {
            return false;
          }
          if (filterClass && row.kelas_nama !== filterClass) {
            return false;
          }
          return true;
        }),
    [importedRows, filterTeacher, filterClass]
  );

  const selectedVisibleRows = visibleImportRows.filter(({ row }) => row.selected);

  const handleToggleAllVisible = (checked: boolean) => {
    const visibleSet = new Set(visibleImportRows.map((x) => x.index));
    setImportedRows((prev) =>
      prev.map((row, idx) => (visibleSet.has(idx) ? { ...row, selected: checked } : row))
    );
  };

  const handleImportSelected = async () => {
    if (!semId) {
      setError('Pilih semester terlebih dahulu sebelum mengimpor jadwal.');
      return;
    }
    if (selectedVisibleRows.length === 0) {
      setError('Pilih minimal 1 baris jadwal untuk diimpor.');
      return;
    }
    setError(null);
    setMessage(null);
    setIsSavingBulk(true);
    try {
      const mapelByKey = new Map<string, string>();
      for (const m of workspace.mata_pelajaran) {
        mapelByKey.set(m.nama.trim().toLowerCase(), m.id);
        mapelByKey.set(m.kode.trim().toLowerCase(), m.id);
      }
      const kelasByName = new Map<string, string>();
      for (const k of workspace.kelas_fase) {
        kelasByName.set(k.nama_kelas.trim().toLowerCase(), k.id);
      }

      let createdMapel = 0;
      let createdKelas = 0;
      const toInsert: {
        semester_id: string;
        mapel_id: string;
        kelas_fase_id: string;
        hari: HariBelajar;
        jam_ke: string;
        waktu_mulai: string;
        waktu_selesai: string;
        ruang: string;
      }[] = [];

      for (const { row } of selectedVisibleRows) {
        const namaLower = row.mapel_nama.trim().toLowerCase();
        const kodeLower = row.mapel_kode.trim().toLowerCase();
        let resolvedMapelId = mapelByKey.get(namaLower) ?? (kodeLower ? mapelByKey.get(kodeLower) : undefined) ?? '';

        if (!resolvedMapelId && autoCreateMaster && row.mapel_nama.trim()) {
          const generatedKode =
            row.mapel_kode.trim().toUpperCase().slice(0, 20) ||
            row.mapel_nama
              .split(/\s+/)
              .map((w) => w[0] ?? '')
              .join('')
              .replace(/[^a-zA-Z0-9]/g, '')
              .toUpperCase()
              .slice(0, 8) ||
            'MPL';
          const created = await createMataPelajaran({
            kode: generatedKode,
            nama: row.mapel_nama.trim(),
          });
          resolvedMapelId = created.id;
          mapelByKey.set(namaLower, created.id);
          mapelByKey.set(generatedKode.toLowerCase(), created.id);
          createdMapel += 1;
        }

        const kelasNameClean = (row.kelas_nama || 'Umum').trim();
        const kelasLower = kelasNameClean.toLowerCase();
        let resolvedKelasId = kelasByName.get(kelasLower) ?? '';

        if (!resolvedKelasId && autoCreateMaster && currentUser.role === 'admin') {
          const numMatch = kelasNameClean.match(/\b(\d{1,2})\b/);
          const tingkat = numMatch
            ? Math.max(1, Math.min(12, Number.parseInt(numMatch[1] ?? '7', 10)))
            : 7;
          const fase: FaseKurikulum =
            tingkat <= 2
              ? 'A'
              : tingkat <= 4
                ? 'B'
                : tingkat <= 6
                  ? 'C'
                  : tingkat <= 9
                    ? 'D'
                    : tingkat === 10
                      ? 'E'
                      : 'F';
          const createdK = await createKelasFase({
            fase,
            tingkat,
            nama_kelas: kelasNameClean,
          });
          resolvedKelasId = createdK.id;
          kelasByName.set(kelasLower, createdK.id);
          createdKelas += 1;
        }

        toInsert.push({
          semester_id: semId,
          mapel_id: resolvedMapelId,
          kelas_fase_id: resolvedKelasId,
          hari: row.hari,
          jam_ke: row.jam_ke || '1',
          waktu_mulai: row.waktu_mulai || '',
          waktu_selesai: row.waktu_selesai || '',
          ruang: row.ruang || '',
        });
      }

      const addedJadwal = await createBulkJadwalMengajar(currentUser.id, toInsert);
      setImportedRows([]);
      setRawTextPreview('');
      await onRefreshWorkspace();
      setMessage(
        `Berhasil mengimpor ${addedJadwal} jadwal${
          createdMapel > 0 ? `, membuat ${createdMapel} mapel baru` : ''
        }${createdKelas > 0 ? `, dan ${createdKelas} kelas baru` : ''}.`
      );
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setIsSavingBulk(false);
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

      <section className="no-print space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Jadwal Pembelajaran
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Impor langsung dari <strong>aSc Timetables (.xml / .xlsx / .xls)</strong>,
              CSV, JSON, PDF, atau gambar (PNG/JPG), atau input manual.
            </p>
          </div>
          <select
            value={semId}
            onChange={(e) => setSemId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="">Pilih Semester</option>
            {workspace.semester.map((s) => (
              <option key={s.id} value={s.id}>
                Semester {s.jenis}
              </option>
            ))}
          </select>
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

        {/* Panel Impor Excel / XML (aSc Timetables) / PDF / PNG / JPG */}
        <div className="rounded-2xl bg-amber-50/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Impor File Jadwal (aSc Timetables & Format Lainnya)</span>
            </div>
            {importFormat ? (
              <span className="text-xs font-semibold text-amber-800">
                Terdeteksi: {importFormat}
              </span>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-50">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>
                {isParsingFile
                  ? 'Membaca file jadwal...'
                  : importFileName || 'Unggah XML / Excel / CSV / JSON / PDF / PNG / JPG'}
              </span>
              <input
                type="file"
                disabled={isParsingFile}
                accept=".xml,.xlsx,.xls,.ods,.csv,.json,.pdf,.png,.jpg,.jpeg,.webp,.txt"
                onChange={(e) => void handleFileUpload(e)}
                className="sr-only"
              />
            </label>

            {rawTextPreview.trim().length > 15 ? (
              <button
                type="button"
                disabled={isAnalyzingAi}
                onClick={() => void handleAnalyzeWithAi()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                <Bot className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isAnalyzingAi ? 'Menganalisis...' : 'Analisis Jadwal dengan DeepSeek'}
                </span>
              </button>
            ) : null}
          </div>

          {rawTextPreview && importedRows.length === 0 ? (
            <textarea
              rows={4}
              value={rawTextPreview}
              onChange={(e) => setRawTextPreview(e.target.value)}
              className="mt-3 w-full rounded-xl border border-amber-200 bg-white p-3 font-mono text-xs text-slate-700"
            />
          ) : null}

          {importedRows.length > 0 ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {teacherOptions.length > 0 ? (
                    <select
                      value={filterTeacher}
                      onChange={(e) => setFilterTeacher(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="">Semua Guru ({teacherOptions.length})</option>
                      {teacherOptions.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {classOptions.length > 0 ? (
                    <select
                      value={filterClass}
                      onChange={(e) => setFilterClass(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="">Semua Kelas ({classOptions.length})</option>
                      {classOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <label className="flex items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={autoCreateMaster}
                      onChange={(e) => setAutoCreateMaster(e.target.checked)}
                    />
                    <span>Buat otomatis Mapel & Kelas yang belum ada</span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={isSavingBulk || selectedVisibleRows.length === 0}
                  onClick={() => void handleImportSelected()}
                  className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isSavingBulk
                    ? 'Mengimpor...'
                    : `Impor ${selectedVisibleRows.length} Jadwal Terpilih`}
                </button>
              </div>

              <div className="mt-3 max-h-72 overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr className="border-b border-slate-200 font-semibold text-slate-700">
                      <th className="px-2 py-1.5">
                        <input
                          type="checkbox"
                          checked={
                            visibleImportRows.length > 0 &&
                            selectedVisibleRows.length === visibleImportRows.length
                          }
                          onChange={(e) => handleToggleAllVisible(e.target.checked)}
                          aria-label="Pilih semua baris jadwal"
                        />
                      </th>
                      <th className="px-2 py-1.5">Hari</th>
                      <th className="px-2 py-1.5">Jam</th>
                      <th className="px-2 py-1.5">Mapel</th>
                      <th className="px-2 py-1.5">Kelas</th>
                      <th className="px-2 py-1.5">Guru</th>
                      <th className="px-2 py-1.5">Ruang</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleImportRows.map(({ row, index }) => (
                      <tr key={index}>
                        <td className="px-2 py-1.5">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setImportedRows((prev) =>
                                prev.map((item, i) =>
                                  i === index ? { ...item, selected: checked } : item
                                )
                              );
                            }}
                          />
                        </td>
                        <td className="px-2 py-1.5 font-medium">{row.hari}</td>
                        <td className="px-2 py-1.5 tabular-nums whitespace-nowrap">
                          {row.jam_ke}
                          {row.waktu_mulai ? ` (${row.waktu_mulai}–${row.waktu_selesai})` : ''}
                        </td>
                        <td className="px-2 py-1.5">
                          {row.mapel_nama}{' '}
                          <span className="text-slate-400">({row.mapel_kode})</span>
                        </td>
                        <td className="px-2 py-1.5">{row.kelas_nama}</td>
                        <td className="px-2 py-1.5 text-slate-600">{row.guru_nama || '-'}</td>
                        <td className="px-2 py-1.5 text-slate-600">{row.ruang || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>

        {/* Form Input Manual + Tombol Tambah Mapel */}
        <div className="space-y-3 rounded-2xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Tambah Jadwal Manual</h2>
            <QuickAddMapel
              onCreated={async (mpl) => {
                await onRefreshWorkspace();
                setMapelId(mpl.id);
              }}
            />
          </div>
          <form onSubmit={handleAddJadwal} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              <option value="">Pilih Mata Pelajaran</option>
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
              <option value="">Pilih Kelas / Fase</option>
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
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs lg:col-span-2"
            />
            <button
              type="submit"
              disabled={!semId}
              className="sm:col-span-2 lg:col-span-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Jadwal</span>
            </button>
          </form>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 print-card">
        <h2 className="text-base font-bold text-slate-900">
          Jadwal Mingguan ({filteredJadwal.length})
        </h2>
        {filteredJadwal.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Belum ada jadwal mengajar. Unggah file Excel/XML aSc Timetables atau tambah secara manual.
          </p>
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
                                void deleteJadwalMengajar(j.id).then(onRefreshWorkspace)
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
