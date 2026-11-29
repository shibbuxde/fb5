import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  CalendarCheck2,
  HelpCircle,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Settings,
  Shield,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AdminNavView } from '../../types';
import {
  AdminOverviewTab,
  AdminTrainingTab,
  AdminWeeklyVerificationTab,
  AdminWorkTab,
} from './AdminOperationsTabs';
import {
  AdminSalaryAffiliateTab,
  AdminSettingsTab,
  AdminSupportTab,
  AdminWalletPayoutsTab,
} from './AdminFinanceAndSettingsTabs';
import { useAdminData } from './useAdminData';

interface NavItem {
  id: AdminNavView;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV_GROUPS: { group: string; items: NavItem[] }[] = [
  {
    group: 'Daily Operations',
    items: [
      {
        id: 'overview',
        label: 'Dashboard',
        shortDesc: 'Action queue & key numbers',
        icon: LayoutDashboard,
      },
      {
        id: 'training',
        label: 'Training & Payments',
        shortDesc: 'Verify fees & manage course',
        icon: BookOpen,
      },
      {
        id: 'work',
        label: 'FB Pages & Tasks',
        shortDesc: 'Approve links & daily proofs',
        icon: Briefcase,
      },
      {
        id: 'weekly-verification',
        label: '7th-Day Audit',
        shortDesc: 'Confirm pages & credit weekly pay',
        icon: CalendarCheck2,
      },
    ],
  },
  {
    group: 'Finance & Users',
    items: [
      {
        id: 'wallet-payouts',
        label: 'Withdrawals & Wallets',
        shortDesc: 'Pay requests & adjust balances',
        icon: Wallet,
      },
      {
        id: 'salary-affiliate',
        label: 'Salary & Affiliates',
        shortDesc: 'Estimates, referrals & rates',
        icon: IndianRupee,
      },
      {
        id: 'support',
        label: 'Support Tickets',
        shortDesc: 'Reply to creator questions',
        icon: HelpCircle,
      },
    ],
  },
  {
    group: 'Platform Setup',
    items: [
      {
        id: 'settings',
        label: 'Settings & QR Code',
        shortDesc: 'UPI QR, prices & payout rules',
        icon: Settings,
      },
    ],
  },
];

const FLAT_NAV = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

export function AdminPanel() {
  const { isAdmin, adminView, setAdminView, setPortalMode, userProfile, handleLogout } = useApp();
  const data = useAdminData(isAdmin);

  if (!isAdmin) return null;

  const pendingCounts: Partial<Record<AdminNavView, number>> = {
    training: data.trainingPurchases.filter((t) => t.status === 'pending').length,
    work:
      data.facebookPages.filter((p) => p.status === 'Pending Approval').length +
      data.planPurchases.filter((p) => p.paymentStatus === 'pending').length +
      data.dailySubmissions.filter(
        (d) => d.status === 'Task Submitted' || d.status === 'Pending Verification',
      ).length,
    'weekly-verification': data.weeklyVerifications.filter((v) => v.status === 'requested').length,
    'wallet-payouts': data.withdrawalRequests.filter(
      (w) => w.status !== 'Paid' && w.status !== 'Rejected',
    ).length,
    support: data.supportTickets.filter((s) => s.status === 'Open').length,
  };

  const currentNav = FLAT_NAV.find((n) => n.id === adminView) || FLAT_NAV[0];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 bg-white border-r border-slate-200 flex-col shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-violet-700 flex items-center justify-center text-white shrink-0">
            <Shield className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
            Facebook Earner
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {ADMIN_NAV_GROUPS.map((section) => (
            <div key={section.group}>
              <div className="px-3 mb-2 text-xs font-medium text-slate-400">
                {section.group}
              </div>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = adminView === item.id;
                  const badge = pendingCounts[item.id] || 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAdminView(item.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-violet-50 text-violet-800 font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-violet-700' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {badge > 0 ? (
                        <span className="font-mono tabular-nums text-xs font-bold text-violet-700 shrink-0">
                          {badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 truncate">
          Signed in as <span className="font-medium text-slate-700">{userProfile?.email}</span>
        </div>
      </aside>

      {/* Right Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-slate-400 font-medium hidden sm:inline whitespace-nowrap">
              Admin
            </span>
            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
              /
            </span>
            <span className="font-semibold text-slate-900 truncate whitespace-nowrap">
              {currentNav.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setPortalMode('user')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              User View
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </header>

        {/* Mobile / Tablet Compact Nav Strip */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-3 py-2 overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {FLAT_NAV.map((item) => {
              const Icon = item.icon;
              const active = adminView === item.id;
              const badge = pendingCounts[item.id] || 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdminView(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-violet-50 text-violet-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-violet-700' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                  {badge > 0 ? (
                    <span className="font-mono tabular-nums font-bold text-violet-700">
                      ({badge})
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Focused Workspace Viewport */}
        <main className="flex-1 min-w-0 p-5 sm:p-8 max-w-[1280px] w-full mx-auto">
          {data.loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading live platform data...
            </div>
          ) : adminView === 'overview' ? (
            <AdminOverviewTab data={data} />
          ) : adminView === 'training' ? (
            <AdminTrainingTab data={data} />
          ) : adminView === 'work' ? (
            <AdminWorkTab data={data} />
          ) : adminView === 'weekly-verification' ? (
            <AdminWeeklyVerificationTab data={data} />
          ) : adminView === 'salary-affiliate' ? (
            <AdminSalaryAffiliateTab data={data} />
          ) : adminView === 'wallet-payouts' ? (
            <AdminWalletPayoutsTab data={data} />
          ) : adminView === 'settings' ? (
            <AdminSettingsTab />
          ) : (
            <AdminSupportTab data={data} />
          )}
        </main>
      </div>
    </div>
  );
}
