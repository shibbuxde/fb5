import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Flame,
  FolderOpen,
  Headphones,
  Mail,
  QrCode,
  Save,
  Search,
  Send,
  Smartphone,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  adminAdjustUserWallet,
  adminProcessWithdrawal,
  adminReplySupportTicket,
  adminSavePlanCardSettings,
  adminSaveSettings,
  adminSaveTelegramContacts,
  adminSetRequirePlanPayment,
  adminUpdateReferralStatus,
} from '../../lib/firestoreService';
import {
  compressImageToDataUrl,
  DEFAULT_PLAN_CARD_CONFIG,
  DEFAULT_TELEGRAM_CARDS_CONFIG,
  DEFAULT_TRAINING_BANNER,
  formatINR,
  formatTelegramHandle,
  formatTimestamp,
  getAffiliateCommissionPercent,
  getPerApprovedPageCommission,
  getPerLinkAmount,
  getTelegramUrl,
  isPlanPaymentRequired,
  normalizeTelegramUsername,
  round2,
  sanitizePlanCardConfig,
  sanitizeTelegramCardsConfig,
} from '../../lib/utils';
import type {
  AdminSettings,
  PlanCardConfig,
  TelegramCardsConfig,
  WalletTransactionType,
  WithdrawalStatus,
} from '../../types';
import { DefaultPaymentQrSvg, StatusText } from '../CommonUI';
import { computeAdminGmailAnalytics } from './adminAnalytics';
import {
  AdminTrainingEditorSection,
  AdminTrainingPaymentsSection,
  VioletSubTabBar,
} from './AdminOperationsTabs';
import { AdminUserReferralInspector } from './AdminUserReferralInspector';
import type { AdminDataset } from './useAdminData';

const WITHDRAWAL_STATUSES: WithdrawalStatus[] = [
  'Pending',
  'Under Review',
  'Approved',
  'Payment Processing',
  'Paid',
  'Rejected',
];

