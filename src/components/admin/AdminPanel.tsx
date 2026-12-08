import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { USD_TO_INR_RATE } from '../../lib/utils';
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
  activeGradient: string;
  idleIconColor: string;
}

const SIMPLE_ADMIN_NAV: NavItem[] = [
  {
    id: 'overview',
    label: 'Dashboard',
    helper: 'Today links, active creators & graphs',
    icon: LayoutDashboard,
    activeGradient: 'bg-gradient-to-r from-violet-600 to-indigo-600 shadow-md shadow-violet-500/25',
    idleIconColor: 'text-violet-500',
  },
  {
    id: 'work',
    label: 'Links & Gmails',
    helper: 'Kis Gmail se kitna link submit hua',
    icon: Link2,
    activeGradient: 'bg-gradient-to-r from-blue-600 to-cyan-500 shadow-md shadow-blue-500/25',
    idleIconColor: 'text-blue-500',
  },
  {
    id: 'name-pool',
    label: 'Name Pool (1000+)',
    helper: 'Bulk ChatGPT names upload & random user assignment',
    icon: Sparkles,
    activeGradient: 'bg-gradient-to-r from-fuchsia-600 to-pink-600 shadow-md shadow-fuchsia-500/25',
    idleIconColor: 'text-fuchsia-500',
  },
  {
    id: 'salary-affiliate',
    label: 'Users & Referrals',
    helper: 'User work history, kisne kisko refer kiya & full control',
    icon: Users,
    activeGradient: 'bg-gradient-to-r from-indigo-600 to-purple-600 shadow-md shadow-indigo-500/25',
    idleIconColor: 'text-indigo-500',
  },
  {
    id: 'wallet-payouts',
    label: 'Payments & Payouts',
    helper: 'UTR verify, withdrawals & wallets',
    icon: Wallet,
    activeGradient: 'bg-gradient-to-r from-emerald-600 to-teal-500 shadow-md shadow-emerald-500/25',
    idleIconColor: 'text-emerald-500',
  },
  {
    id: 'settings',
    label: 'Settings & Videos',
    helper: 'QR code, rates, training & support',
    icon: Settings,
    activeGradient: 'bg-gradient-to-r from-rose-600 to-orange-500 shadow-md shadow-rose-500/25',
    idleIconColor: 'text-rose-500',
  },
];

