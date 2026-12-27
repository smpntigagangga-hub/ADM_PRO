import type { PublicUser, SchoolProfile } from '../../types/domain';

interface PrintHeaderF4Props {
  readonly title: string;
  readonly subtitle?: string;
  readonly schoolProfile: SchoolProfile;
}

/**
 * Kop dokumen resmi yang otomatis tampil saat halaman dicetak ke kertas F4 (215mm x 330mm).
 */
export function PrintHeaderF4({ title, subtitle, schoolProfile }: PrintHeaderF4Props) {
  return (
    <div className="print-only mb-5 border-b-2 border-slate-900 pb-3 text-center">
      <p className="text-base font-bold uppercase tracking-wide text-slate-900">
        {schoolProfile.nama_sekolah || 'ADM_PRO — Administrasi Guru Profesional'}
      </p>
      {schoolProfile.npsn || schoolProfile.alamat ? (
        <p className="mt-0.5 text-xs text-slate-700">
          {schoolProfile.alamat ? `${schoolProfile.alamat}` : ''}
          {schoolProfile.alamat && schoolProfile.npsn ? ' · ' : ''}
          {schoolProfile.npsn ? `NPSN: ${schoolProfile.npsn}` : ''}
        </p>
      ) : null}
      <h2 className="mt-3 text-sm font-bold uppercase text-slate-900">{title}</h2>
      {subtitle ? <p className="mt-0.5 text-xs text-slate-700">{subtitle}</p> : null}
    </div>
  );
}

interface PrintSignatureF4Props {
  readonly schoolProfile: SchoolProfile;
  readonly currentUser: PublicUser;
}

/**
 * Blok tanda tangan Kepala Sekolah dan Guru pada bagian bawah cetakan F4.
 */
export function PrintSignatureF4({ schoolProfile, currentUser }: PrintSignatureF4Props) {
  const kota = schoolProfile.kota_ttd || '................';
  const tanggal =
    schoolProfile.tanggal_ttd ||
    new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

  return (
    <div className="print-only print-avoid-break mt-10 grid grid-cols-2 gap-8 text-xs text-slate-900">
      <div>
        <p>Mengetahui,</p>
        <p>Kepala Sekolah</p>
        <div className="h-16" />
        <p className="font-bold underline">
          {schoolProfile.kepala_sekolah || '..............................'}
        </p>
        <p>NIP. {schoolProfile.nip_kepala_sekolah || '-'}</p>
      </div>
      <div>
        <p>
          {kota}, {tanggal}
        </p>
        <p>Guru Mata Pelajaran</p>
        <div className="h-16" />
        <p className="font-bold underline">{currentUser.name}</p>
        <p>NIP. {currentUser.nip || '-'}</p>
      </div>
    </div>
  );
}
