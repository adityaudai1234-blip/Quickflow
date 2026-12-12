import React from 'react';
import {
  Layers,
  LayoutTemplate,
  History,
  Settings,
  HelpCircle,
  FolderKanban,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Download,
} from 'lucide-react';
import { useUIStore, NavItem } from '../../state/uiStore';
import { useTemplateStore } from '../../state/templateStore';
import { usePreferencesStore } from '../../state/preferencesStore';
import { useDownloadsStore } from '../../state/downloadsStore';

interface NavButtonProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  isActive: boolean;
  onClick: () => void;
  collapsed: boolean;
  badge?: string | number;
}

const NavButton: React.FC<NavButtonProps> = ({
  icon: Icon,
  label,
  isActive,
  onClick,
  collapsed,
  badge,
}) => {
  return (
    <button
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-all group relative ${
        isActive
          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-semibold'
          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
      } ${collapsed ? 'justify-center px-2' : ''}`}
    >
      <Icon
        className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${
          isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
        }`}
      />
      {!collapsed && <span className="truncate">{label}</span>}
      {!collapsed && badge !== undefined && (
        <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
          {badge}
        </span>
      )}

      {/* Floating tooltip when collapsed */}
      {collapsed && (
        <div className="absolute left-full ml-2 px-2 py-1 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-[11px] rounded-md opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity whitespace-nowrap z-50 shadow-md">
          {label}
        </div>
      )}
    </button>
  );
};

export const LeftSidebar: React.FC = () => {
  const {
    activeNav,
    setActiveNav,
    setActiveTab,
    isLeftSidebarCollapsed,
    toggleLeftSidebar,
    theme,
    setSettingsModalOpen,
    setHelpModalOpen,
  } = useUIStore();

  const builtInCount = useTemplateStore((s) => s.builtInTemplates.length);
  const customCount = useTemplateStore((s) => s.customTemplates.length);
  const activeDownloadCount = useDownloadsStore(
    (s) => s.snapshot.counts.inProgress + s.snapshot.counts.queued
  );
  const persistTheme = usePreferencesStore((s) => s.setTheme);

  const handleNavClick = (nav: NavItem) => {
    if (nav === 'settings') {
      setSettingsModalOpen(true);
      return;
    }
    if (nav === 'help') {
      setHelpModalOpen(true);
      return;
    }
    setActiveNav(nav);
    if (nav === 'canvas') {
      setActiveTab('editor');
    }
  };

  return (
    <aside
      className={`border-r border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur flex flex-col justify-between transition-all duration-200 z-20 select-none ${
        isLeftSidebarCollapsed ? 'w-14' : 'w-52'
      }`}
    >
      {/* Top navigation items */}
      <div className="p-2 space-y-1">
        <NavButton
          icon={Layers}
          label="Canvas Editor"
          isActive={activeNav === 'canvas'}
          onClick={() => handleNavClick('canvas')}
          collapsed={isLeftSidebarCollapsed}
        />
        <NavButton
          icon={FolderKanban}
          label="Workflows"
          isActive={activeNav === 'workflows'}
          onClick={() => handleNavClick('workflows')}
          collapsed={isLeftSidebarCollapsed}
        />
        <NavButton
          icon={LayoutTemplate}
          label="Templates"
          isActive={activeNav === 'templates'}
          onClick={() => handleNavClick('templates')}
          collapsed={isLeftSidebarCollapsed}
          badge={builtInCount + customCount}
        />
        <NavButton
          icon={History}
          label="Execution History"
          isActive={activeNav === 'history'}
          onClick={() => handleNavClick('history')}
          collapsed={isLeftSidebarCollapsed}
        />
        <NavButton
          icon={Download}
          label="Downloads"
          isActive={activeNav === 'downloads'}
          onClick={() => handleNavClick('downloads')}
          collapsed={isLeftSidebarCollapsed}
          badge={activeDownloadCount > 0 ? activeDownloadCount : undefined}
        />
      </div>

      {/* Bottom utility controls: Theme toggle, Settings, Help, Collapse */}
      <div className="p-2 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1">
        <NavButton
          icon={Settings}
          label="Settings"
          isActive={activeNav === 'settings'}
          onClick={() => handleNavClick('settings')}
          collapsed={isLeftSidebarCollapsed}
        />
        <NavButton
          icon={HelpCircle}
          label="Help & About"
          isActive={activeNav === 'help'}
          onClick={() => handleNavClick('help')}
          collapsed={isLeftSidebarCollapsed}
        />

        {/* Theme Toggle Button */}
        <button
          onClick={() => void persistTheme(theme === 'light' ? 'dark' : 'light')}
          title={isLeftSidebarCollapsed ? `Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode` : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition ${
            isLeftSidebarCollapsed ? 'justify-center px-2' : ''
          }`}
        >
          {theme === 'light' ? (
            <Moon className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <Sun className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          {!isLeftSidebarCollapsed && (
            <span>{theme === 'light' ? 'Dark Theme' : 'Light Theme'}</span>
          )}
        </button>

        {/* Collapse / Expand Toggle */}
        <button
          onClick={toggleLeftSidebar}
          title={isLeftSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition ${
            isLeftSidebarCollapsed ? 'justify-center px-2' : ''
          }`}
        >
          {isLeftSidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4 shrink-0" />
          ) : (
            <>
              <PanelLeftClose className="w-4 h-4 shrink-0" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
