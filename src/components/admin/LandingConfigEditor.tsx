import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  UserCircle2,
} from 'lucide-react';
import deskPhoto from '../../assets/images/adm_pro_desk_photo_1798356510967.jpg';
import { readCompressedImageDataUrl } from '../../lib/fileUpload';
import { formatFriendlyFirestoreError } from '../../lib/firebase';
import { resetLandingConfig, saveLandingConfig } from '../../lib/firestoreStore';
import { LANDING_THEME_KEYS, LANDING_THEMES } from '../../lib/landingThemes';
import type { LandingPageConfig, LandingThemeKey } from '../../types/domain';

interface LandingConfigEditorProps {
  readonly initialConfig: LandingPageConfig;
  readonly onSaved: (config: LandingPageConfig) => Promise<void> | void;
}

export function LandingConfigEditor({
  initialConfig,
  onSaved,
}: LandingConfigEditorProps) {
  const [draft, setDraft] = useState<LandingPageConfig>(initialConfig);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(initialConfig);
  }, [initialConfig]);

  const updateField = <K extends keyof LandingPageConfig>(
    key: K,
    value: LandingPageConfig[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'logo_url' | 'banner_url' | 'developer_photo_url'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    try {
      const options =
        target === 'banner_url'
          ? { maxWidth: 960, maxHeight: 540, maxDataUrlLength: 340000 }
          : { maxWidth: 360, maxHeight: 360, maxDataUrlLength: 115000, preferPng: target === 'logo_url' };
      const dataUrl = await readCompressedImageDataUrl(file, options);
      updateField(target, dataUrl);
      setMessage(
        'Gambar berhasil dikompres dan siap disimpan permanen ke Firestore. Klik "Simpan Perubahan Halaman Depan".'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca gambar.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await saveLandingConfig(draft);
      setDraft(updated);
      await onSaved(updated);
      setMessage(
        'Tampilan dan seluruh kalimat halaman depan (login/daftar) berhasil disimpan permanen.'
      );
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await resetLandingConfig();
      setDraft(updated);
      await onSaved(updated);
      setMessage('Halaman depan dikembalikan ke tampilan dan teks bawaan.');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err));
    } finally {
      setResetting(false);
    }
  };

  const themeStyle = LANDING_THEMES[draft.theme] ?? LANDING_THEMES.ocean;
  const previewBanner = draft.banner_url || deskPhoto;

  return (
    <div className="mt-6 space-y-6">
      {message ? (
        <div className="no-print flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      ) : null}

      {error ? (
        <div className="no-print flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Pratinjau Langsung Mini Halaman Login */}
      <div className="no-print overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <p className="mb-3 text-xs font-bold text-slate-700">
          Pratinjau Langsung Halaman Depan (Login)
        </p>
        <div className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs md:grid-cols-12">
          <div
            className={`flex flex-col justify-between bg-gradient-to-br ${themeStyle.gradientClass} p-5 text-white md:col-span-5`}
          >
            <div>
              <div className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-1.5 backdrop-blur-xs">
                {draft.logo_url ? (
                  <img
                    src={draft.logo_url}
                    alt="Logo pratinjau"
                    className="h-6 w-6 rounded-md bg-white/90 object-contain p-0.5"
                  />
                ) : null}
                <span className="text-xs font-bold tracking-tight">
                  {draft.brand_title || 'ADM_PRO'}
                </span>
              </div>
              <h3 className="mt-4 text-lg font-bold leading-snug">
                {draft.hero_title || 'Administrasi Guru Profesional'}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-white/90">
                {draft.hero_subtitle}
              </p>
              {draft.highlights.length > 0 ? (
                <ul className="mt-3 space-y-1 text-xs text-white/90">
                  {draft.highlights.map((item, idx) => (
                    <li key={`pv-hl-${idx}`}>• {item}</li>
                  ))}
                </ul>
              ) : null}
            </div>
            {draft.show_banner ? (
              <div className="mt-4 overflow-hidden rounded-xl border border-white/20">
                <img
                  src={previewBanner}
                  alt="Banner pratinjau"
                  className="h-24 w-full object-cover"
                />
              </div>
            ) : null}
          </div>
          <div className="flex flex-col justify-between p-5 md:col-span-7">
            <div>
              <p className="text-base font-bold text-slate-900">{draft.login_title}</p>
              <p className="mt-1 text-xs text-slate-600">{draft.login_subtitle}</p>
              <div className="mt-4 space-y-2">
                <div className="h-8 rounded-lg border border-slate-200 bg-slate-50" />
                <div className="h-8 rounded-lg border border-slate-200 bg-slate-50" />
                <div
                  className={`flex h-8 items-center justify-center rounded-lg text-xs font-semibold text-white ${themeStyle.primaryButtonClass}`}
                >
                  Masuk
                </div>
              </div>
            </div>
            {draft.developer_name || draft.footer_note ? (
              <div className="mt-4 border-t border-slate-100 pt-3">
                {draft.developer_name ? (
                  <div className="flex items-center gap-2.5">
                    {draft.developer_photo_url ? (
                      <img
                        src={draft.developer_photo_url}
                        alt={draft.developer_name}
                        className="h-8 w-8 rounded-full border border-slate-200 object-cover"
                      />
                    ) : (
                      <UserCircle2 className="h-7 w-7 text-slate-400" />
                    )}
                    <div className="min-w-0 text-xs">
                      <p className="truncate font-semibold text-slate-800">
                        {draft.developer_name}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {[draft.developer_role, draft.developer_contact]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                ) : null}
                {draft.footer_note ? (
                  <p className="mt-1.5 text-[11px] text-slate-500">{draft.footer_note}</p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Formulir Edit Lengkap */}
      <form onSubmit={handleSave} className="space-y-6">
        {/* 1. Identitas, Logo, Banner & Warna */}
        <div className="rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900">
            1. Logo, Gambar Banner & Tema Warna
          </h2>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Aplikasi / Badge Pojok Kiri
              </label>
              <input
                type="text"
                value={draft.brand_title}
                onChange={(e) => updateField('brand_title', e.target.value)}
                maxLength={40}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tema Warna Halaman Login
              </label>
              <div className="grid grid-cols-2 gap-2">
                {LANDING_THEME_KEYS.map((key: LandingThemeKey) => {
                  const t = LANDING_THEMES[key];
                  const active = draft.theme === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => updateField('theme', key)}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'border-slate-900 bg-slate-50 font-semibold text-slate-900'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`h-4 w-4 shrink-0 rounded-full ${t.swatchClass}`} />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {/* Logo */}
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-700">Logo Sekolah / Aplikasi</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Format PNG, JPG, atau WEBP (maks. 1,2 MB) atau tautan URL https.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Unggah Logo</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleImageUpload(e, 'logo_url')}
                    className="sr-only"
                  />
                </label>
                {draft.logo_url ? (
                  <button
                    type="button"
                    onClick={() => updateField('logo_url', '')}
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs text-rose-700 hover:bg-rose-50"
                  >
                    Hapus Logo
                  </button>
                ) : null}
              </div>
              <input
                type="url"
                value={draft.logo_url.startsWith('data:') ? '' : draft.logo_url}
                onChange={(e) => updateField('logo_url', e.target.value)}
                placeholder="Atau tempel URL logo https://..."
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>

            {/* Banner */}
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">Foto Banner Panel Kiri</p>
                <label className="flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={draft.show_banner}
                    onChange={(e) => updateField('show_banner', e.target.checked)}
                  />
                  <span>Tampilkan</span>
                </label>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Kosongkan jika ingin memakai foto meja kerja bawaan.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Unggah Foto Banner</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleImageUpload(e, 'banner_url')}
                    className="sr-only"
                  />
                </label>
                {draft.banner_url ? (
                  <button
                    type="button"
                    onClick={() => updateField('banner_url', '')}
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs text-rose-700 hover:bg-rose-50"
                  >
                    Pakai Foto Bawaan
                  </button>
                ) : null}
              </div>
              <input
                type="url"
                value={draft.banner_url.startsWith('data:') ? '' : draft.banner_url}
                onChange={(e) => updateField('banner_url', e.target.value)}
                placeholder="Atau tempel URL foto https://..."
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        </div>

        {/* 2. Edit Kalimat Panel Kiri & Poin Keunggulan */}
        <div className="rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            2. Teks Utama & Poin Keunggulan (Panel Kiri)
          </h2>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Judul Utama
            </label>
            <input
              type="text"
              value={draft.hero_title}
              onChange={(e) => updateField('hero_title', e.target.value)}
              maxLength={120}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Deskripsi / Subjudul Utama
            </label>
            <textarea
              rows={2}
              value={draft.hero_subtitle}
              onChange={(e) => updateField('hero_subtitle', e.target.value)}
              maxLength={400}
              className="w-full rounded-xl border border-slate-300 p-3 text-xs"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Daftar Poin Keunggulan (maks. 6 poin)
              </label>
              {draft.highlights.length < 6 ? (
                <button
                  type="button"
                  onClick={() => updateField('highlights', [...draft.highlights, ''])}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Poin</span>
                </button>
              ) : null}
            </div>
            <div className="space-y-2">
              {draft.highlights.map((item, idx) => (
                <div key={`hl-${idx}`} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={item}
                    onChange={(e) => {
                      const next = [...draft.highlights];
                      next[idx] = e.target.value;
                      updateField('highlights', next);
                    }}
                    placeholder={`Poin keunggulan ${idx + 1}`}
                    maxLength={160}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateField(
                        'highlights',
                        draft.highlights.filter((_, i) => i !== idx)
                      )
                    }
                    className="text-rose-600 hover:text-rose-800"
                    aria-label={`Hapus poin ${idx + 1}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Edit Kalimat Form Masuk, Daftar Guru, dan Setup Admin */}
        <div className="rounded-xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            3. Kalimat pada Form Masuk, Daftar Guru & Setup Admin
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Judul Form Masuk
              </label>
              <input
                type="text"
                value={draft.login_title}
                onChange={(e) => updateField('login_title', e.target.value)}
                maxLength={100}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Keterangan Form Masuk
              </label>
              <input
                type="text"
                value={draft.login_subtitle}
                onChange={(e) => updateField('login_subtitle', e.target.value)}
                maxLength={240}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Judul Form Daftar Guru
              </label>
              <input
                type="text"
                value={draft.register_title}
                onChange={(e) => updateField('register_title', e.target.value)}
                maxLength={100}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Keterangan Form Daftar Guru
              </label>
              <input
                type="text"
                value={draft.register_subtitle}
                onChange={(e) => updateField('register_subtitle', e.target.value)}
                maxLength={240}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Judul Setup Admin Pertama
              </label>
              <input
                type="text"
                value={draft.setup_title}
                onChange={(e) => updateField('setup_title', e.target.value)}
                maxLength={100}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Keterangan Setup Admin Pertama
              </label>
              <input
                type="text"
                value={draft.setup_subtitle}
                onChange={(e) => updateField('setup_subtitle', e.target.value)}
                maxLength={320}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        {/* 4. Profil Pengembang & Catatan Kaki */}
        <div className="rounded-xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            4. Profil Pengembang & Catatan Kaki (Opsional)
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Pengembang
              </label>
              <input
                type="text"
                value={draft.developer_name}
                onChange={(e) => updateField('developer_name', e.target.value)}
                placeholder="Mis. Tim Kurikulum / Nama Anda"
                maxLength={100}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Peran / Instansi
              </label>
              <input
                type="text"
                value={draft.developer_role}
                onChange={(e) => updateField('developer_role', e.target.value)}
                placeholder="Mis. Pengembang Aplikasi Sekolah"
                maxLength={120}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Kontak / WhatsApp / Email Pengembang
              </label>
              <input
                type="text"
                value={draft.developer_contact}
                onChange={(e) => updateField('developer_contact', e.target.value)}
                placeholder="Mis. 08xx-xxxx-xxxx atau email"
                maxLength={120}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Foto Profil Pengembang
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Unggah Foto</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleImageUpload(e, 'developer_photo_url')}
                    className="sr-only"
                  />
                </label>
                {draft.developer_photo_url ? (
                  <button
                    type="button"
                    onClick={() => updateField('developer_photo_url', '')}
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs text-rose-700 hover:bg-rose-50"
                  >
                    Hapus Foto
                  </button>
                ) : null}
              </div>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Profil Singkat / Bio Pengembang
            </label>
            <textarea
              rows={2}
              value={draft.developer_bio}
              onChange={(e) => updateField('developer_bio', e.target.value)}
              placeholder="Tuliskan keterangan singkat mengenai pengembang atau tujuan aplikasi..."
              maxLength={300}
              className="w-full rounded-xl border border-slate-300 p-3 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Catatan Kaki (Footer Halaman Login)
            </label>
            <input
              type="text"
              value={draft.footer_note}
              onChange={(e) => updateField('footer_note', e.target.value)}
              placeholder="Mis. © 2026 SMPN ... — Hak Cipta Dilindungi"
              maxLength={200}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{resetting ? 'Mengembalikan...' : 'Reset ke Bawaan'}</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan Halaman Depan'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
