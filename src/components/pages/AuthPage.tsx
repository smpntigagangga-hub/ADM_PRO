import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LogOut,
  ShieldCheck,
  UserCircle2,
  UserPlus,
} from 'lucide-react';
import deskPhoto from '../../assets/images/adm_pro_desk_photo_1798356510967.jpg';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  auth,
  formatFriendlyFirestoreError,
  googleProvider,
} from '../../lib/firebase';
import {
  createTeacherProfile,
  ensureBootstrappedAdminProfile,
  getUserProfile,
} from '../../lib/firestoreStore';
import { LANDING_THEMES } from '../../lib/landingThemes';
import type { LandingPageConfig, PublicUser } from '../../types/domain';
import { BrandLogo } from '../common/BrandLogo';

interface AuthPageProps {
  readonly landingConfig: LandingPageConfig;
  readonly externalError: string | null;
  readonly onUserReady: (user: PublicUser) => void;
  readonly pendingUser: PublicUser | null;
  readonly onLogout: () => void;
}

type AuthMode = 'login' | 'register';

function getInitialAuthMode(): AuthMode {
  if (typeof window === 'undefined') return 'login';
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode')?.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (modeParam === 'daftar' || modeParam === 'register' || hash === '#daftar') {
    return 'register';
  }
  return 'login';
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Metode login Email/Password belum diaktifkan di Firebase Console (Build → Authentication → Sign-in method → Email/Password → Aktifkan). Admin tetap dapat masuk memakai tombol "Masuk dengan Google".';
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Silakan gunakan tab Masuk atau gunakan email lain.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/weak-password':
      return 'Password terlalu lemah (minimal 6–8 karakter).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau password salah.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit lalu coba lagi.';
    case 'auth/popup-closed-by-user':
      return 'Jendela masuk Google ditutup sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Browser memblokir jendela login Google. Izinkan pop-up untuk situs ini lalu coba lagi.';
    case 'auth/unauthorized-domain':
      return 'Domain ini belum ditambahkan ke Authorized domains di Firebase Authentication Console.';
    default:
      return formatFriendlyFirestoreError(err);
  }
}

