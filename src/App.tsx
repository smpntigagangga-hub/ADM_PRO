import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { AppShell } from './components/layout/AppShell';
import { AdminPanelPage } from './components/pages/AdminPanelPage';
import { AiAssistantPage } from './components/pages/AiAssistantPage';
import { AuthPage } from './components/pages/AuthPage';
import { CpTpAtpPage } from './components/pages/CpTpAtpPage';
import { DashboardPage } from './components/pages/DashboardPage';
import { JadwalPage } from './components/pages/JadwalPage';
import { KalenderPage } from './components/pages/KalenderPage';
import { MingguEfektifPage } from './components/pages/MingguEfektifPage';
import { PengaturanPage } from './components/pages/PengaturanPage';
import { PromesPage } from './components/pages/PromesPage';
import { RpmPage } from './components/pages/RpmPage';
import { findModuleById } from './data/modules';
import { apiRequest } from './lib/api';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  auth,
  formatFriendlyFirestoreError,
} from './lib/firebase';
import {
  ensureBootstrappedAdminProfile,
  getLandingConfig,
  getUserProfile,
  loadWorkspaceSnapshot,
} from './lib/firestoreStore';
import {
  DEFAULT_LANDING_CONFIG,
  type AiStatus,
  type LandingPageConfig,
  type PublicUser,
  type WorkspaceSnapshot,
} from './types/domain';
import type { ModuleId } from './types/navigation';

