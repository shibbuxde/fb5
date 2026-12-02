import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Mail,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  Users,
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
  getPerLinkAmount,
  getTodayDateKey,
  round2,
} from '../../lib/utils';
import type {
  FacebookPageStatus,
  TrainingModuleItem,
} from '../../types';
import { LinkAmountStatus, StatusText } from '../CommonUI';
import {
  computeAdminGmailAnalytics,
  DAILY_ACTIVE_PAGE_THRESHOLD,
  isPageSubmittedToday,
} from './adminAnalytics';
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

export function VioletSubTabBar<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-violet-100/80 border border-violet-200/80 rounded-xl">
      {tabs.map((tab) => {
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${
              isActive
                ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-xs'
                : 'text-violet-900/80 hover:text-violet-950 hover:bg-white/60'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && tab.count > 0 ? (
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  isActive ? 'text-white/95' : 'text-pink-600'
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

// ==================== 1. ADMIN OVERVIEW (TODAY GMAIL SUMMARY + 50+ ACTIVE + VIOLET-PINK GRAPHS) ====================
export function AdminOverviewTab({
  data,
  onInspectUser,
}: {
  data: AdminDataset;
  onInspectUser?: (uid: string) => void;
}) {
  const { setAdminView } = useApp();
  const [subTab, setSubTab] = useState<'overview' | 'logs'>('overview');
  const [logSearch, setLogSearch] = useState('');

  const analytics = useMemo(() => computeAdminGmailAnalytics(data), [data]);

  const pendingTraining = data.trainingPurchases.filter((t) => t.status === 'pending').length;
  const pendingLinks = data.facebookPages.filter((p) => p.status === 'Pending Approval').length;
  const pendingWithdrawals = data.withdrawalRequests.filter(
    (w) => w.status !== 'Paid' && w.status !== 'Rejected',
  ).length;
  const totalPendingWork = pendingTraining + pendingLinks + pendingWithdrawals;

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

  return (
    <div className="space-y-6">
      {/* Vibrant Violet-Pink Hero Header */}
      <div className="rounded-2xl bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600 p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-white/85">
            Today: {analytics.todayKey} · Active User Rule: {DAILY_ACTIVE_PAGE_THRESHOLD}+ Pages / Day
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
            Admin Control Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-white/90 mt-1">
            Aaj kitne links submit hue, kis Gmail se hue, aur kitne users daily 50+ pages daal kar
            active work kar rahe hain.
          </p>
        </div>
        <div className="shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-white/15 backdrop-blur-xs rounded-xl border border-white/25">
            <button
              type="button"
              onClick={() => setSubTab('overview')}
              className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                subTab === 'overview' ? 'bg-white text-violet-800' : 'text-white hover:bg-white/10'
              }`}
            >
              Live Overview
            </button>
            <button
              type="button"
              onClick={() => setSubTab('logs')}
              className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                subTab === 'logs' ? 'bg-white text-violet-800' : 'text-white hover:bg-white/10'
              }`}
            >
              Logs ({data.activityLogs.length})
            </button>
          </div>
        </div>
      </div>

      {/* Top 4 Client-Priority KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setAdminView('work')}
          className="text-left bg-white border-2 border-violet-200 hover:border-violet-500 rounded-2xl p-5 shadow-xs transition-all"
        >
          <div className="flex items-center justify-between text-xs font-bold text-violet-700">
            <span>Aaj Submitted Links</span>
            <ArrowRight className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-slate-900 mt-2">
            {analytics.todayLinks.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            From <span className="font-bold text-violet-700">{analytics.submittingTodayRows.length}</span>{' '}
            Gmail(s) today · Total: {data.facebookPages.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setAdminView('work')}
          className="text-left bg-white border-2 border-pink-200 hover:border-pink-500 rounded-2xl p-5 shadow-xs transition-all"
        >
          <div className="flex items-center justify-between text-xs font-bold text-pink-600">
            <span>Active Users Today (50+)</span>
            <ArrowRight className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-pink-600 mt-2">
            {analytics.activeUsersToday.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Strictly daily &ge; {DAILY_ACTIVE_PAGE_THRESHOLD} pages submitted
          </div>
        </button>

        <button
          type="button"
          onClick={() => setAdminView('salary-affiliate')}
          className="text-left bg-white border-2 border-fuchsia-200 hover:border-fuchsia-500 rounded-2xl p-5 shadow-xs transition-all"
        >
          <div className="flex items-center justify-between text-xs font-bold text-fuchsia-700">
            <span>Total Gmails &amp; Referrals</span>
            <ArrowRight className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-slate-900 mt-2">
            {data.users.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            <span className="font-bold text-fuchsia-700">{analytics.totalReferralsCount}</span>{' '}
            Gmail(s) joined via referral
          </div>
        </button>

        <button
          type="button"
          onClick={() => setAdminView('wallet-payouts')}
          className="text-left bg-white border-2 border-violet-200 hover:border-pink-500 rounded-2xl p-5 shadow-xs transition-all"
        >
          <div className="flex items-center justify-between text-xs font-bold text-violet-700">
            <span>Pending Approvals</span>
            <ArrowRight className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-violet-700 mt-2">
            {totalPendingWork}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {pendingTraining} Payments · {pendingLinks} Links · {pendingWithdrawals} Payouts
          </div>
        </button>
      </div>

      {subTab === 'overview' ? (
        <div className="space-y-6">
          {/* Today's Submissions by Gmail Live Table */}
          <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-gradient-to-r from-violet-50 to-pink-50 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Aaj Kis Gmail Se Kitne Links Submit Hue (Daily 50+ Active Tracker)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Har Gmail ka aaj ka count, baaki dinon ka count, aur Active (50+/day) status.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdminView('work')}
                className="px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:from-violet-700 hover:to-pink-700 rounded-xl whitespace-nowrap"
              >
                Inspect All Links &amp; Gmails →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-violet-50/50 border-b border-violet-100 font-bold text-violet-950">
                    <th className="py-3 px-4">Gmail Account</th>
                    <th className="py-3 px-4 text-right">Aaj Submitted</th>
                    <th className="py-3 px-4">Daily 50 Progress</th>
                    <th className="py-3 px-4 text-right">Baaki Din (Earlier)</th>
                    <th className="py-3 px-4 text-right">Total Links</th>
                    <th className="py-3 px-4">Active Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-50">
                  {analytics.gmailRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No users registered yet.
                      </td>
                    </tr>
                  ) : (
                    analytics.gmailRows.slice(0, 12).map((row) => {
                      const pct = Math.min(
                        100,
                        Math.round((row.todayCount / DAILY_ACTIVE_PAGE_THRESHOLD) * 100),
                      );
                      return (
                        <tr key={row.user.uid} className="hover:bg-violet-50/40">
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => onInspectUser?.(row.user.uid)}
                              className="text-left group"
                            >
                              <div className="font-bold text-violet-900 group-hover:text-fuchsia-600 group-hover:underline flex items-center gap-1.5">
                                <Mail className="w-3.5 h-3.5 text-pink-600 shrink-0" />
                                <span>{row.email}</span>
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {row.user.fullName} · <span className="font-mono">{row.user.userCode}</span>
                              </div>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-extrabold text-sm text-pink-600">
                            {row.todayCount}
                          </td>
                          <td className="py-3 px-4 min-w-[140px]">
                            <div className="flex items-center justify-between text-[10px] font-mono font-bold text-slate-600 mb-1">
                              <span>
                                {row.todayCount} / {DAILY_ACTIVE_PAGE_THRESHOLD}
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <div className="h-2 bg-violet-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  row.isActiveToday
                                    ? 'bg-emerald-500'
                                    : 'bg-gradient-to-r from-violet-600 to-pink-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {row.earlierCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                            {row.totalCount}
                          </td>
                          <td className="py-3 px-4">
                            {row.isActiveToday ? (
                              <StatusText status="Active (50+)" />
                            ) : (
                              <span className="text-xs font-semibold text-slate-500">
                                Below 50 ({row.todayCount}/50)
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Visual Violet-Pink Graphs */}
          <AdminOverviewCharts data={data} onNavigate={(view) => setAdminView(view)} />
        </div>
      ) : (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-violet-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-extrabold text-slate-900">
              Admin Activity Logs ({filteredLogs.length})
            </h2>
            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-violet-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search action or admin..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-violet-50/50 border border-violet-200 rounded-lg"
              />
            </div>
          </div>
          <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-violet-50/60 border-b border-violet-100 font-bold text-violet-950">
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Admin</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      No activity logs found.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.slice(0, 60).map((log) => (
                    <tr key={log.id} className="hover:bg-violet-50/30">
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap font-mono tabular-nums">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-violet-800 font-medium">{log.adminEmail}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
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

// ==================== 2. LINKS & GMAILS (BY GMAIL TODAY/TOTAL + ALL LINKS WITH GMAIL + DUPLICATES + DAILY TASKS) ====================
export function AdminWorkTab({
  data,
  onInspectUser,
}: {
  data: AdminDataset;
  onInspectUser?: (uid: string) => void;
}) {
  const { userProfile, settings, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'by-gmail' | 'all-links' | 'duplicates' | 'daily'>('by-gmail');

  // Admin-editable per-link rate (e.g. ₹1.50 or ₹2)
  const perLinkRate = getPerLinkAmount(settings);
  const [rateDraft, setRateDraft] = useState(String(perLinkRate));
  const [savingRate, setSavingRate] = useState(false);

  // By Gmail filters
  const [gmailFilter, setGmailFilter] = useState<'ALL' | 'ACTIVE_50' | 'TODAY' | 'BELOW_50'>('ALL');
  const [gmailSearch, setGmailSearch] = useState('');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  // All links filters
  const [linkFilter, setLinkFilter] = useState<'TODAY' | 'PENDING' | 'ACTIVE' | 'REJECTED' | 'ALL'>('ALL');
  const [linkSearch, setLinkSearch] = useState('');
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  // Daily proofs & task publisher
  const [subFilter, setSubFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [insTitle, setInsTitle] = useState('');
  const [insDate, setInsDate] = useState(getTodayDateKey());
  const [insVideoUrl, setInsVideoUrl] = useState('');
  const [insDesc, setInsDesc] = useState('');
  const [insGuide, setInsGuide] = useState('');
  const [publishingIns, setPublishingIns] = useState(false);
  const [subReasons, setSubReasons] = useState<Record<string, string>>({});

  // Duplicate checker
  const [lookupUrl, setLookupUrl] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');

  React.useEffect(() => {
    setRateDraft(String(perLinkRate));
  }, [perLinkRate]);

  const analytics = useMemo(() => computeAdminGmailAnalytics(data), [data]);

  const filteredGmails = useMemo(() => {
    return analytics.gmailRows.filter((row) => {
      if (gmailFilter === 'ACTIVE_50' && !row.isActiveToday) return false;
      if (gmailFilter === 'TODAY' && row.todayCount === 0) return false;
      if (gmailFilter === 'BELOW_50' && row.isActiveToday) return false;
      if (gmailSearch.trim()) {
        const q = gmailSearch.toLowerCase();
        return (
          row.email.toLowerCase().includes(q) ||
          row.user.fullName.toLowerCase().includes(q) ||
          row.user.userCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [analytics.gmailRows, gmailFilter, gmailSearch]);

  const filteredPages = useMemo(() => {
    return data.facebookPages.filter((p) => {
      const ownerEmail = analytics.userMap.get(p.userId)?.email || '';
      if (linkFilter === 'TODAY' && !isPageSubmittedToday(p, analytics.todayKey)) return false;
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
          ownerEmail.toLowerCase().includes(q) ||
          p.userCode.toLowerCase().includes(q) ||
          (p.userName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.facebookPages, analytics.userMap, analytics.todayKey, linkFilter, linkSearch]);

  const lookupResult = useMemo(() => {
    if (!lookupUrl.trim()) return null;
    const parsed = canonicalizeFacebookUrl(lookupUrl);
    if (!parsed.valid) return { error: parsed.error };
    const found = data.globalFacebookPages.find((g) => g.canonicalKey === parsed.canonicalKey);
    const ownerEmail = found ? analytics.userMap.get(found.ownerUserId)?.email : undefined;
    return { parsed, found, ownerEmail };
  }, [lookupUrl, data.globalFacebookPages, analytics.userMap]);

  const filteredGlobalPages = useMemo(() => {
    if (!globalSearch.trim()) return data.globalFacebookPages;
    const q = globalSearch.toLowerCase();
    return data.globalFacebookPages.filter((g) => {
      const email = analytics.userMap.get(g.ownerUserId)?.email || '';
      return (
        g.normalizedUrl.toLowerCase().includes(q) ||
        g.rawUrl.toLowerCase().includes(q) ||
        email.toLowerCase().includes(q) ||
        g.ownerUserCode.toLowerCase().includes(q) ||
        (g.ownerName || '').toLowerCase().includes(q)
      );
    });
  }, [data.globalFacebookPages, globalSearch, analytics.userMap]);

  if (!userProfile) return null;

  const pendingPagesCount = data.facebookPages.filter((p) => p.status === 'Pending Approval').length;
  const pendingPlans = data.planPurchases.filter((p) => p.paymentStatus === 'pending');
  const pendingSubsCount = data.dailySubmissions.filter(
    (s) => s.status === 'Task Submitted' || s.status === 'Pending Verification',
  ).length;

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
      pushToast('success', 'Daily Video Published', `Sent to ${activeUserIds.length} user(s).`);
    } catch (err) {
      pushToast('error', 'Publish Failed', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setPublishingIns(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Links &amp; Gmails Tracker
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Kon se link par kon sa Gmail submit hua, aaj kitna submit hua, aur 50+/day Active Users.
          </p>
        </div>
        <VioletSubTabBar
          tabs={[
            { id: 'by-gmail', label: 'By Gmail (Today & Total)', count: analytics.submittingTodayRows.length },
            { id: 'all-links', label: 'All Links (With Gmail)', count: pendingPagesCount },
            { id: 'duplicates', label: 'Duplicate Checker', count: data.globalFacebookPages.length },
            { id: 'daily', label: 'Daily Video Tasks', count: pendingSubsCount },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* Admin Live Control: Per-Link Amount (₹1.50 / ₹2 / custom) shown next to EVERY user link box */}
      <div className="bg-white border-2 border-violet-200 rounded-2xl p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="text-xs font-extrabold text-violet-900">
            Per-Link Amount Control (Shown Beside Every User Link Box)
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Yahan se ₹1.50, ₹2, ya koi bhi rate set karein — sabhi users ke link paste boxes aur
            submitted links ke samne turant update ho jayega.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {[1.5, 2, 2.5, 3].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setRateDraft(String(preset))}
              className={`px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border transition-colors ${
                Number(rateDraft) === preset
                  ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white border-transparent'
                  : 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100'
              }`}
            >
              {formatINR(preset)}
            </button>
          ))}
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-slate-500">₹</span>
            <input
              type="number"
              min={0}
              max={10000}
              step="0.5"
              value={rateDraft}
              onChange={(e) => setRateDraft(e.target.value)}
              className="w-20 px-2.5 py-1.5 text-xs font-mono font-extrabold bg-white border-2 border-violet-200 rounded-lg focus:outline-none focus:border-pink-500"
            />
            <button
              type="button"
              disabled={savingRate}
              onClick={async () => {
                const parsed = Math.max(0, Math.min(10000, round2(Number(rateDraft) || 0)));
                setSavingRate(true);
                try {
                  await adminSaveSettings(userProfile, {
                    ...settings,
                    perLinkAmount: parsed,
                  });
                  pushToast(
                    'success',
                    `Per-Link Rate Updated to ${formatINR(parsed)}`,
                    'All user link boxes & lists updated live.',
                  );
                } catch (err) {
                  pushToast(
                    'error',
                    'Save Failed',
                    err instanceof Error ? err.message : 'Could not update rate.',
                  );
                } finally {
                  setSavingRate(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingRate ? 'Saving...' : 'Save Rate'}
            </button>
          </div>
        </div>
      </div>

      {/* Pending Plan Payments Banner */}
      {pendingPlans.length > 0 ? (
        <div className="bg-white border-2 border-pink-300 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-3 bg-pink-50 border-b border-pink-200 text-xs font-extrabold text-pink-900">
            Pending Plan Payments ({pendingPlans.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <tbody className="divide-y divide-pink-100">
                {pendingPlans.map((p) => {
                  const uEmail = analytics.userMap.get(p.userId)?.email || p.userCode;
                  return (
                    <tr key={p.id}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{p.userName}</div>
                        <div className="text-[11px] text-violet-700 font-medium">{uEmail}</div>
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
                          className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminVerifyPlanPurchase(userProfile, p, 'rejected', 'Not verified');
                            pushToast('info', 'Plan Rejected', `${p.userName} notified.`);
                          }}
                          className="px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
                        >
                          Reject
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* SUB-TAB 1: BY GMAIL (TODAY VS EARLIER + STRICT 50+ ACTIVE RULE + EXPANDABLE LINKS) */}
      {subTab === 'by-gmail' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 bg-gradient-to-r from-violet-50 to-pink-50 border-b border-violet-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `All Gmails (${analytics.gmailRows.length})` },
                  { id: 'ACTIVE_50', label: `Active 50+ Today (${analytics.activeUsersToday.length})` },
                  { id: 'TODAY', label: `Submitted Today (${analytics.submittingTodayRows.length})` },
                  {
                    id: 'BELOW_50',
                    label: `Below 50 (${analytics.gmailRows.length - analytics.activeUsersToday.length})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setGmailFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                    gmailFilter === f.id
                      ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                      : 'bg-white text-violet-900 border border-violet-200 hover:bg-violet-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative md:w-64">
              <Search className="w-3.5 h-3.5 text-violet-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={gmailSearch}
                onChange={(e) => setGmailSearch(e.target.value)}
                placeholder="Search Gmail or name..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
              />
            </div>
          </div>

          <div className="divide-y divide-violet-100">
            {filteredGmails.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No Gmail accounts match this filter.
              </div>
            ) : (
              filteredGmails.map((row) => {
                const isExpanded = expandedUid === row.user.uid;
                const pct = Math.min(
                  100,
                  Math.round((row.todayCount / DAILY_ACTIVE_PAGE_THRESHOLD) * 100),
                );
                return (
                  <div key={row.user.uid} className="p-4 sm:p-5 hover:bg-violet-50/20">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Mail className="w-4 h-4 text-pink-600 shrink-0" />
                          <button
                            type="button"
                            onClick={() => onInspectUser?.(row.user.uid)}
                            className="text-sm font-extrabold text-violet-950 hover:text-fuchsia-600 hover:underline break-all text-left"
                          >
                            {row.email}
                          </button>
                          {row.isActiveToday ? (
                            <StatusText status="Active (50+ Today)" />
                          ) : (
                            <span className="text-xs font-semibold text-slate-500">
                              Below 50 ({row.todayCount}/50 today)
                            </span>
                          )}
                          {onInspectUser ? (
                            <button
                              type="button"
                              onClick={() => onInspectUser(row.user.uid)}
                              className="px-2 py-0.5 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md"
                            >
                              Full Profile &amp; Refs →
                            </button>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>
                            {row.user.fullName} · <span className="font-mono">{row.user.userCode}</span> ·
                            Plan: {row.user.activePlanPages ? `${row.user.activePlanPages} Pages` : 'None'}
                          </span>
                          {row.user.assignedPageName ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
                              Assigned Name: {row.user.assignedPageName}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 shrink-0">
                        <div className="w-36">
                          <div className="flex items-center justify-between text-[11px] font-mono font-bold mb-1">
                            <span className="text-pink-600">Today: {row.todayCount}</span>
                            <span className="text-slate-500">{pct}%</span>
                          </div>
                          <div className="h-2 bg-violet-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.isActiveToday
                                  ? 'bg-emerald-500'
                                  : 'bg-gradient-to-r from-violet-600 to-pink-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="text-right text-xs">
                          <div className="font-mono font-bold text-slate-900">
                            Total: {row.totalCount}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Earlier: {row.earlierCount} · Pending: {row.pendingCount}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setExpandedUid(isExpanded ? null : row.user.uid)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-xl whitespace-nowrap"
                        >
                          <span>Links ({row.pages.length})</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Submitted Links for this Gmail */}
                    {isExpanded ? (
                      <div className="mt-4 pt-3 border-t border-violet-100">
                        {row.pages.length === 0 ? (
                          <div className="text-xs text-slate-500 py-2">
                            Is Gmail se abhi koi Facebook page link submit nahi hua hai.
                          </div>
                        ) : (
                          <div className="max-h-72 overflow-y-auto border border-violet-100 rounded-xl divide-y divide-violet-50">
                            {row.pages.map((pg) => {
                              const submittedToday = isPageSubmittedToday(pg, analytics.todayKey);
                              return (
                                <div
                                  key={pg.id}
                                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-white"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="font-mono font-bold text-violet-700 shrink-0">
                                      #{pg.slotIndex}
                                    </span>
                                    <a
                                      href={pg.rawUrl.startsWith('http') ? pg.rawUrl : `https://${pg.rawUrl}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-mono text-slate-800 hover:text-pink-600 hover:underline truncate inline-flex items-center gap-1"
                                    >
                                      <span className="truncate">{pg.normalizedUrl}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </a>
                                    {submittedToday ? (
                                      <span className="text-[10px] font-extrabold text-pink-700 bg-pink-50 border border-pink-200 px-1.5 py-0.5 rounded">
                                        TODAY
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <LinkAmountStatus amount={perLinkRate} status={pg.status} compact />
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
                                            pushToast('success', 'Link Approved', pg.normalizedUrl);
                                          }}
                                          className="px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                                        >
                                          Approve
                                        </button>
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await adminUpdateFacebookPageStatus(
                                              userProfile,
                                              pg,
                                              'Rejected',
                                              'Did not meet guidelines',
                                            );
                                            pushToast('info', 'Link Rejected', pg.normalizedUrl);
                                          }}
                                          className="px-2.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-md"
                                        >
                                          Reject
                                        </button>
                                      </>
                                    ) : null}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {/* SUB-TAB 2: ALL SUBMITTED LINKS WITH EXACT SUBMITTING GMAIL */}
      {subTab === 'all-links' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 bg-gradient-to-r from-violet-50 to-pink-50 border-b border-violet-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'TODAY', label: `Aaj (${analytics.todayLinks.length})` },
                  { id: 'PENDING', label: `Pending (${pendingPagesCount})` },
                  { id: 'ACTIVE', label: 'Approved / Active' },
                  { id: 'REJECTED', label: 'Rejected' },
                  { id: 'ALL', label: `All (${data.facebookPages.length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLinkFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                    linkFilter === f.id
                      ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                      : 'bg-white text-violet-900 border border-violet-200 hover:bg-violet-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative md:w-72">
              <Search className="w-3.5 h-3.5 text-violet-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
                placeholder="Search Facebook link or Gmail..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-violet-50/50 border-b border-violet-100 font-bold text-violet-950">
                  <th className="py-3 px-4">Facebook Page Link</th>
                  <th className="py-3 px-4">Submitted By Gmail</th>
                  <th className="py-3 px-4">Submitted On</th>
                  <th className="py-3 px-4">Amount &amp; Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {filteredPages.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      No Facebook page links match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredPages.map((pg) => {
                    const owner = analytics.userMap.get(pg.userId);
                    const isToday = isPageSubmittedToday(pg, analytics.todayKey);
                    return (
                      <tr key={pg.id} className="hover:bg-violet-50/30">
                        <td className="py-3 px-4 max-w-xs">
                          <a
                            href={pg.rawUrl.startsWith('http') ? pg.rawUrl : `https://${pg.rawUrl}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono font-bold text-violet-700 hover:text-pink-600 hover:underline max-w-full"
                          >
                            <span className="truncate">{pg.normalizedUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <div className="text-[11px] font-mono text-slate-500">
                            Slot #{pg.slotIndex} / {pg.planPages} Pages
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-pink-700">{owner?.email || pg.userCode}</div>
                          <div className="text-[11px] text-slate-500">
                            {owner?.fullName || pg.userName} ({pg.userCode})
                          </div>
                          {owner?.assignedPageName ? (
                            <div className="mt-1 inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
                              Name: {owner.assignedPageName}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono text-slate-700">
                            {formatTimestamp(pg.createdAt)}
                          </div>
                          {isToday ? (
                            <span className="text-[10px] font-extrabold text-pink-600">
                              Submitted Today
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <LinkAmountStatus amount={perLinkRate} status={pg.status} compact />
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
                                    pushToast('success', 'Link Approved', pg.normalizedUrl);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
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
                                  placeholder="Reason"
                                  className="px-2 py-1.5 text-xs border border-violet-200 rounded-lg w-24"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminUpdateFacebookPageStatus(
                                      userProfile,
                                      pg,
                                      'Rejected',
                                      rejectReasons[pg.id] || 'Did not meet guidelines',
                                    );
                                    pushToast('info', 'Link Rejected', pg.normalizedUrl);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg whitespace-nowrap"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Reject
                                </button>
                              </>
                            ) : (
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
                                  pushToast('success', 'Status Updated', `Slot #${pg.slotIndex} → ${nextStatus}`);
                                }}
                                className="px-2.5 py-1.5 text-xs font-bold bg-white border border-violet-200 rounded-lg"
                              >
                                {PAGE_STATUS_OPTIONS.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* SUB-TAB 3: DUPLICATE CHECKER SHOWING OWNER GMAIL */}
      {subTab === 'duplicates' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl p-6 shadow-xs space-y-5">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Facebook Link Duplicate Checker (Owner Gmail Lookup)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Koi bhi Facebook link paste karein aur turant dekhein kis Gmail ne wo link submit kiya hai.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={lookupUrl}
              onChange={(e) => setLookupUrl(e.target.value)}
              placeholder="Paste Facebook URL (e.g. https://www.facebook.com/pagename)"
              className="flex-1 px-3.5 py-2.5 text-xs font-mono bg-violet-50/40 border border-violet-200 rounded-xl"
            />
            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-violet-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Filter by link or Gmail..."
                className="w-full pl-8 pr-3 py-2.5 text-xs bg-white border border-violet-200 rounded-xl"
              />
            </div>
          </div>

          {lookupResult ? (
            'error' in lookupResult ? (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                {lookupResult.error}
              </div>
            ) : lookupResult.found ? (
              <div className="text-xs bg-pink-50 border-2 border-pink-200 rounded-xl p-4 text-pink-950">
                <span className="font-extrabold">Already Registered:</span>{' '}
                <span className="font-mono font-bold">{lookupResult.parsed.normalizedUrl}</span> belongs
                to Gmail{' '}
                <span className="font-extrabold text-violet-800">
                  {lookupResult.ownerEmail || lookupResult.found.ownerUserCode}
                </span>{' '}
                ({lookupResult.found.ownerName || lookupResult.found.ownerUserCode}) —{' '}
                {formatTimestamp(lookupResult.found.createdAt)}.
              </div>
            ) : (
              <div className="text-xs bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-emerald-800 font-bold">
                Available — <span className="font-mono">{lookupResult.parsed.normalizedUrl}</span> is
                not submitted by any Gmail yet.
              </div>
            )
          ) : null}

          <div className="border border-violet-100 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-violet-50/60 border-b border-violet-100 font-bold text-violet-950">
                    <th className="py-3 px-4">Facebook Page URL</th>
                    <th className="py-3 px-4">Owner Gmail</th>
                    <th className="py-3 px-4">Registered On</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-50">
                  {filteredGlobalPages.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-slate-500">
                        No registered Facebook pages match your search.
                      </td>
                    </tr>
                  ) : (
                    filteredGlobalPages.map((g) => {
                      const ownerEmail = analytics.userMap.get(g.ownerUserId)?.email;
                      return (
                        <tr key={g.canonicalKey} className="hover:bg-violet-50/30">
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
                            <div className="font-bold text-pink-700">
                              {ownerEmail || g.ownerUserCode}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {g.ownerName || g.ownerUserCode}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap font-mono tabular-nums">
                            {formatTimestamp(g.createdAt)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* SUB-TAB 4: DAILY VIDEO TASKS */}
      {subTab === 'daily' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handlePublishInstruction}
            className="lg:col-span-5 bg-white border-2 border-violet-100 rounded-2xl p-5 shadow-xs space-y-4"
          >
            <h2 className="text-sm font-extrabold text-slate-900">Publish Daily Reference Video</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Task Title *</label>
                <input
                  type="text"
                  required
                  value={insTitle}
                  onChange={(e) => setInsTitle(e.target.value)}
                  placeholder="e.g., Today's Official Video"
                  className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={insDate}
                    onChange={(e) => setInsDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-violet-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Video Link</label>
                  <input
                    type="url"
                    value={insVideoUrl}
                    onChange={(e) => setInsVideoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-violet-200 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Instructions *</label>
                <textarea
                  rows={3}
                  required
                  value={insDesc}
                  onChange={(e) => setInsDesc(e.target.value)}
                  placeholder="Caption, upload rules, notes..."
                  className="w-full p-2.5 text-xs bg-white border border-violet-200 rounded-xl"
                />
              </div>
              <button
                type="submit"
                disabled={publishingIns}
                className="w-full py-2.5 text-xs font-extrabold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:from-violet-700 hover:to-pink-700 disabled:opacity-50 rounded-xl"
              >
                {publishingIns ? 'Publishing...' : 'Publish Video Task'}
              </button>
            </div>

            {data.dailyInstructions.length > 0 ? (
              <div className="pt-4 border-t border-violet-100 space-y-2">
                <div className="text-xs font-bold text-slate-700">
                  Published ({data.dailyInstructions.length})
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-violet-50 border border-violet-100 rounded-xl">
                  {data.dailyInstructions.map((ins) => (
                    <div key={ins.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{ins.title}</div>
                        <div className="text-[11px] font-mono text-slate-500">{ins.taskDate}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDeleteDailyInstruction(userProfile, ins.id, ins.title);
                          pushToast('info', 'Task Deleted', ins.title);
                        }}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </form>

          <div className="lg:col-span-7 bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-gradient-to-r from-violet-50 to-pink-50 border-b border-violet-100 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">Creator Video Proofs</h2>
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
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg ${
                      subFilter === f.id
                        ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-violet-50/50 border-b border-violet-100 font-bold text-violet-950">
                    <th className="py-3 px-4">Gmail / Date</th>
                    <th className="py-3 px-4">Proof Link</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-50">
                  {filteredSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-500">
                        No video proofs in this view.
                      </td>
                    </tr>
                  ) : (
                    filteredSubmissions.map((sub) => {
                      const uEmail = analytics.userMap.get(sub.userId)?.email;
                      return (
                        <tr key={sub.id} className="hover:bg-violet-50/30">
                          <td className="py-3 px-4">
                            <div className="font-bold text-violet-900">{uEmail || sub.userCode}</div>
                            <div className="font-mono text-[11px] text-slate-500">{sub.workDate}</div>
                          </td>
                          <td className="py-3 px-4 max-w-[180px]">
                            <a
                              href={sub.proofUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-pink-600 hover:underline"
                            >
                              <span>Open Video</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </td>
                          <td className="py-3 px-4">
                            <StatusText status={sub.status} />
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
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
                                    pushToast('success', 'Proof Approved', uEmail || sub.userCode);
                                  }}
                                  className="px-2.5 py-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                                >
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
                                    className="px-2 py-1 text-xs border border-violet-200 rounded-lg w-20"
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
                                        subReasons[sub.id] || 'Rejected',
                                      );
                                      pushToast('info', 'Proof Rejected', 'User notified.');
                                    }}
                                    className="px-2.5 py-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
                                  >
                                    Reject
                                  </button>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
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

// ==================== 3. EMBEDDABLE TRAINING PAYMENTS & VIDEO EDITOR ====================
export function AdminTrainingPaymentsSection({ data }: { data: AdminDataset }) {
  const { userProfile, pushToast } = useApp();
  const [viewMode, setViewMode] = useState<'payments' | 'users'>('payments');
  const [payFilter, setPayFilter] = useState<'pending' | 'verified' | 'rejected' | 'all'>('pending');
  const [userSearch, setUserSearch] = useState('');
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-violet-200 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('payments')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg ${
              viewMode === 'payments'
                ? 'bg-violet-600 text-white'
                : 'text-slate-600 hover:text-violet-800'
            }`}
          >
            UTR Payments ({pendingPayments.length} pending)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('users')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg ${
              viewMode === 'users'
                ? 'bg-violet-600 text-white'
                : 'text-slate-600 hover:text-violet-800'
            }`}
          >
            Manual User Access ({data.users.length})
          </button>
        </div>
      </div>

      {viewMode === 'payments' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-gradient-to-r from-violet-50 to-pink-50 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(['pending', 'verified', 'rejected', 'all'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPayFilter(st)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg capitalize ${
                    payFilter === st
                      ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                      : 'bg-white text-violet-900 border border-violet-200'
                  }`}
                >
                  {st}
                  {st === 'pending' && pendingPayments.length > 0
                    ? ` (${pendingPayments.length})`
                    : ''}
                </button>
              ))}
            </div>
            <div className="text-xs font-mono text-slate-500">
              {filteredPayments.length} / {data.trainingPurchases.length}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-violet-50/50 border-b border-violet-100 font-bold text-violet-950">
                  <th className="py-3 px-4">Gmail / User</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">UTR &amp; Receipt</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      No payments in this filter.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-violet-50/30">
                      <td className="py-3 px-4">
                        <div className="font-bold text-violet-900">{p.userEmail}</div>
                        <div className="text-[11px] text-slate-500">
                          {p.userName} · <span className="font-mono">{p.userCode}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-extrabold text-slate-900">
                        {formatINR(p.amount)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-800">{p.utrNumber}</div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span>{formatTimestamp(p.createdAt)}</span>
                          {p.receiptUrl ? (
                            <a
                              href={p.receiptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-pink-600 font-bold hover:underline"
                            >
                              Receipt
                              <ExternalLink className="w-3 h-3" />
                            </a>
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
                              placeholder="Note"
                              className="px-2.5 py-1.5 text-xs bg-white border border-violet-200 rounded-lg w-32"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await adminVerifyTrainingPayment(
                                  userProfile,
                                  p,
                                  'verified',
                                  notes[p.id] || 'Verified',
                                );
                                pushToast('success', 'Payment Verified', `${p.userEmail} activated!`);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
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
                                pushToast('info', 'Payment Rejected', `${p.userEmail} notified.`);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg whitespace-nowrap"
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
      ) : (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 bg-gradient-to-r from-violet-50 to-pink-50 border-b border-violet-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-extrabold text-slate-900">
              All Users Payment Access ({filteredUsers.length})
            </h2>
            <div className="relative sm:w-64">
              <Search className="w-3.5 h-3.5 text-violet-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search Gmail or name..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-violet-50/50 border-b border-violet-100 font-bold text-violet-950">
                  <th className="py-3 px-4">Gmail</th>
                  <th className="py-3 px-4">Name &amp; ID</th>
                  <th className="py-3 px-4">Payment Status</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4 text-right">Toggle Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {filteredUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-violet-50/30">
                    <td className="py-3 px-4 font-bold text-violet-900">{u.email}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{u.fullName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{u.userCode}</div>
                      {u.assignedPageName ? (
                        <div className="mt-1 inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
                          Assigned: {u.assignedPageName}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={u.trainingVerified ? 'Verified' : u.trainingStatus} />
                    </td>
                    <td className="py-3 px-4 font-mono">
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
                            u.email,
                          );
                        }}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap ${
                          u.trainingVerified
                            ? 'text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100'
                            : 'text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:from-violet-700 hover:to-pink-700'
                        }`}
                      >
                        {u.trainingVerified ? 'Revoke' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== 4. EMBEDDABLE TRAINING VIDEO & PRICE EDITOR ====================
export function AdminTrainingEditorSection() {
  const { userProfile, settings, pushToast } = useApp();
  const [title, setTitle] = useState(settings.trainingTitle);
  const [price, setPrice] = useState(String(settings.trainingPrice));
  const [description, setDescription] = useState(settings.trainingDescription);
  const [thumbnailUrl, setThumbnailUrl] = useState(settings.trainingThumbnailUrl);
  const [modules, setModules] = useState<TrainingModuleItem[]>(settings.trainingContentModules);
  const [saving, setSaving] = useState(false);

  if (!userProfile) return null;

  const handleThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 960, 0.78);
      setThumbnailUrl(compressed);
      pushToast('info', 'Thumbnail Ready', 'Click Save Training Videos to publish.');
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
        trainingThumbnailUrl: thumbnailUrl,
        trainingContentModules: modules.slice(0, 30),
      });
      pushToast('success', 'Training Price & Videos Saved!', 'Live immediately for all users.');
    } catch (err) {
      pushToast('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSaveTraining}
      className="bg-white border-2 border-violet-100 rounded-2xl p-6 shadow-xs space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-violet-100">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Training Price &amp; Video Lessons
          </h2>
          <p className="text-xs text-slate-500">
            Update one-time payment price and manage videos shown in the user Training Video section.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:from-violet-700 hover:to-pink-700 disabled:opacity-50 rounded-xl"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Training Videos'}
        </button>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-3">
          <div className="aspect-video rounded-xl overflow-hidden border border-violet-200 bg-violet-50">
            <img
              src={thumbnailUrl || DEFAULT_TRAINING_BANNER}
              alt="Training thumbnail"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-violet-800 bg-violet-50 border border-violet-200 hover:bg-violet-100 rounded-lg cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Change Thumbnail
            <input type="file" accept="image/*" onChange={handleThumbUpload} className="hidden" />
          </label>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Training Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Payment Price (₹)
              </label>
              <input
                type="number"
                min={0}
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono font-extrabold text-pink-600 bg-white border border-violet-200 rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-3 text-xs bg-white border border-violet-200 rounded-xl"
            />
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-violet-100 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900">
            Training Video List ({modules.length})
          </h3>
          <button
            type="button"
            onClick={() =>
              setModules((prev) => [
                ...prev,
                {
                  id: `mod-${Date.now()}`,
                  title: 'New Training Video',
                  duration: '10 min',
                  summary: 'Step-by-step video guide',
                  videoUrl: '',
                },
              ])
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-pink-700 bg-pink-50 hover:bg-pink-100 border border-pink-200 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Video
          </button>
        </div>

        <div className="space-y-2.5">
          {modules.map((mod, i) => (
            <div
              key={mod.id}
              className="grid md:grid-cols-12 gap-2 bg-violet-50/40 border border-violet-100 rounded-xl p-3"
            >
              <input
                type="text"
                value={mod.title}
                onChange={(e) =>
                  setModules((prev) =>
                    prev.map((m, idx) => (idx === i ? { ...m, title: e.target.value } : m)),
                  )
                }
                placeholder="Video Title"
                className="md:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
              />
              <input
                type="text"
                value={mod.duration}
                onChange={(e) =>
                  setModules((prev) =>
                    prev.map((m, idx) => (idx === i ? { ...m, duration: e.target.value } : m)),
                  )
                }
                placeholder="10 min"
                className="md:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
              />
              <input
                type="url"
                value={mod.videoUrl}
                onChange={(e) =>
                  setModules((prev) =>
                    prev.map((m, idx) => (idx === i ? { ...m, videoUrl: e.target.value } : m)),
                  )
                }
                placeholder="YouTube / Drive Video URL"
                className="md:col-span-5 px-2.5 py-1.5 text-xs font-mono bg-white border border-violet-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() => setModules((prev) => prev.filter((_, idx) => idx !== i))}
                className="md:col-span-1 flex items-center justify-center text-rose-600 hover:bg-rose-50 rounded-lg"
                title="Remove video"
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
                placeholder="Short summary"
                className="md:col-span-12 px-2.5 py-1.5 text-xs bg-white border border-violet-200 rounded-lg"
              />
            </div>
          ))}
        </div>
      </div>
    </form>
  );
}

// ==================== 5. 7TH-DAY AUDIT (CLEAN EMBEDDABLE WORKSPACE) ====================
export function AdminWeeklyVerificationTab({ data }: { data: AdminDataset }) {
  const { userProfile, settings, pushToast } = useApp();
  const [creatorSearch, setCreatorSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [weekKey, setWeekKey] = useState(getCurrentWeekKey());
  const [checkedPages, setCheckedPages] = useState<Record<string, boolean>>({});
  const [adminNotes, setAdminNotes] = useState('');
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const userMap = useMemo(() => new Map(data.users.map((u) => [u.uid, u])), [data.users]);

  const eligiblePlans = useMemo(() => {
    const base = data.planPurchases.filter((p) => p.paymentStatus === 'approved');
    if (!creatorSearch.trim()) return base;
    const q = creatorSearch.toLowerCase();
    return base.filter((p) => {
      const email = userMap.get(p.userId)?.email || '';
      return (
        email.toLowerCase().includes(q) ||
        (p.userName || '').toLowerCase().includes(q) ||
        p.userCode.toLowerCase().includes(q)
      );
    });
  }, [data.planPurchases, creatorSearch, userMap]);

  if (!userProfile) return null;

  const targetUser = userMap.get(selectedUserId) || null;
  const targetPlan =
    data.planPurchases.find((p) => p.paymentStatus === 'approved' && p.userId === selectedUserId) ||
    null;

  const userPages = targetPlan
    ? data.facebookPages
        .filter((p) => p.userId === selectedUserId && p.planPurchaseId === targetPlan.id)
        .sort((a, b) => a.slotIndex - b.slotIndex)
    : [];

  const selectUserForAudit = (uid: string) => {
    setSelectedUserId(uid);
    const plan = data.planPurchases.find((p) => p.paymentStatus === 'approved' && p.userId === uid);
    const pages = plan
      ? data.facebookPages.filter((p) => p.userId === uid && p.planPurchaseId === plan.id)
      : [];
    const initialMap: Record<string, boolean> = {};
    pages.forEach((p) => {
      initialMap[p.id] = p.status === 'Work Active' || p.status === 'Approved';
    });
    setCheckedPages(initialMap);
  };

  const verifiedCount = userPages.filter((p) => checkedPages[p.id]).length;
  const deactivatedCount = userPages.filter(
    (p) => p.status === 'Page Deactivated' || p.status === 'Work Discontinued',
  ).length;
  const rejectedPagesCount = userPages.filter((p) => p.status === 'Rejected').length;

  const currentVerificationRecord = data.weeklyVerifications.find(
    (v) => v.userId === selectedUserId && v.weekKey === weekKey,
  );
  const alreadyApprovedForWeek = currentVerificationRecord?.status === 'approved';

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
        `Credited ${formatINR(res.calculatedSalary)} to ${targetUser.email}${
          res.calculatedCommission > 0
            ? ` + ${formatINR(res.calculatedCommission)} affiliate commission.`
            : '.'
        }`,
      );
      setAdminNotes('');
    } catch (err) {
      pushToast('error', 'Audit Failed', err instanceof Error ? err.message : 'Unable to credit.');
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
      pushToast('info', 'Audit Rejected', `${targetUser.email} notified.`);
      setAdminNotes('');
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Unable to reject.');
    } finally {
      setRejecting(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-4 bg-white border-2 border-violet-100 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900">1. Select Gmail</h2>
          <input
            type="text"
            value={weekKey}
            onChange={(e) => setWeekKey(e.target.value)}
            className="w-24 px-2 py-1 text-xs font-mono text-center bg-violet-50 border border-violet-200 rounded-lg"
          />
        </div>
        <input
          type="text"
          value={creatorSearch}
          onChange={(e) => setCreatorSearch(e.target.value)}
          placeholder="Search Gmail or name..."
          className="w-full px-3 py-2 text-xs bg-violet-50/40 border border-violet-200 rounded-xl"
        />
        <div className="divide-y divide-violet-50 border border-violet-100 rounded-xl max-h-[380px] overflow-y-auto">
          {eligiblePlans.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500">
              No active plan users yet.
            </div>
          ) : (
            eligiblePlans.map((pl) => {
              const email = userMap.get(pl.userId)?.email || pl.userCode;
              const selected = selectedUserId === pl.userId;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => selectUserForAudit(pl.userId)}
                  className={`w-full text-left px-3.5 py-3 text-xs transition-colors ${
                    selected
                      ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                      : 'hover:bg-violet-50 text-slate-800'
                  }`}
                >
                  <div className="font-bold truncate">{email}</div>
                  <div className={`text-[11px] ${selected ? 'text-white/85' : 'text-slate-500'}`}>
                    {pl.userName} · {pl.planPages} Pages
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="lg:col-span-8 bg-white border-2 border-violet-100 rounded-2xl p-6 shadow-xs space-y-5">
        {!targetUser || !targetPlan ? (
          <div className="py-12 text-center text-xs text-slate-500 space-y-2">
            <Users className="w-8 h-8 text-violet-300 mx-auto" />
            <div>Select a Gmail on the left to verify pages and credit weekly salary &amp; affiliate commission.</div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-violet-100">
              <div>
                <div className="text-base font-extrabold text-violet-950">{targetUser.email}</div>
                <div className="text-xs text-slate-500">
                  {targetUser.fullName} · {targetPlan.planPages} Pages Plan · Cycle {weekKey}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const m: Record<string, boolean> = {};
                    userPages.forEach((p) => {
                      m[p.id] = true;
                    });
                    setCheckedPages(m);
                  }}
                  className="px-3 py-1.5 text-xs font-bold text-violet-700 bg-violet-50 rounded-lg"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setCheckedPages({})}
                  className="px-3 py-1.5 text-xs font-bold text-slate-600 bg-slate-100 rounded-lg"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div className="bg-violet-50 border border-violet-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-violet-700">Verified Pages</div>
                <div className="text-xl font-extrabold font-mono text-slate-900 mt-0.5">
                  {verifiedCount} / {targetPlan.planPages}
                </div>
              </div>
              <div className="bg-pink-50 border border-pink-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-pink-700">Weekly Salary Credit</div>
                <div className="text-xl font-extrabold font-mono text-pink-600 mt-0.5">
                  {formatINR(previewSalary)}
                </div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-emerald-700">Affiliate Commission</div>
                <div className="text-xl font-extrabold font-mono text-emerald-700 mt-0.5">
                  {formatINR(previewCommission)}
                </div>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto border border-violet-100 rounded-xl divide-y divide-violet-50">
              {userPages.map((pg) => (
                <label
                  key={pg.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-violet-50/40 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={Boolean(checkedPages[pg.id])}
                      onChange={(e) =>
                        setCheckedPages((prev) => ({ ...prev, [pg.id]: e.target.checked }))
                      }
                      className="accent-pink-600 rounded"
                    />
                    <span className="font-mono font-bold text-violet-700">#{pg.slotIndex}</span>
                    <span className="font-mono text-slate-700 truncate">{pg.normalizedUrl}</span>
                  </div>
                  <StatusText status={pg.status} />
                </label>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <input
                type="text"
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Admin audit note (optional)"
                className="flex-1 px-3.5 py-2 text-xs border border-violet-200 rounded-xl"
              />
              <button
                type="button"
                disabled={approving || alreadyApprovedForWeek}
                onClick={handleApproveAndCredit}
                className="px-5 py-2.5 text-xs font-extrabold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:from-violet-700 hover:to-pink-700 disabled:opacity-50 rounded-xl whitespace-nowrap"
              >
                {alreadyApprovedForWeek
                  ? 'Already Credited'
                  : approving
                    ? 'Crediting...'
                    : 'Approve & Credit Wallet'}
              </button>
              <button
                type="button"
                disabled={rejecting || alreadyApprovedForWeek}
                onClick={handleRejectVerification}
                className="px-4 py-2.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl whitespace-nowrap"
              >
                Reject
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
