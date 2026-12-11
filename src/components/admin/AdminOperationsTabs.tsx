import React, { useEffect, useMemo, useState } from 'react';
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
  adminBulkApproveUserLinks,
  adminDeleteDailyInstruction,
  adminSaveDailyInstruction,
  adminSaveSettings,
  adminSetUserCustomPerLinkRates,
  adminToggleUserTrainingAccess,
  adminUpdateFacebookPageStatus,
  adminVerifyDailySubmission,
  adminVerifyPlanPurchase,
  adminVerifyTrainingPayment,
} from '../../lib/firestoreService';
import {
  canonicalizeFacebookUrl,
  compressImageToDataUrl,
  DEFAULT_TRAINING_BANNER,
  formatINR,
  formatTimestamp,
  getAffiliateCommissionPercent,
  getLinkCategoryMeta,
  getPerApprovedPageCommission,
  getPerLinkAmount,
  getTodayDateKey,
  hasCustomPerLinkAmount,
  MAX_LINKS_PER_SECTION,
  round2,
} from '../../lib/utils';
import type {
  FacebookPageStatus,
  TrainingModuleItem,
} from '../../types';
import { LinkAmountStatus, StatusText } from '../CommonUI';
import {
  computeAdminGmailAnalytics,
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
    <div className="max-w-full overflow-x-auto no-scrollbar">
      <div className="inline-flex items-center gap-1 p-1 bg-violet-100/80 border border-violet-200/80 rounded-xl">
        {tabs.map((tab) => {
          const isActive = active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-all whitespace-nowrap shrink-0 ${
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
    </div>
  );
}

// ==================== 1. ADMIN OVERVIEW (TODAY GMAIL SUMMARY + VIOLET-PINK GRAPHS) ====================
export function AdminOverviewTab({
  data,
  onInspectUser,
}: {
  data: AdminDataset;
  onInspectUser?: (uid: string) => void;
}) {
  const { userProfile, setAdminView, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'overview' | 'logs'>('overview');
  const [bulkApprovingUid, setBulkApprovingUid] = useState<string | null>(null);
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
      <div className="rounded-2xl bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600 p-4 sm:p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-white/85">
            Today: {analytics.todayKey} · Live Activity &amp; Link Tracker
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight mt-0.5">
            Admin Control Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-white/90 mt-1">
            Aaj kitne links submit hue, kis Gmail se hue, aur kitne creators aaj active work kar
            rahe hain.
          </p>
        </div>
        <div className="shrink-0">
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-white/15 backdrop-blur-xs rounded-xl border border-white/25 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setSubTab('overview')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                subTab === 'overview' ? 'bg-white text-violet-800' : 'text-white hover:bg-white/10'
              }`}
            >
              Live Overview
            </button>
            <button
              type="button"
              onClick={() => setSubTab('logs')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                subTab === 'logs' ? 'bg-white text-violet-800' : 'text-white hover:bg-white/10'
              }`}
            >
              Logs ({data.activityLogs.length})
            </button>
          </div>
        </div>
      </div>

      {/* Top 4 Client-Priority KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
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
            <span>Active Users Today</span>
            <ArrowRight className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold font-mono tabular-nums text-pink-600 mt-2">
            {analytics.activeUsersToday.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Creators who submitted links today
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
                  Aaj Kis Gmail Se Kitne Links Submit Hue
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Har Gmail ka aaj ka count, baaki dinon ka count, aur active status.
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
                    <th className="py-3 px-4 text-right">Baaki Din (Earlier)</th>
                    <th className="py-3 px-4 text-right">Total Links</th>
                    <th className="py-3 px-4">Active Status</th>
                    <th className="py-3 px-4 text-right">Quick Action</th>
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
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {row.earlierCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                            {row.totalCount}
                          </td>
                          <td className="py-3 px-4">
                            {row.isActiveToday ? (
                              <StatusText status="Active Today" />
                            ) : (
                              <span className="text-xs font-semibold text-slate-500">
                                No Links Today
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.pendingCount > 0 && userProfile ? (
                              <button
                                type="button"
                                disabled={bulkApprovingUid === row.user.uid}
                                onClick={async () => {
                                  setBulkApprovingUid(row.user.uid);
                                  try {
                                    const res = await adminBulkApproveUserLinks(
                                      userProfile,
                                      row.user,
                                      row.pages,
                                    );
                                    pushToast(
                                      'success',
                                      `${res.approvedCount} Links Approved!`,
                                      `${row.email} ke sabhi pending links approve ho gaye${
                                        res.totalOwnerPayoutCredited > 0
                                          ? ` · Wallet +${formatINR(res.totalOwnerPayoutCredited)}`
                                          : ''
                                      }${
                                        res.totalCommissionCredited > 0
                                          ? ` · Affiliate +${formatINR(res.totalCommissionCredited)}`
                                          : ''
                                      }.`,
                                    );
                                  } catch (err) {
                                    pushToast(
                                      'error',
                                      'Bulk Approve Failed',
                                      err instanceof Error
                                        ? err.message
                                        : 'Unable to approve all links.',
                                    );
                                  } finally {
                                    setBulkApprovingUid(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-extrabold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 disabled:opacity-55 rounded-lg whitespace-nowrap shadow-xs"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {bulkApprovingUid === row.user.uid
                                  ? 'Approving...'
                                  : `Approve All (${row.pendingCount})`}
                              </button>
                            ) : (
                              <span className="text-[11px] font-semibold text-emerald-700">
                                {row.totalCount > 0 ? 'All Checked' : '—'}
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

  // Admin-editable per-link rates (Pages, FB ID, Old FB ID) & per-approved-page affiliate commission %
  const perLinkRatePages = getPerLinkAmount(settings, null, 'facebook_page');
  const perLinkRateId = getPerLinkAmount(settings, null, 'facebook_id');
  const perLinkRateOldId = getPerLinkAmount(settings, null, 'old_facebook_id');
  const affiliatePct = getAffiliateCommissionPercent(settings);
  const [rateDraft, setRateDraft] = useState(String(perLinkRatePages));
  const [rateIdDraft, setRateIdDraft] = useState(String(perLinkRateId));
  const [rateOldIdDraft, setRateOldIdDraft] = useState(String(perLinkRateOldId));
  const [affiliatePctDraft, setAffiliatePctDraft] = useState(String(affiliatePct));
  const [savingRate, setSavingRate] = useState(false);

  useEffect(() => {
    setRateDraft(String(perLinkRatePages));
    setRateIdDraft(String(perLinkRateId));
    setRateOldIdDraft(String(perLinkRateOldId));
    setAffiliatePctDraft(String(affiliatePct));
  }, [perLinkRatePages, perLinkRateId, perLinkRateOldId, affiliatePct]);

  // By Gmail filters
  const [gmailFilter, setGmailFilter] = useState<'ALL' | 'TODAY' | 'NONE_TODAY'>('ALL');
  const [gmailSearch, setGmailSearch] = useState('');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const [bulkApprovingUid, setBulkApprovingUid] = useState<string | null>(null);
  const [editingRateUid, setEditingRateUid] = useState<string | null>(null);
  const [customRateDraft, setCustomRateDraft] = useState('');
  const [customIdRateDraft, setCustomIdRateDraft] = useState('');
  const [customOldIdRateDraft, setCustomOldIdRateDraft] = useState('');
  const [savingCustomRateUid, setSavingCustomRateUid] = useState<string | null>(null);

  // All links filters
  const [linkFilter, setLinkFilter] = useState<'TODAY' | 'PENDING' | 'ACTIVE' | 'REJECTED' | 'ALL'>('ALL');
  const [linkCategoryFilter, setLinkCategoryFilter] = useState<
    'ALL' | 'facebook_page' | 'facebook_id' | 'old_facebook_id'
  >('ALL');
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

  const analytics = useMemo(() => computeAdminGmailAnalytics(data), [data]);

  const filteredGmails = useMemo(() => {
    return analytics.gmailRows.filter((row) => {
      if (gmailFilter === 'TODAY' && row.todayCount === 0) return false;
      if (gmailFilter === 'NONE_TODAY' && row.todayCount > 0) return false;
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
      const cat = p.linkCategory || 'facebook_page';
      if (linkCategoryFilter !== 'ALL' && cat !== linkCategoryFilter) return false;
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
  }, [data.facebookPages, analytics.userMap, analytics.todayKey, linkFilter, linkCategoryFilter, linkSearch]);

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
            Kon se link par kon sa Gmail submit hua aur aaj kitna submit hua.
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

      {/* Admin Live Controls: Separate Per-Link Rates (Pages / FB ID / Old FB ID) + Affiliate Commission % */}
      <div className="bg-white border-2 border-violet-200 rounded-2xl p-4 sm:px-5 space-y-4 shadow-xs">
        <div className="space-y-3">
          <div>
            <div className="text-xs font-extrabold text-violet-900">
              Per-Link Amount Control (Pages, Facebook ID &amp; Old Facebook ID — Alag-Alag Rate)
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Facebook Pages, Facebook ID, aur Old Facebook ID teeno ke liye alag-alag per-link amount
              set karein — sabhi users ke respective section boxes me turant update ho jayega.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* 1. Facebook Pages Rate */}
            <div className="rounded-xl bg-fuchsia-50/60 border border-fuchsia-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-fuchsia-900">Facebook Pages</span>
                <span className="text-[11px] font-mono font-bold text-fuchsia-700">
                  {formatINR(Math.max(0, Number(rateDraft) || 0))} / link
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[1.5, 2, 2.5, 3].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRateDraft(String(preset))}
                    className={`px-2 py-1 text-[11px] font-mono font-bold rounded-lg border transition-colors ${
                      Number(rateDraft) === preset
                        ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent'
                        : 'bg-white text-fuchsia-800 border-fuchsia-200 hover:bg-fuchsia-100'
                    }`}
                  >
                    {formatINR(preset)}
                  </button>
                ))}
                <div className="flex items-center gap-1 ml-auto">
                  <span className="text-xs font-bold text-slate-500">₹</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    step="0.5"
                    value={rateDraft}
                    onChange={(e) => setRateDraft(e.target.value)}
                    className="w-20 px-2 py-1 text-xs font-mono font-extrabold bg-white border-2 border-fuchsia-200 rounded-lg focus:outline-none focus:border-fuchsia-500"
                  />
                </div>
              </div>
            </div>

            {/* 2. Facebook ID Rate */}
            <div className="rounded-xl bg-cyan-50/60 border border-cyan-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-cyan-900">Facebook ID</span>
                <span className="text-[11px] font-mono font-bold text-cyan-700">
                  {formatINR(Math.max(0, Number(rateIdDraft) || 0))} / link
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[1.5, 2, 3, 5].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRateIdDraft(String(preset))}
                    className={`px-2 py-1 text-[11px] font-mono font-bold rounded-lg border transition-colors ${
                      Number(rateIdDraft) === preset
                        ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white border-transparent'
                        : 'bg-white text-cyan-800 border-cyan-200 hover:bg-cyan-100'
                    }`}
                  >
                    {formatINR(preset)}
                  </button>
                ))}
                <div className="flex items-center gap-1 ml-auto">
                  <span className="text-xs font-bold text-slate-500">₹</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    step="0.5"
                    value={rateIdDraft}
                    onChange={(e) => setRateIdDraft(e.target.value)}
                    className="w-20 px-2 py-1 text-xs font-mono font-extrabold bg-white border-2 border-cyan-200 rounded-lg focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
            </div>

            {/* 3. Old Facebook ID Rate */}
            <div className="rounded-xl bg-amber-50/60 border border-amber-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-amber-900">Old Facebook ID</span>
                <span className="text-[11px] font-mono font-bold text-amber-800">
                  {formatINR(Math.max(0, Number(rateOldIdDraft) || 0))} / link
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[2, 5, 10, 15].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRateOldIdDraft(String(preset))}
                    className={`px-2 py-1 text-[11px] font-mono font-bold rounded-lg border transition-colors ${
                      Number(rateOldIdDraft) === preset
                        ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white border-transparent'
                        : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    {formatINR(preset)}
                  </button>
                ))}
                <div className="flex items-center gap-1 ml-auto">
                  <span className="text-xs font-bold text-slate-500">₹</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    step="0.5"
                    value={rateOldIdDraft}
                    onChange={(e) => setRateOldIdDraft(e.target.value)}
                    className="w-20 px-2 py-1 text-xs font-mono font-extrabold bg-white border-2 border-amber-200 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-3.5 border-t border-violet-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-extrabold text-pink-800">
              Affiliate Commission (% Per Approved Link)
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Har link approve hote hi referrer ko{' '}
              <span className="font-mono font-bold text-emerald-700">
                {Math.max(0, Math.min(100, Number(affiliatePctDraft) || 0))}%
              </span>{' '}
              (Pages:{' '}
              <span className="font-mono font-bold text-fuchsia-700">
                {formatINR(
                  round2(
                    (Math.max(0, Number(rateDraft) || 0) *
                      Math.max(0, Math.min(100, Number(affiliatePctDraft) || 0))) /
                      100,
                  ),
                )}
              </span>{' '}
              · ID:{' '}
              <span className="font-mono font-bold text-cyan-700">
                {formatINR(
                  round2(
                    (Math.max(0, Number(rateIdDraft) || 0) *
                      Math.max(0, Math.min(100, Number(affiliatePctDraft) || 0))) /
                      100,
                  ),
                )}
              </span>{' '}
              · Old ID:{' '}
              <span className="font-mono font-bold text-amber-700">
                {formatINR(
                  round2(
                    (Math.max(0, Number(rateOldIdDraft) || 0) *
                      Math.max(0, Math.min(100, Number(affiliatePctDraft) || 0))) /
                      100,
                  ),
                )}
              </span>
              ) automatically Wallet me credit hoga.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {[5, 10, 15, 20, 25].map((pctPreset) => (
              <button
                key={pctPreset}
                type="button"
                onClick={() => setAffiliatePctDraft(String(pctPreset))}
                className={`px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border transition-colors ${
                  Number(affiliatePctDraft) === pctPreset
                    ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white border-transparent'
                    : 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100'
                }`}
              >
                {pctPreset}%
              </button>
            ))}
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={affiliatePctDraft}
                onChange={(e) => setAffiliatePctDraft(e.target.value)}
                className="w-20 px-2.5 py-1.5 text-xs font-mono font-extrabold bg-white border-2 border-pink-200 rounded-lg focus:outline-none focus:border-pink-500"
              />
              <span className="text-xs font-extrabold text-pink-700">%</span>
              <button
                type="button"
                disabled={savingRate}
                onClick={async () => {
                  const parsedPagesRate = Math.max(0, Math.min(10000, round2(Number(rateDraft) || 0)));
                  const parsedIdRate = Math.max(0, Math.min(10000, round2(Number(rateIdDraft) || 0)));
                  const parsedOldIdRate = Math.max(
                    0,
                    Math.min(10000, round2(Number(rateOldIdDraft) || 0)),
                  );
                  const parsedPct = Math.max(
                    0,
                    Math.min(100, round2(Number(affiliatePctDraft) || 0)),
                  );
                  setSavingRate(true);
                  try {
                    await adminSaveSettings(userProfile, {
                      ...settings,
                      perLinkAmount: parsedPagesRate,
                      perLinkAmountId: parsedIdRate,
                      perLinkAmountOldId: parsedOldIdRate,
                      affiliateCommissionPercent: parsedPct,
                    });
                    pushToast(
                      'success',
                      'Rates Saved Live',
                      `Pages ${formatINR(parsedPagesRate)} · ID ${formatINR(parsedIdRate)} · Old ID ${formatINR(parsedOldIdRate)} · Affiliate ${parsedPct}%`,
                    );
                  } catch (err) {
                    pushToast(
                      'error',
                      'Save Failed',
                      err instanceof Error ? err.message : 'Could not update rates.',
                    );
                  } finally {
                    setSavingRate(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {savingRate ? 'Saving...' : 'Save Rates'}
              </button>
            </div>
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
                      <td className="py-3 px-4 font-bold text-violet-800">Unlimited Links Plan</td>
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

      {/* SUB-TAB 1: BY GMAIL (TODAY VS EARLIER + EXPANDABLE LINKS) */}
      {subTab === 'by-gmail' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 bg-gradient-to-r from-violet-50 to-pink-50 border-b border-violet-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `All Gmails (${analytics.gmailRows.length})` },
                  { id: 'TODAY', label: `Submitted Today (${analytics.submittingTodayRows.length})` },
                  {
                    id: 'NONE_TODAY',
                    label: `0 Today (${analytics.gmailRows.length - analytics.submittingTodayRows.length})`,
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
                const rowPerLinkRate = getPerLinkAmount(settings, row.user, 'facebook_page');
                const rowPerLinkIdRate = getPerLinkAmount(settings, row.user, 'facebook_id');
                const rowPerLinkOldIdRate = getPerLinkAmount(settings, row.user, 'old_facebook_id');
                const rowHasCustomRate = hasCustomPerLinkAmount(row.user);
                const isEditingRate = editingRateUid === row.user.uid;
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
                            <StatusText status="Active Today" />
                          ) : (
                            <span className="text-xs font-semibold text-slate-500">
                              0 Today
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingRate) {
                                setEditingRateUid(null);
                              } else {
                                setEditingRateUid(row.user.uid);
                                setCustomRateDraft(String(rowPerLinkRate));
                                setCustomIdRateDraft(String(rowPerLinkIdRate));
                                setCustomOldIdRateDraft(String(rowPerLinkOldIdRate));
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-extrabold rounded-md border transition-colors ${
                              rowHasCustomRate
                                ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-violet-50 hover:text-violet-800 hover:border-violet-200'
                            }`}
                            title="Set custom payout rates (Pages, ID, Old ID) for this Gmail"
                          >
                            <span className="font-mono tabular-nums">
                              PG {formatINR(rowPerLinkRate)} · ID {formatINR(rowPerLinkIdRate)} · Old{' '}
                              {formatINR(rowPerLinkOldIdRate)}
                            </span>
                            <span className="text-[10px] opacity-80">
                              {rowHasCustomRate ? 'Custom · Edit' : 'Set Rates'}
                            </span>
                          </button>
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
                            Plan: {row.user.activePlanPages ? 'Active' : 'None'}
                          </span>
                          {row.user.assignedPageName ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
                              Assigned Name: {row.user.assignedPageName}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 sm:gap-4 shrink-0">
                        <div className="px-3 py-1.5 rounded-xl bg-pink-50 border border-pink-200 text-center">
                          <div className="text-[10px] font-bold text-pink-700">Today</div>
                          <div className="text-sm font-mono font-extrabold text-pink-600">
                            {row.todayCount}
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

                        {row.pendingCount > 0 ? (
                          <button
                            type="button"
                            disabled={bulkApprovingUid === row.user.uid}
                            onClick={async () => {
                              setBulkApprovingUid(row.user.uid);
                              try {
                                const res = await adminBulkApproveUserLinks(
                                  userProfile,
                                  row.user,
                                  row.pages,
                                );
                                pushToast(
                                  'success',
                                  `${res.approvedCount} Links Approved!`,
                                  `${row.email} ke sabhi pending links approve ho gaye${
                                    res.totalOwnerPayoutCredited > 0
                                      ? ` · Wallet +${formatINR(res.totalOwnerPayoutCredited)}`
                                      : ''
                                  }${
                                    res.totalCommissionCredited > 0
                                      ? ` · Affiliate +${formatINR(res.totalCommissionCredited)}`
                                      : ''
                                  }.`,
                                );
                              } catch (err) {
                                pushToast(
                                  'error',
                                  'Bulk Approve Failed',
                                  err instanceof Error ? err.message : 'Unable to approve all links.',
                                );
                              } finally {
                                setBulkApprovingUid(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-extrabold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 disabled:opacity-55 rounded-xl shadow-xs whitespace-nowrap transition-all"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {bulkApprovingUid === row.user.uid
                                ? 'Approving...'
                                : `Approve All (${row.pendingCount})`}
                            </span>
                          </button>
                        ) : null}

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

                    {/* Inline Per-Gmail Custom Payout Rates Editor (Pages, Facebook ID, Old Facebook ID) */}
                    {isEditingRate ? (
                      <div className="mt-3 p-3.5 rounded-2xl bg-gradient-to-r from-amber-50/90 via-white to-fuchsia-50/80 border border-amber-200 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5 min-w-0">
                            <div className="text-xs font-extrabold text-amber-950">
                              Custom Payout Rates for{' '}
                              <span className="font-mono break-all text-fuchsia-700">{row.email}</span>
                            </div>
                            <div className="text-[11px] text-slate-600">
                              Global Default:{' '}
                              <span className="font-mono font-bold">
                                Pages {formatINR(perLinkRatePages)} · ID {formatINR(perLinkRateId)} ·
                                Old ID {formatINR(perLinkRateOldId)}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingRateUid(null)}
                            className="p-1.5 text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-lg"
                            aria-label="Close rate editor"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div className="rounded-xl bg-fuchsia-50/70 border border-fuchsia-200 p-2.5 space-y-1.5">
                            <div className="text-[11px] font-extrabold text-fuchsia-900">
                              Facebook Pages (₹)
                            </div>
                            <div className="relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                                ₹
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                step="0.01"
                                value={customRateDraft}
                                onChange={(e) => setCustomRateDraft(e.target.value)}
                                className="w-full pl-6 pr-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-fuchsia-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-fuchsia-400"
                              />
                            </div>
                          </div>

                          <div className="rounded-xl bg-cyan-50/70 border border-cyan-200 p-2.5 space-y-1.5">
                            <div className="text-[11px] font-extrabold text-cyan-900">
                              Facebook ID (₹)
                            </div>
                            <div className="relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                                ₹
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                step="0.01"
                                value={customIdRateDraft}
                                onChange={(e) => setCustomIdRateDraft(e.target.value)}
                                className="w-full pl-6 pr-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-cyan-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-400"
                              />
                            </div>
                          </div>

                          <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-2.5 space-y-1.5">
                            <div className="text-[11px] font-extrabold text-amber-900">
                              Old Facebook ID (₹)
                            </div>
                            <div className="relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                                ₹
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                step="0.01"
                                value={customOldIdRateDraft}
                                onChange={(e) => setCustomOldIdRateDraft(e.target.value)}
                                className="w-full pl-6 pr-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {rowHasCustomRate ? (
                            <button
                              type="button"
                              disabled={savingCustomRateUid === row.user.uid}
                              onClick={async () => {
                                setSavingCustomRateUid(row.user.uid);
                                try {
                                  await adminSetUserCustomPerLinkRates(userProfile, row.user, {
                                    page: null,
                                    id: null,
                                    oldId: null,
                                  });
                                  pushToast(
                                    'info',
                                    'Reset to Global Default',
                                    `${row.email} ab global rates (Pages ${formatINR(perLinkRatePages)} · ID ${formatINR(perLinkRateId)} · Old ID ${formatINR(perLinkRateOldId)}) follow karega.`,
                                  );
                                  setEditingRateUid(null);
                                } catch (err) {
                                  pushToast(
                                    'error',
                                    'Reset Failed',
                                    err instanceof Error ? err.message : 'Unable to reset custom rates.',
                                  );
                                } finally {
                                  setSavingCustomRateUid(null);
                                }
                              }}
                              className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl whitespace-nowrap"
                            >
                              Reset All to Default
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={savingCustomRateUid === row.user.uid}
                            onClick={async () => {
                              const parsedPage = Number(customRateDraft);
                              const parsedId = Number(customIdRateDraft);
                              const parsedOldId = Number(customOldIdRateDraft);
                              if (
                                !Number.isFinite(parsedPage) ||
                                parsedPage < 0 ||
                                parsedPage > 10000 ||
                                !Number.isFinite(parsedId) ||
                                parsedId < 0 ||
                                parsedId > 10000 ||
                                !Number.isFinite(parsedOldId) ||
                                parsedOldId < 0 ||
                                parsedOldId > 10000
                              ) {
                                pushToast(
                                  'error',
                                  'Invalid Rate',
                                  'Sabhi rates ₹0 se ₹10,000 ke beech valid hone chahiye.',
                                );
                                return;
                              }
                              setSavingCustomRateUid(row.user.uid);
                              try {
                                await adminSetUserCustomPerLinkRates(userProfile, row.user, {
                                  page: parsedPage,
                                  id: parsedId,
                                  oldId: parsedOldId,
                                });
                                pushToast(
                                  'success',
                                  'Custom Rates Saved',
                                  `${row.email}: Pages ${formatINR(parsedPage)} · ID ${formatINR(parsedId)} · Old ID ${formatINR(parsedOldId)}`,
                                );
                                setEditingRateUid(null);
                              } catch (err) {
                                pushToast(
                                  'error',
                                  'Update Failed',
                                  err instanceof Error ? err.message : 'Unable to save custom rates.',
                                );
                              } finally {
                                setSavingCustomRateUid(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-fuchsia-600 hover:brightness-110 disabled:opacity-50 rounded-xl shadow-xs whitespace-nowrap"
                          >
                            <Save className="w-3.5 h-3.5" />
                            {savingCustomRateUid === row.user.uid ? 'Saving...' : 'Save Rates'}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {/* Expanded Submitted Links for this Gmail */}
                    {isExpanded ? (
                      <div className="mt-4 pt-3 border-t border-violet-100">
                        {row.pages.length === 0 ? (
                          <div className="text-xs text-slate-500 py-2">
                            Is Gmail se abhi koi Facebook page link submit nahi hua hai.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {row.pendingCount > 0 ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200">
                                <div className="text-xs font-bold text-emerald-900">
                                  {row.pendingCount} pending link(s) ready for approval (
                                  {formatINR(
                                    round2(
                                      row.pages
                                        .filter((p) => p.status === 'Pending Approval')
                                        .reduce(
                                          (sum, p) =>
                                            sum +
                                            getPerLinkAmount(
                                              settings,
                                              row.user,
                                              p.linkCategory || 'facebook_page',
                                            ),
                                          0,
                                        ),
                                    ),
                                  )}
                                  )
                                </div>
                                <button
                                  type="button"
                                  disabled={bulkApprovingUid === row.user.uid}
                                  onClick={async () => {
                                    setBulkApprovingUid(row.user.uid);
                                    try {
                                      const res = await adminBulkApproveUserLinks(
                                        userProfile,
                                        row.user,
                                        row.pages,
                                      );
                                      pushToast(
                                        'success',
                                        `${res.approvedCount} Links Approved!`,
                                        `${row.email} ke sabhi pending links approve ho gaye${
                                          res.totalOwnerPayoutCredited > 0
                                            ? ` · Wallet +${formatINR(res.totalOwnerPayoutCredited)}`
                                            : ''
                                        }${
                                          res.totalCommissionCredited > 0
                                            ? ` · Affiliate +${formatINR(res.totalCommissionCredited)}`
                                            : ''
                                        }.`,
                                      );
                                    } catch (err) {
                                      pushToast(
                                        'error',
                                        'Bulk Approve Failed',
                                        err instanceof Error ? err.message : 'Unable to approve all links.',
                                      );
                                    } finally {
                                      setBulkApprovingUid(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-55 rounded-lg whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {bulkApprovingUid === row.user.uid
                                    ? 'Approving All...'
                                    : `Approve All ${row.pendingCount} Links`}
                                </button>
                              </div>
                            ) : null}
                            <div className="max-h-72 overflow-y-auto border border-violet-100 rounded-xl divide-y divide-violet-50">
                            {row.pages.map((pg) => {
                              const submittedToday = isPageSubmittedToday(pg, analytics.todayKey);
                              const meta = getLinkCategoryMeta(pg.linkCategory);
                              return (
                                <div
                                  key={pg.id}
                                  className="px-3.5 py-2.5 space-y-1.5 text-xs bg-white"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <span className="font-mono font-bold text-violet-700 shrink-0">
                                        {meta.slotPrefix} #{pg.slotIndex}
                                      </span>
                                      <span
                                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${
                                          meta.category === 'facebook_id'
                                            ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                                            : meta.category === 'old_facebook_id'
                                              ? 'bg-amber-50 text-amber-900 border-amber-200'
                                              : 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200'
                                        }`}
                                      >
                                        {meta.shortLabel}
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
                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                      <LinkAmountStatus
                                        amount={getPerLinkAmount(
                                          settings,
                                          row.user,
                                          pg.linkCategory || 'facebook_page',
                                        )}
                                        status={pg.status}
                                        compact
                                      />
                                      {pg.status === 'Pending Approval' ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              const res = await adminUpdateFacebookPageStatus(
                                                userProfile,
                                                pg,
                                                'Work Active',
                                                '',
                                              );
                                              pushToast(
                                                'success',
                                                'Link Approved',
                                                `${pg.normalizedUrl}${
                                                  res.ownerCreditedAmount > 0
                                                    ? ` · Wallet +${formatINR(res.ownerCreditedAmount)}`
                                                    : ''
                                                }`,
                                              );
                                            }}
                                            className="px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
                                          >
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
                                            placeholder="Reject reason..."
                                            className="px-2 py-1 text-[11px] border border-rose-200 rounded-md w-32 bg-white"
                                          />
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              const reason = (
                                                rejectReasons[pg.id] || 'Did not meet guidelines'
                                              ).trim();
                                              await adminUpdateFacebookPageStatus(
                                                userProfile,
                                                pg,
                                                'Rejected',
                                                reason,
                                              );
                                              pushToast('info', 'Link Rejected', reason);
                                            }}
                                            className="px-2.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md"
                                          >
                                            Reject
                                          </button>
                                        </>
                                      ) : null}
                                    </div>
                                  </div>
                                  {pg.rejectionReason ? (
                                    <div className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1">
                                      Rejected Reason: {pg.rejectionReason}
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                            </div>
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
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'ALL' as const, label: 'All Sections' },
                    { id: 'facebook_page' as const, label: 'Facebook Pages' },
                    { id: 'facebook_id' as const, label: 'Facebook ID' },
                    { id: 'old_facebook_id' as const, label: 'Old Facebook ID' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setLinkCategoryFilter(cat.id)}
                    className={`px-2.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                      linkCategoryFilter === cat.id
                        ? 'bg-indigo-700 text-white'
                        : 'bg-white text-indigo-900 border border-indigo-200 hover:bg-indigo-50'
                    }`}
                  >
                    {cat.label}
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
                  <th className="py-3 px-4">Facebook Link &amp; Section</th>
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
                      No Facebook links match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredPages.map((pg) => {
                    const owner = analytics.userMap.get(pg.userId);
                    const isToday = isPageSubmittedToday(pg, analytics.todayKey);
                    const meta = getLinkCategoryMeta(pg.linkCategory);
                    const isPageCat = meta.category === 'facebook_page';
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
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
                            <span
                              className={`font-sans text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${
                                meta.category === 'facebook_id'
                                  ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                                  : meta.category === 'old_facebook_id'
                                    ? 'bg-amber-50 text-amber-900 border-amber-200'
                                    : 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200'
                              }`}
                            >
                              {meta.label}
                            </span>
                            <span>
                              {meta.slotPrefix} #{pg.slotIndex} / {MAX_LINKS_PER_SECTION}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-pink-700">{owner?.email || pg.userCode}</div>
                          <div className="text-[11px] text-slate-500">
                            {owner?.fullName || pg.userName} ({pg.userCode})
                          </div>
                          {isPageCat && owner?.assignedPageName ? (
                            <div className="mt-1 inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
                              Keyword: {owner.assignedPageName}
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
                          <div className="flex flex-col items-start gap-1">
                            <LinkAmountStatus
                              amount={getPerLinkAmount(
                                settings,
                                owner,
                                pg.linkCategory || 'facebook_page',
                              )}
                              status={pg.status}
                              compact
                            />
                            {hasCustomPerLinkAmount(owner) ? (
                              <span className="text-[10px] font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                Custom Gmail Rate
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col items-end gap-1.5">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {pg.status === 'Pending Approval' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const res = await adminUpdateFacebookPageStatus(
                                        userProfile,
                                        pg,
                                        'Work Active',
                                        '',
                                      );
                                      pushToast(
                                        'success',
                                        'Link Approved',
                                        `${pg.normalizedUrl}${
                                          res.ownerCreditedAmount > 0
                                            ? ` · Wallet +${formatINR(res.ownerCreditedAmount)}`
                                            : ''
                                        }`,
                                      );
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
                                    placeholder="Rejection reason..."
                                    className="px-2.5 py-1.5 text-xs border border-rose-200 rounded-lg w-36 bg-white focus:outline-none focus:border-rose-400"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const reason = (
                                        rejectReasons[pg.id] || 'Did not meet guidelines'
                                      ).trim();
                                      await adminUpdateFacebookPageStatus(
                                        userProfile,
                                        pg,
                                        'Rejected',
                                        reason,
                                      );
                                      pushToast('info', 'Link Rejected', reason);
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
                                    const isNegative =
                                      nextStatus === 'Rejected' ||
                                      nextStatus === 'Page Deactivated' ||
                                      nextStatus === 'Work Discontinued';
                                    const nextReason = isNegative
                                      ? (
                                          rejectReasons[pg.id] ||
                                          pg.rejectionReason ||
                                          'Did not meet guidelines'
                                        ).trim()
                                      : '';
                                    const res = await adminUpdateFacebookPageStatus(
                                      userProfile,
                                      pg,
                                      nextStatus,
                                      nextReason,
                                    );
                                    pushToast(
                                      'success',
                                      'Status Updated',
                                      `Slot #${pg.slotIndex} → ${nextStatus}${
                                        res.ownerCreditedAmount > 0
                                          ? ` · Wallet +${formatINR(res.ownerCreditedAmount)}`
                                          : ''
                                      }`,
                                    );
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

                            {pg.status === 'Rejected' ||
                            pg.status === 'Page Deactivated' ||
                            pg.status === 'Work Discontinued' ||
                            pg.rejectionReason ? (
                              <div className="w-full max-w-[280px] text-left space-y-1.5">
                                {pg.rejectionReason ? (
                                  <div className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 leading-snug break-words">
                                    <span className="font-extrabold">Reason:</span>{' '}
                                    {pg.rejectionReason}
                                  </div>
                                ) : null}
                                {pg.status === 'Rejected' ||
                                pg.status === 'Page Deactivated' ||
                                pg.status === 'Work Discontinued' ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={rejectReasons[pg.id] ?? pg.rejectionReason ?? ''}
                                      onChange={(e) =>
                                        setRejectReasons((prev) => ({
                                          ...prev,
                                          [pg.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Update rejection reason..."
                                      className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-white border border-rose-200 rounded-md focus:outline-none focus:border-rose-400"
                                    />
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const updatedReason = (
                                          rejectReasons[pg.id] ??
                                          pg.rejectionReason ??
                                          ''
                                        ).trim();
                                        await adminUpdateFacebookPageStatus(
                                          userProfile,
                                          pg,
                                          pg.status,
                                          updatedReason,
                                        );
                                        pushToast(
                                          'success',
                                          'Rejection Reason Saved',
                                          updatedReason || 'Cleared',
                                        );
                                      }}
                                      className="px-2 py-1 text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-md whitespace-nowrap"
                                    >
                                      Save
                                    </button>
                                  </div>
                                ) : null}
                              </div>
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

// ==================== 3. EMBEDDABLE PLAN & LEGACY UTR PAYMENTS ====================
export function AdminTrainingPaymentsSection({ data }: { data: AdminDataset }) {
  const { userProfile, pushToast } = useApp();
  const [viewMode, setViewMode] = useState<'plan_payments' | 'legacy_payments' | 'users'>(
    'plan_payments',
  );
  const [planFilter, setPlanFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>(
    'pending',
  );
  const [payFilter, setPayFilter] = useState<'pending' | 'verified' | 'rejected' | 'all'>('pending');
  const [userSearch, setUserSearch] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const userMap = useMemo(() => new Map(data.users.map((u) => [u.uid, u])), [data.users]);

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

  if (!userProfile) return null;

  const pendingPlanPayments = data.planPurchases.filter((p) => p.paymentStatus === 'pending');
  const filteredPlanPayments =
    planFilter === 'all'
      ? data.planPurchases
      : data.planPurchases.filter((p) => p.paymentStatus === planFilter);

  const pendingLegacyPayments = data.trainingPurchases.filter((t) => t.status === 'pending');
  const filteredLegacyPayments =
    payFilter === 'all'
      ? data.trainingPurchases
      : data.trainingPurchases.filter((t) => t.status === payFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-violet-200 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('plan_payments')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg ${
              viewMode === 'plan_payments'
                ? 'bg-violet-600 text-white'
                : 'text-slate-600 hover:text-violet-800'
            }`}
          >
            Plan Payments ({pendingPlanPayments.length} pending)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('legacy_payments')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg ${
              viewMode === 'legacy_payments'
                ? 'bg-violet-600 text-white'
                : 'text-slate-600 hover:text-violet-800'
            }`}
          >
            Legacy Training UTRs ({pendingLegacyPayments.length})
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

      {viewMode === 'plan_payments' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-gradient-to-r from-violet-50 to-pink-50 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPlanFilter(st)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg capitalize ${
                    planFilter === st
                      ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                      : 'bg-white text-violet-900 border border-violet-200'
                  }`}
                >
                  {st}
                  {st === 'pending' && pendingPlanPayments.length > 0
                    ? ` (${pendingPlanPayments.length})`
                    : ''}
                </button>
              ))}
            </div>
            <div className="text-xs font-mono text-slate-500">
              {filteredPlanPayments.length} / {data.planPurchases.length}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-violet-50/50 border-b border-violet-100 font-bold text-violet-950">
                  <th className="py-3 px-4">Gmail / User</th>
                  <th className="py-3 px-4">Selected Plan</th>
                  <th className="py-3 px-4 text-right">Paid Amount</th>
                  <th className="py-3 px-4">UTR &amp; Receipt</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {filteredPlanPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No plan payments in this filter.
                    </td>
                  </tr>
                ) : (
                  filteredPlanPayments.map((p) => {
                    const userRec = userMap.get(p.userId);
                    const userEmail = userRec?.email || p.userCode;
                    const isBusy = busyId === p.id;
                    return (
                      <tr key={p.id} className="hover:bg-violet-50/30">
                        <td className="py-3 px-4">
                          <div className="font-bold text-violet-900">{userEmail}</div>
                          <div className="text-[11px] text-slate-500">
                            {p.userName} · <span className="font-mono">{p.userCode}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 font-extrabold whitespace-nowrap">
                            Unlimited Links Plan
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-extrabold text-slate-900">
                          {p.planPrice > 0 ? formatINR(p.planPrice) : 'Free (₹0)'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-slate-800">
                            {p.utrNumber || '—'}
                          </div>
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
                          <StatusText status={p.paymentStatus} />
                        </td>
                        <td className="py-3 px-4">
                          {p.paymentStatus === 'pending' ? (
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
                                disabled={isBusy}
                                onClick={async () => {
                                  setBusyId(p.id);
                                  try {
                                    await adminVerifyPlanPurchase(
                                      userProfile,
                                      p,
                                      'approved',
                                      notes[p.id] || 'Plan payment verified & unlocked',
                                    );
                                    pushToast(
                                      'success',
                                      'Plan Approved',
                                      `${p.userName} unlocked for unlimited Facebook Page links!`,
                                    );
                                  } catch (err) {
                                    pushToast(
                                      'error',
                                      'Approval Failed',
                                      err instanceof Error ? err.message : 'Unable to approve plan.',
                                    );
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Approve &amp; Unlock
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setBusyId(p.id);
                                  try {
                                    await adminVerifyPlanPurchase(
                                      userProfile,
                                      p,
                                      'rejected',
                                      notes[p.id] || 'UTR not matched',
                                    );
                                    pushToast('info', 'Plan Rejected', `${p.userName} notified.`);
                                  } catch (err) {
                                    pushToast(
                                      'error',
                                      'Rejection Failed',
                                      err instanceof Error ? err.message : 'Unable to reject plan.',
                                    );
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 disabled:opacity-50 rounded-lg whitespace-nowrap"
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
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : viewMode === 'legacy_payments' ? (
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
                  {st === 'pending' && pendingLegacyPayments.length > 0
                    ? ` (${pendingLegacyPayments.length})`
                    : ''}
                </button>
              ))}
            </div>
            <div className="text-xs font-mono text-slate-500">
              {filteredLegacyPayments.length} / {data.trainingPurchases.length}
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
                {filteredLegacyPayments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      No legacy training payments in this filter.
                    </td>
                  </tr>
                ) : (
                  filteredLegacyPayments.map((p) => (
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