// ==================== 1. USERS, GMAIL REFERRAL TREE & AFFILIATE MANAGEMENT ====================
export function AdminSalaryAffiliateTab({
  data,
  initialSelectedUid = null,
  onSelectUid,
}: {
  data: AdminDataset;
  initialSelectedUid?: string | null;
  onSelectUid?: (uid: string) => void;
}) {
  const { userProfile, settings, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'inspector' | 'tree' | 'referrals' | 'rates'>('inspector');
  const [localSelectedUid, setLocalSelectedUid] = useState<string | null>(initialSelectedUid);
  const [treeFilter, setTreeFilter] = useState<'WITH_REFS' | 'ALL'>('WITH_REFS');
  const [treeSearch, setTreeSearch] = useState('');
  const [collapsedUids, setCollapsedUids] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialSelectedUid) {
      setLocalSelectedUid(initialSelectedUid);
      setSubTab('inspector');
    }
  }, [initialSelectedUid]);

  const handleInspectUser = (uid: string) => {
    setLocalSelectedUid(uid);
    if (onSelectUid) onSelectUid(uid);
    setSubTab('inspector');
  };

  const [salSingle, setSalSingle] = useState(String(settings.plan50MonthlySalary));
  const [affiliatePctInput, setAffiliatePctInput] = useState(
    String(getAffiliateCommissionPercent(settings)),
  );
  const [perLinkRateInput, setPerLinkRateInput] = useState(
    String(getPerLinkAmount(settings, null, 'facebook_page')),
  );
  const [perLinkIdRateInput, setPerLinkIdRateInput] = useState(
    String(getPerLinkAmount(settings, null, 'facebook_id')),
  );
  const [perLinkOldIdRateInput, setPerLinkOldIdRateInput] = useState(
    String(getPerLinkAmount(settings, null, 'old_facebook_id')),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSalSingle(String(settings.plan50MonthlySalary));
    setAffiliatePctInput(String(getAffiliateCommissionPercent(settings)));
    setPerLinkRateInput(String(getPerLinkAmount(settings, null, 'facebook_page')));
    setPerLinkIdRateInput(String(getPerLinkAmount(settings, null, 'facebook_id')));
    setPerLinkOldIdRateInput(String(getPerLinkAmount(settings, null, 'old_facebook_id')));
  }, [settings]);

  const analytics = useMemo(() => computeAdminGmailAnalytics(data), [data]);

  const parentsWithRefsCount = useMemo(
    () => analytics.referralTree.filter((r) => r.totalJoined > 0).length,
    [analytics.referralTree],
  );

  const activeDownlineTodayCount = useMemo(
    () => analytics.referralTree.reduce((sum, r) => sum + r.activeJoinedToday, 0),
    [analytics.referralTree],
  );

  const totalAffiliatePaid = useMemo(
    () => analytics.referralTree.reduce((sum, r) => sum + r.totalCommissionEarned, 0),
    [analytics.referralTree],
  );

  const filteredTree = useMemo(() => {
    const q = treeSearch.trim().toLowerCase();
    return analytics.referralTree.filter((row) => {
      if (treeFilter === 'WITH_REFS' && row.totalJoined === 0) return false;
      if (!q) return true;
      if (
        row.referrerEmail.toLowerCase().includes(q) ||
        row.referrer.fullName.toLowerCase().includes(q) ||
        row.referrer.referralCode.toLowerCase().includes(q) ||
        row.referrer.userCode.toLowerCase().includes(q)
      ) {
        return true;
      }
      return row.children.some(
        (c) =>
          c.email.toLowerCase().includes(q) ||
          c.fullName.toLowerCase().includes(q) ||
          c.userCode.toLowerCase().includes(q),
      );
    });
  }, [analytics.referralTree, treeFilter, treeSearch]);

  if (!userProfile) return null;

  const toggleCollapse = (uid: string) => {
    setCollapsedUids((prev) => ({ ...prev, [uid]: !prev[uid] }));
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const nextMonthly = Math.max(0, Number(salSingle) || 0);
      const nextPerLink = Math.max(0, Math.min(10000, round2(Number(perLinkRateInput) || 0)));
      const nextPerLinkId = Math.max(0, Math.min(10000, round2(Number(perLinkIdRateInput) || 0)));
      const nextPerLinkOldId = Math.max(
        0,
        Math.min(10000, round2(Number(perLinkOldIdRateInput) || 0)),
      );
      const nextAffiliatePct = Math.max(0, Math.min(100, round2(Number(affiliatePctInput) || 0)));
      await adminSaveSettings(userProfile, {
        ...settings,
        plan50MonthlySalary: nextMonthly,
        plan100MonthlySalary: nextMonthly,
        plan150MonthlySalary: nextMonthly,
        perLinkAmount: nextPerLink,
        perLinkAmountId: nextPerLinkId,
        perLinkAmountOldId: nextPerLinkOldId,
        affiliateCommissionPercent: nextAffiliatePct,
      });
      pushToast(
        'success',
        'Rates Saved',
        `Pages ${formatINR(nextPerLink)} · ID ${formatINR(nextPerLinkId)} · Old ID ${formatINR(nextPerLinkOldId)} · Affiliate ${nextAffiliatePct}%.`,
      );
    } catch (err) {
      pushToast('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Vibrant Violet-Pink Hero Summary */}
      <div className="bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600 animate-gradient-flow rounded-3xl p-5 sm:p-6 text-white shadow-lg shadow-fuchsia-500/20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Users Directory, Referral Network &amp; Full Control
            </h1>
            <p className="text-xs sm:text-sm text-white/90 mt-1">
              Kisi bhi user ko select karein — uski poori work history, kisne usko refer kiya, uske
              through kon-kon add hua, aaj ke links aur complete admin controls ek jagah.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Total Users</div>
              <div className="text-lg font-extrabold font-mono tabular-nums">
                {data.users.length}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Total Referrals</div>
              <div className="text-lg font-extrabold font-mono tabular-nums">
                {analytics.totalReferralsCount}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Active Today</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-amber-200">
                {activeDownlineTodayCount}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Affiliate Paid</div>
              <div className="text-lg font-extrabold font-mono tabular-nums">
                {formatINR(totalAffiliatePaid)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <VioletSubTabBar
          tabs={[
            { id: 'inspector', label: 'User & Referral Inspector', count: data.users.length },
            { id: 'tree', label: 'Referral Network Tree', count: analytics.totalReferralsCount },
            { id: 'referrals', label: 'All Referrals Control', count: data.affiliateReferrals.length },
            { id: 'rates', label: 'Rates & History' },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* Sub-tab 0: Full 360° User & Referral Inspector */}
      {subTab === 'inspector' ? (
        <AdminUserReferralInspector
          data={data}
          selectedUid={localSelectedUid}
          onSelectUid={(uid) => {
            setLocalSelectedUid(uid);
            if (onSelectUid) onSelectUid(uid);
          }}
        />
      ) : null}

      {/* Sub-tab 1: Gmail-to-Gmail Referral Tree */}
      {subTab === 'tree' ? (
        <div className="space-y-4">
          <div className="bg-white border-2 border-violet-100 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTreeFilter('WITH_REFS')}
                className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-all ${
                  treeFilter === 'WITH_REFS'
                    ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-xs'
                    : 'bg-violet-50 text-violet-800 hover:bg-violet-100'
                }`}
              >
                With Referrals Only ({parentsWithRefsCount})
              </button>
              <button
                type="button"
                onClick={() => setTreeFilter('ALL')}
                className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-all ${
                  treeFilter === 'ALL'
                    ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-xs'
                    : 'bg-violet-50 text-violet-800 hover:bg-violet-100'
                }`}
              >
                All Gmails ({analytics.referralTree.length})
              </button>
            </div>
            <div className="relative sm:w-80">
              <Search className="w-4 h-4 text-violet-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={treeSearch}
                onChange={(e) => setTreeSearch(e.target.value)}
                placeholder="Search parent Gmail or joined child Gmail..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-violet-50/50 border border-violet-200 rounded-xl focus:outline-none focus:border-pink-500"
              />
            </div>
          </div>

          {filteredTree.length === 0 ? (
            <div className="bg-white border-2 border-violet-100 rounded-2xl p-10 text-center space-y-2">
              <Users className="w-8 h-8 text-violet-300 mx-auto" />
              <div className="text-sm font-bold text-slate-800">
                No matching Gmail referral network found
              </div>
              <p className="text-xs text-slate-500">
                Switch to &ldquo;All Gmails&rdquo; or clear the search filter to view every account.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredTree.map((row) => {
                const isCollapsed = Boolean(collapsedUids[row.referrer.uid]);
                const hasChildren = row.children.length > 0;
                return (
                  <div
                    key={row.referrer.uid}
                    className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs"
                  >
                    {/* Parent Gmail Header */}
                    <div className="px-5 py-4 bg-gradient-to-r from-violet-50 via-fuchsia-50/60 to-pink-50 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-violet-100">
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-pink-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-xs">
                          {row.referrer.fullName.slice(0, 1).toUpperCase() || 'U'}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-900 break-all">
                              <Mail className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                              {row.referrerEmail}
                            </span>
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-white border border-violet-200 text-violet-700">
                              Code: {row.referrer.referralCode}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            {row.referrer.fullName} · ID{' '}
                            <span className="font-mono">{row.referrer.userCode}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <div className="bg-white border border-violet-200 rounded-xl px-3 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-violet-700">Gmails Joined</div>
                          <div className="text-sm font-extrabold font-mono tabular-nums text-slate-900">
                            {row.totalJoined}
                          </div>
                        </div>
                        <div className="bg-white border border-pink-200 rounded-xl px-3 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-pink-600">Active Today</div>
                          <div className="text-sm font-extrabold font-mono tabular-nums text-pink-600">
                            {row.activeJoinedToday} / {row.totalJoined}
                          </div>
                        </div>
                        <div className="bg-white border border-emerald-200 rounded-xl px-3 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-emerald-700">Affiliate Earned</div>
                          <div className="text-sm font-extrabold font-mono tabular-nums text-emerald-700">
                            {formatINR(row.totalCommissionEarned)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleInspectUser(row.referrer.uid)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 rounded-xl shadow-xs whitespace-nowrap"
                        >
                          Full Details →
                        </button>
                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={() => toggleCollapse(row.referrer.uid)}
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-violet-800 bg-white hover:bg-violet-100 border border-violet-200 rounded-xl"
                          >
                            {isCollapsed ? (
                              <>
                                Show Gmails <ChevronDown className="w-3.5 h-3.5" />
                              </>
                            ) : (
                              <>
                                Hide <ChevronUp className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Child Gmails Joined Under This Parent Gmail */}
                    {hasChildren && !isCollapsed ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-violet-50/40 border-b border-violet-100 font-bold text-violet-900">
                              <th className="py-2.5 px-4">Joined Child Gmail</th>
                              <th className="py-2.5 px-4">Plan</th>
                              <th className="py-2.5 px-4">Today Links</th>
                              <th className="py-2.5 px-4 text-right">Total Links</th>
                              <th className="py-2.5 px-4">Work Status</th>
                              <th className="py-2.5 px-4 text-right">Affiliate Earned</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-violet-50">
                            {row.children.map((child) => {
                              return (
                                <tr key={child.uid} className="hover:bg-pink-50/30">
                                  <td className="py-3 px-4">
                                    <button
                                      type="button"
                                      onClick={() => handleInspectUser(child.uid)}
                                      className="text-left group"
                                    >
                                      <div className="font-bold text-indigo-900 group-hover:text-fuchsia-700 group-hover:underline break-all">
                                        {child.email}
                                      </div>
                                      <div className="text-[11px] text-slate-500">
                                        {child.fullName}{' '}
                                        {child.userCode ? `· ${child.userCode}` : ''} · Click for full
                                        history
                                      </div>
                                    </button>
                                  </td>
                                  <td className="py-3 px-4 font-mono font-semibold text-violet-700 whitespace-nowrap">
                                    {child.planPages ? 'Active Plan' : 'No Plan'}
                                  </td>
                                  <td className="py-3 px-4 font-mono tabular-nums font-extrabold text-pink-600">
                                    {child.todayLinks} {child.todayLinks === 1 ? 'link' : 'links'}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-800">
                                    {child.totalLinks}
                                  </td>
                                  <td className="py-3 px-4 whitespace-nowrap">
                                    {child.isActiveToday ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-gradient-to-r from-violet-600 to-pink-600 text-white">
                                        <Flame className="w-3 h-3" />
                                        Active Today
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600">
                                        No Links Today
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums font-extrabold text-emerald-700 whitespace-nowrap">
                                    {formatINR(child.totalCommissionEarned)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : !hasChildren ? (
                      <div className="px-5 py-3 text-xs text-slate-400">
                        Is Gmail ke neeche abhi koi referral Gmail join nahi hua hai.
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Sub-tab 2: Flat Referral Status Table */}
      {subTab === 'referrals' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-pink-50">
            <h2 className="text-sm font-extrabold text-slate-900">
              All Direct Referrals ({data.affiliateReferrals.length})
            </h2>
            <p className="text-xs text-violet-700 mt-0.5">
              Update referral status or verify weekly commission payouts.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-violet-50/40 border-b border-violet-100 font-bold text-violet-900">
                  <th className="py-3 px-4">Referrer Gmail</th>
                  <th className="py-3 px-4">Joined Gmail</th>
                  <th className="py-3 px-4">Plan / Pages</th>
                  <th className="py-3 px-4 text-right">Last Week</th>
                  <th className="py-3 px-4 text-right">Total Earned</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-violet-50">
                {data.affiliateReferrals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No direct referrals recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.affiliateReferrals.map((r) => {
                    const parentUser = analytics.userMap.get(r.referrerUid);
                    const childUser = analytics.userMap.get(r.referredUid);
                    return (
                      <tr key={r.id} className="hover:bg-pink-50/30">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => handleInspectUser(r.referrerUid)}
                            className="text-left group"
                          >
                            <div className="font-bold text-violet-800 group-hover:text-pink-600 group-hover:underline break-all">
                              {parentUser?.email || r.referrerCode}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {parentUser?.fullName ? `${parentUser.fullName} · ` : ''}
                              {r.referrerCode}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => handleInspectUser(r.referredUid)}
                            className="text-left group"
                          >
                            <div className="font-bold text-slate-900 group-hover:text-fuchsia-700 group-hover:underline break-all">
                              {childUser?.email || r.referredCode}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {r.referredName} · {r.referredCode}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {r.referredPlanPages || 0} Plan · {r.activePagesCount || 0} Active
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatINR(r.lastWeekCommission || 0)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-extrabold text-emerald-700">
                          {formatINR(r.totalCommissionEarned || 0)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <select
                            value={r.status}
                            onChange={async (e) => {
                              await adminUpdateReferralStatus(
                                userProfile,
                                r.id,
                                e.target.value as 'pending' | 'active' | 'inactive' | 'flagged',
                              );
                              pushToast(
                                'success',
                                'Referral Updated',
                                `Status set to ${e.target.value}.`,
                              );
                            }}
                            className="px-2.5 py-1.5 text-xs font-bold bg-white border border-violet-200 rounded-lg"
                          >
                            <option value="pending">Pending</option>
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                            <option value="flagged">Flagged (Fraud)</option>
                          </select>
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

      {/* Sub-tab 3: Rates & Credit History */}
      {subTab === 'rates' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveRates}
            className="bg-white border-2 border-violet-100 rounded-2xl p-6 space-y-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Monthly Salary &amp; Weekly Affiliate Rates
                </h2>
                <p className="text-xs text-slate-500">
                  Applies to upcoming cycles; past credited records stay unchanged.
                </p>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-xl shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Rates'}
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <div className="text-xs font-bold text-violet-800">
                  Unlimited Plan Base Monthly Salary (₹ / month)
                </div>
                <input
                  type="number"
                  min={0}
                  value={salSingle}
                  onChange={(e) => setSalSingle(e.target.value)}
                  className="w-full max-w-xs px-3.5 py-2 text-sm font-mono font-bold border border-violet-200 rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-pink-700">
                  Affiliate Commission (% Per Approved Page)
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[5, 10, 15, 20, 25].map((pctPreset) => (
                    <button
                      key={pctPreset}
                      type="button"
                      onClick={() => setAffiliatePctInput(String(pctPreset))}
                      className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border ${
                        Number(affiliatePctInput) === pctPreset
                          ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white border-transparent'
                          : 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100'
                      }`}
                    >
                      {pctPreset}%
                    </button>
                  ))}
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={affiliatePctInput}
                      onChange={(e) => setAffiliatePctInput(e.target.value)}
                      className="w-24 px-3 py-1.5 text-sm font-mono font-bold border border-pink-200 rounded-xl"
                    />
                    <span className="text-xs font-extrabold text-pink-700">%</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600">
                  Har approved page par referrer ko{' '}
                  <span className="font-mono font-bold text-emerald-700">
                    {formatINR(
                      round2(
                        ((Math.max(0, Number(perLinkRateInput) || 0) *
                          Math.max(0, Math.min(100, Number(affiliatePctInput) || 0))) /
                          100),
                      ),
                    )}
                  </span>{' '}
                  ({Math.max(0, Math.min(100, Number(affiliatePctInput) || 0))}% of{' '}
                  {formatINR(Math.max(0, Number(perLinkRateInput) || 0))}) milega.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-violet-100 space-y-3">
              <div>
                <div className="text-xs font-bold text-violet-900">
                  Per-Link Amount (Facebook Pages, Facebook ID &amp; Old Facebook ID)
                </div>
                <p className="text-[11px] text-slate-500">
                  Teeno sections ke liye alag-alag rate set karein — har link paste box aur submitted
                  link ke samne section ke hisaab se rate dikhega.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-xl bg-fuchsia-50/60 border border-fuchsia-200 p-3 space-y-2">
                  <div className="text-xs font-bold text-fuchsia-900">Facebook Pages (₹)</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[1.5, 2, 2.5, 3].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPerLinkRateInput(String(preset))}
                        className={`px-2 py-1 text-[11px] font-mono font-bold rounded-lg border ${
                          Number(perLinkRateInput) === preset
                            ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent'
                            : 'bg-white text-fuchsia-800 border-fuchsia-200'
                        }`}
                      >
                        {formatINR(preset)}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      step="0.5"
                      value={perLinkRateInput}
                      onChange={(e) => setPerLinkRateInput(e.target.value)}
                      className="w-20 ml-auto px-2.5 py-1 text-xs font-mono font-extrabold bg-white border border-fuchsia-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-cyan-50/60 border border-cyan-200 p-3 space-y-2">
                  <div className="text-xs font-bold text-cyan-900">Facebook ID (₹)</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[1.5, 2, 3, 5].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPerLinkIdRateInput(String(preset))}
                        className={`px-2 py-1 text-[11px] font-mono font-bold rounded-lg border ${
                          Number(perLinkIdRateInput) === preset
                            ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white border-transparent'
                            : 'bg-white text-cyan-800 border-cyan-200'
                        }`}
                      >
                        {formatINR(preset)}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      step="0.5"
                      value={perLinkIdRateInput}
                      onChange={(e) => setPerLinkIdRateInput(e.target.value)}
                      className="w-20 ml-auto px-2.5 py-1 text-xs font-mono font-extrabold bg-white border border-cyan-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-amber-50/60 border border-amber-200 p-3 space-y-2">
                  <div className="text-xs font-bold text-amber-900">Old Facebook ID (₹)</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[2, 5, 10, 15].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPerLinkOldIdRateInput(String(preset))}
                        className={`px-2 py-1 text-[11px] font-mono font-bold rounded-lg border ${
                          Number(perLinkOldIdRateInput) === preset
                            ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white border-transparent'
                            : 'bg-white text-amber-900 border-amber-200'
                        }`}
                      >
                        {formatINR(preset)}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      step="0.5"
                      value={perLinkOldIdRateInput}
                      onChange={(e) => setPerLinkOldIdRateInput(e.target.value)}
                      className="w-20 ml-auto px-2.5 py-1 text-xs font-mono font-extrabold bg-white border border-amber-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </div>
          </form>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-violet-100 bg-violet-50/50">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Salary History ({data.weeklySalaries.length})
                </h2>
              </div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-violet-50/30 border-b border-violet-100 font-bold text-violet-900">
                      <th className="py-2.5 px-3">Week</th>
                      <th className="py-2.5 px-3">Creator</th>
                      <th className="py-2.5 px-3 text-right">Pages</th>
                      <th className="py-2.5 px-3 text-right">Credited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-violet-50">
                    {data.weeklySalaries.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-500">
                          No salaries credited yet.
                        </td>
                      </tr>
                    ) : (
                      data.weeklySalaries.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2.5 px-3 font-mono">{s.weekKey}</td>
                          <td className="py-2.5 px-3">{s.userName || s.userCode}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {s.verifiedActivePages}/{s.planPages}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                            {formatINR(s.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-violet-100 bg-pink-50/50">
                <h2 className="text-sm font-extrabold text-slate-900">
                  Affiliate Commission History ({data.weeklyCommissions.length})
                </h2>
              </div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-pink-50/30 border-b border-violet-100 font-bold text-violet-900">
                      <th className="py-2.5 px-3">Week</th>
                      <th className="py-2.5 px-3">From Referred</th>
                      <th className="py-2.5 px-3 text-right">Pages</th>
                      <th className="py-2.5 px-3 text-right">Credited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-violet-50">
                    {data.weeklyCommissions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-500">
                          No affiliate commissions credited yet.
                        </td>
                      </tr>
                    ) : (
                      data.weeklyCommissions.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 px-3 font-mono">{c.weekKey}</td>
                          <td className="py-2.5 px-3">
                            {c.referredName || c.referredUid.slice(0, 8)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {c.verifiedActivePages}{' '}
                            {c.verifiedActivePages === 1 ? 'Page' : 'Pages'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-violet-700">
                            {formatINR(c.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ==================== 2. PAYMENTS, WITHDRAWALS & WALLETS ====================
export function AdminWalletPayoutsTab({ data }: { data: AdminDataset }) {
  const { userProfile, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'training' | 'withdrawals' | 'wallets'>('training');
  const [wdFilter, setWdFilter] = useState<'OPEN' | 'PAID' | 'REJECTED' | 'ALL'>('OPEN');
  const [walletSearch, setWalletSearch] = useState('');
  const [showLedger, setShowLedger] = useState(false);

  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [noteInputs] = useState<Record<string, string>>({});
  const [statusSelections, setStatusSelections] = useState<Record<string, WithdrawalStatus>>({});
  const [processingWdId, setProcessingWdId] = useState<string | null>(null);

  // Manual wallet adjustment form
  const [adjUserId, setAdjUserId] = useState('');
  const [adjDir, setAdjDir] = useState<'credit' | 'debit'>('credit');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDesc, setAdjDesc] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Transaction history filter
  const [txnFilter, setTxnFilter] = useState<'ALL' | WalletTransactionType>('ALL');

  const filteredUsers = useMemo(() => {
    if (!walletSearch.trim()) return data.users;
    const q = walletSearch.toLowerCase();
    return data.users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.userCode.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q),
    );
  }, [data.users, walletSearch]);

  if (!userProfile) return null;

  const walletMap = new Map(data.wallets.map((w) => [w.userId, w]));
  const methodMap = new Map(data.paymentMethods.map((m) => [m.userId, m]));
  const userMap = new Map(data.users.map((u) => [u.uid, u]));

  const pendingTrainingCount =
    data.planPurchases.filter((p) => p.paymentStatus === 'pending').length +
    data.trainingPurchases.filter((t) => t.status === 'pending').length;
  const openWithdrawalsCount = data.withdrawalRequests.filter(
    (w) => w.status !== 'Paid' && w.status !== 'Rejected',
  ).length;

  const filteredWithdrawals = data.withdrawalRequests.filter((w) => {
    if (wdFilter === 'OPEN') return w.status !== 'Paid' && w.status !== 'Rejected';
    if (wdFilter === 'PAID') return w.status === 'Paid';
    if (wdFilter === 'REJECTED') return w.status === 'Rejected';
    return true;
  });

  const filteredTransactions =
    txnFilter === 'ALL'
      ? data.walletTransactions
      : data.walletTransactions.filter((t) => t.type === txnFilter);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = data.users.find((u) => u.uid === adjUserId);
    if (!target) return;
    setAdjusting(true);
    try {
      await adminAdjustUserWallet(userProfile, target, adjDir, Number(adjAmount), adjDesc);
      setAdjAmount('');
      setAdjDesc('');
      pushToast('success', 'Wallet Updated', `${target.fullName} balance adjusted.`);
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Unable to adjust.');
    } finally {
      setAdjusting(false);
    }
  };

  const copyPayoutInfo = (label: string, text: string) => {
    const val = text.trim();
    if (!val) return;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(val).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    pushToast('info', `${label} Copied`, val);
  };

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600 rounded-2xl p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Payments, Withdrawals &amp; Wallets
            </h1>
            <p className="text-xs sm:text-sm text-white/90 mt-1">
              Approve user UPI payments (UTR), send Bank/UPI withdrawals, and manage creator wallets.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2 text-center">
              <div className="text-[10px] font-semibold text-white/85">UTR Pending</div>
              <div className="text-base font-extrabold font-mono tabular-nums">
                {pendingTrainingCount}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2 text-center">
              <div className="text-[10px] font-semibold text-white/85">Open Withdrawals</div>
              <div className="text-base font-extrabold font-mono tabular-nums">
                {openWithdrawalsCount}
              </div>
            </div>
          </div>
        </div>
      </div>

      <VioletSubTabBar
        tabs={[
          { id: 'training', label: 'Plan Payments (UTR)', count: pendingTrainingCount },
          { id: 'withdrawals', label: 'Withdrawals (Bank/UPI)', count: openWithdrawalsCount },
          { id: 'wallets', label: 'Wallets & Ledger' },
        ]}
        active={subTab}
        onChange={setSubTab}
      />

      {/* Sub-tab 1: Training Payments (UTR) */}
      {subTab === 'training' ? <AdminTrainingPaymentsSection data={data} /> : null}

      {/* Sub-tab 2: Withdrawal Requests */}
      {subTab === 'withdrawals' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-pink-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'OPEN', label: `Open (${openWithdrawalsCount})` },
                  { id: 'PAID', label: 'Paid' },
                  { id: 'REJECTED', label: 'Rejected' },
                  { id: 'ALL', label: `All (${data.withdrawalRequests.length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setWdFilter(f.id)}
                  className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
                    wdFilter === f.id
                      ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-xs'
                      : 'bg-white text-violet-800 hover:bg-violet-100 border border-violet-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-violet-100">
            {filteredWithdrawals.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                {wdFilter === 'OPEN'
                  ? 'No open withdrawal requests right now.'
                  : 'No withdrawal requests in this filter.'}
              </div>
            ) : (
              filteredWithdrawals.map((w) => {
                const u = userMap.get(w.userId);
                const pm = methodMap.get(w.userId);
                const finalized = w.status === 'Paid' || w.status === 'Rejected';
                const chosenStatus = statusSelections[w.id] || w.status;

                const isBank = w.methodType === 'bank';
                const resolvedUpiId = (w.upiId || pm?.upiId || '').trim();
                const resolvedUpiHolder = (
                  w.accountHolderName ||
                  pm?.upiHolderName ||
                  w.userName ||
                  ''
                ).trim();
                const resolvedBankHolder = (
                  w.accountHolderName ||
                  pm?.bankHolderName ||
                  w.userName ||
                  ''
                ).trim();
                const resolvedBankName = (w.bankName || pm?.bankName || '').trim();
                const resolvedAccountNumber = (w.accountNumber || pm?.accountNumber || '').trim();
                const resolvedIfsc = (w.ifscCode || pm?.ifscCode || '').trim().toUpperCase();

                const copyAllText = isBank
                  ? `Name: ${resolvedBankHolder} | Bank: ${resolvedBankName} | A/C: ${resolvedAccountNumber} | IFSC: ${resolvedIfsc}`
                  : resolvedUpiId;

                const exactInrLabel = `₹${w.amount.toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}`;
                const formattedAmount = formatINR(w.amount);

                return (
                  <div
                    key={w.id}
                    className="p-5 space-y-4 hover:bg-pink-50/25 transition-colors"
                  >
                    {/* Header row: user identity + chosen method badge + payout amount */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-extrabold text-violet-800">
                            {w.requestCode}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-extrabold rounded-md border ${
                              isBank
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200'
                            }`}
                          >
                            {isBank ? (
                              <Building2 className="w-3 h-3" />
                            ) : (
                              <Smartphone className="w-3 h-3" />
                            )}
                            {isBank ? 'Bank Transfer Selected' : 'UPI Payout Selected'}
                          </span>
                          <StatusText status={w.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900">{w.userName}</span>
                          {w.userCode ? (
                            <span className="font-mono text-[11px] text-slate-500">
                              ({w.userCode})
                            </span>
                          ) : null}
                          {u?.email ? (
                            <span className="font-mono text-[11px] text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md border border-violet-200">
                              {u.email}
                            </span>
                          ) : null}
                          {u?.phone ? (
                            <span className="font-mono text-[11px] text-slate-600">
                              · {u.phone}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Requested {formatTimestamp(w.createdAt)}
                          {w.utrReference ? ` · UTR: ${w.utrReference}` : ''}
                          {w.adminNote ? ` · Note: ${w.adminNote}` : ''}
                        </div>
                      </div>

                      <div className="sm:text-right shrink-0">
                        <div className="text-2xl font-extrabold font-mono tabular-nums text-violet-900">
                          {formattedAmount}
                        </div>
                        {formattedAmount !== exactInrLabel ? (
                          <div className="text-[11px] font-mono font-bold text-emerald-700">
                            Pay exact: {exactInrLabel}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Structured Chosen Payout Details Card (Easy to Pay & Copy) */}
                    <div
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isBank
                          ? 'bg-indigo-50/50 border-indigo-200/80'
                          : 'bg-fuchsia-50/50 border-fuchsia-200/80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div
                          className={`text-xs font-extrabold flex items-center gap-1.5 ${
                            isBank ? 'text-indigo-900' : 'text-fuchsia-900'
                          }`}
                        >
                          {isBank ? (
                            <Building2 className="w-4 h-4 text-indigo-600" />
                          ) : (
                            <Smartphone className="w-4 h-4 text-fuchsia-600" />
                          )}
                          <span>
                            {isBank
                              ? 'User Bank Account Details (Send Money Here)'
                              : 'User UPI Payment Details (Send Money Here)'}
                          </span>
                        </div>
                        {copyAllText ? (
                          <button
                            type="button"
                            onClick={() =>
                              copyPayoutInfo(
                                isBank ? 'All Bank Details' : 'UPI ID',
                                copyAllText,
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-violet-800 bg-white hover:bg-violet-50 border border-violet-200 rounded-lg shadow-2xs"
                          >
                            <Copy className="w-3 h-3" />
                            {isBank ? 'Copy All Bank Details' : 'Copy UPI ID'}
                          </button>
                        ) : null}
                      </div>

                      {isBank ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          <div className="bg-white rounded-xl border border-indigo-100 p-2.5">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              Account Holder Name
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-900 break-words">
                                {resolvedBankHolder || '—'}
                              </span>
                              {resolvedBankHolder ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyPayoutInfo('Account Holder Name', resolvedBankHolder)
                                  }
                                  className="p-1 text-indigo-600 hover:bg-indigo-50 rounded-md shrink-0"
                                  title="Copy Holder Name"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                            </div>
                          </div>

                          <div className="bg-white rounded-xl border border-indigo-100 p-2.5">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              Bank Name
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-900 break-words">
                                {resolvedBankName || '—'}
                              </span>
                              {resolvedBankName ? (
                                <button
                                  type="button"
                                  onClick={() => copyPayoutInfo('Bank Name', resolvedBankName)}
                                  className="p-1 text-indigo-600 hover:bg-indigo-50 rounded-md shrink-0"
                                  title="Copy Bank Name"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                            </div>
                          </div>

                          <div className="bg-white rounded-xl border border-indigo-100 p-2.5">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              Account Number
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-xs font-mono font-extrabold text-indigo-950 break-all">
                                {resolvedAccountNumber || '—'}
                              </span>
                              {resolvedAccountNumber ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyPayoutInfo('Account Number', resolvedAccountNumber)
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md shrink-0"
                                  title="Copy Account Number"
                                >
                                  <Copy className="w-3 h-3" />
                                  Copy
                                </button>
                              ) : null}
                            </div>
                          </div>

                          <div className="bg-white rounded-xl border border-indigo-100 p-2.5">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              IFSC Code
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-xs font-mono font-extrabold text-indigo-950">
                                {resolvedIfsc || '—'}
                              </span>
                              {resolvedIfsc ? (
                                <button
                                  type="button"
                                  onClick={() => copyPayoutInfo('IFSC Code', resolvedIfsc)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md shrink-0"
                                  title="Copy IFSC Code"
                                >
                                  <Copy className="w-3 h-3" />
                                  Copy
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="bg-white rounded-xl border border-fuchsia-100 p-3">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              UPI ID
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-sm font-mono font-extrabold text-fuchsia-800 break-all">
                                {resolvedUpiId || '—'}
                              </span>
                              {resolvedUpiId ? (
                                <button
                                  type="button"
                                  onClick={() => copyPayoutInfo('UPI ID', resolvedUpiId)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-fuchsia-700 bg-fuchsia-50 hover:bg-fuchsia-100 rounded-lg shrink-0"
                                  title="Copy UPI ID"
                                >
                                  <Copy className="w-3 h-3" />
                                  Copy UPI
                                </button>
                              ) : null}
                            </div>
                          </div>

                          <div className="bg-white rounded-xl border border-fuchsia-100 p-3">
                            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              UPI Account Holder Name
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-sm font-extrabold text-slate-900 break-words">
                                {resolvedUpiHolder || '—'}
                              </span>
                              {resolvedUpiHolder ? (
                                <button
                                  type="button"
                                  onClick={() => copyPayoutInfo('Holder Name', resolvedUpiHolder)}
                                  className="p-1 text-fuchsia-700 hover:bg-fuchsia-50 rounded-md shrink-0"
                                  title="Copy Holder Name"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Optional secondary saved payout method reference if user has both */}
                      {isBank && pm?.upiId ? (
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 pt-0.5">
                          <span>Alternate saved UPI:</span>
                          <span className="font-mono font-semibold text-slate-700">{pm.upiId}</span>
                        </div>
                      ) : !isBank && pm?.accountNumber ? (
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2 pt-0.5">
                          <span>Alternate saved Bank:</span>
                          <span className="font-mono font-semibold text-slate-700">
                            {pm.bankName} · A/C {pm.accountNumber} ({pm.ifscCode})
                          </span>
                        </div>
                      ) : null}
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="text-[11px] text-slate-500">
                        {finalized
                          ? `Finalized status: ${w.status}`
                          : 'Send payout using the details above, enter UTR/Ref number, then click Mark Paid.'}
                      </div>

                      {finalized ? (
                        <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg">
                          {w.status}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                          <input
                            type="text"
                            value={utrInputs[w.id] ?? w.utrReference ?? ''}
                            onChange={(e) =>
                              setUtrInputs((prev) => ({ ...prev, [w.id]: e.target.value }))
                            }
                            placeholder="Bank / UPI UTR"
                            className="w-full sm:w-44 min-h-[40px] px-3 py-2 text-xs font-mono bg-white border border-violet-200 rounded-xl"
                          />
                          <button
                            type="button"
                            disabled={processingWdId === w.id}
                            onClick={async () => {
                              setProcessingWdId(w.id);
                              try {
                                await adminProcessWithdrawal(
                                  userProfile,
                                  w,
                                  'Paid',
                                  utrInputs[w.id] ?? w.utrReference ?? '',
                                  noteInputs[w.id] ?? w.adminNote ?? 'Paid via Bank/UPI',
                                );
                                pushToast('success', 'Marked Paid', `${w.requestCode} completed.`);
                              } catch (err) {
                                pushToast(
                                  'error',
                                  'Payout Update Failed',
                                  err instanceof Error ? err.message : 'Unable to mark paid.',
                                );
                              } finally {
                                setProcessingWdId(null);
                              }
                            }}
                            className="flex-1 sm:flex-initial min-h-[40px] inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {processingWdId === w.id ? 'Processing...' : 'Mark Paid'}
                          </button>
                          <button
                            type="button"
                            disabled={processingWdId === w.id}
                            onClick={async () => {
                              setProcessingWdId(w.id);
                              try {
                                await adminProcessWithdrawal(
                                  userProfile,
                                  w,
                                  'Rejected',
                                  utrInputs[w.id] ?? w.utrReference ?? '',
                                  noteInputs[w.id] ??
                                    w.adminNote ??
                                    'Rejected — refunded to wallet',
                                );
                                pushToast(
                                  'info',
                                  'Withdrawal Rejected',
                                  `${formatINR(w.amount)} refunded to wallet.`,
                                );
                              } catch (err) {
                                pushToast(
                                  'error',
                                  'Reject Failed',
                                  err instanceof Error ? err.message : 'Unable to reject withdrawal.',
                                );
                              } finally {
                                setProcessingWdId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 rounded-lg whitespace-nowrap"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                          <select
                            value={chosenStatus}
                            disabled={processingWdId === w.id}
                            onChange={async (e) => {
                              const nextSt = e.target.value as WithdrawalStatus;
                              setStatusSelections((prev) => ({ ...prev, [w.id]: nextSt }));
                              setProcessingWdId(w.id);
                              try {
                                await adminProcessWithdrawal(
                                  userProfile,
                                  w,
                                  nextSt,
                                  utrInputs[w.id] ?? w.utrReference ?? '',
                                  noteInputs[w.id] ?? w.adminNote ?? '',
                                );
                                pushToast('success', `Status → ${nextSt}`, `${w.requestCode} updated.`);
                              } catch (err) {
                                pushToast(
                                  'error',
                                  'Status Update Failed',
                                  err instanceof Error ? err.message : 'Unable to update status.',
                                );
                              } finally {
                                setProcessingWdId(null);
                              }
                            }}
                            className="px-2 py-1.5 text-xs bg-white border border-violet-200 rounded-lg text-slate-700 disabled:opacity-50"
                            title="Change workflow stage"
                          >
                            {WITHDRAWAL_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {/* Sub-tab 3: User Wallets, Manual Adjustment & Ledger */}
      {subTab === 'wallets' ? (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-pink-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-violet-700" />
                  User Wallets &amp; Bank / UPI ({filteredUsers.length})
                </h2>
                <div className="relative sm:w-64">
                  <Search className="w-3.5 h-3.5 text-violet-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={walletSearch}
                    onChange={(e) => setWalletSearch(e.target.value)}
                    placeholder="Search Gmail or name..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-violet-200 rounded-xl"
                  />
                </div>
              </div>
              <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-violet-50/40 border-b border-violet-100 font-bold text-violet-900">
                      <th className="py-3 px-4">Gmail / User</th>
                      <th className="py-3 px-4 text-right">Available</th>
                      <th className="py-3 px-4 text-right">Withdrawn</th>
                      <th className="py-3 px-4">Saved Bank / UPI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-violet-50">
                    {filteredUsers.map((u) => {
                      const w = walletMap.get(u.uid);
                      const pm = methodMap.get(u.uid);
                      return (
                        <tr key={u.uid} className="hover:bg-pink-50/30">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 break-all">{u.email}</div>
                            <div className="text-[11px] text-slate-500">
                              {u.fullName} · <span className="font-mono">{u.userCode}</span>
                            </div>
                            {u.assignedPageName ? (
                              <div className="mt-1 inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
                                Assigned: {u.assignedPageName}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-extrabold text-violet-700">
                            {formatINR(w?.availableBalance || 0)}
                            {(w?.reservedBalance || 0) > 0 ? (
                              <div className="text-[10px] font-normal text-amber-700">
                                +{formatINR(w?.reservedBalance || 0)} reserved
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {formatINR(w?.totalWithdrawn || 0)}
                          </td>
                          <td className="py-3 px-4 text-[11px] text-slate-600">
                            {pm?.upiId ? <div className="font-mono">UPI: {pm.upiId}</div> : null}
                            {pm?.accountNumber ? (
                              <div className="font-mono">
                                {pm.bankName} · {pm.accountNumber} ({pm.ifscCode})
                              </div>
                            ) : null}
                            {!pm?.upiId && !pm?.accountNumber ? (
                              <span className="text-slate-400">Not added</span>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <form
              onSubmit={handleAdjust}
              className="lg:col-span-4 bg-white border-2 border-violet-100 rounded-2xl p-5 space-y-4 shadow-xs"
            >
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Manual Wallet Adjustment</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Credit a bonus or debit a correction directly to any user&apos;s wallet.
                </p>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">User (Gmail)</label>
                <select
                  required
                  value={adjUserId}
                  onChange={(e) => setAdjUserId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl"
                >
                  <option value="">-- Select user --</option>
                  {data.users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.email} ({u.fullName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Action</label>
                  <select
                    value={adjDir}
                    onChange={(e) => setAdjDir(e.target.value as 'credit' | 'debit')}
                    className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl"
                  >
                    <option value="credit">Credit (+)</option>
                    <option value="debit">Debit (-)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-violet-200 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Reason</label>
                <input
                  type="text"
                  required
                  value={adjDesc}
                  onChange={(e) => setAdjDesc(e.target.value)}
                  placeholder="Bonus / correction / manual payout"
                  className="w-full px-3 py-2 text-xs border border-violet-200 rounded-xl"
                />
              </div>
              <button
                type="submit"
                disabled={adjusting}
                className="w-full py-2.5 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-xl shadow-xs"
              >
                {adjusting ? 'Applying...' : 'Apply Adjustment'}
              </button>
            </form>
          </div>

          {/* Transaction Ledger Toggleable Panel */}
          <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-pink-50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Wallet Transaction Ledger ({filteredTransactions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Complete history of link earnings, affiliate commissions, and withdrawals.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {showLedger ? (
                  <select
                    value={txnFilter}
                    onChange={(e) => setTxnFilter(e.target.value as 'ALL' | WalletTransactionType)}
                    className="px-3 py-1.5 text-xs bg-white border border-violet-200 rounded-xl"
                  >
                    <option value="ALL">All Types</option>
                    <option value="Link Approval Credit">Link Approval Credit</option>
                    <option value="Weekly Salary Credit">Weekly Salary Credit</option>
                    <option value="Monthly Salary">Monthly Salary</option>
                    <option value="Affiliate Commission">Affiliate Commission</option>
                    <option value="Withdrawal">Withdrawal</option>
                    <option value="Refund">Refund</option>
                    <option value="Admin Adjustment">Admin Adjustment</option>
                  </select>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowLedger((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-violet-800 bg-white hover:bg-violet-100 border border-violet-200 rounded-xl"
                >
                  {showLedger ? 'Hide Ledger' : 'Show Ledger'}
                  {showLedger ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {showLedger ? (
              <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-violet-50/40 border-b border-violet-100 font-bold text-violet-900">
                      <th className="py-3 px-4">Date &amp; ID</th>
                      <th className="py-3 px-4">Gmail / User</th>
                      <th className="py-3 px-4">Type &amp; Note</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-violet-50">
                    {filteredTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-500">
                          No transactions found.
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.slice(0, 100).map((t) => {
                        const u = userMap.get(t.userId);
                        return (
                          <tr key={t.id} className="hover:bg-pink-50/30">
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-mono font-bold text-slate-900">{t.txnCode}</div>
                              <div className="text-[11px] text-slate-400">
                                {formatTimestamp(t.createdAt)}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900">
                                {u?.email || u?.fullName || 'Creator'}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {u?.userCode || t.userId.slice(0, 8)}
                              </div>
                            </td>
                            <td className="py-3 px-4 max-w-md">
                              <div className="font-semibold text-slate-800">{t.type}</div>
                              <div className="text-slate-500 truncate">{t.description}</div>
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums font-extrabold ${
                                t.direction === 'credit' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {t.direction === 'credit' ? '+' : '-'}
                              {formatINR(t.amount)}
                            </td>
                            <td className="py-3 px-4">
                              <StatusText status={t.status} />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ==================== 3. SETTINGS, UPI QR CODE, TRAINING VIDEOS & SUPPORT ====================
function AdminTelegramContactsCard() {
  const { userProfile, settings, pushToast } = useApp();
  const [workMaterialTg, setWorkMaterialTg] = useState(settings.workMaterialTelegram || '');
  const [customerSupportTg, setCustomerSupportTg] = useState(
    settings.customerSupportTelegram || '',
  );
  const [cardsDraft, setCardsDraft] = useState<TelegramCardsConfig>(() =>
    sanitizeTelegramCardsConfig(settings.telegramCardsConfig),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setWorkMaterialTg(settings.workMaterialTelegram || '');
    setCustomerSupportTg(settings.customerSupportTelegram || '');
    setCardsDraft(sanitizeTelegramCardsConfig(settings.telegramCardsConfig));
  }, [
    settings.workMaterialTelegram,
    settings.customerSupportTelegram,
    settings.telegramCardsConfig,
  ]);

  if (!userProfile) return null;

  const cleanWorkHandle = formatTelegramHandle(workMaterialTg);
  const cleanWorkUrl = getTelegramUrl(workMaterialTg);
  const cleanSupportHandle = formatTelegramHandle(customerSupportTg);
  const cleanSupportUrl = getTelegramUrl(customerSupportTg);

  const setCardField = <K extends keyof TelegramCardsConfig>(key: K, val: string) => {
    setCardsDraft((prev) => ({ ...prev, [key]: val }));
  };

  const handleResetDefaults = () => {
    setCardsDraft({ ...DEFAULT_TELEGRAM_CARDS_CONFIG });
    pushToast('info', 'Defaults Restored', 'Click Save Changes to publish default box texts.');
  };

  const handleSaveTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const normalizedWork = normalizeTelegramUsername(workMaterialTg);
      const normalizedSupport = normalizeTelegramUsername(customerSupportTg);
      const cleanedCards = sanitizeTelegramCardsConfig(cardsDraft);
      await adminSaveTelegramContacts(
        userProfile,
        normalizedWork,
        normalizedSupport,
        settings,
        cleanedCards,
      );
      setWorkMaterialTg(normalizedWork);
      setCustomerSupportTg(normalizedSupport);
      setCardsDraft(cleanedCards);
      pushToast(
        'success',
        'Telegram Boxes Updated',
        'All Work Material & Customer Support box texts and usernames are live immediately.',
      );
    } catch (err) {
      pushToast('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSaveTelegram}
      className="bg-white border-2 border-sky-200 rounded-2xl overflow-hidden shadow-xs"
    >
      <div className="px-5 py-4 bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Send className="w-4 h-4 text-white" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
              Work Material &amp; Customer Support Boxes (Telegram)
            </h2>
            <p className="text-xs text-white/90">
              Customize Telegram usernames AND every text (label, title, description, button &amp;
              empty message) shown inside both user boxes.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3 py-2 text-xs font-bold text-white/95 bg-white/15 hover:bg-white/25 border border-white/25 rounded-xl whitespace-nowrap"
          >
            Reset Texts
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold text-sky-900 bg-white hover:bg-sky-50 disabled:opacity-50 rounded-xl shadow-xs whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5 text-sky-600" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      <div className="p-5 grid md:grid-cols-2 gap-5">
        {/* Box 1: Work Material Customization */}
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
          <div className="flex items-center gap-2 pb-1 border-b border-indigo-200/70">
            <FolderOpen className="w-4 h-4 text-indigo-600" />
            <span className="text-xs font-extrabold text-indigo-950">
              Box 1 — Work Material Settings &amp; Texts
            </span>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-indigo-900 mb-1">
              Telegram Username
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-indigo-500">
                @
              </span>
              <input
                type="text"
                value={workMaterialTg}
                onChange={(e) => setWorkMaterialTg(e.target.value)}
                placeholder="your_work_material_channel (or t.me/...)"
                className="w-full pl-7 pr-3 py-2 text-xs font-mono font-semibold bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] mt-1.5">
              {cleanWorkUrl ? (
                <>
                  <span className="font-mono font-bold text-emerald-700">
                    Live: {cleanWorkHandle}
                  </span>
                  <a
                    href={cleanWorkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline"
                  >
                    <span>{cleanWorkUrl}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </>
              ) : (
                <span className="text-slate-500">
                  Paste username (with or without @) or full t.me link.
                </span>
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                Top Label (Eyebrow)
              </label>
              <input
                type="text"
                maxLength={100}
                value={cardsDraft.workMaterialLabel}
                onChange={(e) => setCardField('workMaterialLabel', e.target.value)}
                placeholder="Telegram · Work Material"
                className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                Box Heading (Title)
              </label>
              <input
                type="text"
                maxLength={120}
                value={cardsDraft.workMaterialTitle}
                onChange={(e) => setCardField('workMaterialTitle', e.target.value)}
                placeholder="Work Material"
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-indigo-900 mb-1">
              Description Text
            </label>
            <textarea
              rows={2}
              maxLength={600}
              value={cardsDraft.workMaterialDescription}
              onChange={(e) => setCardField('workMaterialDescription', e.target.value)}
              placeholder="Get daily work material, videos, and guidelines directly on Telegram."
              className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                Button Text
              </label>
              <input
                type="text"
                maxLength={80}
                value={cardsDraft.workMaterialButtonText}
                onChange={(e) => setCardField('workMaterialButtonText', e.target.value)}
                placeholder="Open Work Material"
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                Message When Username Empty
              </label>
              <input
                type="text"
                maxLength={300}
                value={cardsDraft.workMaterialEmptyText}
                onChange={(e) => setCardField('workMaterialEmptyText', e.target.value)}
                placeholder="Work Material Telegram username will be updated by Admin shortly."
                className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
          </div>
        </div>

        {/* Box 2: Customer Support Customization */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
          <div className="flex items-center gap-2 pb-1 border-b border-sky-200/70">
            <Headphones className="w-4 h-4 text-sky-600" />
            <span className="text-xs font-extrabold text-sky-950">
              Box 2 — Customer Support Settings &amp; Texts
            </span>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-sky-900 mb-1">
              Telegram Username
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-sky-500">
                @
              </span>
              <input
                type="text"
                value={customerSupportTg}
                onChange={(e) => setCustomerSupportTg(e.target.value)}
                placeholder="your_support_username (or t.me/...)"
                className="w-full pl-7 pr-3 py-2 text-xs font-mono font-semibold bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] mt-1.5">
              {cleanSupportUrl ? (
                <>
                  <span className="font-mono font-bold text-emerald-700">
                    Live: {cleanSupportHandle}
                  </span>
                  <a
                    href={cleanSupportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline"
                  >
                    <span>{cleanSupportUrl}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </>
              ) : (
                <span className="text-slate-500">
                  Paste username (with or without @) or full t.me link.
                </span>
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-sky-900 mb-1">
                Top Label (Eyebrow)
              </label>
              <input
                type="text"
                maxLength={100}
                value={cardsDraft.customerSupportLabel}
                onChange={(e) => setCardField('customerSupportLabel', e.target.value)}
                placeholder="Telegram · Customer Support"
                className="w-full px-3 py-2 text-xs bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-sky-900 mb-1">
                Box Heading (Title)
              </label>
              <input
                type="text"
                maxLength={120}
                value={cardsDraft.customerSupportTitle}
                onChange={(e) => setCardField('customerSupportTitle', e.target.value)}
                placeholder="Customer Support"
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-sky-900 mb-1">
              Description Text
            </label>
            <textarea
              rows={2}
              maxLength={600}
              value={cardsDraft.customerSupportDescription}
              onChange={(e) => setCardField('customerSupportDescription', e.target.value)}
              placeholder="Need fast help with link approvals, rejected links, or withdrawals? Message us on Telegram."
              className="w-full px-3 py-2 text-xs bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-sky-900 mb-1">
                Button Text
              </label>
              <input
                type="text"
                maxLength={80}
                value={cardsDraft.customerSupportButtonText}
                onChange={(e) => setCardField('customerSupportButtonText', e.target.value)}
                placeholder="Contact Support"
                className="w-full px-3 py-2 text-xs font-semibold bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-sky-900 mb-1">
                Message When Username Empty
              </label>
              <input
                type="text"
                maxLength={300}
                value={cardsDraft.customerSupportEmptyText}
                onChange={(e) => setCardField('customerSupportEmptyText', e.target.value)}
                placeholder="Customer Support Telegram username will be updated by Admin shortly."
                className="w-full px-3 py-2 text-xs bg-white border border-sky-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}

export function AdminSettingsTab({ data }: { data: AdminDataset }) {
  const { userProfile, settings, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'qr' | 'videos' | 'pricing' | 'telegram' | 'support'>('qr');
  const [draft, setDraft] = useState<AdminSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savingPlanBox, setSavingPlanBox] = useState(false);
  const [togglingPaymentStep, setTogglingPaymentStep] = useState(false);
  const paymentStepEnabled = isPlanPaymentRequired(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  if (!userProfile) return null;

  const openTicketsCount = data.supportTickets.filter((t) => t.status === 'Open').length;
  const planCardDraft: PlanCardConfig = {
    ...DEFAULT_PLAN_CARD_CONFIG,
    ...(draft.planCardConfig || {}),
  };

  const updatePlanCardField = (key: keyof PlanCardConfig, value: string) => {
    setDraft((prev) => ({
      ...prev,
      planCardConfig: {
        ...DEFAULT_PLAN_CARD_CONFIG,
        ...(prev.planCardConfig || {}),
        [key]: value,
      },
    }));
  };

  const handleSavePlanBoxOnly = async () => {
    setSavingPlanBox(true);
    try {
      await adminSavePlanCardSettings(
        userProfile,
        {
          planFee: Math.max(0, Number(draft.plan50Price) || 0),
          perLinkAmount: getPerLinkAmount(draft),
          affiliateCommissionPercent: getAffiliateCommissionPercent(draft),
          planCardConfig: sanitizePlanCardConfig(planCardDraft),
        },
        settings,
      );
      pushToast(
        'success',
        'Plan Box Updated',
        'Plan name, one-time fee, rates, and all box texts are live immediately.',
      );
    } catch (err) {
      pushToast(
        'error',
        'Save Failed',
        err instanceof Error ? err.message : 'Unable to save plan box settings.',
      );
    } finally {
      setSavingPlanBox(false);
    }
  };

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 720, 0.85);
      setDraft((prev) => ({ ...prev, paymentQrImageUrl: dataUrl }));
      pushToast('info', 'QR Image Loaded', 'Click Save Changes to publish.');
    } catch (err) {
      pushToast('error', 'Upload Failed', err instanceof Error ? err.message : 'Invalid image.');
    }
  };

  const handleTrainingThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 960, 0.78);
      setDraft((prev) => ({ ...prev, trainingThumbnailUrl: dataUrl }));
      pushToast('info', 'Thumbnail Ready', 'Click Save Changes to publish.');
    } catch (err) {
      pushToast('error', 'Upload Failed', err instanceof Error ? err.message : 'Invalid image.');
    }
  };

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const unifiedPrice = Math.max(0, Number(draft.plan50Price) || 0);
      const unifiedSalary = Math.max(0, Number(draft.plan50MonthlySalary) || 0);
      const unifiedComm = Math.max(0, Number(draft.plan50WeeklyCommission) || 0);
      const cleanAffiliatePct = Math.max(
        0,
        Math.min(100, round2(Number(draft.affiliateCommissionPercent ?? 10) || 0)),
      );
      await adminSaveSettings(userProfile, {
        ...draft,
        plan50Price: unifiedPrice,
        plan100Price: unifiedPrice,
        plan150Price: unifiedPrice,
        plan50MonthlySalary: unifiedSalary,
        plan100MonthlySalary: unifiedSalary,
        plan150MonthlySalary: unifiedSalary,
        plan50WeeklyCommission: unifiedComm,
        plan100WeeklyCommission: unifiedComm,
        plan150WeeklyCommission: unifiedComm,
        affiliateCommissionPercent: cleanAffiliatePct,
        planCardConfig: planCardDraft,
      });
      pushToast('success', 'Settings Saved', 'All updates are live immediately.');
    } catch (err) {
      pushToast('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setSaving(false);
    }
  };

  const setNum = (key: keyof AdminSettings, val: string) => {
    setDraft((prev) => ({ ...prev, [key]: Math.max(0, Number(val) || 0) }));
  };

  const showTopSave = subTab === 'qr' || subTab === 'pricing';

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600 rounded-2xl p-5 sm:p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            Settings, QR Code &amp; Training Videos
          </h1>
          <p className="text-xs sm:text-sm text-white/90 mt-1">
            Manage your UPI QR code, training videos, Work Plan box &amp; rates, and support
            replies.
          </p>
        </div>
        {showTopSave ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveAll()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-extrabold text-violet-900 bg-white hover:bg-violet-50 disabled:opacity-50 rounded-xl shadow-sm whitespace-nowrap self-start sm:self-auto"
          >
            <Save className="w-4 h-4 text-pink-600" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        ) : null}
      </div>

      {/* Live Master Toggle: Signup Payment & Work Plan Visibility */}
      <div
        className={`rounded-2xl border-2 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
          paymentStepEnabled
            ? 'bg-white border-violet-200'
            : 'bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/80 border-emerald-300'
        }`}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
              Signup Payment &amp; Work Plan Step
            </h2>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border ${
                paymentStepEnabled
                  ? 'bg-violet-100 text-violet-900 border-violet-200'
                  : 'bg-emerald-100 text-emerald-900 border-emerald-300'
              }`}
            >
              {paymentStepEnabled ? 'ON · Payment Required' : 'OFF · Payment & Plan Removed'}
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {paymentStepEnabled
              ? 'Abhi signup ke baad user ko Work Plan card aur UPI payment step dikh raha hai. Agar aap chahein to is button se payment & plan step ko turant remove kar sakte hain.'
              : 'Payment & Plan step abhi removed hai — users ko plan ya payment kuch nahi dikhega. Signup ke baad direct dashboard par Facebook Pages & IDs submit aur Training Videos open honge.'}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={paymentStepEnabled}
            disabled={togglingPaymentStep}
            onClick={async () => {
              setTogglingPaymentStep(true);
              const nextVal = !paymentStepEnabled;
              try {
                await adminSetRequirePlanPayment(userProfile, nextVal, settings);
                setDraft((prev) => ({ ...prev, requirePlanPayment: nextVal }));
                pushToast(
                  'success',
                  nextVal ? 'Payment & Plan Step Enabled' : 'Payment & Plan Step Removed',
                  nextVal
                    ? 'Users ko ab signup ke baad Work Plan aur Payment step dikhega.'
                    : 'Users se Work Plan aur Payment step hata diya gaya hai — direct link submission active hai.',
                );
              } catch (err) {
                pushToast(
                  'error',
                  'Toggle Failed',
                  err instanceof Error ? err.message : 'Unable to update payment step setting.',
                );
              } finally {
                setTogglingPaymentStep(false);
              }
            }}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-violet-500 disabled:opacity-50 ${
              paymentStepEnabled ? 'bg-violet-600' : 'bg-slate-300'
            }`}
            aria-label="Toggle signup plan payment requirement"
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition duration-200 ${
                paymentStepEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>

          <button
            type="button"
            disabled={togglingPaymentStep}
            onClick={async () => {
              setTogglingPaymentStep(true);
              const nextVal = !paymentStepEnabled;
              try {
                await adminSetRequirePlanPayment(userProfile, nextVal, settings);
                setDraft((prev) => ({ ...prev, requirePlanPayment: nextVal }));
                pushToast(
                  'success',
                  nextVal ? 'Payment & Plan Step Enabled' : 'Payment & Plan Step Removed',
                  nextVal
                    ? 'Users ko ab signup ke baad Work Plan aur Payment step dikhega.'
                    : 'Users se Work Plan aur Payment step hata diya gaya hai — direct link submission active hai.',
                );
              } catch (err) {
                pushToast(
                  'error',
                  'Toggle Failed',
                  err instanceof Error ? err.message : 'Unable to update payment step setting.',
                );
              } finally {
                setTogglingPaymentStep(false);
              }
            }}
            className={`min-h-[40px] px-4 py-2 text-xs font-extrabold rounded-xl shadow-xs whitespace-nowrap transition-all disabled:opacity-50 ${
              paymentStepEnabled
                ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                : 'text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110'
            }`}
          >
            {togglingPaymentStep
              ? 'Updating...'
              : paymentStepEnabled
                ? 'Remove Payment Step'
                : 'Re-Enable Payment Step'}
          </button>
        </div>
      </div>

      <VioletSubTabBar
        tabs={[
          { id: 'qr', label: 'UPI QR Code' },
          { id: 'videos', label: 'Training Videos' },
          { id: 'pricing', label: 'Plan Box & Rates' },
          { id: 'telegram', label: 'Telegram Contacts' },
          { id: 'support', label: 'Support Tickets', count: openTicketsCount },
        ]}
        active={subTab}
        onChange={setSubTab}
      />

      {/* Sub-tab 1: Payment QR & UPI */}
      {subTab === 'qr' ? (
        <form
          onSubmit={handleSaveAll}
          className="bg-white border-2 border-violet-100 rounded-2xl p-6 space-y-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <QrCode className="w-4 h-4 text-violet-700" />
              <span>Receiving UPI QR Code</span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-xl"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save QR'}
            </button>
          </div>
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 flex flex-col items-center gap-3 bg-gradient-to-b from-violet-50 to-pink-50 border border-violet-200 rounded-2xl p-5">
              {draft.paymentQrImageUrl ? (
                <img
                  src={draft.paymentQrImageUrl}
                  alt="Custom Admin UPI QR Code"
                  referrerPolicy="no-referrer"
                  className="w-48 h-48 object-contain bg-white rounded-xl border border-violet-200 p-2"
                />
              ) : (
                <DefaultPaymentQrSvg className="w-48 h-48" />
              )}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 rounded-xl cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload QR
                  <input type="file" accept="image/*" onChange={handleQrUpload} className="hidden" />
                </label>
                {draft.paymentQrImageUrl ? (
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, paymentQrImageUrl: '' }))}
                    className="text-xs font-bold text-slate-600 hover:text-rose-700 underline"
                  >
                    Reset
                  </button>
                ) : null}
              </div>
            </div>

            <div className="lg:col-span-8 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">UPI ID</label>
                  <input
                    type="text"
                    value={draft.paymentUpiId}
                    onChange={(e) => setDraft((p) => ({ ...p, paymentUpiId: e.target.value }))}
                    placeholder="yourbusiness@okaxis"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-violet-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Merchant / Payee Name
                  </label>
                  <input
                    type="text"
                    value={draft.paymentMerchantName}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, paymentMerchantName: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Instructions Shown Under QR Code
                </label>
                <textarea
                  rows={4}
                  value={draft.paymentInstructions}
                  onChange={(e) => setDraft((p) => ({ ...p, paymentInstructions: e.target.value }))}
                  className="w-full p-3 text-xs bg-white border border-violet-200 rounded-xl"
                />
              </div>
            </div>
          </div>
        </form>
      ) : null}

      {/* Sub-tab 2: Training Price & Videos */}
      {subTab === 'videos' ? <AdminTrainingEditorSection /> : null}

      {/* Sub-tab 3: Work Plan Box Customizer & Rates */}
      {subTab === 'pricing' ? (
        <form onSubmit={handleSaveAll} className="space-y-6">
          {/* Work Plan Box Customizer Card */}
          <div className="bg-white border-2 border-fuchsia-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-fuchsia-100 bg-gradient-to-r from-violet-50 via-fuchsia-50 to-rose-50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Work Plan Box Customizer (Dashboard Plan Card)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Plan name, top badge, One-Time Plan Fee, charon inner boxes ke labels/notes, aur
                  button text sab kuch yahan se customize karein.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      planCardConfig: { ...DEFAULT_PLAN_CARD_CONFIG },
                    }))
                  }
                  className="px-3 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors"
                >
                  Reset Texts
                </button>
                <button
                  type="button"
                  disabled={savingPlanBox || saving}
                  onClick={handleSavePlanBoxOnly}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 hover:brightness-110 disabled:opacity-50 rounded-xl shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingPlanBox ? 'Saving...' : 'Save Plan Box'}
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5">
              {/* Header Banner Fields */}
              <div className="rounded-2xl bg-violet-50/50 border border-violet-100 p-4 space-y-3">
                <div className="text-xs font-extrabold text-violet-900 uppercase tracking-wider">
                  Plan Header &amp; Status Badges
                </div>
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Plan Name / Main Heading
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={planCardDraft.planTitle}
                      onChange={(e) => updatePlanCardField('planTitle', e.target.value)}
                      placeholder="Unlimited Links Page Management Plan"
                      className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Top Eyebrow / Subtitle Badge
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={planCardDraft.badgeText}
                      onChange={(e) => updatePlanCardField('badgeText', e.target.value)}
                      placeholder="Single Official Work Plan · Zero Extra Fees"
                      className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Active Plan Badge Text
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={planCardDraft.activeBadgeText}
                      onChange={(e) => updatePlanCardField('activeBadgeText', e.target.value)}
                      placeholder="Active · Unlimited Links Unlocked"
                      className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Pending Payment Badge Text
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={planCardDraft.pendingBadgeText}
                      onChange={(e) => updatePlanCardField('pendingBadgeText', e.target.value)}
                      placeholder="Payment Pending Verification"
                      className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/30"
                    />
                  </div>
                </div>
              </div>

              {/* 4 Metric Boxes */}
              <div className="grid md:grid-cols-2 gap-4">
                {/* Box 1: One-Time Plan Fee */}
                <div className="rounded-2xl bg-indigo-50/60 border border-indigo-200/80 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-indigo-900 uppercase tracking-wider">
                    Box 1 · One-Time Plan Fee
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Box Label
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={planCardDraft.feeCardLabel}
                        onChange={(e) => updatePlanCardField('feeCardLabel', e.target.value)}
                        placeholder="One-Time Plan Fee"
                        className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Plan Fee Amount (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        value={draft.plan50Price}
                        onChange={(e) => setNum('plan50Price', e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-indigo-200 rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Text When Fee is ₹0
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={planCardDraft.feeCardFreeText}
                        onChange={(e) => updatePlanCardField('feeCardFreeText', e.target.value)}
                        placeholder="Free (₹0)"
                        className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Bottom Note
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={planCardDraft.feeCardNote}
                        onChange={(e) => updatePlanCardField('feeCardNote', e.target.value)}
                        placeholder="Pay once, no extra charge"
                        className="w-full px-3 py-2 text-xs bg-white border border-indigo-200 rounded-xl"
                      />
                    </div>
                  </div>
                </div>

                {/* Box 2: Facebook Page Links */}
                <div className="rounded-2xl bg-fuchsia-50/60 border border-fuchsia-200/80 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-fuchsia-900 uppercase tracking-wider">
                    Box 2 · Links Limit Highlight
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Box Label
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={planCardDraft.linksCardLabel}
                        onChange={(e) => updatePlanCardField('linksCardLabel', e.target.value)}
                        placeholder="Facebook Page Links"
                        className="w-full px-3 py-2 text-xs bg-white border border-fuchsia-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Main Value Text
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={planCardDraft.linksCardValue}
                        onChange={(e) => updatePlanCardField('linksCardValue', e.target.value)}
                        placeholder="Unlimited"
                        className="w-full px-3 py-2 text-xs font-bold bg-white border border-fuchsia-200 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Bottom Note
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={planCardDraft.linksCardNote}
                      onChange={(e) => updatePlanCardField('linksCardNote', e.target.value)}
                      placeholder="Submit as many as you want"
                      className="w-full px-3 py-2 text-xs bg-white border border-fuchsia-200 rounded-xl"
                    />
                  </div>
                </div>

                {/* Box 3: Per-Link Rate */}
                <div className="rounded-2xl bg-blue-50/60 border border-blue-200/80 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-blue-900 uppercase tracking-wider">
                    Box 3 · Per-Link Rate
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Box Label
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={planCardDraft.perLinkCardLabel}
                        onChange={(e) => updatePlanCardField('perLinkCardLabel', e.target.value)}
                        placeholder="Per-Link Rate"
                        className="w-full px-3 py-2 text-xs bg-white border border-blue-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Per-Link Amount (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        step="0.5"
                        value={draft.perLinkAmount ?? 1.5}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            perLinkAmount: Math.max(
                              0,
                              Math.min(10000, round2(Number(e.target.value) || 0)),
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-blue-200 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Bottom Note
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={planCardDraft.perLinkCardNote}
                      onChange={(e) => updatePlanCardField('perLinkCardNote', e.target.value)}
                      placeholder="Per approved Facebook link"
                      className="w-full px-3 py-2 text-xs bg-white border border-blue-200 rounded-xl"
                    />
                  </div>
                </div>

                {/* Box 4: Affiliate Commission */}
                <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/80 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-emerald-900 uppercase tracking-wider">
                    Box 4 · Affiliate Commission
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Box Label
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={planCardDraft.affiliateCardLabel}
                        onChange={(e) => updatePlanCardField('affiliateCardLabel', e.target.value)}
                        placeholder="Affiliate Commission"
                        className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Rate (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={draft.affiliateCommissionPercent ?? 10}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            affiliateCommissionPercent: Math.max(
                              0,
                              Math.min(100, round2(Number(e.target.value) || 0)),
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-emerald-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Unit Suffix
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={planCardDraft.affiliateCardUnit}
                        onChange={(e) => updatePlanCardField('affiliateCardUnit', e.target.value)}
                        placeholder="/ page"
                        className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Bottom Note{' '}
                      <span className="font-normal text-slate-500">
                        (use {'{amount}'} for {formatINR(getPerApprovedPageCommission(draft))})
                      </span>
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={planCardDraft.affiliateCardNote}
                      onChange={(e) => updatePlanCardField('affiliateCardNote', e.target.value)}
                      placeholder="{amount} per approved page"
                      className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Action Button Texts */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                  Plan Action Button Labels
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Paid Plan Button{' '}
                      <span className="font-normal text-slate-500">({' {fee} '})</span>
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={planCardDraft.activatePaidButtonText}
                      onChange={(e) =>
                        updatePlanCardField('activatePaidButtonText', e.target.value)
                      }
                      placeholder="Activate Plan & Pay {fee}"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Free (₹0) Button
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={planCardDraft.activateFreeButtonText}
                      onChange={(e) =>
                        updatePlanCardField('activateFreeButtonText', e.target.value)
                      }
                      placeholder="Activate Work Plan (₹0)"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Pending Payment Button
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={planCardDraft.pendingButtonText}
                      onChange={(e) => updatePlanCardField('pendingButtonText', e.target.value)}
                      placeholder="View Pending Payment →"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Active Plan Button{' '}
                      <span className="font-normal text-slate-500">({' {count} '})</span>
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={planCardDraft.activeButtonText}
                      onChange={(e) => updatePlanCardField('activeButtonText', e.target.value)}
                      placeholder="Submit Links ({count} Added) ↓"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Per-Link Amount Card (Pages, Facebook ID, Old Facebook ID) */}
          <div className="bg-white border-2 border-violet-100 rounded-2xl p-6 shadow-xs space-y-4">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Per-Link Amount (Pages, Facebook ID &amp; Old Facebook ID — Alag-Alag Rate)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Teeno sections ke liye alag-alag per-link amount set karein. Users ko har section
                ke link paste box aur submitted links ke samne us section ka exact rate dikhega.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Facebook Pages Rate */}
              <div className="rounded-xl bg-fuchsia-50/60 border border-fuchsia-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-fuchsia-900">Facebook Pages</span>
                  <span className="text-xs font-mono font-bold text-fuchsia-700">
                    {formatINR(getPerLinkAmount(draft, null, 'facebook_page'))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[1.5, 2, 2.5, 3].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, perLinkAmount: preset }))}
                      className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border transition-colors ${
                        getPerLinkAmount(draft, null, 'facebook_page') === preset
                          ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent'
                          : 'bg-white text-fuchsia-800 border-fuchsia-200 hover:bg-fuchsia-100'
                      }`}
                    >
                      {formatINR(preset)}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step="0.5"
                  value={draft.perLinkAmount ?? 1.5}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      perLinkAmount: Math.max(0, Math.min(10000, round2(Number(e.target.value) || 0))),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono font-extrabold bg-white border-2 border-fuchsia-200 rounded-xl"
                />
              </div>

              {/* Facebook ID Rate */}
              <div className="rounded-xl bg-cyan-50/60 border border-cyan-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-cyan-900">Facebook ID</span>
                  <span className="text-xs font-mono font-bold text-cyan-700">
                    {formatINR(getPerLinkAmount(draft, null, 'facebook_id'))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[1.5, 2, 3, 5].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, perLinkAmountId: preset }))}
                      className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border transition-colors ${
                        getPerLinkAmount(draft, null, 'facebook_id') === preset
                          ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white border-transparent'
                          : 'bg-white text-cyan-800 border-cyan-200 hover:bg-cyan-100'
                      }`}
                    >
                      {formatINR(preset)}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step="0.5"
                  value={draft.perLinkAmountId ?? draft.perLinkAmount ?? 1.5}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      perLinkAmountId: Math.max(
                        0,
                        Math.min(10000, round2(Number(e.target.value) || 0)),
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono font-extrabold bg-white border-2 border-cyan-200 rounded-xl"
                />
              </div>

              {/* Old Facebook ID Rate */}
              <div className="rounded-xl bg-amber-50/60 border border-amber-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-amber-900">Old Facebook ID</span>
                  <span className="text-xs font-mono font-bold text-amber-800">
                    {formatINR(getPerLinkAmount(draft, null, 'old_facebook_id'))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[2, 5, 10, 15].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, perLinkAmountOldId: preset }))}
                      className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border transition-colors ${
                        getPerLinkAmount(draft, null, 'old_facebook_id') === preset
                          ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white border-transparent'
                          : 'bg-white text-amber-900 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      {formatINR(preset)}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step="0.5"
                  value={draft.perLinkAmountOldId ?? draft.perLinkAmount ?? 1.5}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      perLinkAmountOldId: Math.max(
                        0,
                        Math.min(10000, round2(Number(e.target.value) || 0)),
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono font-extrabold bg-white border-2 border-amber-200 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Affiliate Commission % Per Approved Link Card */}
          <div className="bg-white border-2 border-pink-100 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Affiliate Commission (% Per Approved Link)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Har approved link par referrer ko {getAffiliateCommissionPercent(draft)}% milega:{' '}
                <span className="font-mono font-bold text-fuchsia-700">
                  Pages {formatINR(getPerApprovedPageCommission(draft, null, 'facebook_page'))}
                </span>{' '}
                ·{' '}
                <span className="font-mono font-bold text-cyan-700">
                  ID {formatINR(getPerApprovedPageCommission(draft, null, 'facebook_id'))}
                </span>{' '}
                ·{' '}
                <span className="font-mono font-bold text-amber-700">
                  Old ID {formatINR(getPerApprovedPageCommission(draft, null, 'old_facebook_id'))}
                </span>
                .
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {[5, 10, 15, 20, 25].map((pctPreset) => (
                <button
                  key={pctPreset}
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({ ...p, affiliateCommissionPercent: pctPreset }))
                  }
                  className={`px-3 py-1.5 text-xs font-mono font-bold rounded-xl border transition-colors ${
                    getAffiliateCommissionPercent(draft) === pctPreset
                      ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white border-transparent'
                      : 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100'
                  }`}
                >
                  {pctPreset}%
                </button>
              ))}
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={draft.affiliateCommissionPercent ?? 10}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      affiliateCommissionPercent: Math.max(
                        0,
                        Math.min(100, round2(Number(e.target.value) || 0)),
                      ),
                    }))
                  }
                  className="w-24 px-3 py-1.5 text-xs font-mono font-extrabold border-2 border-pink-200 rounded-xl"
                />
                <span className="text-xs font-extrabold text-pink-700">%</span>
              </div>
            </div>
          </div>

          <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-pink-50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Single Unlimited Links Plan Rates
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sirf ek hi plan hai — users pay ONLY this one-time plan fee and can submit
                  unlimited unique Facebook Page links. Set ₹0 for a free plan.
                </p>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-xl"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save All'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-violet-50/40 border-b border-violet-100 font-bold text-violet-900">
                    <th className="py-3 px-4">Work Plan</th>
                    <th className="py-3 px-4">One-Time Plan Fee (₹)</th>
                    <th className="py-3 px-4">Base Monthly Salary (₹)</th>
                    <th className="py-3 px-4">Affiliate Comm. (% / Approved Page)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-50">
                  <tr>
                    <td className="py-3.5 px-4">
                      <div className="font-extrabold text-violet-900">
                        Unlimited Links Work Plan
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Single plan · Unlimited FB page links
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan50Price}
                        onChange={(e) => setNum('plan50Price', e.target.value)}
                        className="w-36 px-3 py-1.5 text-xs font-mono font-bold border border-violet-200 rounded-xl"
                      />
                    </td>
                    <td className="py-3.5 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan50MonthlySalary}
                        onChange={(e) => setNum('plan50MonthlySalary', e.target.value)}
                        className="w-36 px-3 py-1.5 text-xs font-mono font-bold border border-violet-200 rounded-xl"
                      />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={draft.affiliateCommissionPercent ?? 10}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              affiliateCommissionPercent: Math.max(
                                0,
                                Math.min(100, round2(Number(e.target.value) || 0)),
                              ),
                            }))
                          }
                          className="w-24 px-3 py-1.5 text-xs font-mono font-bold border border-pink-200 rounded-xl"
                        />
                        <span className="text-xs font-bold text-pink-700">%</span>
                        <span className="text-[11px] font-mono text-emerald-700">
                          ({formatINR(getPerApprovedPageCommission(draft))}/pg)
                        </span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Training Fee & Thumbnail */}
          <div className="bg-white border-2 border-violet-100 rounded-2xl p-6 space-y-4 shadow-xs">
            <h2 className="text-sm font-extrabold text-slate-900">Training Fee &amp; Banner</h2>
            <div className="grid sm:grid-cols-12 gap-5 items-start">
              <div className="sm:col-span-4 space-y-2.5">
                <div className="aspect-video rounded-xl overflow-hidden border border-violet-200 bg-violet-50">
                  <img
                    src={draft.trainingThumbnailUrl || DEFAULT_TRAINING_BANNER}
                    alt="Training thumbnail preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-violet-800 bg-violet-50 border border-violet-200 hover:bg-violet-100 rounded-xl cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Change Thumbnail
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleTrainingThumbUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="sm:col-span-8 space-y-3">
                <div className="w-44">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Training Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft.trainingPrice}
                    onChange={(e) => setNum('trainingPrice', e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono font-bold border border-violet-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Training Description
                  </label>
                  <textarea
                    rows={3}
                    value={draft.trainingDescription}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, trainingDescription: e.target.value }))
                    }
                    className="w-full p-2.5 text-xs bg-white border border-violet-200 rounded-xl"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Payout Schedule & Global Work Rules */}
          <div className="bg-white border-2 border-violet-100 rounded-2xl p-6 space-y-5 shadow-xs">
            <h2 className="text-sm font-extrabold text-slate-900">Payout Schedule &amp; Work Rules</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Min. Withdrawal (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.minWithdrawalLimit}
                  onChange={(e) => setNum('minWithdrawalLimit', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono font-bold border border-violet-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cycle Duration (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={draft.workDurationDays}
                  onChange={(e) => setNum('workDurationDays', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono font-bold border border-violet-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Payout Day</label>
                <select
                  value={draft.weeklyPayoutDay}
                  onChange={(e) => setDraft((p) => ({ ...p, weeklyPayoutDay: e.target.value }))}
                  className="w-full px-3 py-2 text-xs bg-white border border-violet-200 rounded-xl"
                >
                  {[
                    'Monday',
                    'Tuesday',
                    'Wednesday',
                    'Thursday',
                    'Friday',
                    'Saturday',
                    'Sunday',
                  ].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Payout Time Window
                </label>
                <input
                  type="text"
                  value={draft.weeklyPayoutTime}
                  onChange={(e) => setDraft((p) => ({ ...p, weeklyPayoutTime: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-violet-200 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Global Work Guidelines Shown to All Creators
              </label>
              <textarea
                rows={5}
                value={draft.workInstructionsGlobal}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, workInstructionsGlobal: e.target.value }))
                }
                className="w-full p-3 text-xs bg-white border border-violet-200 rounded-xl"
              />
            </div>
          </div>
        </form>
      ) : null}

      {/* Sub-tab 4: Telegram Contacts (Work Material & Customer Support) */}
      {subTab === 'telegram' ? <AdminTelegramContactsCard /> : null}

      {/* Sub-tab 5: Support Tickets */}
      {subTab === 'support' ? <AdminSupportTab data={data} embedded /> : null}
    </div>
  );
}

// ==================== 4. SUPPORT TICKETS & TELEGRAM CONSOLE ====================
export function AdminSupportTab({
  data,
  embedded = false,
}: {
  data: AdminDataset;
  embedded?: boolean;
}) {
  const { userProfile, pushToast } = useApp();
  const [filter, setFilter] = useState<'Open' | 'Replied' | 'Closed' | 'ALL'>('Open');
  const [replies, setReplies] = useState<Record<string, string>>({});

  if (!userProfile) return null;

  const openCount = data.supportTickets.filter((t) => t.status === 'Open').length;
  const filteredTickets =
    filter === 'ALL'
      ? data.supportTickets
      : data.supportTickets.filter((t) => t.status === filter);

  return (
    <div className="space-y-5">
      {!embedded ? (
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Work Material, Telegram &amp; Support
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Set Telegram usernames for Work Material and Customer Support, and reply to creator
            tickets.
          </p>
        </div>
      ) : null}

      <AdminTelegramContactsCard />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <div className="text-sm font-extrabold text-slate-900">
          Support Tickets ({data.supportTickets.length})
        </div>
        <VioletSubTabBar
          tabs={[
            { id: 'Open', label: 'Open', count: openCount },
            { id: 'Replied', label: 'Replied' },
            { id: 'Closed', label: 'Closed' },
            { id: 'ALL', label: 'All', count: data.supportTickets.length },
          ]}
          active={filter}
          onChange={setFilter}
        />
      </div>

      <div className="bg-white border-2 border-violet-100 rounded-2xl divide-y divide-violet-100 shadow-xs">
        {filteredTickets.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            {filter === 'Open' ? 'No open support tickets.' : 'No support tickets in this view.'}
          </div>
        ) : (
          filteredTickets.map((t) => (
            <div key={t.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-extrabold text-slate-900">{t.subject}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {t.userName} ({t.userCode}) · {t.category} · {formatTimestamp(t.createdAt)}
                  </div>
                </div>
                <StatusText status={t.status} />
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{t.message}</p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={replies[t.id] ?? t.adminReply ?? ''}
                  onChange={(e) => setReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                  placeholder="Write reply..."
                  className="flex-1 px-3 py-2 text-xs bg-violet-50/40 border border-violet-200 rounded-xl"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await adminReplySupportTicket(
                      userProfile,
                      t.id,
                      replies[t.id] ?? t.adminReply ?? '',
                      'Replied',
                    );
                    pushToast('success', 'Reply Sent', `Updated ticket for ${t.userName}.`);
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 rounded-xl whitespace-nowrap"
                >
                  Send Reply
                </button>
                {t.status !== 'Closed' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await adminReplySupportTicket(
                        userProfile,
                        t.id,
                        replies[t.id] ?? t.adminReply ?? 'Resolved',
                        'Closed',
                      );
                      pushToast('info', 'Ticket Closed', 'Marked closed.');
                    }}
                    className="px-4 py-2 text-xs font-bold text-violet-800 bg-violet-50 hover:bg-violet-100 rounded-xl whitespace-nowrap"
                  >
                    Close
                  </button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