export function AdminPanel() {
  const {
    isAdmin,
    adminView,
    setAdminView,
    setPortalMode,
    userProfile,
    currency,
    setCurrency,
    handleLogout,
  } = useApp();
  const data = useAdminData(isAdmin);
  const [inspectedUserUid, setInspectedUserUid] = useState<string | null>(null);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const analytics = useMemo(() => computeAdminGmailAnalytics(data), [data]);

  const handleOpenUserInspector = (uid: string) => {
    setInspectedUserUid(uid);
    setAdminView('salary-affiliate');
  };

  if (!isAdmin) return null;

  const pendingPaymentsCount =
    data.planPurchases.filter((p) => p.paymentStatus === 'pending').length +
    data.trainingPurchases.filter((t) => t.status === 'pending').length +
    data.withdrawalRequests.filter((w) => w.status !== 'Paid' && w.status !== 'Rejected').length;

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

  // Map legacy adminView values cleanly into our simplified tab structure
  const effectiveView: AdminNavView =
    adminView === 'training' || adminView === 'weekly-verification'
      ? 'wallet-payouts'
      : adminView === 'support'
        ? 'settings'
        : adminView;

  const currentNav = SIMPLE_ADMIN_NAV.find((n) => n.id === effectiveView) || SIMPLE_ADMIN_NAV[0];

  return (
    <div className="min-h-screen bg-admin-vibrant-canvas flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 bg-white/85 backdrop-blur-xl border-r border-violet-100/90 flex-col shrink-0 sticky top-0 h-screen shadow-xs">
        <div className="h-16 px-5 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 animate-gradient-flow flex items-center gap-3 shrink-0 text-white">
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-tight truncate">Facebook Earner</div>
            <div className="text-[11px] font-medium text-white/85">Admin Console</div>
          </div>
        </div>

        {/* Today Quick Pulse Strip */}
        <div className="p-3.5 border-b border-violet-100/80 bg-gradient-to-br from-violet-50/70 via-fuchsia-50/40 to-blue-50/60 grid grid-cols-2 gap-2.5 text-center">
          <motion.div
            whileHover={{ y: -2 }}
            className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200/80 rounded-xl p-2.5 shadow-2xs"
          >
            <div className="text-[10px] font-semibold text-blue-700">Today Links</div>
            <div className="text-base font-extrabold font-mono tabular-nums text-blue-950 mt-0.5">
              {analytics.todayLinks.length}
            </div>
          </motion.div>
          <motion.div
            whileHover={{ y: -2 }}
            className="bg-gradient-to-br from-fuchsia-50 to-pink-50 border border-fuchsia-200/80 rounded-xl p-2.5 shadow-2xs"
          >
            <div className="text-[10px] font-semibold text-fuchsia-700">Active Today</div>
            <div className="text-base font-extrabold font-mono tabular-nums text-fuchsia-950 mt-0.5">
              {analytics.activeUsersToday.length}
            </div>
          </motion.div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3.5 space-y-1.5">
          {SIMPLE_ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = effectiveView === item.id;
            const badge = badgeByNav[item.id] || 0;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileHover={{ x: 3 }}
                whileTap={{ scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                onClick={() => setAdminView(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-sm rounded-xl transition-colors whitespace-nowrap ${
                  active
                    ? `${item.activeGradient} text-white font-semibold`
                    : 'text-slate-700 hover:bg-violet-50/80 hover:text-violet-950 font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-white' : item.idleIconColor}`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {badge > 0 ? (
                  <span
                    className={`font-mono tabular-nums text-xs font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-violet-100/90 text-violet-800'
                    }`}
                  >
                    {badge}
                  </span>
                ) : null}
              </motion.button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-violet-100/80 text-xs text-slate-500 truncate bg-gradient-to-r from-violet-50/60 to-fuchsia-50/40">
          Admin: <span className="font-semibold text-violet-900">{userProfile?.email}</span>
        </div>
      </aside>

      {/* Right Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-violet-100/90 px-3 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 shadow-xs">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-violet-500 via-fuchsia-500 to-blue-500 opacity-75"
          />

          <div className="flex items-center gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold bg-gradient-to-r from-violet-700 via-fuchsia-700 to-indigo-700 bg-clip-text text-transparent truncate">
                {currentNav.label}
              </div>
              <div className="text-[11px] text-slate-500 font-medium hidden sm:block truncate">
                {currentNav.helper}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              role="group"
              aria-label="Currency switcher"
              title={`Switch currency between INR (₹) and USD ($ · $1 = ₹${USD_TO_INR_RATE})`}
              className="inline-flex items-center p-0.5 rounded-xl bg-violet-50 border border-violet-200 shadow-2xs shrink-0"
            >
              <button
                type="button"
                onClick={() => setCurrency('INR')}
                aria-pressed={currency === 'INR'}
                className={`px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-extrabold rounded-[9px] transition-all whitespace-nowrap ${
                  currency === 'INR'
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-violet-900'
                }`}
              >
                ₹<span className="hidden sm:inline ml-0.5">INR</span>
              </button>
              <button
                type="button"
                onClick={() => setCurrency('USD')}
                aria-pressed={currency === 'USD'}
                className={`px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-extrabold rounded-[9px] transition-all whitespace-nowrap ${
                  currency === 'USD'
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-xs'
                    : 'text-slate-600 hover:text-emerald-800'
                }`}
              >
                $<span className="hidden sm:inline ml-0.5">USD</span>
              </button>
            </div>
            <motion.button
              type="button"
              whileHover={{ y: -1, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setPortalMode('user')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:brightness-110 rounded-xl shadow-md shadow-blue-500/20 transition-all whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">User View</span>
              <span className="sm:hidden">User</span>
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ y: -1, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={handleLogout}
              aria-label="Logout"
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 min-h-[38px] min-w-[38px] text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-pink-600 hover:brightness-110 rounded-xl shadow-md shadow-rose-500/20 transition-all whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Logout</span>
            </motion.button>
          </div>
        </header>

        {/* Main Workspace Viewport */}
        <main className="flex-1 min-w-0 p-3.5 sm:p-7 pb-24 lg:pb-7 max-w-[1320px] w-full mx-auto">
          {data.loading ? (
            <div className="bg-white/90 backdrop-blur-md border border-violet-100 rounded-2xl p-10 text-center space-y-3 shadow-sm">
              <div className="w-10 h-10 mx-auto rounded-full border-4 border-violet-200 border-t-fuchsia-600 animate-spin" />
              <div className="text-sm font-semibold text-violet-900">
                Loading live platform data...
              </div>
            </div>
          ) : (
            <motion.div
              key={effectiveView}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            >
              {effectiveView === 'overview' ? (
                <AdminOverviewTab data={data} onInspectUser={handleOpenUserInspector} />
              ) : effectiveView === 'work' ? (
                <AdminWorkTab data={data} onInspectUser={handleOpenUserInspector} />
              ) : effectiveView === 'name-pool' ? (
                <AdminNamePoolTab data={data} />
              ) : effectiveView === 'salary-affiliate' ? (
                <AdminSalaryAffiliateTab
                  data={data}
                  initialSelectedUid={inspectedUserUid}
                  onSelectUid={setInspectedUserUid}
                />
              ) : effectiveView === 'wallet-payouts' ? (
                <AdminWalletPayoutsTab data={data} />
              ) : (
                <AdminSettingsTab data={data} />
              )}
            </motion.div>
          )}
        </main>
      </div>

      {/* Mobile Admin More Bottom Sheet */}
      <AnimatePresence>
        {mobileMoreOpen ? (
          <div className="lg:hidden fixed inset-0 z-40 flex items-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
              onClick={() => setMobileMoreOpen(false)}
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="relative w-full bg-white rounded-t-3xl shadow-2xl z-50 overflow-hidden pb-safe"
            >
              <div className="h-1.5 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600" />
              <div className="px-5 py-3.5 border-b border-violet-100 flex items-center justify-between">
                <div>
                  <div className="text-sm font-extrabold text-slate-900">Admin Console</div>
                  <div className="text-[11px] text-slate-500 truncate">{userProfile?.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMoreOpen(false)}
                  aria-label="Close admin menu"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:bg-slate-100 rounded-xl"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 space-y-3">
                {/* Today Pulse Strip */}
                <div className="grid grid-cols-2 gap-2.5 text-center">
                  <div className="bg-blue-50/80 border border-blue-200/80 rounded-xl p-3">
                    <div className="text-[11px] font-semibold text-blue-700">Today Links</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-blue-950 mt-0.5">
                      {analytics.todayLinks.length}
                    </div>
                  </div>
                  <div className="bg-fuchsia-50/80 border border-fuchsia-200/80 rounded-xl p-3">
                    <div className="text-[11px] font-semibold text-fuchsia-700">Active Today</div>
                    <div className="text-lg font-extrabold font-mono tabular-nums text-fuchsia-950 mt-0.5">
                      {analytics.activeUsersToday.length}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {(['name-pool', 'settings'] as AdminNavView[]).map((id) => {
                    const item = SIMPLE_ADMIN_NAV.find((n) => n.id === id);
                    if (!item) return null;
                    const Icon = item.icon;
                    const active = effectiveView === item.id;
                    const badge = badgeByNav[item.id] || 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setAdminView(item.id);
                          setMobileMoreOpen(false);
                        }}
                        className={`w-full min-h-[48px] flex items-center justify-between px-4 py-3 text-sm rounded-xl transition-colors ${
                          active
                            ? `${item.activeGradient} text-white font-semibold`
                            : 'bg-slate-50 text-slate-800 hover:bg-violet-50 font-semibold'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className={`w-4 h-4 ${active ? 'text-white' : item.idleIconColor}`} />
                          <span>{item.label}</span>
                        </span>
                        {badge > 0 ? (
                          <span
                            className={`font-mono text-xs font-bold px-2 py-0.5 rounded-md ${
                              active ? 'bg-white/25 text-white' : 'bg-violet-100 text-violet-800'
                            }`}
                          >
                            {badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      setPortalMode('user');
                    }}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 rounded-xl"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    User View
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Logout
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      {/* Fixed Thumb-Zone Mobile Bottom Tab Bar */}
      <nav
        aria-label="Admin mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xl border-t border-violet-100/90 shadow-[0_-6px_24px_rgba(109,40,217,0.08)] pb-safe"
      >
        <div className="grid grid-cols-5 px-1.5 pt-1.5">
          {[
            { id: 'overview' as const, label: 'Home', icon: LayoutDashboard, color: 'text-violet-700' },
            { id: 'work' as const, label: 'Links', icon: Link2, color: 'text-blue-600', badge: pendingLinksCount },
            { id: 'salary-affiliate' as const, label: 'Users', icon: Users, color: 'text-indigo-600' },
            { id: 'wallet-payouts' as const, label: 'Payouts', icon: Wallet, color: 'text-emerald-600', badge: pendingPaymentsCount },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = effectiveView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAdminView(tab.id);
                  setMobileMoreOpen(false);
                }}
                className={`relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-colors ${
                  active ? `${tab.color} bg-violet-50/85 font-bold` : 'text-slate-500 font-medium'
                }`}
              >
                <span className="relative">
                  <Icon className="w-5 h-5 shrink-0" />
                  {tab.badge && tab.badge > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold font-mono flex items-center justify-center">
                      {tab.badge > 9 ? '9+' : tab.badge}
                    </span>
                  ) : null}
                </span>
                <span className="text-[10px] leading-tight truncate max-w-full">{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            className={`relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-colors ${
              effectiveView === 'name-pool' || effectiveView === 'settings' || mobileMoreOpen
                ? 'text-fuchsia-700 bg-violet-50/85 font-bold'
                : 'text-slate-500 font-medium'
            }`}
          >
            <span className="relative">
              <Menu className="w-5 h-5 shrink-0" />
              {openTicketsCount > 0 ? (
                <span className="absolute -top-1 -right-2 w-2 h-2 rounded-full bg-rose-600" />
              ) : null}
            </span>
            <span className="text-[10px] leading-tight">More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
