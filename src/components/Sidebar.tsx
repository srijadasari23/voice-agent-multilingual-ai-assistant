import React from 'react';
import {
  BarChart3,
  Bell,
  History,
  LayoutDashboard,
  LogOut,
  Mic,
  Package,
  ReceiptIndianRupee,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { Business, PageRoute, UserProfile } from '../types/business';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  currentRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  business: Business | null;
  profile: UserProfile | null;
  pendingReminderCount: number;
  lowStockCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{
  route: PageRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { route: 'dashboard', label: 'Main Dashboard', icon: LayoutDashboard },
  { route: 'voice-workspace', label: 'Voice Assistant', icon: Mic },
  { route: 'sales', label: 'Sales Management', icon: ReceiptIndianRupee },
  { route: 'customers', label: 'Customer Credit', icon: Users },
  { route: 'inventory', label: 'Inventory Stock', icon: Package },
  { route: 'reports', label: 'Business Reports', icon: BarChart3 },
  { route: 'reminders', label: 'Reminders', icon: Bell },
  { route: 'transactions', label: 'Transaction History', icon: History },
  { route: 'settings', label: 'Settings & Language', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentRoute,
  onNavigate,
  business,
  profile,
  pendingReminderCount,
  lowStockCount,
  mobileOpen,
  onCloseMobile,
  onSignOut,
}) => {
  const content = (
    <div className="flex flex-col h-full bg-white border-r border-[#EAE5DA] w-[264px]">
      {/* Brand + Business Name */}
      <div className="px-5 pt-5 pb-4 border-b border-[#EAE5DA]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#315C46] text-[#FAF8F2] flex items-center justify-center shrink-0">
              <Mic className="w-5 h-5" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-[#292B27] whitespace-nowrap">
              VOICE AGENT
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-[#6F726B] hover:bg-[#FAF8F2] cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {business && (
          <div className="mt-4 rounded-xl bg-[#FAF8F2] border border-[#EAE5DA] px-3.5 py-2.5">
            <p className="text-sm font-semibold text-[#292B27] truncate">{business.name}</p>
            <p className="text-xs text-[#6F726B] mt-0.5 truncate">
              {business.businessType}
              {business.isDemo ? ' · Sample Data' : ''}
            </p>
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = currentRoute === item.route;
          const count =
            item.route === 'reminders'
              ? pendingReminderCount
              : item.route === 'inventory'
                ? lowStockCount
                : 0;

          return (
            <button
              key={item.route}
              type="button"
              onClick={() => {
                onNavigate(item.route);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#E6EFE6] text-[#315C46]'
                  : 'text-[#4B4E47] hover:bg-[#FAF8F2] hover:text-[#292B27]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#315C46]' : 'text-[#6F726B]'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span className="text-xs font-mono-tabular font-semibold text-[#C25E28] shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Profile + PWA Install + Sign Out */}
      <div className="p-4 border-t border-[#EAE5DA] space-y-3">
        <PWAInstallButton />

        <div className="flex items-center gap-3 px-1">
          <img
            src="/src/assets/images/business_owner_avatar_1796037526183.jpg"
            alt={profile?.displayName || 'Business Owner'}
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover border border-[#EAE5DA] shrink-0 bg-[#E6EFE6]"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#292B27] truncate">
              {profile?.displayName || 'Business Owner'}
            </p>
            <p className="text-xs text-[#6F726B] truncate">{profile?.email || ''}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-[#EAE5DA] text-xs font-medium text-[#5C5F58] hover:bg-[#FAF8F2] hover:text-[#292B27] transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#292B27]/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{content}</aside>
        </div>
      )}
    </>
  );
};
