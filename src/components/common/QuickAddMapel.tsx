import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Plus, X } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api';
import type { MataPelajaran } from '../../types/domain';

interface QuickAddMapelProps {
  readonly onCreated: (mapel: MataPelajaran) => Promise<void> | void;
  readonly buttonLabel?: string;
}

/**
 * Tombol ringkas "+ Tambah Mapel" yang dapat ditempatkan di samping dropdown
 * Mata Pelajaran (CP–TP–ATP, Jadwal, Promes, RPM) agar guru mudah menambah mapel kapan saja.
 */
export function QuickAddMapel({
  onCreated,
  buttonLabel = 'Tambah Mapel',
}: QuickAddMapelProps) {
  const [open, setOpen] = useState(false);
  const [kode, setKode] = useState('');
  const [nama, setNama] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ record: MataPelajaran }>(
        '/api/master/mata-pelajaran',
        {
          method: 'POST',
          body: { kode: kode.trim().toUpperCase(), nama: nama.trim() },
        }
      );
      setKode('');
      setNama('');
      await onCreated(res.record);
      setSuccess(`Mata pelajaran "${res.record.nama}" ditambahkan.`);
      setTimeout(() => {
        setOpen(false);
        setSuccess(null);
      }, 900);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Gagal menambah mata pelajaran.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setError(null);
          setSuccess(null);
        }}
        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 whitespace-nowrap"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{buttonLabel}</span>
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-teal-900">Tambah Mata Pelajaran Baru</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-teal-700 hover:text-teal-950"
          aria-label="Tutup form tambah mapel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          type="text"
          required
          value={kode}
          onChange={(e) => setKode(e.target.value)}
          placeholder="Kode (mis. IPA)"
          maxLength={20}
          className="w-28 rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 uppercase focus:border-teal-600 focus:outline-none"
        />
        <input
          type="text"
          required
          value={nama}
          onChange={(e) => setNama(e.target.value)}
          placeholder="Nama Mata Pelajaran (mis. Ilmu Pengetahuan Alam)"
          maxLength={100}
          className="min-w-[180px] flex-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-teal-600 px-3 py-1.5 font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {saving ? 'Menyimpan...' : 'Simpan'}
        </button>
      </div>
      {error ? (
        <p className="mt-2 flex items-center gap-1.5 text-rose-700">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      {success ? (
        <p className="mt-2 flex items-center gap-1.5 text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{success}</span>
        </p>
      ) : null}
    </form>
  );
}
