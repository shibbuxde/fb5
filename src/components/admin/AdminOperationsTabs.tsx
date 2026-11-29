import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  adminApproveWeeklyVerification,
  adminDeleteDailyInstruction,
  adminRejectWeeklyVerification,
  adminSaveDailyInstruction,
  adminSaveSettings,
  adminToggleUserTrainingAccess,
  adminUpdateFacebookPageStatus,
  adminVerifyDailySubmission,
  adminVerifyPlanPurchase,
  adminVerifyTrainingPayment,
} from '../../lib/firestoreService';
import {
  calculateWeeklyCommission,
  calculateWeeklySalary,
  canonicalizeFacebookUrl,
  compressImageToDataUrl,
  DEFAULT_TRAINING_BANNER,
  formatINR,
  formatTimestamp,
  getCurrentWeekKey,
  getTodayDateKey,
} from '../../lib/utils';
import type {
  DailySubmissionStatus,
  FacebookPageStatus,
  TrainingModuleItem,
} from '../../types';
import { StatusText } from '../CommonUI';
import { AdminOverviewCharts } from './AdminOverviewCharts';
import type { AdminDataset } from './useAdminData';

const PAGE_STATUS_OPTIONS: FacebookPageStatus[] = [
  'Pending Approval',
  'Approved',
  'Work Active',
  'Work Paused',
  'Rejected',
  'Page Deactivated',
  'Work Discontinued',
];