const DEFAULT_AI_STATUS: AiStatus = {
  configured: false,
  provider: 'Gemini',
  model: 'gemini-4-hydrogen',
};

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus>(DEFAULT_AI_STATUS);
  const [landingConfig, setLandingConfig] = useState<LandingPageConfig>(
    DEFAULT_LANDING_CONFIG
  );
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);

  const loadAiStatus = useCallback(async () => {
    try {
      const res = await apiRequest<AiStatus>('/api/ai/status');
      setAiStatus(res);
    } catch {
      setAiStatus(DEFAULT_AI_STATUS);
    }
  }, []);

  const loadWorkspaceForUser = useCallback(
    async (user: PublicUser) => {
      setIsLoadingWorkspace(true);
      try {
        const snapshot = await loadWorkspaceSnapshot(user);
        setWorkspace(snapshot);
        setLandingConfig(snapshot.landing_config);
        void loadAiStatus();
      } catch (err) {
        setAuthError(formatFriendlyFirestoreError(err));
      } finally {
        setIsLoadingWorkspace(false);
      }
    },
    [loadAiStatus]
  );

  const handleRefreshWorkspace = useCallback(async () => {
    if (!currentUser) return;
    await loadWorkspaceForUser(currentUser);
  }, [currentUser, loadWorkspaceForUser]);

  // Muat konfigurasi halaman depan publik tanpa perlu login
  useEffect(() => {
    let active = true;
    void getLandingConfig().then((cfg) => {
      if (active) setLandingConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  // Gate kesiapan Firebase Auth (onAuthStateChanged)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser: FirebaseUser | null) => {
      void (async () => {
        setAuthError(null);
        if (!fbUser) {
          setCurrentUser(null);
          setWorkspace(null);
          setAuthReady(true);
          return;
        }

        try {
          const isBootstrappedAdmin =
            fbUser.emailVerified &&
            (fbUser.email ?? '').toLowerCase() ===
              BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

          let profile = await getUserProfile(fbUser.uid);

          if (isBootstrappedAdmin) {
            profile = await ensureBootstrappedAdminProfile(fbUser);
          }

          if (!profile) {
            // Pengguna baru sedang menyelesaikan pendaftaran di AuthPage atau belum memiliki profil
            setCurrentUser(null);
            setWorkspace(null);
            setAuthReady(true);
            return;
          }

          setCurrentUser(profile);
          if (profile.role === 'admin' || profile.status === 'approved') {
            await loadWorkspaceForUser(profile);
          } else {
            setWorkspace(null);
          }
        } catch (err) {
          setAuthError(formatFriendlyFirestoreError(err));
          setCurrentUser(null);
          setWorkspace(null);
        } finally {
          setAuthReady(true);
        }
      })();
    });

    return unsubscribe;
  }, [loadWorkspaceForUser]);

  const handleUserProfileReady = useCallback(
    async (user: PublicUser) => {
      setAuthError(null);
      setCurrentUser(user);
      if (user.role === 'admin' || user.status === 'approved') {
        await loadWorkspaceForUser(user);
      } else {
        setWorkspace(null);
      }
    },
    [loadWorkspaceForUser]
  );

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {
      // Abaikan error keluar
    }
    setCurrentUser(null);
    setWorkspace(null);
    setAuthError(null);
    setActiveModule('dashboard');
    const cfg = await getLandingConfig();
    setLandingConfig(cfg);
  };

  const handleSelectModule = (id: ModuleId) => {
    if (id === 'admin-panel' && currentUser?.role !== 'admin') return;
    setActiveModule(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Memuat ADM_PRO...
      </div>
    );
  }

  // Belum login atau belum punya profil guru
  if (!currentUser) {
    return (
      <AuthPage
        landingConfig={landingConfig}
        externalError={authError}
        onUserReady={(user) => void handleUserProfileReady(user)}
        pendingUser={null}
        onLogout={() => void handleLogout()}
      />
    );
  }

  // Guru sudah login tetapi menunggu persetujuan / ditolak Admin
  if (currentUser.role !== 'admin' && currentUser.status !== 'approved') {
    return (
      <AuthPage
        landingConfig={landingConfig}
        externalError={authError}
        onUserReady={(user) => void handleUserProfileReady(user)}
        pendingUser={currentUser}
        onLogout={() => void handleLogout()}
      />
    );
  }

  if (isLoadingWorkspace && !workspace) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Menyiapkan ruang kerja ADM_PRO...
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-4 text-center">
        <p className="max-w-md text-sm text-rose-700">
          {authError || 'Gagal memuat data ruang kerja Firestore.'}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleRefreshWorkspace()}
            className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
          >
            Coba Lagi
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Keluar
          </button>
        </div>
      </div>
    );
  }

  const currentMod = findModuleById(activeModule);
  const currentTitle = currentMod?.label ?? 'Dashboard';

  return (
    <AppShell
      user={currentUser}
      activeModule={activeModule}
      currentTitle={currentTitle}
      onSelectModule={handleSelectModule}
      onLogout={() => void handleLogout()}
    >
      {activeModule === 'dashboard' ? (
        <DashboardPage
          user={currentUser}
          workspace={workspace}
          aiStatus={aiStatus}
          onNavigate={handleSelectModule}
        />
      ) : null}

      {activeModule === 'kalender-pendidikan' ? (
        <KalenderPage
          currentUser={currentUser}
          workspace={workspace}
          aiStatus={aiStatus}
          onRefreshWorkspace={handleRefreshWorkspace}
        />
      ) : null}

      {activeModule === 'minggu-efektif' ? (
        <MingguEfektifPage currentUser={currentUser} workspace={workspace} />
      ) : null}

      {activeModule === 'cp-tp-atp' ? (
        <CpTpAtpPage
          currentUser={currentUser}
          workspace={workspace}
          aiStatus={aiStatus}
          onRefreshWorkspace={handleRefreshWorkspace}
        />
      ) : null}

      {activeModule === 'promes' ? (
        <PromesPage
          currentUser={currentUser}
          workspace={workspace}
          onRefreshWorkspace={handleRefreshWorkspace}
        />
      ) : null}

      {activeModule === 'rpm' ? (
        <RpmPage
          currentUser={currentUser}
          workspace={workspace}
          aiStatus={aiStatus}
          onRefreshWorkspace={handleRefreshWorkspace}
        />
      ) : null}

      {activeModule === 'jadwal-pembelajaran' ? (
        <JadwalPage
          currentUser={currentUser}
          workspace={workspace}
          onRefreshWorkspace={handleRefreshWorkspace}
        />
      ) : null}

      {activeModule === 'ai-assistant' ? (
        <AiAssistantPage
          currentUser={currentUser}
          workspace={workspace}
          aiStatus={aiStatus}
        />
      ) : null}

      {activeModule === 'admin-panel' && currentUser.role === 'admin' ? (
        <AdminPanelPage
          currentUser={currentUser}
          workspace={workspace}
          onRefreshWorkspace={handleRefreshWorkspace}
          onLandingConfigSaved={setLandingConfig}
        />
      ) : null}

      {activeModule === 'pengaturan' ? (
        <PengaturanPage
          currentUser={currentUser}
          workspace={workspace}
          aiStatus={aiStatus}
          onRefreshWorkspace={handleRefreshWorkspace}
        />
      ) : null}
    </AppShell>
  );
}