export function AuthPage({
  landingConfig,
  externalError,
  onUserReady,
  pendingUser,
  onLogout,
}: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(getInitialAuthMode);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Field form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [nip, setNip] = useState('');
  const [mapel, setMapel] = useState('');
  const [password, setPassword] = useState('');

  // Tampilan khusus jika guru sudah login tetapi masih pending / ditolak Admin
  if (pendingUser) {
    const isRejected = pendingUser.status === 'rejected';
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex justify-center">
            <BrandLogo />
          </div>

          <div
            className={`mx-auto mt-6 flex h-14 w-14 items-center justify-center rounded-2xl ${
              isRejected ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
            }`}
          >
            {isRejected ? (
              <AlertCircle className="h-7 w-7" />
            ) : (
              <Clock className="h-7 w-7" />
            )}
          </div>

          <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
            {isRejected ? 'Pendaftaran Belum Disetujui' : 'Menunggu Persetujuan Admin'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Halo <strong className="text-slate-900">{pendingUser.name}</strong> ({pendingUser.email}).
            {isRejected
              ? ` Mohon maaf, pendaftaran akun guru Anda ditolak oleh Admin.${
                  pendingUser.rejection_reason ? ` Alasan: ${pendingUser.rejection_reason}` : ''
                }`
              : ' Akun guru Anda sudah terdaftar secara manual dan saat ini menunggu persetujuan Admin sebelum dapat mengakses seluruh modul ADM_PRO.'}
          </p>

          <button
            type="button"
            onClick={onLogout}
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-600"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      const isBootstrappedAdmin =
        fbUser.emailVerified &&
        (fbUser.email ?? '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      if (isBootstrappedAdmin) {
        const adminProfile = await ensureBootstrappedAdminProfile(fbUser);
        onUserReady(adminProfile);
        return;
      }

      const existing = await getUserProfile(fbUser.uid);
      if (existing) {
        onUserReady(existing);
        return;
      }

      const newProfile = await createTeacherProfile(fbUser, {
        name: fbUser.displayName || 'Guru',
        nip: '',
        mata_pelajaran_utama: 'Umum',
      });
      setSuccessMessage(
        'Akun berhasil terdaftar dan menunggu persetujuan Admin sebelum dapat mengakses ruang kerja.'
      );
      onUserReady(newProfile);
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);
    try {
      const cred = await signInWithEmailAndPassword(
        auth,
        email.trim().toLowerCase(),
        password
      );
      const fbUser = cred.user;
      const isBootstrappedAdmin =
        fbUser.emailVerified &&
        (fbUser.email ?? '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      if (isBootstrappedAdmin) {
        const adminProfile = await ensureBootstrappedAdminProfile(fbUser);
        onUserReady(adminProfile);
        return;
      }
      const existing = await getUserProfile(fbUser.uid);
      if (existing) {
        onUserReady(existing);
        return;
      }
      if ((fbUser.email ?? '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
        setErrorMessage(
          'Email Admin belum terverifikasi. Silakan gunakan tombol "Masuk dengan Google (Admin)" untuk masuk sebagai Admin.'
        );
        return;
      }
      const created = await createTeacherProfile(fbUser, {
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Guru',
        nip: '',
        mata_pelajaran_utama: 'Umum',
      });
      onUserReady(created);
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (name.trim().length < 2) {
      setErrorMessage('Nama lengkap minimal 2 karakter.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password minimal 8 karakter.');
      return;
    }

    setIsSubmitting(true);
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        email.trim().toLowerCase(),
        password
      );
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Email verifikasi opsional bila kuota email Firebase dibatasi
      }
      const profile = await createTeacherProfile(cred.user, {
        name: name.trim(),
        nip: nip.trim(),
        mata_pelajaran_utama: mapel.trim() || 'Umum',
      });
      setPassword('');
      setSuccessMessage(
        'Pendaftaran berhasil dikirim! Akun Anda menunggu persetujuan Admin sebelum dapat digunakan.'
      );
      onUserReady(profile);
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const isRegisterView = mode === 'register';
  const themeStyle = LANDING_THEMES[landingConfig.theme] ?? LANDING_THEMES.ocean;
  const bannerImage = landingConfig.banner_url || deskPhoto;
  const hasDeveloperInfo = Boolean(
    landingConfig.developer_name ||
      landingConfig.developer_role ||
      landingConfig.developer_contact ||
      landingConfig.developer_bio
  );
  const shownError = errorMessage || externalError;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 sm:py-12">
      <div className="mx-auto grid max-w-5xl items-stretch overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xs lg:grid-cols-12">
        {/* Panel Kiri: Identitas & Ilustrasi (dapat dikustom Admin) */}
        <div
          className={`flex flex-col justify-between bg-gradient-to-br ${themeStyle.gradientClass} p-8 text-white lg:col-span-5`}
        >
          <div>
            <div className="inline-flex items-center gap-2.5 rounded-2xl bg-white/15 px-3.5 py-2 backdrop-blur-xs">
              {landingConfig.logo_url ? (
                <img
                  src={landingConfig.logo_url}
                  alt={`Logo ${landingConfig.brand_title}`}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-lg bg-white/95 object-contain p-0.5"
                />
              ) : null}
              <span className="text-base font-bold tracking-tight">
                {landingConfig.brand_title}
              </span>
            </div>
            <h1 className="mt-6 text-2xl font-bold leading-snug tracking-tight text-balance sm:text-3xl">
              {landingConfig.hero_title}
            </h1>
            {landingConfig.hero_subtitle ? (
              <p className="mt-3 text-sm leading-relaxed text-white/90">
                {landingConfig.hero_subtitle}
              </p>
            ) : null}
            {landingConfig.highlights.length > 0 ? (
              <ul className="mt-6 space-y-2.5 text-sm text-white/95">
                {landingConfig.highlights.map((item, idx) => (
                  <li key={`hl-${idx}`}>• {item}</li>
                ))}
              </ul>
            ) : null}
          </div>

          {landingConfig.show_banner ? (
            <div className="mt-8 overflow-hidden rounded-2xl border border-white/20">
              <img
                src={bannerImage}
                alt="Banner halaman depan"
                referrerPolicy="no-referrer"
                className="h-36 w-full object-cover"
              />
            </div>
          ) : null}
        </div>

        {/* Panel Kanan: Form Login / Daftar Guru / Masuk Admin */}
        <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMessage(null);
                }}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMessage(null);
                  setSuccessMessage(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  isRegisterView
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Daftar Guru</span>
              </button>
            </div>

            <h2 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
              {isRegisterView ? landingConfig.register_title : landingConfig.login_title}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isRegisterView
                ? landingConfig.register_subtitle
                : landingConfig.login_subtitle}
            </p>

            {successMessage ? (
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{successMessage}</span>
              </div>
            ) : null}

            {shownError ? (
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{shownError}</span>
              </div>
            ) : null}

            {!isRegisterView ? (
              <div className="mt-5 space-y-4">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@sekolah.sch.id"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password Anda"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`w-full rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${themeStyle.primaryButtonClass}`}
                  >
                    {isSubmitting ? 'Memeriksa...' : 'Masuk dengan Email'}
                  </button>
                </form>

                <div className="relative flex items-center gap-3 py-1">
                  <div className="h-px flex-1 bg-slate-200" />
                  <span className="text-[11px] font-medium text-slate-400">
                    atau khusus Admin
                  </span>
                  <div className="h-px flex-1 bg-slate-200" />
                </div>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleGoogleSignIn()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4 text-sky-600" aria-hidden="true" />
                  <span>Masuk dengan Google (Admin)</span>
                </button>

                <p className="text-center text-xs text-slate-600">
                  Belum punya akun guru?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setErrorMessage(null);
                      setSuccessMessage(null);
                    }}
                    className="font-semibold text-teal-700 underline-offset-2 hover:underline"
                  >
                    Daftar Guru secara manual (tanpa akun Google)
                  </button>
                </p>
              </div>
            ) : (
              <form onSubmit={handleRegister} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Lengkap (beserta gelar jika perlu)
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Masukkan nama lengkap Anda"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="guru@sekolah.sch.id"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      NIP (Opsional)
                    </label>
                    <input
                      type="text"
                      value={nip}
                      onChange={(e) => setNip(e.target.value)}
                      placeholder="Kosongkan jika belum ada"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Mata Pelajaran Utama
                    </label>
                    <input
                      type="text"
                      required
                      value={mapel}
                      onChange={(e) => setMapel(e.target.value)}
                      placeholder="Mis. Matematika / IPA"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Password (min. 8 karakter)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:opacity-60"
                >
                  {isSubmitting ? 'Mengirim pendaftaran...' : 'Kirim Pendaftaran Guru'}
                </button>
              </form>
            )}
          </div>

          {hasDeveloperInfo || landingConfig.footer_note ? (
            <div className="mt-8 border-t border-slate-100 pt-5">
              {hasDeveloperInfo ? (
                <div className="flex items-start gap-3">
                  {landingConfig.developer_photo_url ? (
                    <img
                      src={landingConfig.developer_photo_url}
                      alt={landingConfig.developer_name || 'Profil pengembang'}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                      <UserCircle2 className="h-6 w-6" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 text-xs">
                    <p className="font-bold text-slate-900">
                      {landingConfig.developer_name || 'Pengembang Aplikasi'}
                    </p>
                    {landingConfig.developer_role || landingConfig.developer_contact ? (
                      <p className="mt-0.5 text-slate-600">
                        {[landingConfig.developer_role, landingConfig.developer_contact]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    ) : null}
                    {landingConfig.developer_bio ? (
                      <p className="mt-1 leading-relaxed text-slate-500">
                        {landingConfig.developer_bio}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {landingConfig.footer_note ? (
                <p className="mt-3 text-xs text-slate-500">{landingConfig.footer_note}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
