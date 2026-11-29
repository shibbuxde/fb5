import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, QrCode, Save, Search, Upload, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  adminAdjustUserWallet,
  adminProcessWithdrawal,
  adminReplySupportTicket,
  adminSaveSettings,
  adminUpdateReferralStatus,
} from '../../lib/firestoreService';
import {
  calculateWeeklyCommission,
  calculateWeeklySalary,
  compressImageToDataUrl,
  DEFAULT_TRAINING_BANNER,
  formatINR,
  formatTimestamp,
  getCurrentWeekKey,
} from '../../lib/utils';
import type { AdminSettings, WalletTransactionType, WithdrawalStatus } from '../../types';
import { DefaultPaymentQrSvg, StatusText } from '../CommonUI';
import type { AdminDataset } from './useAdminData';

const WITHDRAWAL_STATUSES: WithdrawalStatus[] = [
  'Pending',
  'Under Review',
  'Approved',
  'Payment Processing',
  'Paid',
  'Rejected',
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

// ==================== 5. SALARY & AFFILIATE MANAGEMENT (3 FOCUSED SUB-TABS) ====================
export function AdminSalaryAffiliateTab({ data }: { data: AdminDataset }) {
  const { userProfile, settings, setAdminView, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'estimates' | 'referrals' | 'rates'>('estimates');

  const [sal50, setSal50] = useState(String(settings.plan50MonthlySalary));
  const [sal100, setSal100] = useState(String(settings.plan100MonthlySalary));
  const [sal150, setSal150] = useState(String(settings.plan150MonthlySalary));
  const [com50, setCom50] = useState(String(settings.plan50WeeklyCommission));
  const [com100, setCom100] = useState(String(settings.plan100WeeklyCommission));
  const [com150, setCom150] = useState(String(settings.plan150WeeklyCommission));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSal50(String(settings.plan50MonthlySalary));
    setSal100(String(settings.plan100MonthlySalary));
    setSal150(String(settings.plan150MonthlySalary));
    setCom50(String(settings.plan50WeeklyCommission));
    setCom100(String(settings.plan100WeeklyCommission));
    setCom150(String(settings.plan150WeeklyCommission));
  }, [settings]);

  if (!userProfile) return null;

  const approvedPlans = data.planPurchases.filter((p) => p.paymentStatus === 'approved');

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminSaveSettings(userProfile, {
        ...settings,
        plan50MonthlySalary: Math.max(0, Number(sal50) || 0),
        plan100MonthlySalary: Math.max(0, Number(sal100) || 0),
        plan150MonthlySalary: Math.max(0, Number(sal150) || 0),
        plan50WeeklyCommission: Math.max(0, Number(com50) || 0),
        plan100WeeklyCommission: Math.max(0, Number(com100) || 0),
        plan150WeeklyCommission: Math.max(0, Number(com150) || 0),
      });
      pushToast(
        'success',
        'Rates Saved',
        'Updated salary & affiliate rates apply to upcoming work cycles.',
      );
    } catch (err) {
      pushToast('error', 'Save Failed', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Salary &amp; Affiliates
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Track weekly payout estimates, manage referrals, or adjust salary &amp; commission rates.
          </p>
        </div>
        <SubTabBar
          tabs={[
            { id: 'estimates', label: 'Weekly Estimates', count: approvedPlans.length },
            { id: 'referrals', label: 'Direct Referrals', count: data.affiliateReferrals.length },
            { id: 'rates', label: 'Rates & History' },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* Sub-tab 1: Weekly Estimates */}
      {subTab === 'estimates' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Current Cycle Estimates ({getCurrentWeekKey()})
              </h2>
              <p className="text-xs text-slate-500">
                Calculated live from each creator&apos;s currently active Facebook pages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAdminView('weekly-verification')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg whitespace-nowrap"
            >
              Open 7th-Day Audit
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-4">Creator</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4 text-right">Active Pages</th>
                  <th className="py-3 px-4 text-right">Est. Salary</th>
                  <th className="py-3 px-4 text-right">Est. Affiliate</th>
                  <th className="py-3 px-4">Cycle Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {approvedPlans.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No active work plans yet.
                    </td>
                  </tr>
                ) : (
                  approvedPlans.map((pl) => {
                    const currentWeek = getCurrentWeekKey();
                    const u = data.users.find((x) => x.uid === pl.userId);
                    const pages = data.facebookPages.filter(
                      (pg) => pg.userId === pl.userId && pg.planPurchaseId === pl.id,
                    );
                    const activeCount = pages.filter(
                      (pg) => pg.status === 'Work Active' || pg.status === 'Approved',
                    ).length;
                    const mRate =
                      pl.planPages === 50
                        ? settings.plan50MonthlySalary
                        : pl.planPages === 100
                          ? settings.plan100MonthlySalary
                          : settings.plan150MonthlySalary;
                    const cRate =
                      pl.planPages === 50
                        ? settings.plan50WeeklyCommission
                        : pl.planPages === 100
                          ? settings.plan100WeeklyCommission
                          : settings.plan150WeeklyCommission;
                    const estSal = calculateWeeklySalary(mRate, pl.planPages, activeCount);
                    const estCom = u?.referredByUid
                      ? calculateWeeklyCommission(cRate, pl.planPages, activeCount)
                      : 0;
                    const ver = data.weeklyVerifications.find(
                      (v) => v.userId === pl.userId && v.weekKey === currentWeek,
                    );
                    return (
                      <tr key={pl.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{pl.userName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{pl.userCode}</div>
                        </td>
                        <td className="py-3 px-4 font-mono">{pl.planPages} Pages</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {activeCount} / {pl.planPages}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-violet-700">
                          {formatINR(estSal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {u?.referredByUid ? formatINR(estCom) : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText
                            status={
                              ver
                                ? ver.status === 'approved'
                                  ? 'Credited'
                                  : ver.status === 'rejected'
                                    ? 'Rejected'
                                    : 'Requested'
                                : 'Pending Day 7'
                            }
                          />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setAdminView('weekly-verification')}
                            className="px-3 py-1.5 text-xs font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-md"
                          >
                            Audit
                          </button>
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

      {/* Sub-tab 2: Direct Referrals */}
      {subTab === 'referrals' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-4">Referrer</th>
                  <th className="py-3 px-4">Referred Creator</th>
                  <th className="py-3 px-4">Plan / Pages</th>
                  <th className="py-3 px-4 text-right">Last Week</th>
                  <th className="py-3 px-4 text-right">Total Earned</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.affiliateReferrals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No direct referrals recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.affiliateReferrals.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-violet-700">
                        {r.referrerCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{r.referredName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{r.referredCode}</div>
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {r.referredPlanPages || 0} Plan · {r.activePagesCount || 0} Active
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatINR(r.lastWeekCommission || 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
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
                            pushToast('success', 'Referral Updated', `Status set to ${e.target.value}.`);
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                        >
                          <option value="pending">Pending</option>
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                          <option value="flagged">Flagged (Fraud)</option>
                        </select>
                      </td>
                    </tr>
                  ))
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
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Monthly Salary &amp; Weekly Affiliate Rates
                </h2>
                <p className="text-xs text-slate-500">
                  Applies to upcoming cycles; past credited records stay unchanged.
                </p>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Rates'}
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">Monthly Salary (₹ / month)</div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">50 Pages</label>
                    <input
                      type="number"
                      min={0}
                      value={sal50}
                      onChange={(e) => setSal50(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">100 Pages</label>
                    <input
                      type="number"
                      min={0}
                      value={sal100}
                      onChange={(e) => setSal100(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">150 Pages</label>
                    <input
                      type="number"
                      min={0}
                      value={sal150}
                      onChange={(e) => setSal150(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">
                  Weekly Affiliate Commission (₹ / week)
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">50 Pages</label>
                    <input
                      type="number"
                      min={0}
                      value={com50}
                      onChange={(e) => setCom50(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">100 Pages</label>
                    <input
                      type="number"
                      min={0}
                      value={com100}
                      onChange={(e) => setCom100(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">150 Pages</label>
                    <input
                      type="number"
                      min={0}
                      value={com150}
                      onChange={(e) => setCom150(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </div>
          </form>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-bold text-slate-900">
                  Salary History ({data.weeklySalaries.length})
                </h2>
              </div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                      <th className="py-2.5 px-3">Week</th>
                      <th className="py-2.5 px-3">Creator</th>
                      <th className="py-2.5 px-3 text-right">Pages</th>
                      <th className="py-2.5 px-3 text-right">Credited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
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

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h2 className="text-sm font-bold text-slate-900">
                  Affiliate Commission History ({data.weeklyCommissions.length})
                </h2>
              </div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                      <th className="py-2.5 px-3">Week</th>
                      <th className="py-2.5 px-3">From Referred</th>
                      <th className="py-2.5 px-3 text-right">Pages</th>
                      <th className="py-2.5 px-3 text-right">Credited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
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
                            {c.verifiedActivePages}/{c.planPages}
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

// ==================== 6. WALLET, BANK/UPI & WITHDRAWALS (3 FOCUSED SUB-TABS) ====================
export function AdminWalletPayoutsTab({ data }: { data: AdminDataset }) {
  const { userProfile, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'withdrawals' | 'wallets' | 'ledger'>('withdrawals');
  const [wdFilter, setWdFilter] = useState<'OPEN' | 'PAID' | 'REJECTED' | 'ALL'>('OPEN');
  const [walletSearch, setWalletSearch] = useState('');

  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [statusSelections, setStatusSelections] = useState<Record<string, WithdrawalStatus>>({});

  // Manual wallet adjustment form
  const [adjUserId, setAdjUserId] = useState('');
  const [adjDir, setAdjDir] = useState<'credit' | 'debit'>('credit');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDesc, setAdjDesc] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Transaction history filter
  const [txnFilter, setTxnFilter] = useState<'ALL' | WalletTransactionType>('ALL');

  if (!userProfile) return null;

  const walletMap = new Map(data.wallets.map((w) => [w.userId, w]));
  const methodMap = new Map(data.paymentMethods.map((m) => [m.userId, m]));
  const userMap = new Map(data.users.map((u) => [u.uid, u]));

  const openWithdrawalsCount = data.withdrawalRequests.filter(
    (w) => w.status !== 'Paid' && w.status !== 'Rejected',
  ).length;

  const filteredWithdrawals = data.withdrawalRequests.filter((w) => {
    if (wdFilter === 'OPEN') return w.status !== 'Paid' && w.status !== 'Rejected';
    if (wdFilter === 'PAID') return w.status === 'Paid';
    if (wdFilter === 'REJECTED') return w.status === 'Rejected';
    return true;
  });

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

  const copyPayoutInfo = (text: string) => {
    navigator.clipboard.writeText(text);
    pushToast('info', 'Copied', text);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Withdrawals &amp; Wallets
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Process bank/UPI payout requests, view user balances, or review the payment ledger.
          </p>
        </div>
        <SubTabBar
          tabs={[
            { id: 'withdrawals', label: 'Withdrawal Requests', count: openWithdrawalsCount },
            { id: 'wallets', label: 'User Wallets & Bank' },
            { id: 'ledger', label: 'Transaction Ledger' },
          ]}
          active={subTab}
          onChange={setSubTab}
        />
      </div>

      {/* Sub-tab 1: Withdrawal Requests */}
      {subTab === 'withdrawals' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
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
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    wdFilter === f.id
                      ? 'bg-violet-50 text-violet-800'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredWithdrawals.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                {wdFilter === 'OPEN'
                  ? 'No open withdrawal requests right now.'
                  : 'No withdrawal requests in this filter.'}
              </div>
            ) : (
              filteredWithdrawals.map((w) => {
                const finalized = w.status === 'Paid' || w.status === 'Rejected';
                const chosenStatus = statusSelections[w.id] || w.status;
                const copyText =
                  w.methodType === 'bank'
                    ? `${w.accountHolderName} | ${w.bankName} | A/C: ${w.accountNumber} | IFSC: ${w.ifscCode}`
                    : w.upiId || '';

                return (
                  <div key={w.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/50">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900">{w.requestCode}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-semibold text-slate-900">{w.userName}</span>
                        <span className="font-mono text-slate-500">({w.userCode})</span>
                        <span className="text-slate-300">·</span>
                        <StatusText status={w.status} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        {w.methodType === 'bank' ? (
                          <span className="font-mono">
                            {w.accountHolderName} · {w.bankName} · A/C {w.accountNumber} ({w.ifscCode})
                          </span>
                        ) : (
                          <span className="font-mono text-violet-700 font-semibold">
                            UPI: {w.upiId} ({w.accountHolderName})
                          </span>
                        )}
                        {copyText ? (
                          <button
                            type="button"
                            onClick={() => copyPayoutInfo(copyText)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-violet-700"
                            title="Copy payout details"
                          >
                            <Copy className="w-3 h-3" />
                            Copy
                          </button>
                        ) : null}
                      </div>

                      <div className="text-[11px] text-slate-400">
                        Requested {formatTimestamp(w.createdAt)}
                        {w.utrReference ? ` · UTR: ${w.utrReference}` : ''}
                        {w.adminNote ? ` · Note: ${w.adminNote}` : ''}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                      <div className="text-xl font-bold font-mono tabular-nums text-slate-900 sm:mr-2">
                        {formatINR(w.amount)}
                      </div>

                      {finalized ? (
                        <div className="text-xs text-slate-500">Completed</div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={utrInputs[w.id] ?? w.utrReference ?? ''}
                            onChange={(e) =>
                              setUtrInputs((prev) => ({ ...prev, [w.id]: e.target.value }))
                            }
                            placeholder="Bank / UPI UTR"
                            className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md w-36"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await adminProcessWithdrawal(
                                userProfile,
                                w,
                                'Paid',
                                utrInputs[w.id] ?? w.utrReference ?? '',
                                noteInputs[w.id] ?? w.adminNote ?? 'Paid via Bank/UPI',
                              );
                              pushToast('success', 'Marked Paid', `${w.requestCode} completed.`);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Mark Paid
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminProcessWithdrawal(
                                userProfile,
                                w,
                                'Rejected',
                                utrInputs[w.id] ?? w.utrReference ?? '',
                                noteInputs[w.id] ?? w.adminNote ?? 'Rejected — refunded to wallet',
                              );
                              pushToast(
                                'info',
                                'Withdrawal Rejected',
                                `${formatINR(w.amount)} refunded to wallet.`,
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md whitespace-nowrap"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                          <select
                            value={chosenStatus}
                            onChange={async (e) => {
                              const nextSt = e.target.value as WithdrawalStatus;
                              setStatusSelections((prev) => ({ ...prev, [w.id]: nextSt }));
                              await adminProcessWithdrawal(
                                userProfile,
                                w,
                                nextSt,
                                utrInputs[w.id] ?? w.utrReference ?? '',
                                noteInputs[w.id] ?? w.adminNote ?? '',
                              );
                              pushToast('success', `Status → ${nextSt}`, `${w.requestCode} updated.`);
                            }}
                            className="px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-600"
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

      {/* Sub-tab 2: User Wallets & Manual Adjustment */}
      {subTab === 'wallets' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">
                User Wallets &amp; Bank / UPI ({filteredUsers.length})
              </h2>
              <div className="relative sm:w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={walletSearch}
                  onChange={(e) => setWalletSearch(e.target.value)}
                  placeholder="Search user..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <th className="py-3 px-4">Creator</th>
                    <th className="py-3 px-4 text-right">Available</th>
                    <th className="py-3 px-4 text-right">Withdrawn</th>
                    <th className="py-3 px-4">Saved Bank / UPI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => {
                    const w = walletMap.get(u.uid);
                    const pm = methodMap.get(u.uid);
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{u.fullName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{u.userCode}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-violet-700">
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
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-bold text-slate-900">Manual Wallet Adjustment</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Credit a bonus or debit a correction directly to any creator&apos;s wallet.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Creator</label>
              <select
                required
                value={adjUserId}
                onChange={(e) => setAdjUserId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">-- Select creator --</option>
                {data.users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.userCode} — {u.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Action</label>
                <select
                  value={adjDir}
                  onChange={(e) => setAdjDir(e.target.value as 'credit' | 'debit')}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="credit">Credit (+)</option>
                  <option value="debit">Debit (-)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹)</label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
              <input
                type="text"
                required
                value={adjDesc}
                onChange={(e) => setAdjDesc(e.target.value)}
                placeholder="Bonus / correction / manual payout"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={adjusting}
              className="w-full py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
            >
              {adjusting ? 'Applying...' : 'Apply Adjustment'}
            </button>
          </form>
        </div>
      ) : null}

      {/* Sub-tab 3: Transaction Ledger */}
      {subTab === 'ledger' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              All Wallet Transactions ({filteredTransactions.length})
            </h2>
            <select
              value={txnFilter}
              onChange={(e) => setTxnFilter(e.target.value as 'ALL' | WalletTransactionType)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">All Types</option>
              <option value="Weekly Salary Credit">Weekly Salary Credit</option>
              <option value="Monthly Salary">Monthly Salary</option>
              <option value="Affiliate Commission">Affiliate Commission</option>
              <option value="Withdrawal">Withdrawal</option>
              <option value="Refund">Refund</option>
              <option value="Admin Adjustment">Admin Adjustment</option>
            </select>
          </div>
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-4">Date &amp; ID</th>
                  <th className="py-3 px-4">Creator</th>
                  <th className="py-3 px-4">Type &amp; Note</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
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
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900">{t.txnCode}</div>
                          <div className="text-[11px] text-slate-400">
                            {formatTimestamp(t.createdAt)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {u?.fullName || 'Creator'}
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
                          className={`py-3 px-4 text-right font-mono tabular-nums font-bold ${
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
        </div>
      ) : null}
    </div>
  );
}

// ==================== 7. SETTINGS & UPI QR CODE (3 CLEAN SUB-TABS) ====================
export function AdminSettingsTab() {
  const { userProfile, settings, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'qr' | 'pricing' | 'rules'>('qr');
  const [draft, setDraft] = useState<AdminSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  if (!userProfile) return null;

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

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminSaveSettings(userProfile, draft);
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

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Settings &amp; QR Code
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Update your receiving UPI QR, plan pricing, salary rates, and payout schedule.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded-lg whitespace-nowrap self-start sm:self-auto"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      <SubTabBar
        tabs={[
          { id: 'qr', label: 'Payment QR & UPI' },
          { id: 'pricing', label: 'Prices, Salary & Commission' },
          { id: 'rules', label: 'Payout Rules & Guidelines' },
        ]}
        active={subTab}
        onChange={setSubTab}
      />

      {/* Sub-tab 1: Payment QR & UPI */}
      {subTab === 'qr' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <QrCode className="w-4 h-4 text-violet-700" />
            <span>Receiving UPI QR Code</span>
          </div>
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 flex flex-col items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl p-5">
              {draft.paymentQrImageUrl ? (
                <img
                  src={draft.paymentQrImageUrl}
                  alt="Custom Admin UPI QR Code"
                  referrerPolicy="no-referrer"
                  className="w-48 h-48 object-contain bg-white rounded-lg border border-slate-200 p-2"
                />
              ) : (
                <DefaultPaymentQrSvg className="w-48 h-48" />
              )}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload QR
                  <input type="file" accept="image/*" onChange={handleQrUpload} className="hidden" />
                </label>
                {draft.paymentQrImageUrl ? (
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, paymentQrImageUrl: '' }))}
                    className="text-xs font-medium text-slate-600 hover:text-rose-700 underline"
                  >
                    Reset
                  </button>
                ) : null}
              </div>
            </div>

            <div className="lg:col-span-8 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    UPI ID
                  </label>
                  <input
                    type="text"
                    value={draft.paymentUpiId}
                    onChange={(e) => setDraft((p) => ({ ...p, paymentUpiId: e.target.value }))}
                    placeholder="yourbusiness@okaxis"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Merchant / Payee Name
                  </label>
                  <input
                    type="text"
                    value={draft.paymentMerchantName}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, paymentMerchantName: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Instructions Shown Under QR Code
                </label>
                <textarea
                  rows={4}
                  value={draft.paymentInstructions}
                  onChange={(e) => setDraft((p) => ({ ...p, paymentInstructions: e.target.value }))}
                  className="w-full p-3 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Sub-tab 2: Prices, Salary & Commission */}
      {subTab === 'pricing' ? (
        <div className="space-y-6">
          {/* Clean 3-Plan Matrix Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">Work Plan Rates</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Set Plan Fee (₹0 for free plans), Monthly Salary, and Weekly Affiliate Commission in
                one clean table.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <th className="py-3 px-4">Work Plan</th>
                    <th className="py-3 px-4">Plan Fee (₹)</th>
                    <th className="py-3 px-4">Monthly Salary (₹)</th>
                    <th className="py-3 px-4">Weekly Affiliate Comm. (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-3 px-4 font-bold text-slate-900">50 Pages Plan</td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan50Price}
                        onChange={(e) => setNum('plan50Price', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan50MonthlySalary}
                        onChange={(e) => setNum('plan50MonthlySalary', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan50WeeklyCommission}
                        onChange={(e) => setNum('plan50WeeklyCommission', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-bold text-slate-900">100 Pages Plan</td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan100Price}
                        onChange={(e) => setNum('plan100Price', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan100MonthlySalary}
                        onChange={(e) => setNum('plan100MonthlySalary', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan100WeeklyCommission}
                        onChange={(e) => setNum('plan100WeeklyCommission', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-bold text-slate-900">150 Pages Plan</td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan150Price}
                        onChange={(e) => setNum('plan150Price', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan150MonthlySalary}
                        onChange={(e) => setNum('plan150MonthlySalary', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        value={draft.plan150WeeklyCommission}
                        onChange={(e) => setNum('plan150WeeklyCommission', e.target.value)}
                        className="w-32 px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Training Fee, Thumbnail & Description */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Training Fee &amp; Preview</h2>
            <div className="grid sm:grid-cols-12 gap-5 items-start">
              <div className="sm:col-span-4 space-y-2.5">
                <div className="aspect-video rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                  <img
                    src={draft.trainingThumbnailUrl || DEFAULT_TRAINING_BANNER}
                    alt="Training thumbnail preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer">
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Training Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft.trainingPrice}
                    onChange={(e) => setNum('trainingPrice', e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Training Description
                  </label>
                  <textarea
                    rows={3}
                    value={draft.trainingDescription}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, trainingDescription: e.target.value }))
                    }
                    className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Sub-tab 3: Payout Rules & Global Guidelines */}
      {subTab === 'rules' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="text-sm font-bold text-slate-900">Payout Schedule &amp; Work Rules</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Min. Withdrawal (₹)
              </label>
              <input
                type="number"
                min={0}
                value={draft.minWithdrawalLimit}
                onChange={(e) => setNum('minWithdrawalLimit', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cycle Duration (Days)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={draft.workDurationDays}
                onChange={(e) => setNum('workDurationDays', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payout Day</label>
              <select
                value={draft.weeklyPayoutDay}
                onChange={(e) => setDraft((p) => ({ ...p, weeklyPayoutDay: e.target.value }))}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
                  (d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payout Time Window
              </label>
              <input
                type="text"
                value={draft.weeklyPayoutTime}
                onChange={(e) => setDraft((p) => ({ ...p, weeklyPayoutTime: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Global Work Guidelines Shown to All Creators
            </label>
            <textarea
              rows={6}
              value={draft.workInstructionsGlobal}
              onChange={(e) => setDraft((p) => ({ ...p, workInstructionsGlobal: e.target.value }))}
              className="w-full p-3 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      ) : null}
    </form>
  );
}

// ==================== 8. SUPPORT TICKETS CONSOLE ====================
export function AdminSupportTab({ data }: { data: AdminDataset }) {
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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Support Tickets</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Reply to creator questions about payments, page approvals, or payouts.
          </p>
        </div>
        <SubTabBar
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

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {filteredTickets.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            {filter === 'Open' ? 'No open support tickets.' : 'No support tickets in this view.'}
          </div>
        ) : (
          filteredTickets.map((t) => (
            <div key={t.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-slate-900">{t.subject}</div>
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
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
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
                  className="px-4 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg whitespace-nowrap"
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
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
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
