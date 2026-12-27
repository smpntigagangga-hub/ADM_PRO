import { LogOut, X } from 'lucide-react';
import { APP_MODULES, MODULE_ACCENT_STYLES } from '../../data/modules';
import type { PublicUser } from '../../types/domain';
import {
  MODULE_GROUP_LABELS,
  type ModuleGroup,
  type ModuleId,
} from '../../types/navigation';
import { BrandLogo } from '../common/BrandLogo';

interface SidebarProps {
  readonly user: PublicUser;
  readonly activeModule: ModuleId;
  readonly onSelectModule: (id: ModuleId) => void;
  readonly onLogout: () => void;
  readonly isOpenMobile: boolean;
  readonly onCloseMobile: () => void;
}

const GROUP_ORDER: readonly ModuleGroup[] = [
  'utama',
  'perencanaan',
  'pembelajaran',
  'sistem',
];

export function Sidebar({
  user,
  activeModule,
  onSelectModule,
  onLogout,
  isOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  const handleSelect = (id: ModuleId) => {
    onSelectModule(id);
    onCloseMobile();
  };

  const visibleModules = APP_MODULES.filter(
    (item) => !item.adminOnly || user.role === 'admin'
  );

  return (
    <>
      {isOpenMobile ? (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      ) : null}

      <aside
        aria-label="Navigasi utama ADM_PRO"
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-out lg:static lg:z-auto lg:w-64 lg:shrink-0 lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-5">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            aria-label="Ke Dashboard ADM_PRO"
          >
            <BrandLogo showTagline />
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-600 lg:hidden"
            aria-label="Tutup menu navigasi"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <div className="space-y-5">
            {GROUP_ORDER.map((group) => {
              const items = visibleModules.filter((item) => item.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group}>
                  <p className="mb-1.5 px-3 text-xs font-semibold text-slate-400">
                    {MODULE_GROUP_LABELS[group]}
                  </p>
                  <ul className="space-y-0.5">
                    {items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeModule === item.id;
                      const accent = MODULE_ACCENT_STYLES[item.accent];

                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleSelect(item.id)}
                            aria-current={isActive ? 'page' : undefined}
                            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-sky-600 ${
                              isActive
                                ? `${accent.activeNavBg} ${accent.activeNavText}`
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                            }`}
                          >
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                isActive ? accent.iconText : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate whitespace-nowrap">
                              {item.label}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </nav>

        <div className="shrink-0 border-t border-slate-100 px-4 py-4">
          <div className="mb-3 px-1">
            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">
              {user.role === 'admin' ? 'Administrator' : 'Guru'} · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-600"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>
    </>
  );
}
