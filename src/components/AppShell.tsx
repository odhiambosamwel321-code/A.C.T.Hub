import { useEffect, useState, type ReactNode } from 'react';
import {
  BookOpen,
  CalendarClock,
  CheckSquare,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Presentation,
  Scale,
  ShieldCheck,
  Sun,
  Users,
  UsersRound,
  Vote,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { COHORT_TIMEZONE, type NavSection } from '../types/hub';
import { getInitials } from '../lib/utils';
import { BrandLogo } from './BrandLogo';

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'core' | 'community' | 'admin';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'core' },
  { id: 'voting', label: 'Voting Rounds', icon: Vote, group: 'core' },
  { id: 'teams', label: 'Teams & Slides', icon: UsersRound, group: 'core' },
  { id: 'events', label: 'Demo Events', icon: Presentation, group: 'core' },
  { id: 'library', label: 'Deploy Library', icon: BookOpen, group: 'core' },
  { id: 'directory', label: 'Directory', icon: Users, group: 'community' },
  { id: 'scheduler', label: 'Availability', icon: CalendarClock, group: 'community' },
  { id: 'policies', label: 'Team Policies', icon: Scale, group: 'community' },
  { id: 'attendance', label: 'Attendance', icon: CheckSquare, group: 'community' },
  { id: 'admin', label: 'Admin Console', icon: ShieldCheck, group: 'admin' },
];

export function AppShell({
  active,
  onSelect,
  children,
}: {
  active: NavSection;
  onSelect: (id: NavSection) => void;
  children: ReactNode;
}) {
  const { profile, isAdmin, logout, theme, toggleTheme } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [eatClock, setEatClock] = useState('');

  useEffect(() => {
    const update = () => {
      const text = new Intl.DateTimeFormat('en-KE', {
        timeZone: COHORT_TIMEZONE,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date());
      setEatClock(`${text} EAT`);
    };
    update();
    const id = window.setInterval(update, 30000);
    return () => window.clearInterval(id);
  }, []);

  const visibleNav = NAV_ITEMS.filter((item) => item.group !== 'admin' || isAdmin);
  const coreItems = visibleNav.filter((i) => i.group === 'core');
  const communityItems = visibleNav.filter((i) => i.group === 'community');
  const adminItems = visibleNav.filter((i) => i.group === 'admin');
  const activeItem = NAV_ITEMS.find((i) => i.id === active);

  const handleNav = (id: NavSection) => {
    onSelect(id);
    setDrawerOpen(false);
  };

  const renderGroup = (title: string, items: NavItem[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-3 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-500">
          {title}
        </p>
        {items.map((item) => {
          const Icon = item.icon;
          const isCurrent = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isCurrent
                  ? 'bg-teal-600/12 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 h-14 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="AngilsTech C.T.Hub Dashboard"
        >
          <BrandLogo variant="wordmark" size="sm" />
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Primary navigation">
        {renderGroup('Core Workspace', coreItems)}
        {renderGroup('Community & Standards', communityItems)}
        {renderGroup('Administration', adminItems)}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2 shrink-0">
        <div className="flex items-center gap-3 px-2 py-1.5">
          <div className="w-8 h-8 rounded-full bg-teal-600/15 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 flex items-center justify-center text-xs font-semibold shrink-0">
            {getInitials(profile?.displayName || 'CT')}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {profile?.displayName || 'Member'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 capitalize truncate">
              {profile?.role || 'member'} · Cohort 2
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0F172A] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[82vw] h-full bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Cohort 2
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {activeItem?.label || 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {eatClock}
            </span>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
