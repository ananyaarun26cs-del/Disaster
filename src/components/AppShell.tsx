import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BellRing,
  Check,
  CloudRain,
  Compass,
  Copy,
  History,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquareText,
  Settings2,
  Shield,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePlatformData } from '../context/PlatformDataContext';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Main Dashboard',
  '/risk-map': 'Risk Zone Mapping',
  '/weather': 'Live Weather Monitoring',
  '/historical': 'Historical Disaster Data',
  '/analytics': 'Historical Disaster Data',
  '/evacuation': 'Emergency & Evacuation',
  '/alerts': 'Alerts & Notifications',
  '/sms-portal': 'SMS Alert Portal',
  '/admin': 'Administrator Console',
  '/auth': 'Authentication & Access',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, isAdmin, isResponder, logout } = useAuth();
  const { alerts } = usePlatformData();

  const activeAlertsCount = alerts.filter((a) => a.status === 'Active').length;
  const pageTitle = PAGE_TITLES[location.pathname] || 'Operations';

  const navItems = [
    { to: '/', label: 'Main Dashboard', icon: LayoutDashboard },
    { to: '/risk-map', label: 'Risk Zone Mapping', icon: MapIcon },
    { to: '/weather', label: 'Live Weather', icon: CloudRain },
    { to: '/historical', label: 'Historical Data', icon: History },
    { to: '/evacuation', label: 'Emergency & Shelters', icon: Compass },
    {
      to: '/alerts',
      label: activeAlertsCount > 0 ? `Alerts (${activeAlertsCount})` : 'Alerts & Warnings',
      icon: BellRing,
    },
    { to: '/sms-portal', label: 'SMS Alert Portal', icon: MessageSquareText },
    { to: '/admin', label: 'Admin Console', icon: Settings2 },
  ];

  const roleDisplay = isAdmin
    ? 'Administrator'
    : isResponder
    ? 'Emergency Responder'
    : user
    ? 'General User'
    : 'Guest Viewer';

  const primaryAction = () => {
    if (isResponder) {
      navigate('/alerts?compose=1');
    } else if (!user) {
      navigate('/auth');
    } else {
      navigate('/alerts');
    }
  };

  return (
    <div className="min-h-screen bg-[#061124] text-slate-100 flex">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 bg-[#020814]/75 backdrop-blur-xs z-30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-[#07142b] text-slate-100 flex flex-col justify-between border-r border-sky-900/50 transition-transform duration-200 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-start justify-between">
            <Link
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-start gap-2.5 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
            >
              <Shield className="w-5 h-5 text-sky-400 shrink-0 mt-1" aria-hidden="true" />
              <div>
                <span className="block leading-tight">TerraShield Ai</span>
                <span className="block text-[11px] font-mono font-normal text-sky-400/85">
                  www.terrashieldai.com
                </span>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="space-y-1" aria-label="Primary sections">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-sky-500/15 text-sky-200 border border-sky-500/40 shadow-[inset_0_1px_0_rgba(56,189,248,0.18)]'
                        : 'text-slate-300 hover:text-white hover:bg-[#0d2144] border border-transparent'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0 text-sky-400/90" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-sky-900/50 space-y-3">
          {user ? (
            <div className="space-y-2.5">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-white truncate">
                  {profile?.displayName || user.email}
                </p>
                <p className="text-xs text-slate-400 truncate">
                  {roleDisplay}
                  {profile?.monitoredRegion ? ` · ${profile.monitoredRegion}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/auth"
                  onClick={() => setMobileNavOpen(false)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-100 bg-[#0b1f3d] border border-sky-800/60 rounded-md hover:bg-[#112a52] transition-colors whitespace-nowrap"
                >
                  <UserCheck className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>Account</span>
                </Link>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="inline-flex items-center justify-center px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-[#0b1f3d] border border-sky-800/60 rounded-md hover:text-white hover:bg-[#112a52] transition-colors"
                  aria-label="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <Link
              to="/auth"
              onClick={() => setMobileNavOpen(false)}
              className="w-full inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap"
            >
              Sign In / Register
            </Link>
          )}
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-[#081630]/95 backdrop-blur border-b border-sky-900/50 px-4 sm:px-8 h-14 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white rounded-md"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-sky-300/80 hidden sm:inline whitespace-nowrap">TerraShield Ai</span>
              <span className="text-sky-800 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-100 truncate">{pageTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText('https://www.terrashieldai.com');
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 2000);
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono text-sky-300 bg-[#0b1f3d] border border-sky-800/60 rounded-lg hover:text-white hover:bg-[#112a52] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Copy website link https://www.terrashieldai.com"
            >
              {copiedUrl ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              )}
              <span>{copiedUrl ? 'Copied link' : 'www.terrashieldai.com'}</span>
            </button>
            <button
              type="button"
              onClick={primaryAction}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 border border-sky-400/40 rounded-lg hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isResponder ? 'Dispatch Alert' : user ? 'My Alert Rules' : 'Sign In'}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
