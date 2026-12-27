import { useCallback, useEffect, useState } from 'react';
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
import { apiRequest, setAuthToken } from './lib/api';
import {
  DEFAULT_LANDING_CONFIG,
  type AiStatus,
  type AuthSetupStatus,
  type LandingPageConfig,
  type PublicUser,
  type WorkspaceSnapshot,
} from './types/domain';
import type { ModuleId } from './types/navigation';

const DEFAULT_AI_STATUS: AiStatus = {
  configured: false,
  provider: 'DeepSeek',
  model: 'deepseek-chat',
};

export function App() {
  const [setupStatus, setSetupStatus] = useState<AuthSetupStatus | null>(null);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus>(DEFAULT_AI_STATUS);
  const [landingConfig, setLandingConfig] = useState<LandingPageConfig>(
    DEFAULT_LANDING_CONFIG
  );
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [isLoading, setIsLoading] = useState(true);

  const loadSetupStatus = useCallback(async () => {
    try {
      const [status, landingRes] = await Promise.all([
        apiRequest<AuthSetupStatus>('/api/auth/setup-status'),
        apiRequest<{ landing_config: LandingPageConfig }>(
          '/api/public/landing-config'
        ).catch(() => null),
      ]);
      setSetupStatus(status);
      if (landingRes?.landing_config) {
        setLandingConfig(landingRes.landing_config);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    const res = await apiRequest<{
      workspace: WorkspaceSnapshot;
      ai: AiStatus;
    }>('/api/workspace');
    setWorkspace(res.workspace);
    setAiStatus(res.ai);
    if (res.workspace.landing_config) {
      setLandingConfig(res.workspace.landing_config);
    }
  }, []);

  useEffect(() => {
    void loadSetupStatus();
  }, [loadSetupStatus]);

  const handleAuthenticated = async (token: string, user: PublicUser) => {
    setAuthToken(token);
    setCurrentUser(user);
    setSetupStatus({ needsAdminSetup: false, envAdminConfigured: false });
    if (user.role === 'admin' || user.status === 'approved') {
      await loadWorkspace();
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Abaikan error jaringan saat keluar
    }
    setAuthToken(null);
    setCurrentUser(null);
    setWorkspace(null);
    setActiveModule('dashboard');
    await loadSetupStatus();
  };

  const handleSelectModule = (id: ModuleId) => {
    if (id === 'admin-panel' && currentUser?.role !== 'admin') return;
    setActiveModule(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (isLoading || !setupStatus) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Memuat ADM_PRO...
      </div>
    );
  }

  // Belum login
  if (!currentUser) {
    return (
      <AuthPage
        setupStatus={setupStatus}
        landingConfig={landingConfig}
        onAuthenticated={(token, user) => void handleAuthenticated(token, user)}
        pendingUser={null}
        onLogout={() => void handleLogout()}
      />
    );
  }

  // Guru sudah login tetapi menunggu persetujuan / ditolak Admin
  if (currentUser.role !== 'admin' && currentUser.status !== 'approved') {
    return (
      <AuthPage
        setupStatus={setupStatus}
        landingConfig={landingConfig}
        onAuthenticated={(token, user) => void handleAuthenticated(token, user)}
        pendingUser={currentUser}
        onLogout={() => void handleLogout()}
      />
    );
  }

  if (!workspace) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Menyiapkan ruang kerja ADM_PRO...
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
          onRefreshWorkspace={loadWorkspace}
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
          onRefreshWorkspace={loadWorkspace}
        />
      ) : null}

      {activeModule === 'promes' ? (
        <PromesPage
          currentUser={currentUser}
          workspace={workspace}
          onRefreshWorkspace={loadWorkspace}
        />
      ) : null}

      {activeModule === 'rpm' ? (
        <RpmPage
          currentUser={currentUser}
          workspace={workspace}
          aiStatus={aiStatus}
          onRefreshWorkspace={loadWorkspace}
        />
      ) : null}

      {activeModule === 'jadwal-pembelajaran' ? (
        <JadwalPage
          currentUser={currentUser}
          workspace={workspace}
          onRefreshWorkspace={loadWorkspace}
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
          onRefreshWorkspace={loadWorkspace}
          onLandingConfigSaved={setLandingConfig}
        />
      ) : null}

      {activeModule === 'pengaturan' ? (
        <PengaturanPage
          currentUser={currentUser}
          workspace={workspace}
          aiStatus={aiStatus}
          onRefreshWorkspace={loadWorkspace}
        />
      ) : null}
    </AppShell>
  );
}