function SubTabBar<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
      {tabs.map((tab) => {
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && tab.count > 0 ? (
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  isActive ? 'text-violet-700' : 'text-slate-500'
                }`}
              >
                ({tab.count})
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

// ==================== 1. ADMIN OVERVIEW (ACTION QUEUE + 14 KPIs + LOGS) ====================
export function AdminOverviewTab({ data }: { data: AdminDataset }) {
  const { setAdminView } = useApp();
  const [subTab, setSubTab] = useState<'graphs' | 'numbers' | 'logs'>('graphs');
  const [logSearch, setLogSearch] = useState('');

  const totalUsers = data.users.length;
  const totalTrainingPayments = data.trainingPurchases.filter((t) => t.status === 'verified').length;
  const pendingTrainingPayments = data.trainingPurchases.filter((t) => t.status === 'pending').length;
  const totalActiveUsers = data.users.filter((u) => u.trainingVerified && u.accountStatus === 'active').length;
  const totalWorkPlans = data.planPurchases.filter((p) => p.paymentStatus === 'approved').length;
  const pendingWorkPlans = data.planPurchases.filter((p) => p.paymentStatus === 'pending').length;
  const totalActivePages = data.facebookPages.filter(
    (p) => p.status === 'Work Active' || p.status === 'Approved',
  ).length;
  const totalInactivePages = data.facebookPages.filter(
    (p) =>
      p.status === 'Rejected' ||
      p.status === 'Page Deactivated' ||
      p.status === 'Work Discontinued' ||
      p.status === 'Work Paused',
  ).length;
  const totalSubmittedLinks = data.facebookPages.length;
  const pendingLinkApprovals = data.facebookPages.filter((p) => p.status === 'Pending Approval').length;
  const pendingWeeklyAudits = data.weeklyVerifications.filter((v) => v.status === 'requested').length;
  const totalAffiliateCommission = data.weeklyCommissions.reduce((s, c) => s + c.amount, 0);
  const totalSalaryPayable = data.weeklySalaries.reduce((s, sal) => s + sal.amount, 0);
  const totalWalletBalance = data.wallets.reduce((s, w) => s + w.availableBalance, 0);
  const pendingWithdrawals = data.withdrawalRequests.filter(
    (w) => w.status !== 'Paid' && w.status !== 'Rejected',
  ).length;
  const completedPayments = data.withdrawalRequests
    .filter((w) => w.status === 'Paid')
    .reduce((s, w) => s + w.amount, 0);

  const filteredLogs = useMemo(() => {
    if (!logSearch.trim()) return data.activityLogs;
    const q = logSearch.toLowerCase();
    return data.activityLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.adminEmail.toLowerCase().includes(q),
    );
  }, [data.activityLogs, logSearch]);

  const actionQueue = [
    {
      label: 'Training Payments',
      count: pendingTrainingPayments,
      helper: 'Waiting for UTR check',
      target: 'training' as const,
    },
    {
      label: 'FB Links & Plans',
      count: pendingLinkApprovals + pendingWorkPlans,
      helper: 'Need manual approval',
      target: 'work' as const,
    },
    {
      label: '7th-Day Audits',
      count: pendingWeeklyAudits,
      helper: 'Ready for weekly credit',
      target: 'weekly-verification' as const,
    },
    {
      label: 'Withdrawals',
      count: pendingWithdrawals,
      helper: 'Pending bank/UPI payout',
      target: 'wallet-payouts' as const,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Admin Dashboard</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Track pending tasks, live trends, page health, and payouts at a glance.
          </p>
        </div>
        <SubTabBar
          tabs={[
            { id: 'graphs', label: 'Visual Graphs' },
            { id: 'numbers', label: 'All Numbers' },
            { id: 'logs', label: 'Activity Logs', count: data.activityLogs.length },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* Priority Action Queue — 1-click jump to pending work */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {actionQueue.map((item) => {
          const hasWork = item.count > 0;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setAdminView(item.target)}
              className={`text-left bg-white border rounded-xl p-5 transition-colors flex flex-col justify-between gap-3 ${
                hasWork
                  ? 'border-violet-300 hover:border-violet-500'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">{item.label}</span>
                <ArrowRight
                  className={`w-4 h-4 ${hasWork ? 'text-violet-700' : 'text-slate-400'}`}
                />
              </div>
              <div>
                <div
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    hasWork ? 'text-violet-700' : 'text-slate-900'
                  }`}
                >
                  {item.count}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {hasWork ? item.helper : 'All caught up'}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {subTab === 'graphs' ? (
        <AdminOverviewCharts data={data} onNavigate={(view) => setAdminView(view)} />
      ) : subTab === 'numbers' ? (
        <div className="space-y-5">
          {/* Group 1: Users & Training */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-4">Users &amp; Training</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6 divide-y md:divide-y-0 md:divide-x divide-slate-100">
              <div className="pt-2 md:pt-0">
                <div className="text-xs text-slate-500">Registered Users</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {totalUsers}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Active Creators</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {totalActiveUsers}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Verified Training Fees</div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {totalTrainingPayments}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Pending Training Fees</div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                    pendingTrainingPayments > 0 ? 'text-violet-700' : 'text-slate-900'
                  }`}
                >
                  {pendingTrainingPayments}
                </div>
              </div>
            </div>
          </section>

          {/* Group 2: Facebook Pages & Plans */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-4">Facebook Pages &amp; Work Plans</h2>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-6 divide-y md:divide-y-0 md:divide-x divide-slate-100">
              <div className="pt-2 md:pt-0">
                <div className="text-xs text-slate-500">Active Work Plans</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {totalWorkPlans}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Total Submitted Links</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {totalSubmittedLinks}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Pending Link Review</div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                    pendingLinkApprovals > 0 ? 'text-violet-700' : 'text-slate-900'
                  }`}
                >
                  {pendingLinkApprovals}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Active Pages</div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {totalActivePages}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Inactive / Rejected</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-600 mt-1">
                  {totalInactivePages}
                </div>
              </div>
            </div>
          </section>

          {/* Group 3: Money & Payouts */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-4">Payouts &amp; Balances</h2>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-6 divide-y md:divide-y-0 md:divide-x divide-slate-100">
              <div className="pt-2 md:pt-0">
                <div className="text-xs text-slate-500">Total Wallet Balance</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {formatINR(totalWalletBalance)}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Salary Credited</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {formatINR(totalSalaryPayable)}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Affiliate Commission</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {formatINR(totalAffiliateCommission)}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Pending Withdrawals</div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                    pendingWithdrawals > 0 ? 'text-violet-700' : 'text-slate-900'
                  }`}
                >
                  {pendingWithdrawals}
                </div>
              </div>
              <div className="pt-2 md:pt-0 md:pl-6">
                <div className="text-xs text-slate-500">Completed Payouts</div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {formatINR(completedPayments)}
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* Admin Activity Logs */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Recent Admin Actions ({filteredLogs.length})
            </h2>
            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search action or admin..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Admin</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      No matching activity logs found.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.slice(0, 60).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap font-mono tabular-nums">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{log.adminEmail}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-md">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== 2. TRAINING MANAGEMENT (3 FOCUSED SUB-TABS) ====================
export function AdminTrainingTab({ data }: { data: AdminDataset }) {
  const { userProfile, settings, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'payments' | 'users' | 'editor'>('payments');
  const [payFilter, setPayFilter] = useState<'pending' | 'all' | 'verified' | 'rejected'>('pending');
  const [userSearch, setUserSearch] = useState('');

  const [title, setTitle] = useState(settings.trainingTitle);
  const [price, setPrice] = useState(String(settings.trainingPrice));
  const [description, setDescription] = useState(settings.trainingDescription);
  const [accessDetails, setAccessDetails] = useState(settings.trainingAccessDetails);
  const [benefitsText, setBenefitsText] = useState(settings.trainingBenefits.join('\n'));
  const [thumbnailUrl, setThumbnailUrl] = useState(settings.trainingThumbnailUrl);
  const [modules, setModules] = useState<TrainingModuleItem[]>(settings.trainingContentModules);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});

  if (!userProfile) return null;

  const pendingPayments = data.trainingPurchases.filter((t) => t.status === 'pending');
  const filteredPayments =
    payFilter === 'all'
      ? data.trainingPurchases
      : data.trainingPurchases.filter((t) => t.status === payFilter);

  const filteredUsers = useMemo(() => {
    if (!userSearch.trim()) return data.users;
    const q = userSearch.toLowerCase();
    return data.users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userCode.toLowerCase().includes(q),
    );
  }, [data.users, userSearch]);

  const handleThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 960, 0.78);
      setThumbnailUrl(compressed);
      pushToast('info', 'Thumbnail Ready', 'Click Save Changes to publish.');
    } catch (err) {
      pushToast('error', 'Upload Error', err instanceof Error ? err.message : 'Invalid image.');
    }
  };

  const handleSaveTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminSaveSettings(userProfile, {
        ...settings,
        trainingTitle: title.trim(),
        trainingPrice: Math.max(0, Number(price) || 0),
        trainingDescription: description.trim(),
        trainingAccessDetails: accessDetails.trim(),
        trainingBenefits: benefitsText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 20),
        trainingThumbnailUrl: thumbnailUrl,
        trainingContentModules: modules.slice(0, 30),
      });
      pushToast('success', 'Training Updated', 'Price, thumbnail, and lessons are live.');
    } catch (err) {
      pushToast('error', 'Save Failed', err instanceof Error ? err.message : 'Error saving.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Training &amp; Payments
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Verify training fee UTRs, toggle user access, or update course price &amp; banner.
          </p>
        </div>
        <SubTabBar
          tabs={[
            { id: 'payments', label: 'Payment Requests', count: pendingPayments.length },
            { id: 'users', label: 'User Access', count: data.users.length },
            { id: 'editor', label: 'Edit Course & Price' },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* Sub-tab 1: Payment Verification Queue */}
      {subTab === 'payments' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(['pending', 'verified', 'rejected', 'all'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPayFilter(st)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                    payFilter === st
                      ? 'bg-violet-50 text-violet-800'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {st}
                  {st === 'pending' && pendingPayments.length > 0
                    ? ` (${pendingPayments.length})`
                    : ''}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Showing {filteredPayments.length} of {data.trainingPurchases.length}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-4">Creator</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">UTR &amp; Receipt</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      {payFilter === 'pending'
                        ? 'No pending training payments right now.'
                        : 'No training payments found.'}
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{p.userName}</div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono">{p.userCode}</span> · {p.userEmail}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatINR(p.amount)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-800">{p.utrNumber}</div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                          <span>{formatTimestamp(p.createdAt)}</span>
                          {p.receiptUrl ? (
                            <>
                              <span>·</span>
                              <a
                                href={p.receiptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-violet-700 font-semibold hover:underline"
                              >
                                Receipt
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={p.status} />
                      </td>
                      <td className="py-3 px-4">
                        {p.status === 'pending' ? (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <input
                              type="text"
                              value={notes[p.id] || ''}
                              onChange={(e) =>
                                setNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              placeholder="Note (optional)"
                              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md w-36"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await adminVerifyTrainingPayment(
                                  userProfile,
                                  p,
                                  'verified',
                                  notes[p.id] || 'Payment verified',
                                );
                                pushToast(
                                  'success',
                                  'Training Activated',
                                  `${p.userName}'s dashboard is unlocked.`,
                                );
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminVerifyTrainingPayment(
                                  userProfile,
                                  p,
                                  'rejected',
                                  notes[p.id] || 'UTR mismatch',
                                );
                                pushToast('info', 'Payment Rejected', `${p.userName} notified.`);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md whitespace-nowrap"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <div className="text-right text-slate-500">
                            {p.adminNote || 'Processed'}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Sub-tab 2: User Access Control */}
      {subTab === 'users' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              All Registered Creators ({filteredUsers.length})
            </h2>
            <div className="relative sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by name, email, or User ID..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-4">User ID</th>
                  <th className="py-3 px-4">Creator</th>
                  <th className="py-3 px-4">Training Status</th>
                  <th className="py-3 px-4">Work Plan</th>
                  <th className="py-3 px-4 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">{u.userCode}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{u.fullName}</div>
                      <div className="text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={u.trainingVerified ? 'Verified' : u.trainingStatus} />
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {u.activePlanPages ? `${u.activePlanPages} Pages` : 'None'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminToggleUserTrainingAccess(userProfile, u, !u.trainingVerified);
                          pushToast(
                            'success',
                            u.trainingVerified ? 'Access Revoked' : 'Access Activated',
                            `${u.fullName}'s training status updated.`,
                          );
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          u.trainingVerified
                            ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                            : 'text-white bg-violet-700 hover:bg-violet-800'
                        }`}
                      >
                        {u.trainingVerified ? 'Revoke Access' : 'Activate Access'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Sub-tab 3: Training Price, Banner & Course Editor */}
      {subTab === 'editor' ? (
        <form
          onSubmit={handleSaveTraining}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Course Banner, Price &amp; Lessons
              </h2>
              <p className="text-xs text-slate-500">
                Shown on the Training Purchase page for new users.
              </p>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded-lg"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Training Thumbnail
              </label>
              <div className="aspect-video rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={thumbnailUrl || DEFAULT_TRAINING_BANNER}
                  alt="Training banner preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Change Image
                  <input type="file" accept="image/*" onChange={handleThumbUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => setThumbnailUrl(DEFAULT_TRAINING_BANNER)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 underline"
                >
                  Reset Default
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="grid sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Training Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-3 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Key Benefits (one per line)
                </label>
                <textarea
                  rows={3}
                  value={benefitsText}
                  onChange={(e) => setBenefitsText(e.target.value)}
                  className="w-full p-3 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Access Note
                </label>
                <input
                  type="text"
                  value={accessDetails}
                  onChange={(e) => setAccessDetails(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Video Lessons ({modules.length})</h3>
              <button
                type="button"
                onClick={() =>
                  setModules((prev) => [
                    ...prev,
                    {
                      id: `mod-${Date.now()}`,
                      title: 'New Training Lesson',
                      duration: '10 min',
                      summary: 'Lesson instructions',
                      videoUrl: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Lesson
              </button>
            </div>
            <div className="space-y-2.5">
              {modules.map((mod, i) => (
                <div
                  key={mod.id}
                  className="grid md:grid-cols-12 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3"
                >
                  <input
                    type="text"
                    value={mod.title}
                    onChange={(e) =>
                      setModules((prev) =>
                        prev.map((m, idx) => (idx === i ? { ...m, title: e.target.value } : m)),
                      )
                    }
                    placeholder="Lesson Title"
                    className="md:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  <input
                    type="text"
                    value={mod.duration}
                    onChange={(e) =>
                      setModules((prev) =>
                        prev.map((m, idx) => (idx === i ? { ...m, duration: e.target.value } : m)),
                      )
                    }
                    placeholder="12 min"
                    className="md:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  <input
                    type="url"
                    value={mod.videoUrl}
                    onChange={(e) =>
                      setModules((prev) =>
                        prev.map((m, idx) => (idx === i ? { ...m, videoUrl: e.target.value } : m)),
                      )
                    }
                    placeholder="Video URL"
                    className="md:col-span-5 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() => setModules((prev) => prev.filter((_, idx) => idx !== i))}
                    className="md:col-span-1 flex items-center justify-center text-rose-600 hover:bg-rose-50 rounded-md"
                    title="Remove lesson"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={mod.summary}
                    onChange={(e) =>
                      setModules((prev) =>
                        prev.map((m, idx) => (idx === i ? { ...m, summary: e.target.value } : m)),
                      )
                    }
                    placeholder="Short lesson summary"
                    className="md:col-span-12 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
              ))}
            </div>
          </div>
        </form>
      ) : null}
    </div>
  );
}

// ==================== 3. FB PAGES, DAILY TASKS & DUPLICATE CHECKER (3 SUB-TABS) ====================
export function AdminWorkTab({ data }: { data: AdminDataset }) {
  const { userProfile, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'links' | 'daily' | 'duplicates'>('links');
  const [linkFilter, setLinkFilter] = useState<'PENDING' | 'ACTIVE' | 'REJECTED' | 'ALL'>('PENDING');
  const [linkSearch, setLinkSearch] = useState('');
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  // Daily proofs filter & publisher
  const [subFilter, setSubFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [insTitle, setInsTitle] = useState('');
  const [insDate, setInsDate] = useState(getTodayDateKey());
  const [insVideoUrl, setInsVideoUrl] = useState('');
  const [insDesc, setInsDesc] = useState('');
  const [insGuide, setInsGuide] = useState('');
  const [publishingIns, setPublishingIns] = useState(false);
  const [subReasons, setSubReasons] = useState<Record<string, string>>({});

  // Global duplicate checker
  const [lookupUrl, setLookupUrl] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');

  const lookupResult = useMemo(() => {
    if (!lookupUrl.trim()) return null;
    const parsed = canonicalizeFacebookUrl(lookupUrl);
    if (!parsed.valid) return { error: parsed.error };
    const found = data.globalFacebookPages.find((g) => g.canonicalKey === parsed.canonicalKey);
    return { parsed, found };
  }, [lookupUrl, data.globalFacebookPages]);

  const filteredGlobalPages = useMemo(() => {
    if (!globalSearch.trim()) return data.globalFacebookPages;
    const q = globalSearch.toLowerCase();
    return data.globalFacebookPages.filter(
      (g) =>
        g.normalizedUrl.toLowerCase().includes(q) ||
        g.rawUrl.toLowerCase().includes(q) ||
        g.ownerUserCode.toLowerCase().includes(q) ||
        (g.ownerName || '').toLowerCase().includes(q),
    );
  }, [data.globalFacebookPages, globalSearch]);

  if (!userProfile) return null;

  const pendingPagesCount = data.facebookPages.filter((p) => p.status === 'Pending Approval').length;
  const pendingPlans = data.planPurchases.filter((p) => p.paymentStatus === 'pending');
  const pendingSubsCount = data.dailySubmissions.filter(
    (s) => s.status === 'Task Submitted' || s.status === 'Pending Verification',
  ).length;

  const filteredPages = data.facebookPages.filter((p) => {
    if (linkFilter === 'PENDING' && p.status !== 'Pending Approval') return false;
    if (linkFilter === 'ACTIVE' && p.status !== 'Work Active' && p.status !== 'Approved')
      return false;
    if (
      linkFilter === 'REJECTED' &&
      p.status !== 'Rejected' &&
      p.status !== 'Page Deactivated' &&
      p.status !== 'Work Discontinued' &&
      p.status !== 'Work Paused'
    )
      return false;
    if (linkSearch.trim()) {
      const q = linkSearch.toLowerCase();
      return (
        p.rawUrl.toLowerCase().includes(q) ||
        p.normalizedUrl.toLowerCase().includes(q) ||
        p.userCode.toLowerCase().includes(q) ||
        (p.userName || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredSubmissions = data.dailySubmissions.filter((s) => {
    if (subFilter === 'PENDING') {
      return s.status === 'Task Submitted' || s.status === 'Pending Verification';
    }
    if (subFilter === 'APPROVED') return s.status === 'Approved';
    if (subFilter === 'REJECTED') return s.status === 'Rejected';
    return true;
  });

  const handlePublishInstruction = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishingIns(true);
    try {
      const activeUserIds = data.users
        .filter((u) => u.trainingVerified && u.accountStatus === 'active')
        .map((u) => u.uid);
      await adminSaveDailyInstruction(
        userProfile,
        {
          title: insTitle,
          description: insDesc,
          guidelines: insGuide,
          videoUrl: insVideoUrl,
          taskDate: insDate,
          isActive: true,
        },
        activeUserIds,
      );
      setInsTitle('');
      setInsDesc('');
      setInsGuide('');
      setInsVideoUrl('');
      pushToast(
        'success',
        'Daily Task Published',
        `Sent to ${activeUserIds.length} active creator(s).`,
      );
    } catch (err) {
      pushToast('error', 'Publish Failed', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setPublishingIns(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            FB Pages &amp; Daily Tasks
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Approve creator Facebook page links, publish daily video tasks, or check URL duplicates.
          </p>
        </div>
        <SubTabBar
          tabs={[
            {
              id: 'links',
              label: 'FB Page Approvals',
              count: pendingPagesCount + pendingPlans.length,
            },
            { id: 'daily', label: 'Daily Video Tasks', count: pendingSubsCount },
            { id: 'duplicates', label: 'Duplicate Checker', count: data.globalFacebookPages.length },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* Sub-tab 1: FB Page Links & Pending Work Plans */}
      {subTab === 'links' ? (
        <div className="space-y-5">
          {pendingPlans.length > 0 ? (
            <div className="bg-white border border-amber-300 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                <h2 className="text-xs font-bold text-amber-900">
                  Pending Work Plan Payments ({pendingPlans.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <tbody className="divide-y divide-slate-100">
                    {pendingPlans.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-slate-900">{p.userName}</span>{' '}
                          <span className="font-mono text-slate-500">({p.userCode})</span>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold">{p.planPages} Pages</td>
                        <td className="py-3 px-4 font-mono">{formatINR(p.planPrice)}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">UTR: {p.utrNumber}</td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={async () => {
                              await adminVerifyPlanPurchase(userProfile, p, 'approved', 'Approved');
                              pushToast('success', 'Plan Approved', `${p.userName} unlocked.`);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                          >
                            Approve Plan
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminVerifyPlanPurchase(
                                userProfile,
                                p,
                                'rejected',
                                'Payment not verified',
                              );
                              pushToast('info', 'Plan Rejected', `${p.userName} notified.`);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-md"
                          >
                            Reject
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'PENDING', label: `Pending (${pendingPagesCount})` },
                    { id: 'ACTIVE', label: 'Active' },
                    { id: 'REJECTED', label: 'Rejected / Inactive' },
                    { id: 'ALL', label: `All (${data.facebookPages.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLinkFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      linkFilter === f.id
                        ? 'bg-violet-50 text-violet-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="relative md:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  placeholder="Search creator or FB URL..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <th className="py-3 px-4">Creator / Slot</th>
                    <th className="py-3 px-4">Facebook Page</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPages.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-500">
                        {linkFilter === 'PENDING'
                          ? 'No pending Facebook links waiting for approval.'
                          : 'No Facebook pages match this filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredPages.map((pg) => (
                      <tr key={pg.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {pg.userName || pg.userCode}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {pg.userCode} · Slot #{pg.slotIndex}/{pg.planPages}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <a
                            href={pg.rawUrl.startsWith('http') ? pg.rawUrl : `https://${pg.rawUrl}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-violet-700 hover:underline max-w-full"
                          >
                            <span className="truncate">{pg.normalizedUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          {pg.rejectionReason ? (
                            <div className="text-[11px] text-rose-700 mt-0.5">
                              {pg.rejectionReason}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusText status={pg.status} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {pg.status === 'Pending Approval' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminUpdateFacebookPageStatus(
                                      userProfile,
                                      pg,
                                      'Work Active',
                                      '',
                                    );
                                    pushToast(
                                      'success',
                                      'Page Approved',
                                      `Slot #${pg.slotIndex} is now Work Active.`,
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Approve
                                </button>
                                <input
                                  type="text"
                                  value={rejectReasons[pg.id] || ''}
                                  onChange={(e) =>
                                    setRejectReasons((prev) => ({
                                      ...prev,
                                      [pg.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Reject reason"
                                  className="px-2 py-1.5 text-xs border border-slate-200 rounded-md w-28"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminUpdateFacebookPageStatus(
                                      userProfile,
                                      pg,
                                      'Rejected',
                                      rejectReasons[pg.id] || 'Page did not meet guidelines',
                                    );
                                    pushToast('info', 'Page Rejected', `Slot #${pg.slotIndex} rejected.`);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md whitespace-nowrap"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </>
                            ) : (
                              <>
                                <input
                                  type="text"
                                  value={rejectReasons[pg.id] || ''}
                                  onChange={(e) =>
                                    setRejectReasons((prev) => ({
                                      ...prev,
                                      [pg.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Reason (optional)"
                                  className="px-2 py-1.5 text-xs border border-slate-200 rounded-md w-28"
                                />
                                <select
                                  value={pg.status}
                                  onChange={async (e) => {
                                    const nextStatus = e.target.value as FacebookPageStatus;
                                    await adminUpdateFacebookPageStatus(
                                      userProfile,
                                      pg,
                                      nextStatus,
                                      rejectReasons[pg.id] || '',
                                    );
                                    pushToast(
                                      'success',
                                      'Status Updated',
                                      `Slot #${pg.slotIndex} → ${nextStatus}`,
                                    );
                                  }}
                                  className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                                >
                                  {PAGE_STATUS_OPTIONS.map((st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  ))}
                                </select>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Sub-tab 2: Daily Video Tasks & Proof Review */}
      {subTab === 'daily' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handlePublishInstruction}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-sm font-bold text-slate-900">Publish Today&apos;s Video Task</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Task Title *
                </label>
                <input
                  type="text"
                  required
                  value={insTitle}
                  onChange={(e) => setInsTitle(e.target.value)}
                  placeholder="e.g., Day 3 — Tech Tips Reel Upload"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={insDate}
                    onChange={(e) => setInsDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Video Link
                  </label>
                  <input
                    type="url"
                    value={insVideoUrl}
                    onChange={(e) => setInsVideoUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Instructions *
                </label>
                <textarea
                  rows={3}
                  required
                  value={insDesc}
                  onChange={(e) => setInsDesc(e.target.value)}
                  placeholder="Which video to upload, caption, hashtags..."
                  className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Extra Notes (Optional)
                </label>
                <input
                  type="text"
                  value={insGuide}
                  onChange={(e) => setInsGuide(e.target.value)}
                  placeholder="Posting window or rules"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={publishingIns}
                className="w-full py-2.5 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded-lg"
              >
                {publishingIns ? 'Publishing...' : 'Publish & Notify Creators'}
              </button>
            </div>

            {data.dailyInstructions.length > 0 ? (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-700">
                  Published Tasks ({data.dailyInstructions.length})
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {data.dailyInstructions.map((ins) => (
                    <div key={ins.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{ins.title}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {ins.taskDate} · {ins.isActive ? 'Active' : 'Paused'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminSaveDailyInstruction(userProfile, {
                              id: ins.id,
                              title: ins.title,
                              description: ins.description,
                              guidelines: ins.guidelines || '',
                              videoUrl: ins.videoUrl || '',
                              taskDate: ins.taskDate,
                              isActive: !ins.isActive,
                            });
                            pushToast(
                              'info',
                              ins.isActive ? 'Task Paused' : 'Task Active',
                              ins.title,
                            );
                          }}
                          className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                        >
                          {ins.isActive ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteDailyInstruction(userProfile, ins.id, ins.title);
                            pushToast('info', 'Task Deleted', ins.title);
                          }}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                          title="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Creator Video Proofs</h2>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'PENDING', label: `Pending (${pendingSubsCount})` },
                    { id: 'APPROVED', label: 'Approved' },
                    { id: 'REJECTED', label: 'Rejected' },
                    { id: 'ALL', label: 'All' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSubFilter(f.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      subFilter === f.id
                        ? 'bg-violet-50 text-violet-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <th className="py-3 px-4">Creator / Date</th>
                    <th className="py-3 px-4">Video Proof</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-500">
                        No video proofs in this view.
                      </td>
                    </tr>
                  ) : (
                    filteredSubmissions.map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {sub.userName || sub.userCode}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">{sub.workDate}</div>
                        </td>
                        <td className="py-3 px-4 max-w-[190px]">
                          <a
                            href={sub.proofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-violet-700 hover:underline max-w-full"
                          >
                            <span className="truncate">Open FB Video</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <div className="text-[11px] text-slate-500 truncate">{sub.pageUrl}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusText status={sub.status} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {sub.status !== 'Approved' ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await adminVerifyDailySubmission(
                                    userProfile,
                                    sub.id,
                                    sub.userId,
                                    sub.pageId,
                                    'Approved',
                                    '',
                                  );
                                  pushToast('success', 'Proof Approved', `${sub.userName || sub.userCode}`);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve
                              </button>
                            ) : null}
                            {sub.status !== 'Rejected' ? (
                              <>
                                <input
                                  type="text"
                                  value={subReasons[sub.id] || ''}
                                  onChange={(e) =>
                                    setSubReasons((prev) => ({ ...prev, [sub.id]: e.target.value }))
                                  }
                                  placeholder="Reason"
                                  className="px-2 py-1.5 text-xs border border-slate-200 rounded-md w-24"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminVerifyDailySubmission(
                                      userProfile,
                                      sub.id,
                                      sub.userId,
                                      sub.pageId,
                                      'Rejected',
                                      subReasons[sub.id] || 'Did not follow official video instructions',
                                    );
                                    pushToast('info', 'Proof Rejected', 'Creator notified.');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Sub-tab 3: Duplicate URL Ownership Checker */}
      {subTab === 'duplicates' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Global Facebook URL Duplicate Checker
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Paste any Facebook Page link to immediately see who owns it in the global lock
              registry.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={lookupUrl}
              onChange={(e) => setLookupUrl(e.target.value)}
              placeholder="Paste Facebook URL to check ownership (e.g. https://m.facebook.com/pagename)"
              className="flex-1 px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg"
            />
            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Filter registry..."
                className="w-full pl-8 pr-3 py-2.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {lookupResult ? (
            'error' in lookupResult ? (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                {lookupResult.error}
              </div>
            ) : lookupResult.found ? (
              <div className="text-xs bg-violet-50 border border-violet-200 rounded-lg p-3.5 text-violet-900">
                <span className="font-bold">Already Registered:</span>{' '}
                <span className="font-mono">{lookupResult.parsed.normalizedUrl}</span> belongs to{' '}
                <span className="font-bold">
                  {lookupResult.found.ownerName || lookupResult.found.ownerUserCode}
                </span>{' '}
                (<span className="font-mono">{lookupResult.found.ownerUserCode}</span>) — added{' '}
                {formatTimestamp(lookupResult.found.createdAt)}.
              </div>
            ) : (
              <div className="text-xs bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 text-emerald-800 font-medium">
                Available — <span className="font-mono">{lookupResult.parsed.normalizedUrl}</span> is
                not registered by any user yet.
              </div>
            )
          ) : null}

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <th className="py-3 px-4">Canonical Facebook URL</th>
                    <th className="py-3 px-4">Owner</th>
                    <th className="py-3 px-4">Registered On</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredGlobalPages.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-500">
                        No registered Facebook pages match your search.
                      </td>
                    </tr>
                  ) : (
                    filteredGlobalPages.map((g) => (
                      <tr key={g.canonicalKey} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono text-violet-700 max-w-md truncate">
                          <a
                            href={g.rawUrl.startsWith('http') ? g.rawUrl : `https://${g.rawUrl}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:underline"
                          >
                            {g.normalizedUrl}
                          </a>
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="font-semibold text-slate-900">
                            {g.ownerName || g.ownerUserCode}
                          </span>{' '}
                          <span className="font-mono text-slate-500">({g.ownerUserCode})</span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap font-mono tabular-nums">
                          {formatTimestamp(g.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ==================== 4. 7TH-DAY AUDIT (CLEAN 3-STEP WORKSPACE + HISTORY SUB-TAB) ====================
export function AdminWeeklyVerificationTab({ data }: { data: AdminDataset }) {
  const { userProfile, settings, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'audit' | 'history'>('audit');
  const [creatorSearch, setCreatorSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [weekKey, setWeekKey] = useState(getCurrentWeekKey());
  const [checkedPages, setCheckedPages] = useState<Record<string, boolean>>({});
  const [expandedPageId, setExpandedPageId] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  if (!userProfile) return null;

  const eligiblePlans = useMemo(() => {
    const base = data.planPurchases.filter((p) => p.paymentStatus === 'approved');
    const filtered = creatorSearch.trim()
      ? base.filter(
          (p) =>
            (p.userName || '').toLowerCase().includes(creatorSearch.toLowerCase()) ||
            p.userCode.toLowerCase().includes(creatorSearch.toLowerCase()),
        )
      : base;
    // Pin creators who have requested a 7th-day audit to the top
    return [...filtered].sort((a, b) => {
      const aReq = data.weeklyVerifications.some(
        (v) => v.userId === a.userId && v.status === 'requested',
      )
        ? 1
        : 0;
      const bReq = data.weeklyVerifications.some(
        (v) => v.userId === b.userId && v.status === 'requested',
      )
        ? 1
        : 0;
      return bReq - aReq;
    });
  }, [data.planPurchases, data.weeklyVerifications, creatorSearch]);

  const targetUser = data.users.find((u) => u.uid === selectedUserId) || null;
  const targetPlan =
    data.planPurchases.find((p) => p.paymentStatus === 'approved' && p.userId === selectedUserId) ||
    null;

  const userPages = useMemo(
    () =>
      targetPlan
        ? data.facebookPages
            .filter((p) => p.userId === selectedUserId && p.planPurchaseId === targetPlan.id)
            .sort((a, b) => a.slotIndex - b.slotIndex)
        : [],
    [data.facebookPages, selectedUserId, targetPlan],
  );

  const userWeekSubmissions = useMemo(
    () =>
      data.dailySubmissions.filter((s) => s.userId === selectedUserId && s.weekKey === weekKey),
    [data.dailySubmissions, selectedUserId, weekKey],
  );

  const userWeekActivity = useMemo(
    () =>
      data.pageActivityRecords.filter((r) => r.userId === selectedUserId && r.weekKey === weekKey),
    [data.pageActivityRecords, selectedUserId, weekKey],
  );

  const selectUserForAudit = (uid: string, wk?: string) => {
    setSelectedUserId(uid);
    setExpandedPageId(null);
    if (wk) setWeekKey(wk);
    const plan = data.planPurchases.find(
      (p) => p.paymentStatus === 'approved' && p.userId === uid,
    );
    const pages = plan
      ? data.facebookPages.filter((p) => p.userId === uid && p.planPurchaseId === plan.id)
      : [];
    const initialMap: Record<string, boolean> = {};
    pages.forEach((p) => {
      initialMap[p.id] = p.status === 'Work Active' || p.status === 'Approved';
    });
    setCheckedPages(initialMap);
  };

  const currentlyActiveCount = userPages.filter(
    (p) => p.status === 'Work Active' || p.status === 'Approved',
  ).length;
  const verifiedCount = userPages.filter((p) => checkedPages[p.id]).length;
  const deactivatedCount = userPages.filter(
    (p) => p.status === 'Page Deactivated' || p.status === 'Work Discontinued',
  ).length;
  const rejectedPagesCount = userPages.filter((p) => p.status === 'Rejected').length;
  const rejectedWorkCount = userWeekSubmissions.filter((s) => s.status === 'Rejected').length;

  const currentVerificationRecord = data.weeklyVerifications.find(
    (v) => v.userId === selectedUserId && v.weekKey === weekKey,
  );
  const weeklyWorkStatus = currentVerificationRecord
    ? currentVerificationRecord.status === 'approved'
      ? 'Approved & Credited'
      : currentVerificationRecord.status === 'rejected'
        ? 'Rejected'
        : 'Requested'
    : targetPlan?.workStarted
      ? 'Work Active'
      : 'Not Started';

  const monthlyRate = targetPlan
    ? targetPlan.planPages === 50
      ? settings.plan50MonthlySalary
      : targetPlan.planPages === 100
        ? settings.plan100MonthlySalary
        : settings.plan150MonthlySalary
    : 0;
  const weeklyCommRate = targetPlan
    ? targetPlan.planPages === 50
      ? settings.plan50WeeklyCommission
      : targetPlan.planPages === 100
        ? settings.plan100WeeklyCommission
        : settings.plan150WeeklyCommission
    : 0;

  const previewSalary = targetPlan
    ? calculateWeeklySalary(monthlyRate, targetPlan.planPages, verifiedCount)
    : 0;
  const previewCommission =
    targetPlan && targetUser?.referredByUid
      ? calculateWeeklyCommission(weeklyCommRate, targetPlan.planPages, verifiedCount)
      : 0;

  const alreadyApprovedForWeek = currentVerificationRecord?.status === 'approved';
  const pendingReqCount = data.weeklyVerifications.filter((v) => v.status === 'requested').length;

  const handleApproveAndCredit = async () => {
    if (!targetUser || !targetPlan) return;
    setApproving(true);
    try {
      const res = await adminApproveWeeklyVerification({
        admin: userProfile,
        targetUser,
        plan: targetPlan,
        settings,
        weekKey,
        verifiedActivePages: verifiedCount,
        deactivatedPages: deactivatedCount,
        rejectedPages: rejectedPagesCount,
        totalSubmittedPages: userPages.length,
        adminNotes,
      });
      pushToast(
        'success',
        'Weekly Earnings Credited!',
        `Credited ${formatINR(res.calculatedSalary)} to ${targetUser.fullName}${
          res.calculatedCommission > 0
            ? ` + ${formatINR(res.calculatedCommission)} affiliate commission.`
            : '.'
        }`,
      );
      setAdminNotes('');
    } catch (err) {
      pushToast(
        'error',
        'Verification Blocked',
        err instanceof Error ? err.message : 'Unable to approve weekly audit.',
      );
    } finally {
      setApproving(false);
    }
  };

  const handleRejectVerification = async () => {
    if (!targetUser || !targetPlan) return;
    setRejecting(true);
    try {
      await adminRejectWeeklyVerification({
        admin: userProfile,
        targetUser,
        plan: targetPlan,
        settings,
        weekKey,
        verifiedActivePages: verifiedCount,
        deactivatedPages: deactivatedCount,
        rejectedPages: rejectedPagesCount,
        totalSubmittedPages: userPages.length,
        adminNotes,
      });
      pushToast('info', 'Audit Rejected', `${targetUser.fullName} notified.`);
      setAdminNotes('');
    } catch (err) {
      pushToast(
        'error',
        'Action Failed',
        err instanceof Error ? err.message : 'Unable to reject verification.',
      );
    } finally {
      setRejecting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">7th-Day Audit</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pick a creator, confirm their active pages, and release weekly salary &amp; commission.
          </p>
        </div>
        <SubTabBar
          tabs={[
            { id: 'audit', label: 'Run Audit', count: pendingReqCount },
            { id: 'history', label: 'Past Cycles', count: data.weeklyVerifications.length },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>

      {subTab === 'audit' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Step 1: Pick Creator */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">1. Select Creator</h2>
              <input
                type="text"
                value={weekKey}
                onChange={(e) => setWeekKey(e.target.value)}
                title="Work Week Key"
                className="w-24 px-2 py-1 text-xs font-mono text-center bg-slate-50 border border-slate-200 rounded-md"
              />
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={creatorSearch}
                onChange={(e) => setCreatorSearch(e.target.value)}
                placeholder="Search creator..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-[420px] overflow-y-auto">
              {eligiblePlans.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">
                  No creators with active plans yet.
                </div>
              ) : (
                eligiblePlans.map((pl) => {
                  const pendingReq = data.weeklyVerifications.find(
                    (v) => v.userId === pl.userId && v.status === 'requested',
                  );
                  const selected = selectedUserId === pl.userId;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => selectUserForAudit(pl.userId, pendingReq?.weekKey)}
                      className={`w-full text-left px-3.5 py-3 text-xs transition-colors flex items-center justify-between gap-2 ${
                        selected ? 'bg-violet-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{pl.userName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {pl.userCode} · {pl.planPages} Pages
                        </div>
                      </div>
                      {pendingReq ? (
                        <StatusText status="Requested" />
                      ) : (
                        <span className="text-[11px] text-slate-400 shrink-0">Select</span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Step 2 & 3: Verify Active Pages & Release Pay */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            {!targetUser || !targetPlan ? (
              <div className="py-16 text-center space-y-1">
                <div className="text-sm font-semibold text-slate-700">No creator selected</div>
                <p className="text-xs text-slate-500">
                  Choose a creator from the list on the left to verify their pages and release pay.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {targetUser.fullName}{' '}
                      <span className="font-mono text-sm font-semibold text-violet-700">
                        ({targetUser.userCode})
                      </span>
                    </h2>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {targetPlan.planPages} Pages Plan · Cycle <span className="font-mono">{weekKey}</span>
                    </div>
                  </div>
                  <StatusText status={weeklyWorkStatus} />
                </div>

                {/* Compact 5-number summary bar */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs py-3 px-4 bg-slate-50 rounded-lg border border-slate-200">
                  <div>
                    <div className="text-slate-500">Plan</div>
                    <div className="font-mono font-bold text-slate-900">{targetPlan.planPages}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Submitted</div>
                    <div className="font-mono font-bold text-slate-900">{userPages.length}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Active Now</div>
                    <div className="font-mono font-bold text-emerald-700">
                      {currentlyActiveCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Deactivated</div>
                    <div className="font-mono font-bold text-rose-700">{deactivatedCount}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Rejected</div>
                    <div className="font-mono font-bold text-amber-700">
                      {rejectedPagesCount} pg / {rejectedWorkCount} prf
                    </div>
                  </div>
                </div>

                {/* Step 2: Confirm Active Pages */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900">
                      2. Confirm Eligible Pages ({verifiedCount} selected)
                    </span>
                    <div className="space-x-3">
                      <button
                        type="button"
                        onClick={() => {
                          const all: Record<string, boolean> = {};
                          userPages.forEach((p) => {
                            all[p.id] = p.status === 'Work Active' || p.status === 'Approved';
                          });
                          setCheckedPages(all);
                        }}
                        className="text-violet-700 font-semibold hover:underline"
                      >
                        Select Active Only
                      </button>
                      <button
                        type="button"
                        onClick={() => setCheckedPages({})}
                        className="text-slate-500 hover:underline"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>

                  <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {userPages.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">
                        Creator has not uploaded any Facebook page links yet.
                      </div>
                    ) : (
                      userPages.map((pg) => {
                        const pageSubs = userWeekSubmissions.filter((s) => s.pageId === pg.id);
                        const approvedSubs = pageSubs.filter((s) => s.status === 'Approved').length;
                        const pageLogs = userWeekActivity.filter((r) => r.pageId === pg.id);
                        const wasDeactivatedMidWeek = pageLogs.some(
                          (r) =>
                            r.newStatus === 'Page Deactivated' ||
                            r.newStatus === 'Work Discontinued',
                        );
                        const isExpanded = expandedPageId === pg.id;

                        return (
                          <div key={pg.id} className="text-xs">
                            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50">
                              <label className="flex items-center gap-3 min-w-0 cursor-pointer flex-1">
                                <input
                                  type="checkbox"
                                  checked={Boolean(checkedPages[pg.id])}
                                  onChange={(e) =>
                                    setCheckedPages((prev) => ({
                                      ...prev,
                                      [pg.id]: e.target.checked,
                                    }))
                                  }
                                  className="w-4 h-4 accent-violet-700 rounded shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-mono text-slate-900 truncate">
                                    #{pg.slotIndex} — {pg.normalizedUrl}
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                                    <span>
                                      Proofs: <strong>{approvedSubs}</strong>/{pageSubs.length}
                                    </span>
                                    {wasDeactivatedMidWeek ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                                        <AlertTriangle className="w-3 h-3" />
                                        Mid-week drop
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </label>
                              <div className="flex items-center gap-2 shrink-0">
                                <StatusText status={pg.status} />
                                <button
                                  type="button"
                                  onClick={() => setExpandedPageId(isExpanded ? null : pg.id)}
                                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                                  title="Show 7-day proofs"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-4 h-4" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {isExpanded ? (
                              <div className="px-10 pb-3 pt-2 bg-slate-50 border-t border-slate-100 space-y-2 text-[11px]">
                                <div>
                                  <div className="font-semibold text-slate-700 mb-1">
                                    7-Day Proofs ({pageSubs.length})
                                  </div>
                                  {pageSubs.length === 0 ? (
                                    <div className="text-slate-500">No proofs submitted.</div>
                                  ) : (
                                    <div className="space-y-1">
                                      {pageSubs.map((s) => (
                                        <div
                                          key={s.id}
                                          className="flex items-center justify-between gap-2"
                                        >
                                          <span className="font-mono text-slate-600">
                                            {s.workDate}
                                          </span>
                                          <a
                                            href={s.proofUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="font-mono text-violet-700 hover:underline truncate flex-1"
                                          >
                                            {s.proofUrl}
                                          </a>
                                          <StatusText status={s.status} />
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                {pageLogs.length > 0 ? (
                                  <div>
                                    <div className="font-semibold text-slate-700 mb-1">
                                      Status Changes ({pageLogs.length})
                                    </div>
                                    <div className="space-y-1">
                                      {pageLogs.map((log) => (
                                        <div key={log.id} className="text-slate-600">
                                          <span className="font-mono">
                                            {formatTimestamp(log.createdAt)}
                                          </span>
                                          : {log.previousStatus} →{' '}
                                          <strong>{log.newStatus}</strong>
                                          {log.reason ? ` (${log.reason})` : ''}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Step 3: Auto Calculation & Release */}
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="text-xs font-bold text-slate-900">
                    3. Review Calculated Payout &amp; Credit
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <div>
                      <div className="text-xs text-slate-500">Creator Weekly Salary</div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-violet-700 mt-0.5">
                        {formatINR(previewSalary)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {verifiedCount} / {targetPlan.planPages} pages verified
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Referrer Affiliate Commission</div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                        {formatINR(previewCommission)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {targetUser.referredByUid
                          ? 'Auto-credited to direct referrer'
                          : 'No referrer linked'}
                      </div>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Optional remark or rejection note..."
                    className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />

                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      disabled={approving || rejecting || alreadyApprovedForWeek}
                      onClick={handleApproveAndCredit}
                      className="flex-1 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded-lg transition-colors"
                    >
                      {approving
                        ? 'Crediting Wallets...'
                        : alreadyApprovedForWeek
                          ? `Week ${weekKey} Already Credited`
                          : `Approve ${verifiedCount} Pages & Credit Wallets`}
                    </button>
                    {!alreadyApprovedForWeek ? (
                      <button
                        type="button"
                        disabled={approving || rejecting}
                        onClick={handleRejectVerification}
                        className="px-5 py-2.5 text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {rejecting ? 'Rejecting...' : 'Reject'}
                      </button>
                    ) : null}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Past Verification History */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-4">Week</th>
                  <th className="py-3 px-4">Creator</th>
                  <th className="py-3 px-4 text-right">Verified Pages</th>
                  <th className="py-3 px-4 text-right">Salary</th>
                  <th className="py-3 px-4 text-right">Affiliate</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.weeklyVerifications.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No weekly verification records yet.
                    </td>
                  </tr>
                ) : (
                  data.weeklyVerifications.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {v.weekKey}
                      </td>
                      <td className="py-3 px-4">
                        {v.userName}{' '}
                        <span className="font-mono text-slate-500">({v.userCode})</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {v.verifiedActivePages}/{v.planPages}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatINR(v.calculatedSalary)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatINR(v.calculatedCommission)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={v.status} />
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono tabular-nums">
                        {formatTimestamp(v.updatedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
