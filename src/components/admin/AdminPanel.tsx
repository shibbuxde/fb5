import React, { useMemo } from 'react';
import {
  ArrowLeft,
  LayoutDashboard,
  Link2,
  LogOut,
  Settings,
  Shield,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AdminNavView } from '../../types';
import { computeAdminGmailAnalytics } from './adminAnalytics';
import { AdminNamePoolTab } from './AdminNamePoolTab';
import {
  AdminOverviewTab,
  AdminWorkTab,
} from './AdminOperationsTabs';
import {
  AdminSalaryAffiliateTab,
  AdminSettingsTab,
  AdminWalletPayoutsTab,
} from './AdminFinanceAndSettingsTabs';
import { useAdminData } from './useAdminData';

interface NavItem {
  id: AdminNavView;
  label: string;
  helper: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SIMPLE_ADMIN_NAV: NavItem[] = [
  {
    id: 'overview',
    label: 'Dashboard',
    helper: 'Today links, active 50+ & graphs',
    icon: LayoutDashboard,
  },
  {
    id: 'work',
    label: 'Links & Gmails',
    helper: 'Kis Gmail se kitna link submit hua',
    icon: Link2,
  },
  {
    id: 'name-pool',
    label: 'Name Pool (1000+)',
    helper: 'Bulk ChatGPT names upload & random user assignment',
    icon: Sparkles,
  },
  {
    id: 'salary-affiliate',
    label: 'Gmail Referrals',
    helper: 'Kis Gmail ke neeche kitne Gmail jude',
    icon: Users,
  },
  {
    id: 'wallet-payouts',
    label: 'Payments & Payouts',
    helper: 'UTR verify, withdrawals & wallets',
    icon: Wallet,
  },
  {
    id: 'settings',
    label: 'Settings & Videos',
    helper: 'QR code, rates, training & support',
    icon: Settings,
  },
];

export function AdminPanel() {
  const { isAdmin, adminView, setAdminView, setPortalMode, userProfile, handleLogout } = useApp();
  const data = useAdminData(isAdmin);

  const analytics = useMemo(() => computeAdminGmailAnalytics(data), [data]);

  if (!isAdmin) return null;

  const pendingPaymentsCount =
    data.trainingPurchases.filter((t) => t.status === 'pending').length +
    data.withdrawalRequests.filter((w) => w.status !== 'Paid' && w.status !== 'Rejected').length +
    data.weeklyVerifications.filter((v) => v.status === 'requested').length;

  const pendingLinksCount = data.facebookPages.filter((p) => p.status === 'Pending Approval').length;
  const openTicketsCount = data.supportTickets.filter((s) => s.status === 'Open').length;
  const assignedUsersCount = data.users.filter((u) => Boolean(u.assignedPageName?.trim())).length;

  const badgeByNav: Partial<Record<AdminNavView, number>> = {
    work: pendingLinksCount,
    'name-pool': assignedUsersCount,
    'salary-affiliate': analytics.totalReferralsCount,
    'wallet-payouts': pendingPaymentsCount,
    settings: openTicketsCount,
  };

  // Map legacy adminView values cleanly into our simplified 5-tab structure
  const effectiveView: AdminNavView =
    adminView === 'training' || adminView === 'weekly-verification'
      ? 'wallet-payouts'
      : adminView === 'support'
        ? 'settings'
        : adminView;

  const currentNav = SIMPLE_ADMIN_NAV.find((n) => n.id === effectiveView) || SIMPLE_ADMIN_NAV[0];

  return (
    <div className="min-h-screen bg-[#faf5ff] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar — Vibrant Violet-Pink Theme */}
      <aside className="hidden lg:flex lg:w-68 bg-white border-r-2 border-violet-100 flex-col shrink-0 sticky top-0 h-screen shadow-xs">
        <div className="h-16 px-5 bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600 flex items-center gap-3 shrink-0 text-white">
          <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-tight truncate">Facebook Earner</div>
            <div className="text-[10px] font-semibold text-white/85">Admin Panel</div>
          </div>
        </div>

        {/* Today Quick Pulse Strip inside Sidebar */}
        <div className="p-3.5 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-pink-50 grid grid-cols-2 gap-2 text-center">
          <div className="bg-white border border-violet-200/80 rounded-xl p-2">
            <div className="text-[10px] font-bold text-violet-700">Today Links</div>
            <div className="text-base font-extrabold font-mono tabular-nums text-slate-900">
              {analytics.todayLinks.length}
            </div>
          </div>
          <div className="bg-white border border-pink-200/80 rounded-xl p-2">
            <div className="text-[10px] font-bold text-pink-600">Active (50+)</div>
            <div className="text-base font-extrabold font-mono tabular-nums text-pink-600">
              {analytics.activeUsersToday.length}
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
          {SIMPLE_ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = effectiveView === item.id;
            const badge = badgeByNav[item.id] || 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setAdminView(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-sm rounded-xl transition-all whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white font-bold shadow-sm'
                    : 'text-slate-700 hover:bg-violet-50 hover:text-violet-800 font-semibold'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-violet-600'}`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {badge > 0 ? (
                  <span
                    className={`font-mono tabular-nums text-xs font-extrabold px-1.5 py-0.5 rounded-md shrink-0 ${
                      active ? 'bg-white/20 text-white' : 'bg-pink-100 text-pink-700'
                    }`}
                  >
                    {badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-violet-100 text-xs text-slate-500 truncate bg-violet-50/40">
          Admin: <span className="font-bold text-violet-800">{userProfile?.email}</span>
        </div>
      </aside>

      {/* Right Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar — Vibrant Violet-Pink Accents */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b-2 border-violet-100 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden w-8 h-8 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 flex items-center justify-center text-white shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                {currentNav.label}
              </div>
              <div className="text-[11px] text-violet-600 font-medium hidden sm:block truncate">
                {currentNav.helper}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setPortalMode('user')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-xl transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              User View
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-pink-700 bg-pink-50 hover:bg-pink-100 border border-pink-200 rounded-xl transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </header>

        {/* Mobile / Tablet Compact Nav Strip */}
        <div className="lg:hidden bg-white border-b border-violet-100 px-3 py-2 overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {SIMPLE_ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = effectiveView === item.id;
              const badge = badgeByNav[item.id] || 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdminView(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl whitespace-nowrap shrink-0 transition-all ${
                    active
                      ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white font-bold'
                      : 'text-slate-700 hover:bg-violet-50 font-semibold'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-white' : 'text-violet-600'}`} />
                  <span>{item.label}</span>
                  {badge > 0 ? (
                    <span className="font-mono tabular-nums font-bold">({badge})</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Workspace Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-7 max-w-[1320px] w-full mx-auto">
          {data.loading ? (
            <div className="bg-white border-2 border-violet-100 rounded-2xl p-10 text-center text-sm font-semibold text-violet-700">
              Loading live platform data...
            </div>
          ) : effectiveView === 'overview' ? (
            <AdminOverviewTab data={data} />
          ) : effectiveView === 'work' ? (
            <AdminWorkTab data={data} />
          ) : effectiveView === 'name-pool' ? (
            <AdminNamePoolTab data={data} />
          ) : effectiveView === 'salary-affiliate' ? (
            <AdminSalaryAffiliateTab data={data} />
          ) : effectiveView === 'wallet-payouts' ? (
            <AdminWalletPayoutsTab data={data} />
          ) : (
            <AdminSettingsTab data={data} />
          )}
        </main>
      </div>
    </div>
  );
}
