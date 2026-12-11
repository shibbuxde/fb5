import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  Flame,
  Gift,
  History,
  Link2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { isBootstrapAdminEmail } from '../../lib/firebase';
import {
  adminAdjustUserWallet,
  adminAssignOrChangeReferrer,
  adminBulkApproveUserLinks,
  adminCreditAffiliateBonus,
  adminDeleteUserCompletely,
  adminSetUserCustomPerLinkRate,
  adminToggleUserAccountStatus,
  adminToggleUserTrainingAccess,
  adminUpdateFacebookPageStatus,
  adminUpsertReferralStatus,
  adminVerifyDailySubmission,
  assignRandomNameFromPool,
} from '../../lib/firestoreService';
import {
  calculateLinksTotalAmount,
  copyTextToClipboard,
  formatINR,
  formatTimestamp,
  getAffiliateCommissionPercent,
  getLinkCategoryMeta,
  getPerApprovedPageCommission,
  getPerLinkAmount,
  hasCustomPerLinkAmount,
  round2,
} from '../../lib/utils';
import type { UserProfile } from '../../types';
import { LinkAmountStatus, StatusText } from '../CommonUI';
import {
  computeAdminGmailAnalytics,
  isPageSubmittedToday,
} from './adminAnalytics';
import type { AdminDataset } from './useAdminData';

type UserFilterMode =
  | 'ALL'
  | 'WITH_REFS'
  | 'REFERRED'
  | 'ACTIVE_TODAY'
  | 'VERIFIED'
  | 'SUSPENDED';

type DetailTab = 'referrals' | 'work' | 'wallet' | 'controls';

export function AdminUserReferralInspector({
  data,
  selectedUid,
  onSelectUid,
}: {
  data: AdminDataset;
  selectedUid: string | null;
  onSelectUid: (uid: string) => void;
}) {
  const { userProfile: adminUser, settings, pushToast } = useApp();
  const detailPanelRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState('');
  const [listFilter, setListFilter] = useState<UserFilterMode>('ALL');
  const [detailTab, setDetailTab] = useState<DetailTab>('referrals');
  const [breadcrumbs, setBreadcrumbs] = useState<string[]>([]);
  const [linkFilter, setLinkFilter] = useState<'ALL' | 'TODAY' | 'PENDING' | 'APPROVED' | 'REJECTED'>(
    'ALL',
  );

  // Admin control form states
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [referrerSearch, setReferrerSearch] = useState('');
  const [chosenReferrerUid, setChosenReferrerUid] = useState('');
  const [bonusTargetUid, setBonusTargetUid] = useState('');
  const [bonusAmount, setBonusAmount] = useState('');
  const [bonusNote, setBonusNote] = useState('');

  const [walletDir, setWalletDir] = useState<'credit' | 'debit'>('credit');
  const [walletAmt, setWalletAmt] = useState('');
  const [walletNote, setWalletNote] = useState('');

  // Inline bonus drawer inside referrals list
  const [quickBonusChildUid, setQuickBonusChildUid] = useState<string | null>(null);
  const [quickBonusAmt, setQuickBonusAmt] = useState('');
  const [quickBonusNote, setQuickBonusNote] = useState('');
  const [pageRejectReasons, setPageRejectReasons] = useState<Record<string, string>>({});
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<UserProfile | null>(null);
  const [customRateInput, setCustomRateInput] = useState('');
  const [customIdRateInput, setCustomIdRateInput] = useState('');
  const [customOldIdRateInput, setCustomOldIdRateInput] = useState('');

  const analytics = useMemo(() => computeAdminGmailAnalytics(data), [data]);
  const globalPerLinkRate = getPerLinkAmount(settings, null, 'facebook_page');
  const globalIdRate = getPerLinkAmount(settings, null, 'facebook_id');
  const globalOldIdRate = getPerLinkAmount(settings, null, 'old_facebook_id');

  const referralRowMap = useMemo(
    () => new Map(analytics.referralTree.map((row) => [row.referrer.uid, row])),
    [analytics.referralTree],
  );

  const gmailActivityMap = useMemo(
    () => new Map(analytics.gmailRows.map((row) => [row.user.uid, row])),
    [analytics.gmailRows],
  );

  const walletMap = useMemo(() => new Map(data.wallets.map((w) => [w.userId, w])), [data.wallets]);
  const paymentMethodMap = useMemo(
    () => new Map(data.paymentMethods.map((m) => [m.userId, m])),
    [data.paymentMethods],
  );

  // Filtered user list for left sidebar
  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.users.filter((u) => {
      const refRow = referralRowMap.get(u.uid);
      const actRow = gmailActivityMap.get(u.uid);

      if (listFilter === 'WITH_REFS' && (!refRow || refRow.totalJoined === 0)) return false;
      if (listFilter === 'REFERRED' && !u.referredByUid) return false;
      if (listFilter === 'ACTIVE_TODAY' && !actRow?.isActiveToday) return false;
      if (listFilter === 'VERIFIED' && !u.trainingVerified) return false;
      if (listFilter === 'SUSPENDED' && u.accountStatus !== 'suspended') return false;

      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userCode.toLowerCase().includes(q) ||
        u.referralCode.toLowerCase().includes(q) ||
        (u.assignedPageName || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q)
      );
    });
  }, [data.users, search, listFilter, referralRowMap, gmailActivityMap]);

  // Auto-select first user if none selected
  const activeUid = useMemo(() => {
    if (selectedUid && analytics.userMap.has(selectedUid)) return selectedUid;
    return filteredUsers[0]?.uid || data.users[0]?.uid || null;
  }, [selectedUid, analytics.userMap, filteredUsers, data.users]);

  const selectedUser: UserProfile | null = activeUid ? analytics.userMap.get(activeUid) || null : null;
  const perLinkRate = getPerLinkAmount(settings, selectedUser, 'facebook_page');
  const perLinkIdRate = getPerLinkAmount(settings, selectedUser, 'facebook_id');
  const perLinkOldIdRate = getPerLinkAmount(settings, selectedUser, 'old_facebook_id');
  const selectedHasCustomPageRate = hasCustomPerLinkAmount(selectedUser, 'facebook_page');
  const selectedHasCustomIdRate = hasCustomPerLinkAmount(selectedUser, 'facebook_id');
  const selectedHasCustomOldIdRate = hasCustomPerLinkAmount(selectedUser, 'old_facebook_id');
  const selectedHasCustomRate = hasCustomPerLinkAmount(selectedUser);

  // Sync referrer selector & custom per-category rate inputs when selected user changes
  useEffect(() => {
    if (selectedUser) {
      setChosenReferrerUid(selectedUser.referredByUid || '');
      setQuickBonusChildUid(null);
      setQuickBonusAmt('');
      setQuickBonusNote('');
      setCustomRateInput(String(getPerLinkAmount(settings, selectedUser, 'facebook_page')));
      setCustomIdRateInput(String(getPerLinkAmount(settings, selectedUser, 'facebook_id')));
      setCustomOldIdRateInput(String(getPerLinkAmount(settings, selectedUser, 'old_facebook_id')));
    }
  }, [
    selectedUser?.uid,
    selectedUser?.referredByUid,
    selectedUser?.customPerLinkAmount,
    selectedUser?.customPerLinkAmountId,
    selectedUser?.customPerLinkAmountOldId,
    settings,
  ]);

  // Navigate to a user (optionally pushing current user to breadcrumb trail)
  const inspectUser = (nextUid: string, pushTrail = false) => {
    if (pushTrail && selectedUser && selectedUser.uid !== nextUid) {
      setBreadcrumbs((prev) => {
        const cleaned = prev.filter((id) => id !== nextUid);
        if (cleaned[cleaned.length - 1] === selectedUser.uid) return cleaned;
        return [...cleaned, selectedUser.uid].slice(-5);
      });
    } else if (!pushTrail) {
      setBreadcrumbs([]);
    }
    onSelectUid(nextUid);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      window.setTimeout(() => {
        detailPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  // Selected user's complete datasets
  const selectedActivity = selectedUser ? gmailActivityMap.get(selectedUser.uid) : undefined;
  const selectedRefTree = selectedUser ? referralRowMap.get(selectedUser.uid) : undefined;
  const selectedWallet = selectedUser ? walletMap.get(selectedUser.uid) : undefined;
  const selectedPaymentMethod = selectedUser ? paymentMethodMap.get(selectedUser.uid) : undefined;

  const uplineUser = selectedUser?.referredByUid
    ? analytics.userMap.get(selectedUser.referredByUid) || null
    : null;

  const userTrainingPurchases = useMemo(
    () => (selectedUser ? data.trainingPurchases.filter((t) => t.userId === selectedUser.uid) : []),
    [data.trainingPurchases, selectedUser],
  );

  const userPlanPurchases = useMemo(
    () => (selectedUser ? data.planPurchases.filter((p) => p.userId === selectedUser.uid) : []),
    [data.planPurchases, selectedUser],
  );

  const userPages = useMemo(
    () =>
      selectedUser
        ? data.facebookPages
            .filter((p) => p.userId === selectedUser.uid)
            .sort((a, b) => a.slotIndex - b.slotIndex)
        : [],
    [data.facebookPages, selectedUser],
  );

  const filteredUserPages = useMemo(() => {
    return userPages.filter((p) => {
      if (linkFilter === 'TODAY') return isPageSubmittedToday(p, analytics.todayKey);
      if (linkFilter === 'PENDING') return p.status === 'Pending Approval';
      if (linkFilter === 'APPROVED') return p.status === 'Approved' || p.status === 'Work Active';
      if (linkFilter === 'REJECTED') return p.status === 'Rejected' || p.status === 'Page Deactivated';
      return true;
    });
  }, [userPages, linkFilter, analytics.todayKey]);

  const userDailySubmissions = useMemo(
    () => (selectedUser ? data.dailySubmissions.filter((s) => s.userId === selectedUser.uid) : []),
    [data.dailySubmissions, selectedUser],
  );

  const userCommissionsReceived = useMemo(
    () =>
      selectedUser ? data.weeklyCommissions.filter((c) => c.referrerUid === selectedUser.uid) : [],
    [data.weeklyCommissions, selectedUser],
  );

  const userWithdrawals = useMemo(
    () => (selectedUser ? data.withdrawalRequests.filter((w) => w.userId === selectedUser.uid) : []),
    [data.withdrawalRequests, selectedUser],
  );

  const userTransactions = useMemo(
    () => (selectedUser ? data.walletTransactions.filter((t) => t.userId === selectedUser.uid) : []),
    [data.walletTransactions, selectedUser],
  );

  const candidateReferrers = useMemo(() => {
    if (!selectedUser) return [];
    const q = referrerSearch.trim().toLowerCase();
    return data.users.filter((u) => {
      if (u.uid === selectedUser.uid) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.referralCode.toLowerCase().includes(q) ||
        u.userCode.toLowerCase().includes(q)
      );
    });
  }, [data.users, selectedUser, referrerSearch]);

  if (!adminUser) return null;

  const copyText = (label: string, val: string) => {
    void copyTextToClipboard(val);
    pushToast('info', `${label} Copied`, val);
  };

  const handleToggleAccountStatus = async () => {
    if (!selectedUser) return;
    const next = selectedUser.accountStatus === 'active' ? 'suspended' : 'active';
    setBusyAction('accountStatus');
    try {
      await adminToggleUserAccountStatus(adminUser, selectedUser, next);
      pushToast(
        'success',
        next === 'active' ? 'Account Activated' : 'Account Suspended',
        `${selectedUser.fullName} is now ${next}.`,
      );
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleTraining = async () => {
    if (!selectedUser) return;
    const next = !selectedUser.trainingVerified;
    setBusyAction('training');
    try {
      await adminToggleUserTrainingAccess(adminUser, selectedUser, next);
      pushToast(
        'success',
        next ? 'Training Access Activated' : 'Training Access Revoked',
        `${selectedUser.fullName} updated.`,
      );
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Unable to update access.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReassignName = async () => {
    if (!selectedUser) return;
    setBusyAction('reassignName');
    try {
      const res = await assignRandomNameFromPool(selectedUser, true, adminUser);
      if (res.assigned && res.name) {
        pushToast('success', 'Assigned Name Updated', `${selectedUser.fullName} → ${res.name}`);
      } else {
        pushToast('error', 'Name Pool Empty', res.reason || 'No available names left in pool.');
      }
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Unable to assign name.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveReferrer = async () => {
    if (!selectedUser) return;
    setBusyAction('saveReferrer');
    try {
      const nextRef = chosenReferrerUid ? analytics.userMap.get(chosenReferrerUid) || null : null;
      await adminAssignOrChangeReferrer(adminUser, selectedUser, nextRef);
      pushToast(
        'success',
        nextRef ? 'Referrer Linked' : 'Referrer Unlinked',
        nextRef
          ? `${selectedUser.fullName} is now referred by ${nextRef.fullName} (${nextRef.email}).`
          : `Removed referrer link from ${selectedUser.fullName}.`,
      );
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Unable to update referrer.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickChildBonus = async (childUser: UserProfile) => {
    if (!selectedUser) return;
    const amt = Number(quickBonusAmt);
    if (!amt || amt <= 0) {
      pushToast('error', 'Invalid Amount', 'Enter a positive commission amount.');
      return;
    }
    setBusyAction(`bonus_${childUser.uid}`);
    try {
      await adminCreditAffiliateBonus(adminUser, selectedUser, childUser, amt, quickBonusNote);
      setQuickBonusChildUid(null);
      setQuickBonusAmt('');
      setQuickBonusNote('');
      pushToast(
        'success',
        'Commission Credited!',
        `${formatINR(amt)} credited to ${selectedUser.fullName}'s wallet for referring ${childUser.fullName}.`,
      );
    } catch (err) {
      pushToast('error', 'Credit Failed', err instanceof Error ? err.message : 'Unable to credit.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleControlBonusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const amt = Number(bonusAmount);
    if (!amt || amt <= 0) {
      pushToast('error', 'Invalid Amount', 'Enter a positive ₹ amount.');
      return;
    }
    setBusyAction('controlBonus');
    try {
      const childUser = bonusTargetUid ? analytics.userMap.get(bonusTargetUid) || null : null;
      await adminCreditAffiliateBonus(adminUser, selectedUser, childUser, amt, bonusNote);
      setBonusAmount('');
      setBonusNote('');
      pushToast(
        'success',
        'Affiliate Commission Credited',
        `${formatINR(amt)} added to ${selectedUser.fullName}'s wallet.`,
      );
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Could not credit bonus.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleWalletAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const amt = Number(walletAmt);
    if (!amt || amt <= 0) {
      pushToast('error', 'Invalid Amount', 'Enter a positive ₹ amount.');
      return;
    }
    setBusyAction('walletAdjust');
    try {
      await adminAdjustUserWallet(
        adminUser,
        selectedUser,
        walletDir,
        amt,
        walletNote.trim() || `Admin ${walletDir} adjustment`,
      );
      setWalletAmt('');
      setWalletNote('');
      pushToast(
        'success',
        'Wallet Adjusted',
        `${walletDir === 'credit' ? 'Credited' : 'Debited'} ${formatINR(amt)} for ${selectedUser.fullName}.`,
      );
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Could not adjust wallet.');
    } finally {
      setBusyAction(null);
    }
  };

  const canDeleteUser = (u: UserProfile) =>
    u.uid !== adminUser.uid && !isBootstrapAdminEmail(u.email);

  const handleConfirmDeleteUser = async () => {
    if (!deleteConfirmUser) return;
    const target = deleteConfirmUser;
    setBusyAction('deleteUser');
    try {
      const res = await adminDeleteUserCompletely(adminUser, target);
      setDeleteConfirmUser(null);
      setBreadcrumbs((prev) => prev.filter((id) => id !== target.uid));
      pushToast(
        'success',
        'User Permanently Deleted',
        `${target.fullName} (${target.email}) ka saara data (${res.deletedRecords} records) delete ho gaya. Ab ye user dobara naye user ki tarah join kar sakta hai.`,
      );
    } catch (err) {
      pushToast(
        'error',
        'Delete Failed',
        err instanceof Error ? err.message : 'Could not delete user data.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const approvedCount = userPages.filter(
    (p) => p.status === 'Approved' || p.status === 'Work Active',
  ).length;
  const pendingCount = userPages.filter((p) => p.status === 'Pending Approval').length;
  const rejectedCount = userPages.filter(
    (p) => p.status === 'Rejected' || p.status === 'Page Deactivated',
  ).length;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* LEFT PANEL: SEARCHABLE USERS LIST */}
      <div className="xl:col-span-4 bg-white/95 backdrop-blur-md border-2 border-violet-100 rounded-3xl overflow-hidden shadow-md xl:sticky xl:top-20">
        <div className="p-4 bg-gradient-to-r from-violet-50 via-fuchsia-50 to-pink-50 border-b border-violet-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-violet-950 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-fuchsia-600" />
              All Users ({filteredUsers.length}/{data.users.length})
            </h2>
            <span className="text-[11px] font-bold text-fuchsia-700 bg-white px-2 py-0.5 rounded-md border border-fuchsia-200">
              Select to Inspect
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-violet-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Name, Gmail, ID, Ref Code..."
              className="w-full pl-9 pr-8 py-2 text-xs bg-white border border-violet-200 rounded-xl focus:outline-none focus:border-fuchsia-500 focus:ring-2 focus:ring-fuchsia-500/15"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'WITH_REFS', label: 'Has Refs' },
                { id: 'REFERRED', label: 'Referred' },
                { id: 'ACTIVE_TODAY', label: 'Active Today' },
                { id: 'VERIFIED', label: 'Verified' },
                { id: 'SUSPENDED', label: 'Suspended' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setListFilter(f.id)}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                  listFilter === f.id
                    ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-xs'
                    : 'bg-white text-violet-800 border border-violet-200/80 hover:bg-violet-100/70'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[340px] xl:max-h-[680px] overflow-y-auto divide-y divide-violet-50 p-2 space-y-1">
          {filteredUsers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No users match this filter/search.
            </div>
          ) : (
            filteredUsers.map((u) => {
              const isSelected = selectedUser?.uid === u.uid;
              const refRow = referralRowMap.get(u.uid);
              const actRow = gmailActivityMap.get(u.uid);
              const referrer = u.referredByUid ? analytics.userMap.get(u.referredByUid) : null;
              const refsCount = refRow?.totalJoined || 0;
              const todayCount = actRow?.todayCount || 0;

              return (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => inspectUser(u.uid, false)}
                  className={`w-full text-left p-3 rounded-2xl border transition-all flex items-start gap-3 ${
                    isSelected
                      ? 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 text-white border-transparent shadow-md shadow-fuchsia-500/20'
                      : 'bg-white hover:bg-violet-50/70 border-transparent hover:border-violet-200 text-slate-900'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl overflow-hidden flex items-center justify-center font-extrabold text-xs shrink-0 ${
                      isSelected
                        ? 'bg-white/20 text-white border border-white/30'
                        : 'bg-gradient-to-br from-violet-600 to-pink-600 text-white'
                    }`}
                  >
                    {u.photoUrl ? (
                      <img
                        src={u.photoUrl}
                        alt={u.fullName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      u.fullName.slice(0, 1).toUpperCase() || 'U'
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-extrabold truncate">{u.fullName}</span>
                      {u.accountStatus === 'suspended' ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 ${
                            isSelected ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          Suspended
                        </span>
                      ) : actRow?.isActiveToday ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0 inline-flex items-center gap-0.5 ${
                            isSelected ? 'bg-white/25 text-white' : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          <Flame className="w-2.5 h-2.5" /> Active
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={`text-[11px] truncate ${
                        isSelected ? 'text-white/90' : 'text-slate-600'
                      }`}
                    >
                      {u.email}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-violet-50 text-violet-700'
                        }`}
                      >
                        {refsCount} Refs
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        Today: {todayCount}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {u.activePlanPages ? `${u.activePlanPages}P` : 'No Plan'}
                      </span>
                      {hasCustomPerLinkAmount(u) ? (
                        <span
                          className={`text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded-md ${
                            isSelected
                              ? 'bg-amber-300/30 text-amber-100'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {formatINR(getPerLinkAmount(settings, u))}/pg
                        </span>
                      ) : null}
                    </div>
                    {referrer ? (
                      <div
                        className={`text-[10px] mt-1 truncate ${
                          isSelected ? 'text-amber-200 font-semibold' : 'text-fuchsia-700 font-medium'
                        }`}
                      >
                        Ref by: {referrer.fullName} ({referrer.email})
                      </div>
                    ) : null}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT PANEL: SELECTED USER 360° PROFILE, REFERRALS, WORK HISTORY & CONTROLS */}
      <div ref={detailPanelRef} className="xl:col-span-8 space-y-5 scroll-mt-20">
        {!selectedUser ? (
          <div className="bg-white border-2 border-violet-100 rounded-3xl p-12 text-center space-y-2 shadow-sm">
            <User className="w-10 h-10 text-violet-300 mx-auto" />
            <div className="text-sm font-extrabold text-slate-900">Select a User to Inspect</div>
            <p className="text-xs text-slate-500">
              Left list me se kisi bhi user par click karein — unki poori work history, referrals,
              wallet aur controls yahan dikhenge.
            </p>
          </div>
        ) : (
          <motion.div
            key={selectedUser.uid}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="space-y-5"
          >
            {/* Drill-down Breadcrumb Trail (for navigating referral chains) */}
            {breadcrumbs.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 bg-white/95 border border-violet-200 rounded-2xl text-xs shadow-2xs">
                <span className="font-bold text-violet-700 mr-1">Referral Chain:</span>
                {breadcrumbs.map((uid) => {
                  const crumbUser = analytics.userMap.get(uid);
                  if (!crumbUser) return null;
                  return (
                    <React.Fragment key={uid}>
                      <button
                        type="button"
                        onClick={() => {
                          const idx = breadcrumbs.indexOf(uid);
                          setBreadcrumbs(breadcrumbs.slice(0, idx));
                          onSelectUid(uid);
                        }}
                        className="font-semibold text-indigo-700 hover:text-fuchsia-600 hover:underline"
                      >
                        {crumbUser.fullName}
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    </React.Fragment>
                  );
                })}
                <span className="font-extrabold text-slate-900">{selectedUser.fullName}</span>
              </div>
            ) : null}

            {/* 1. USER IDENTITY HERO + UPLINE BANNER */}
            <div className="bg-white/95 backdrop-blur-md border-2 border-violet-100 rounded-3xl overflow-hidden shadow-md">
              <div className="bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600 animate-gradient-flow p-5 sm:p-6 text-white">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-16 h-16 rounded-2xl border-2 border-white/60 bg-white/15 overflow-hidden flex items-center justify-center text-xl font-extrabold shrink-0 shadow-md">
                      {selectedUser.photoUrl ? (
                        <img
                          src={selectedUser.photoUrl}
                          alt={selectedUser.fullName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        selectedUser.fullName.slice(0, 1).toUpperCase() || 'U'
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg sm:text-xl font-extrabold tracking-tight truncate">
                          {selectedUser.fullName}
                        </h2>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            selectedUser.accountStatus === 'active'
                              ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                              : 'bg-rose-500/40 text-white border border-rose-200/50'
                          }`}
                        >
                          {selectedUser.accountStatus === 'active' ? 'Active Account' : 'Suspended'}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            selectedUser.trainingVerified
                              ? 'bg-cyan-400/25 text-cyan-100 border border-cyan-300/40'
                              : 'bg-amber-400/25 text-amber-100 border border-amber-200/40'
                          }`}
                        >
                          {selectedUser.trainingVerified
                            ? 'Payment Verified'
                            : `Payment: ${selectedUser.trainingStatus}`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/90">
                        <span className="inline-flex items-center gap-1 break-all">
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          {selectedUser.email}
                        </span>
                        {selectedUser.phone ? (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Phone className="w-3.5 h-3.5 shrink-0" />
                            {selectedUser.phone}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => copyText('User ID', selectedUser.userCode)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 font-mono font-bold"
                        >
                          ID: {selectedUser.userCode}
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText('Referral Code', selectedUser.referralCode)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 font-mono font-bold"
                        >
                          Ref: {selectedUser.referralCode}
                          <Copy className="w-3 h-3" />
                        </button>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/25 text-amber-100 font-bold">
                          <Tag className="w-3 h-3" />
                          {selectedUser.assignedPageName || 'No Assigned Name'}
                        </span>
                        <span className="text-white/75">
                          Joined: {formatTimestamp(selectedUser.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Plan Badge + Delete Action */}
                  <div className="shrink-0 flex sm:flex-col items-end gap-2">
                    <div className="px-3.5 py-2 rounded-xl bg-white/15 backdrop-blur-xs border border-white/25 text-right">
                      <div className="text-[10px] font-semibold text-white/80">Active Plan</div>
                      <div className="text-sm font-extrabold font-mono">
                        {selectedUser.activePlanPages
                          ? `${selectedUser.activePlanPages} Pages`
                          : 'No Plan Yet'}
                      </div>
                    </div>
                    {canDeleteUser(selectedUser) ? (
                      <button
                        type="button"
                        disabled={busyAction === 'deleteUser'}
                        onClick={() => setDeleteConfirmUser(selectedUser)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-extrabold text-white bg-rose-600/90 hover:bg-rose-700 border border-rose-300/50 rounded-xl shadow-xs transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete User
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* WHO REFERRED THIS USER (UPLINE) STRIP */}
              <div className="px-5 py-3.5 bg-gradient-to-r from-indigo-50/90 via-violet-50/70 to-fuchsia-50/80 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 text-xs">
                    <div className="font-bold text-indigo-900">
                      Referred By (Kisne Refer Kiya Hai):
                    </div>
                    {uplineUser ? (
                      <div className="text-slate-700 truncate">
                        <span className="font-extrabold text-violet-900">{uplineUser.fullName}</span>{' '}
                        · <span className="font-semibold text-fuchsia-700">{uplineUser.email}</span>{' '}
                        · <span className="font-mono text-slate-500">{uplineUser.referralCode}</span>
                      </div>
                    ) : selectedUser.referredByCode ? (
                      <div className="font-mono text-slate-600">
                        Code: {selectedUser.referredByCode} (Referrer account not found)
                      </div>
                    ) : (
                      <div className="text-slate-500">
                        Direct Signup — Kisi ke referral se join nahi kiya (Admin Controls se link
                        kar sakte hain)
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {uplineUser ? (
                    <button
                      type="button"
                      onClick={() => inspectUser(uplineUser.uid, true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 rounded-xl shadow-xs"
                    >
                      Inspect Referrer <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailTab('controls')}
                      className={`px-3 py-1.5 text-xs font-extrabold rounded-xl border transition-colors ${
                        selectedHasCustomRate
                          ? 'text-amber-900 bg-amber-100 hover:bg-amber-200 border-amber-300'
                          : 'text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border-indigo-200'
                      }`}
                    >
                      Pages {formatINR(perLinkRate)} · ID {formatINR(perLinkIdRate)} · Old ID{' '}
                      {formatINR(perLinkOldIdRate)} {selectedHasCustomRate ? '(Custom)' : '(Default)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab('controls')}
                      className="px-3 py-1.5 text-xs font-bold text-violet-800 bg-white hover:bg-violet-100 border border-violet-200 rounded-xl"
                    >
                      {uplineUser ? 'Change Referrer' : 'Assign Referrer'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 6 LIVE KPI SUMMARY TILES */}
              <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="rounded-2xl bg-gradient-to-br from-fuchsia-50 to-pink-50 border border-fuchsia-200/70 p-3">
                  <div className="text-[10px] font-bold text-fuchsia-700">Direct Referrals</div>
                  <div className="text-lg font-extrabold font-mono tabular-nums text-fuchsia-950 mt-0.5">
                    {selectedRefTree?.totalJoined || 0}
                  </div>
                  <div className="text-[10px] text-fuchsia-700/80 font-semibold">
                    {selectedRefTree?.activeJoinedToday || 0} active today
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200/70 p-3">
                  <div className="text-[10px] font-bold text-blue-700">Today Links</div>
                  <div className="text-lg font-extrabold font-mono tabular-nums text-blue-950 mt-0.5">
                    {selectedActivity?.todayCount || 0}
                  </div>
                  <div className="text-[10px] font-semibold text-blue-700/80">
                    {selectedActivity?.isActiveToday ? 'Active Today' : 'No Links Today'}
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-violet-50 to-purple-50 border border-violet-200/70 p-3">
                  <div className="text-[10px] font-bold text-violet-700">Total Links</div>
                  <div className="text-lg font-extrabold font-mono tabular-nums text-violet-950 mt-0.5">
                    {userPages.length}
                  </div>
                  <div className="text-[10px] font-semibold text-violet-700/80">
                    {approvedCount} ok · {pendingCount} wait
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200/70 p-3">
                  <div className="text-[10px] font-bold text-emerald-700">Wallet Balance</div>
                  <div className="text-base font-extrabold font-mono tabular-nums text-emerald-950 mt-0.5">
                    {formatINR(selectedWallet?.availableBalance || 0)}
                  </div>
                  <div className="text-[10px] font-semibold text-emerald-700/80">
                    Res: {formatINR(selectedWallet?.reservedBalance || 0)}
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200/70 p-3">
                  <div className="text-[10px] font-bold text-amber-800">Affiliate Income</div>
                  <div className="text-base font-extrabold font-mono tabular-nums text-amber-950 mt-0.5">
                    {formatINR(selectedWallet?.totalAffiliateIncome || 0)}
                  </div>
                  <div className="text-[10px] font-semibold text-amber-800/80">
                    {userCommissionsReceived.length} credits
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-rose-50 to-pink-50 border border-rose-200/70 p-3">
                  <div className="text-[10px] font-bold text-rose-700">Salary + Withdrawn</div>
                  <div className="text-base font-extrabold font-mono tabular-nums text-rose-950 mt-0.5">
                    {formatINR(selectedWallet?.totalSalaryIncome || 0)}
                  </div>
                  <div className="text-[10px] font-semibold text-rose-700/80">
                    Out: {formatINR(selectedWallet?.totalWithdrawn || 0)}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. DETAIL SUB-TAB SWITCHER */}
            <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 bg-white/95 border border-violet-200 rounded-2xl shadow-2xs">
              {(
                [
                  {
                    id: 'referrals',
                    label: 'Referrals Added',
                    count: selectedRefTree?.totalJoined || 0,
                    icon: Users,
                  },
                  {
                    id: 'work',
                    label: 'Work History',
                    count: userPages.length,
                    icon: History,
                  },
                  {
                    id: 'wallet',
                    label: 'Wallet & Payouts',
                    count: userWithdrawals.length,
                    icon: Wallet,
                  },
                  {
                    id: 'controls',
                    label: 'Admin Controls',
                    icon: ShieldCheck,
                  },
                ] as {
                  id: DetailTab;
                  label: string;
                  count?: number;
                  icon: React.ComponentType<{ className?: string }>;
                }[]
              ).map((tab) => {
                const Icon = tab.icon;
                const active = detailTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailTab(tab.id)}
                    className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl transition-colors whitespace-nowrap ${
                      active ? 'text-white' : 'text-violet-900 hover:bg-violet-50'
                    }`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="inspectorDetailTab"
                        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 shadow-sm"
                      />
                    ) : null}
                    <Icon className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10">{tab.label}</span>
                    {typeof tab.count === 'number' ? (
                      <span
                        className={`relative z-10 font-mono text-[11px] px-1.5 py-0.2 rounded-md ${
                          active ? 'bg-white/25 text-white' : 'bg-violet-100 text-violet-700'
                        }`}
                      >
                        {tab.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: REFERRALS BROUGHT BY THIS USER (FULL DETAILS & CONTROLS) */}
            {detailTab === 'referrals' ? (
              <div className="bg-white/95 border-2 border-violet-100 rounded-3xl overflow-hidden shadow-md">
                <div className="px-5 py-4 bg-gradient-to-r from-violet-50 via-fuchsia-50/70 to-pink-50 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-violet-950">
                      {selectedUser.fullName} ke through add hue Referrals (
                      {selectedRefTree?.totalJoined || 0})
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Har referred bande ka live plan, aaj ke links, payment status, commission aur
                      control — kisi bhi bande par click karke uski poori profile dekhein.
                    </p>
                  </div>
                  <div className="text-xs font-mono font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                    Total Earned: {formatINR(selectedRefTree?.totalCommissionEarned || 0)}
                  </div>
                </div>

                {!selectedRefTree || selectedRefTree.children.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Users className="w-9 h-9 text-violet-300 mx-auto" />
                    <div className="text-sm font-bold text-slate-800">
                      Abhi tak {selectedUser.fullName} ke referral se koi user add nahi hua hai.
                    </div>
                    <p className="text-xs text-slate-500">
                      Jab koi user inke referral code{' '}
                      <span className="font-mono font-bold text-violet-700">
                        {selectedUser.referralCode}
                      </span>{' '}
                      se register karega, uski saari live details yahan dikhengi.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-violet-100">
                    {selectedRefTree.children.map((child) => {
                      const childUser = analytics.userMap.get(child.uid);
                      const childAct = gmailActivityMap.get(child.uid);
                      const childTree = referralRowMap.get(child.uid);
                      const childPlan = data.planPurchases.find(
                        (p) =>
                          p.userId === child.uid &&
                          (p.id === childUser?.activePlanPurchaseId || p.paymentStatus === 'approved'),
                      );
                      const childSubs = data.dailySubmissions.filter((s) => s.userId === child.uid);
                      const currentRefStatus = child.referralRecord?.status || 'pending';
                      const bonusOpen = quickBonusChildUid === child.uid;

                      return (
                        <div
                          key={child.uid}
                          className="p-4 sm:p-5 hover:bg-violet-50/35 transition-colors space-y-3"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            {/* Referred User Info */}
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-fuchsia-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                                {childUser?.photoUrl ? (
                                  <img
                                    src={childUser.photoUrl}
                                    alt={child.fullName}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  child.fullName.slice(0, 1).toUpperCase() || 'U'
                                )}
                              </div>
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-extrabold text-slate-900">
                                    {child.fullName}
                                  </span>
                                  <span className="text-[11px] font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200/80">
                                    {child.userCode}
                                  </span>
                                  {childUser?.assignedPageName ? (
                                    <span className="text-[11px] font-bold text-fuchsia-700 bg-fuchsia-50 px-2 py-0.5 rounded-md border border-fuchsia-200/80">
                                      {childUser.assignedPageName}
                                    </span>
                                  ) : null}
                                  {childUser?.accountStatus === 'suspended' ? (
                                    <span className="text-[10px] font-bold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-md">
                                      Suspended
                                    </span>
                                  ) : null}
                                </div>
                                <div className="text-xs text-slate-600 break-all">
                                  {child.email} · Joined{' '}
                                  {formatTimestamp(childUser?.createdAt || child.referralRecord?.createdAt)}
                                </div>
                                {/* Live Update Badges */}
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                                  <span
                                    className={`px-2 py-0.5 rounded-md font-bold border ${
                                      childUser?.trainingVerified
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                    }`}
                                  >
                                    {childUser?.trainingVerified
                                      ? 'Payment Verified'
                                      : `Payment: ${childUser?.trainingStatus || 'Not Paid'}`}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md font-bold bg-blue-50 text-blue-700 border border-blue-200 font-mono">
                                    {child.planPages ? 'Active Plan' : 'No Plan'}
                                    {childPlan?.workStarted ? ' · Work Live' : ''}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md font-bold bg-slate-100 text-slate-700 font-mono">
                                    Links: {childAct?.approvedCount || 0} OK /{' '}
                                    {childAct?.pendingCount || 0} Wait / {child.totalLinks} Total
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md font-bold bg-violet-50 text-violet-700 border border-violet-200">
                                    Proofs: {childSubs.length}
                                  </span>
                                  {(childTree?.totalJoined || 0) > 0 ? (
                                    <span className="px-2 py-0.5 rounded-md font-bold bg-pink-50 text-pink-700 border border-pink-200">
                                      Brought {childTree?.totalJoined} more refs
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            {/* Right side: Today Links + Commission + Controls */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                              <div className="text-left sm:text-right">
                                <div
                                  className={`text-xs font-mono font-bold ${
                                    child.isActiveToday ? 'text-emerald-700' : 'text-slate-700'
                                  }`}
                                >
                                  Today: {child.todayLinks} {child.todayLinks === 1 ? 'link' : 'links'}
                                </div>
                                <div className="text-[10px] font-mono text-emerald-700 font-bold mt-0.5">
                                  Earned: {formatINR(child.totalCommissionEarned)}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={currentRefStatus}
                                  disabled={busyAction === `refStatus_${child.uid}`}
                                  onChange={async (e) => {
                                    if (!childUser) return;
                                    const nextStatus = e.target.value as
                                      | 'pending'
                                      | 'active'
                                      | 'inactive'
                                      | 'flagged';
                                    setBusyAction(`refStatus_${child.uid}`);
                                    try {
                                      await adminUpsertReferralStatus(
                                        adminUser,
                                        selectedUser,
                                        childUser,
                                        nextStatus,
                                      );
                                      pushToast(
                                        'success',
                                        'Referral Status Updated',
                                        `${child.fullName} marked as ${nextStatus}.`,
                                      );
                                    } catch (err) {
                                      pushToast(
                                        'error',
                                        'Update Failed',
                                        err instanceof Error ? err.message : 'Unable to update.',
                                      );
                                    } finally {
                                      setBusyAction(null);
                                    }
                                  }}
                                  className="px-2.5 py-1.5 text-xs font-bold bg-white border border-violet-200 rounded-xl text-violet-900 focus:outline-none focus:border-fuchsia-500"
                                >
                                  <option value="pending">Pending</option>
                                  <option value="active">Active</option>
                                  <option value="inactive">Inactive</option>
                                  <option value="flagged">Flagged (Fraud)</option>
                                </select>

                                {childUser ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuickBonusChildUid(bonusOpen ? null : child.uid)
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl"
                                  >
                                    <Gift className="w-3.5 h-3.5" />
                                    +Bonus
                                  </button>
                                ) : null}

                                {childUser ? (
                                  <button
                                    type="button"
                                    onClick={() => inspectUser(childUser.uid, true)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 rounded-xl shadow-xs whitespace-nowrap"
                                  >
                                    Full Details <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          {/* Inline Quick Affiliate Commission Credit Box */}
                          {bonusOpen && childUser ? (
                            <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
                              <span className="text-xs font-bold text-emerald-900 whitespace-nowrap">
                                Credit to {selectedUser.fullName}:
                              </span>
                              <input
                                type="number"
                                min={1}
                                step="1"
                                value={quickBonusAmt}
                                onChange={(e) => setQuickBonusAmt(e.target.value)}
                                placeholder="₹ Amount"
                                className="w-28 px-3 py-1.5 text-xs font-mono font-bold bg-white border border-emerald-300 rounded-xl"
                              />
                              <input
                                type="text"
                                value={quickBonusNote}
                                onChange={(e) => setQuickBonusNote(e.target.value)}
                                placeholder={`Reason (e.g. Referral bonus for ${child.fullName})`}
                                className="flex-1 px-3 py-1.5 text-xs bg-white border border-emerald-300 rounded-xl"
                              />
                              <button
                                type="button"
                                disabled={busyAction === `bonus_${childUser.uid}`}
                                onClick={() => handleQuickChildBonus(childUser)}
                                className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl whitespace-nowrap"
                              >
                                {busyAction === `bonus_${childUser.uid}`
                                  ? 'Crediting...'
                                  : 'Credit Now'}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {/* TAB 2: COMPLETE WORK HISTORY (PLANS, LINKS, PROOFS, VERIFICATIONS) */}
            {detailTab === 'work' ? (
              <div className="space-y-5">
                {/* Plans & Training Purchases */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-white/95 border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
                    <div className="px-4 py-3 bg-violet-50/70 border-b border-violet-100 text-xs font-extrabold text-violet-950 flex items-center justify-between">
                      <span>Training / Entry Payments ({userTrainingPurchases.length})</span>
                      <CreditCard className="w-3.5 h-3.5 text-violet-600" />
                    </div>
                    <div className="divide-y divide-violet-50 max-h-56 overflow-y-auto">
                      {userTrainingPurchases.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-500">
                          No training payments submitted yet.
                        </div>
                      ) : (
                        userTrainingPurchases.map((tp) => (
                          <div
                            key={tp.id}
                            className="px-4 py-2.5 text-xs flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-slate-900">
                                {formatINR(tp.amount)} · UTR: {tp.utrNumber}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatTimestamp(tp.createdAt)}
                              </div>
                            </div>
                            <StatusText status={tp.status} />
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="bg-white/95 border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
                    <div className="px-4 py-3 bg-fuchsia-50/70 border-b border-violet-100 text-xs font-extrabold text-violet-950 flex items-center justify-between">
                      <span>Work Plans History ({userPlanPurchases.length})</span>
                      <Sparkles className="w-3.5 h-3.5 text-fuchsia-600" />
                    </div>
                    <div className="divide-y divide-violet-50 max-h-56 overflow-y-auto">
                      {userPlanPurchases.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-500">
                          No work plans enrolled yet.
                        </div>
                      ) : (
                        userPlanPurchases.map((pp) => (
                          <div
                            key={pp.id}
                            className="px-4 py-2.5 text-xs flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900">
                                {pp.planPages} Pages Plan ({formatINR(pp.monthlySalarySnapshot)}/mo)
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                Submitted: {pp.submittedPagesCount}/{pp.planPages} ·{' '}
                                {pp.workStarted ? 'Work Active' : 'Not Started'} ·{' '}
                                {formatTimestamp(pp.createdAt)}
                              </div>
                            </div>
                            <StatusText status={pp.paymentStatus} />
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Facebook Page Links History with Inline Approve / Reject */}
                <div className="bg-white/95 border-2 border-violet-100 rounded-3xl overflow-hidden shadow-sm">
                  <div className="px-5 py-4 bg-gradient-to-r from-blue-50/80 via-violet-50/70 to-pink-50/70 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-violet-950 flex items-center gap-1.5">
                        <Link2 className="w-4 h-4 text-blue-600" />
                        Facebook Page Links ({filteredUserPages.length} / {userPages.length})
                      </h3>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Approved: {approvedCount} (
                        {formatINR(
                          calculateLinksTotalAmount(
                            userPages.filter(
                              (p) => p.status === 'Work Active' || p.status === 'Approved',
                            ),
                            settings,
                            selectedUser,
                          ),
                        )}
                        ) · Pending: {pendingCount} (
                        {formatINR(
                          calculateLinksTotalAmount(
                            userPages.filter((p) => p.status === 'Pending Approval'),
                            settings,
                            selectedUser,
                          ),
                        )}
                        ) · Rejected: {rejectedCount}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pendingCount > 0 ? (
                        <button
                          type="button"
                          disabled={busyAction === 'bulk_approve_links'}
                          onClick={async () => {
                            if (!selectedUser) return;
                            setBusyAction('bulk_approve_links');
                            try {
                              const res = await adminBulkApproveUserLinks(
                                adminUser,
                                selectedUser,
                                userPages,
                              );
                              pushToast(
                                'success',
                                `${res.approvedCount} Links Approved!`,
                                `${selectedUser.email} ke sabhi pending links approve ho gaye${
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
                              setBusyAction(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-extrabold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 disabled:opacity-55 rounded-lg shadow-xs whitespace-nowrap transition-all"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {busyAction === 'bulk_approve_links'
                            ? 'Approving...'
                            : `Approve All (${pendingCount})`}
                        </button>
                      ) : null}
                      {(
                        [
                          { id: 'ALL', label: 'All' },
                          { id: 'TODAY', label: 'Today' },
                          { id: 'PENDING', label: `Pending (${pendingCount})` },
                          { id: 'APPROVED', label: `Approved (${approvedCount})` },
                          { id: 'REJECTED', label: `Rejected (${rejectedCount})` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setLinkFilter(f.id)}
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                            linkFilter === f.id
                              ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white'
                              : 'bg-white text-slate-700 border border-violet-200 hover:bg-violet-50'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="max-h-96 overflow-y-auto divide-y divide-violet-50">
                    {filteredUserPages.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        No Facebook Page links in this filter.
                      </div>
                    ) : (
                      filteredUserPages.map((pg) => {
                        const meta = getLinkCategoryMeta(pg.linkCategory);
                        const pgRate = getPerLinkAmount(
                          settings,
                          selectedUser,
                          pg.linkCategory || 'facebook_page',
                        );
                        return (
                        <div
                          key={pg.id}
                          className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs hover:bg-violet-50/35"
                        >
                          <div className="min-w-0 flex items-center gap-2.5">
                            <span className="font-mono font-extrabold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md shrink-0">
                              {meta.slotPrefix} #{String(pg.slotIndex).padStart(3, '0')}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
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
                                  className="font-mono font-semibold text-slate-900 hover:text-blue-700 hover:underline inline-flex items-center gap-1 max-w-full"
                                >
                                  <span className="truncate">{pg.normalizedUrl}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                                </a>
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {formatTimestamp(pg.createdAt)} · {meta.label}
                              </div>
                              {pg.rejectionReason ? (
                                <div className="mt-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2 py-1">
                                  Rejected Reason: {pg.rejectionReason}
                                </div>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <LinkAmountStatus amount={pgRate} status={pg.status} compact />
                            {pg.status !== 'Work Active' && pg.status !== 'Approved' ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await adminUpdateFacebookPageStatus(
                                    adminUser,
                                    pg,
                                    'Work Active',
                                    '',
                                  );
                                  pushToast(
                                    'success',
                                    'Link Approved',
                                    `${meta.slotPrefix} #${pg.slotIndex} active${
                                      res.ownerCreditedAmount > 0
                                        ? ` · Wallet +${formatINR(res.ownerCreditedAmount)}`
                                        : ''
                                    }.`,
                                  );
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                              >
                                <Check className="w-3 h-3" /> Approve
                              </button>
                            ) : null}
                            {pg.status !== 'Rejected' ? (
                              <>
                                <input
                                  type="text"
                                  value={pageRejectReasons[pg.id] || ''}
                                  onChange={(e) =>
                                    setPageRejectReasons((prev) => ({
                                      ...prev,
                                      [pg.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Reject reason..."
                                  className="px-2 py-1 text-[11px] border border-rose-200 rounded-lg w-32 bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const reason = (
                                      pageRejectReasons[pg.id] || 'Did not meet guidelines'
                                    ).trim();
                                    await adminUpdateFacebookPageStatus(
                                      adminUser,
                                      pg,
                                      'Rejected',
                                      reason,
                                    );
                                    pushToast('info', 'Link Rejected', reason);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                                >
                                  <X className="w-3 h-3" /> Reject
                                </button>
                              </>
                            ) : null}
                          </div>
                        </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Daily Work Proof Submissions */}
                <div>
                  <div className="bg-white/95 border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
                    <div className="px-4 py-3 bg-indigo-50/70 border-b border-violet-100 text-xs font-extrabold text-violet-950">
                      Daily Work Proofs ({userDailySubmissions.length})
                    </div>
                    <div className="divide-y divide-violet-50 max-h-64 overflow-y-auto">
                      {userDailySubmissions.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          No daily proof submissions yet.
                        </div>
                      ) : (
                        userDailySubmissions.map((sub) => (
                          <div key={sub.id} className="p-3.5 text-xs space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 truncate">
                                {sub.instructionTitle || sub.workDate}
                              </span>
                              <StatusText status={sub.status} />
                            </div>
                            <a
                              href={sub.proofUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-[11px] text-blue-700 hover:underline inline-flex items-center gap-1 break-all"
                            >
                              {sub.proofUrl} <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            {sub.status !== 'Approved' ? (
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminVerifyDailySubmission(
                                      adminUser,
                                      sub.id,
                                      sub.userId,
                                      sub.pageId,
                                      'Approved',
                                      '',
                                    );
                                    pushToast('success', 'Proof Approved', sub.workDate);
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await adminVerifyDailySubmission(
                                      adminUser,
                                      sub.id,
                                      sub.userId,
                                      sub.pageId,
                                      'Rejected',
                                      'Did not match guidelines',
                                    );
                                    pushToast('info', 'Proof Rejected', sub.workDate);
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* TAB 3: WALLET, BANK/UPI DETAILS & PAYOUT HISTORY */}
            {detailTab === 'wallet' ? (
              <div className="space-y-5">
                {/* Bank / UPI Details */}
                <div className="bg-white/95 border-2 border-violet-100 rounded-2xl p-5 shadow-xs space-y-3">
                  <div className="text-xs font-extrabold text-violet-950 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-indigo-600" />
                    Saved Payout Details (Bank &amp; UPI)
                  </div>
                  {!selectedPaymentMethod ? (
                    <div className="text-xs text-slate-500">
                      User has not saved Bank or UPI payout details yet.
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3.5 space-y-1">
                        <div className="font-bold text-indigo-900">Bank Account</div>
                        {selectedPaymentMethod.accountNumber ? (
                          <>
                            <div className="font-mono text-slate-800">
                              {selectedPaymentMethod.bankHolderName} ·{' '}
                              {selectedPaymentMethod.bankName}
                            </div>
                            <div className="font-mono font-bold text-slate-900">
                              A/C: {selectedPaymentMethod.accountNumber} · IFSC:{' '}
                              {selectedPaymentMethod.ifscCode}
                            </div>
                          </>
                        ) : (
                          <div className="text-slate-500">Not added</div>
                        )}
                      </div>
                      <div className="rounded-xl bg-fuchsia-50/60 border border-fuchsia-100 p-3.5 space-y-1">
                        <div className="font-bold text-fuchsia-900">UPI ID</div>
                        {selectedPaymentMethod.upiId ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {selectedPaymentMethod.upiId} ({selectedPaymentMethod.upiHolderName})
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText('UPI ID', selectedPaymentMethod.upiId || '')}
                              className="p-1 text-fuchsia-700 hover:bg-fuchsia-100 rounded-md"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-slate-500">Not added</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Withdrawal Requests */}
                <div className="bg-white/95 border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
                  <div className="px-5 py-3.5 bg-violet-50/60 border-b border-violet-100 text-xs font-extrabold text-violet-950">
                    Withdrawal Requests ({userWithdrawals.length})
                  </div>
                  <div className="divide-y divide-violet-50 max-h-60 overflow-y-auto">
                    {userWithdrawals.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No withdrawal requests yet.
                      </div>
                    ) : (
                      userWithdrawals.map((w) => (
                        <div
                          key={w.id}
                          className="px-5 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-mono font-bold text-slate-900">
                              {w.requestCode} · {formatINR(w.amount)} ({w.methodType.toUpperCase()})
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {w.methodSummary} · {formatTimestamp(w.createdAt)}
                              {w.utrReference ? ` · UTR: ${w.utrReference}` : ''}
                            </div>
                          </div>
                          <StatusText status={w.status} />
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Wallet Ledger */}
                <div className="bg-white/95 border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
                  <div className="px-5 py-3.5 bg-emerald-50/60 border-b border-violet-100 text-xs font-extrabold text-violet-950">
                    Wallet Transactions Ledger ({userTransactions.length})
                  </div>
                  <div className="divide-y divide-violet-50 max-h-72 overflow-y-auto">
                    {userTransactions.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No wallet transactions yet.
                      </div>
                    ) : (
                      userTransactions.map((t) => (
                        <div
                          key={t.id}
                          className="px-5 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">
                              {t.type}{' '}
                              <span className="font-mono text-[11px] text-slate-400">
                                {t.txnCode}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 truncate max-w-md">
                              {t.description}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {formatTimestamp(t.createdAt)}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono font-extrabold ${
                                t.direction === 'credit' ? 'text-emerald-700' : 'text-rose-600'
                              }`}
                            >
                              {t.direction === 'credit' ? '+' : '-'}
                              {formatINR(t.amount)}
                            </div>
                            <StatusText status={t.status} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {/* TAB 4: FULL ADMIN CONTROLS FOR THIS USER & REFERRALS */}
            {detailTab === 'controls' ? (
              <div className="space-y-5">
                {/* Account, Training & Assigned Name Controls */}
                <div className="bg-white/95 border-2 border-violet-100 rounded-3xl p-5 shadow-sm space-y-4">
                  <h3 className="text-sm font-extrabold text-violet-950 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-violet-600" />
                    Account &amp; Access Controls
                  </h3>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      disabled={busyAction === 'accountStatus'}
                      onClick={handleToggleAccountStatus}
                      className={`p-3.5 rounded-2xl border text-left transition-all ${
                        selectedUser.accountStatus === 'active'
                          ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-900'
                          : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-900'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-extrabold">
                        {selectedUser.accountStatus === 'active' ? (
                          <Ban className="w-4 h-4 text-rose-600" />
                        ) : (
                          <UserCheck className="w-4 h-4 text-emerald-600" />
                        )}
                        {selectedUser.accountStatus === 'active'
                          ? 'Suspend Account'
                          : 'Reactivate Account'}
                      </div>
                      <div className="text-[11px] opacity-80 mt-1">
                        Current: {selectedUser.accountStatus}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction === 'training'}
                      onClick={handleToggleTraining}
                      className={`p-3.5 rounded-2xl border text-left transition-all ${
                        selectedUser.trainingVerified
                          ? 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-900'
                          : 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-900'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-extrabold">
                        <CheckCircle2 className="w-4 h-4" />
                        {selectedUser.trainingVerified
                          ? 'Revoke Training Access'
                          : 'Verify & Unlock Training'}
                      </div>
                      <div className="text-[11px] opacity-80 mt-1">
                        Current: {selectedUser.trainingStatus}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busyAction === 'reassignName'}
                      onClick={handleReassignName}
                      className="p-3.5 rounded-2xl border bg-fuchsia-50 hover:bg-fuchsia-100 border-fuchsia-200 text-fuchsia-900 text-left transition-all"
                    >
                      <div className="flex items-center gap-2 text-xs font-extrabold">
                        <RefreshCw
                          className={`w-4 h-4 text-fuchsia-600 ${
                            busyAction === 'reassignName' ? 'animate-spin' : ''
                          }`}
                        />
                        {selectedUser.assignedPageName
                          ? 'Reassign Random Name'
                          : 'Assign Random Name'}
                      </div>
                      <div className="text-[11px] opacity-80 mt-1 truncate">
                        Current: {selectedUser.assignedPageName || 'None'}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Custom Per-Link Payout Rates for this Specific Gmail (Pages, Facebook ID, Old Facebook ID) */}
                {(
                  [
                    {
                      category: 'facebook_page' as const,
                      title: 'Custom Per-Page Payout Rate (Is Gmail Ke Liye)',
                      descLabel: 'per-page',
                      unit: 'pg',
                      unitFull: 'page',
                      globalRate: globalPerLinkRate,
                      activeRate: perLinkRate,
                      hasCustom: selectedHasCustomPageRate,
                      inputVal: customRateInput,
                      setInputVal: setCustomRateInput,
                      presets: [1, 1.5, 2, 3, 5, 10],
                      busyKey: 'customRatePage',
                      borderCls: 'border-amber-200/90',
                      titleCls: 'text-amber-950',
                      iconCls: 'text-amber-600',
                      badgeCustomCls: 'bg-amber-100 text-amber-900 border-amber-300',
                      presetActiveCls: 'bg-gradient-to-r from-amber-600 to-fuchsia-600 text-white border-transparent shadow-xs',
                      presetIdleCls: 'bg-amber-50/60 text-amber-950 border-amber-200 hover:bg-amber-100',
                      inputBorderCls: 'border-amber-300 focus:ring-amber-400',
                      saveBtnCls: 'bg-gradient-to-r from-amber-600 to-fuchsia-600',
                    },
                    {
                      category: 'facebook_id' as const,
                      title: 'Custom Facebook ID Payout Rate (Is Gmail Ke Liye)',
                      descLabel: 'Facebook ID',
                      unit: 'id',
                      unitFull: 'Facebook ID',
                      globalRate: globalIdRate,
                      activeRate: perLinkIdRate,
                      hasCustom: selectedHasCustomIdRate,
                      inputVal: customIdRateInput,
                      setInputVal: setCustomIdRateInput,
                      presets: [1, 1.5, 2, 3, 5, 10],
                      busyKey: 'customRateId',
                      borderCls: 'border-cyan-200/90',
                      titleCls: 'text-cyan-950',
                      iconCls: 'text-cyan-600',
                      badgeCustomCls: 'bg-cyan-100 text-cyan-900 border-cyan-300',
                      presetActiveCls: 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white border-transparent shadow-xs',
                      presetIdleCls: 'bg-cyan-50/60 text-cyan-950 border-cyan-200 hover:bg-cyan-100',
                      inputBorderCls: 'border-cyan-300 focus:ring-cyan-400',
                      saveBtnCls: 'bg-gradient-to-r from-cyan-600 to-blue-600',
                    },
                    {
                      category: 'old_facebook_id' as const,
                      title: 'Custom Old Facebook ID Payout Rate (Is Gmail Ke Liye)',
                      descLabel: 'Old Facebook ID',
                      unit: 'old',
                      unitFull: 'Old Facebook ID',
                      globalRate: globalOldIdRate,
                      activeRate: perLinkOldIdRate,
                      hasCustom: selectedHasCustomOldIdRate,
                      inputVal: customOldIdRateInput,
                      setInputVal: setCustomOldIdRateInput,
                      presets: [2, 5, 10, 15, 20, 30],
                      busyKey: 'customRateOldId',
                      borderCls: 'border-orange-200/90',
                      titleCls: 'text-orange-950',
                      iconCls: 'text-orange-600',
                      badgeCustomCls: 'bg-orange-100 text-orange-900 border-orange-300',
                      presetActiveCls: 'bg-gradient-to-r from-orange-500 to-rose-600 text-white border-transparent shadow-xs',
                      presetIdleCls: 'bg-orange-50/60 text-orange-950 border-orange-200 hover:bg-orange-100',
                      inputBorderCls: 'border-orange-300 focus:ring-orange-400',
                      saveBtnCls: 'bg-gradient-to-r from-orange-500 to-rose-600',
                    },
                  ] as const
                ).map((cfg) => {
                  const previewVal = Number.isFinite(Number(cfg.inputVal))
                    ? Number(cfg.inputVal)
                    : cfg.activeRate;
                  const previewUser =
                    cfg.category === 'facebook_id'
                      ? { customPerLinkAmountId: previewVal }
                      : cfg.category === 'old_facebook_id'
                        ? { customPerLinkAmountOldId: previewVal }
                        : { customPerLinkAmount: previewVal };
                  return (
                    <div
                      key={cfg.category}
                      className={`bg-white/95 border-2 ${cfg.borderCls} rounded-3xl p-4 sm:p-5 shadow-sm space-y-4`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div>
                          <h3 className={`text-sm font-extrabold ${cfg.titleCls} flex items-center gap-1.5`}>
                            <Tag className={`w-4 h-4 ${cfg.iconCls}`} />
                            {cfg.title}
                          </h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            <span className="font-mono font-bold text-violet-800 break-all">
                              {selectedUser.email}
                            </span>{' '}
                            ka {cfg.descLabel} payout apni marzi se kam ya jyada set karein. Global
                            Default:{' '}
                            <span className="font-mono font-bold text-slate-800">
                              {formatINR(cfg.globalRate)}/{cfg.unitFull}
                            </span>
                            .
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center self-start px-2.5 py-1 rounded-xl text-xs font-extrabold border whitespace-nowrap ${
                            cfg.hasCustom
                              ? cfg.badgeCustomCls
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          Active: {formatINR(cfg.activeRate)}/{cfg.unit}{' '}
                          {cfg.hasCustom ? '· Custom' : '· Global Default'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {cfg.presets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => cfg.setInputVal(String(preset))}
                            className={`px-3 py-1.5 text-xs font-mono font-bold rounded-xl border transition-colors ${
                              Number(cfg.inputVal) === preset
                                ? cfg.presetActiveCls
                                : cfg.presetIdleCls
                            }`}
                          >
                            ₹{preset}/{cfg.unit}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <div className="relative flex-1 sm:max-w-[200px]">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-500">
                            ₹
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            step="0.01"
                            value={cfg.inputVal}
                            onChange={(e) => cfg.setInputVal(e.target.value)}
                            placeholder="e.g. 2.50"
                            className={`w-full pl-7 pr-3 py-2.5 text-sm font-mono font-extrabold bg-white border ${cfg.inputBorderCls} rounded-xl focus:outline-none focus:ring-2`}
                          />
                        </div>

                        <button
                          type="button"
                          disabled={busyAction === cfg.busyKey}
                          onClick={async () => {
                            if (!adminUser || !selectedUser) return;
                            const parsed = Number(cfg.inputVal);
                            if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000) {
                              pushToast(
                                'error',
                                'Invalid Rate',
                                '₹0 se ₹10,000 ke beech valid amount daalein.',
                              );
                              return;
                            }
                            setBusyAction(cfg.busyKey);
                            try {
                              const saved = await adminSetUserCustomPerLinkRate(
                                adminUser,
                                selectedUser,
                                parsed,
                                cfg.category,
                              );
                              pushToast(
                                'success',
                                `Custom ${cfg.unitFull} Rate Saved`,
                                `${selectedUser.email} ka ${cfg.descLabel} rate ab ${formatINR(saved ?? cfg.globalRate)}/${cfg.unit} hai.`,
                              );
                            } catch (err) {
                              pushToast(
                                'error',
                                'Rate Update Failed',
                                err instanceof Error ? err.message : 'Unable to save custom rate.',
                              );
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                          className={`px-4 py-2.5 text-xs font-extrabold text-white ${cfg.saveBtnCls} hover:brightness-110 disabled:opacity-50 rounded-xl shadow-xs whitespace-nowrap`}
                        >
                          {busyAction === cfg.busyKey ? 'Saving...' : 'Save Custom Rate'}
                        </button>

                        {cfg.hasCustom ? (
                          <button
                            type="button"
                            disabled={busyAction === cfg.busyKey}
                            onClick={async () => {
                              if (!adminUser || !selectedUser) return;
                              setBusyAction(cfg.busyKey);
                              try {
                                await adminSetUserCustomPerLinkRate(
                                  adminUser,
                                  selectedUser,
                                  null,
                                  cfg.category,
                                );
                                pushToast(
                                  'info',
                                  'Reset to Global Default',
                                  `${selectedUser.email} ka ${cfg.descLabel} rate ab global default (${formatINR(cfg.globalRate)}) follow karega.`,
                                );
                              } catch (err) {
                                pushToast(
                                  'error',
                                  'Reset Failed',
                                  err instanceof Error ? err.message : 'Unable to reset rate.',
                                );
                              } finally {
                                setBusyAction(null);
                              }
                            }}
                            className="px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl whitespace-nowrap"
                          >
                            Reset to Default ({formatINR(cfg.globalRate)})
                          </button>
                        ) : null}
                      </div>

                      <div className="text-[11px] text-slate-500">
                        Affiliate commission preview ({getAffiliateCommissionPercent(settings)}%):{' '}
                        <span className="font-mono font-bold text-emerald-700">
                          {formatINR(
                            getPerApprovedPageCommission(settings, previewUser, cfg.category),
                          )}
                        </span>{' '}
                        per approved {cfg.unitFull}.
                      </div>
                    </div>
                  );
                })}

                {/* Change / Link / Unlink Referrer */}
                <div className="bg-white/95 border-2 border-violet-100 rounded-3xl p-5 shadow-sm space-y-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-violet-950 flex items-center gap-1.5">
                      <UserPlus className="w-4 h-4 text-indigo-600" />
                      Assign / Change Referrer (Kisne Refer Kiya Control)
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Agar kisi bande ne bina referral code ke signup kar liya ya galat referrer link
                      ho gaya, to yahan se directly referrer assign/change ya unlink kar sakte hain.
                    </p>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={referrerSearch}
                      onChange={(e) => setReferrerSearch(e.target.value)}
                      placeholder="Filter referrer by name/gmail..."
                      className="px-3 py-2 text-xs bg-violet-50/50 border border-violet-200 rounded-xl"
                    />
                    <select
                      value={chosenReferrerUid}
                      onChange={(e) => setChosenReferrerUid(e.target.value)}
                      className="sm:col-span-2 px-3 py-2 text-xs font-semibold bg-white border border-violet-200 rounded-xl"
                    >
                      <option value="">-- No Referrer (Direct Signup / Unlink) --</option>
                      {candidateReferrers.map((cand) => (
                        <option key={cand.uid} value={cand.uid}>
                          {cand.fullName} — {cand.email} ({cand.referralCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction === 'saveReferrer'}
                      onClick={handleSaveReferrer}
                      className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 disabled:opacity-50 rounded-xl shadow-xs"
                    >
                      {busyAction === 'saveReferrer' ? 'Updating...' : 'Save Referrer Link'}
                    </button>
                  </div>
                </div>

                {/* Direct Affiliate Commission Credit + Manual Wallet Adjust */}
                <div className="grid md:grid-cols-2 gap-4">
                  <form
                    onSubmit={handleControlBonusSubmit}
                    className="bg-white/95 border-2 border-emerald-100 rounded-3xl p-5 shadow-sm space-y-3"
                  >
                    <h3 className="text-sm font-extrabold text-emerald-950 flex items-center gap-1.5">
                      <Gift className="w-4 h-4 text-emerald-600" />
                      Credit Affiliate Commission Bonus
                    </h3>
                    <select
                      value={bonusTargetUid}
                      onChange={(e) => setBonusTargetUid(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-emerald-50/50 border border-emerald-200 rounded-xl"
                    >
                      <option value="">General Affiliate Bonus (No specific child)</option>
                      {(selectedRefTree?.children || []).map((c) => (
                        <option key={c.uid} value={c.uid}>
                          For referring: {c.fullName} ({c.email})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      required
                      value={bonusAmount}
                      onChange={(e) => setBonusAmount(e.target.value)}
                      placeholder="Amount in ₹ (e.g. 500)"
                      className="w-full px-3 py-2 text-xs font-mono font-bold border border-emerald-200 rounded-xl"
                    />
                    <input
                      type="text"
                      value={bonusNote}
                      onChange={(e) => setBonusNote(e.target.value)}
                      placeholder="Note / Description (optional)"
                      className="w-full px-3 py-2 text-xs border border-emerald-200 rounded-xl"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === 'controlBonus'}
                      className="w-full py-2 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 disabled:opacity-50 rounded-xl shadow-xs"
                    >
                      {busyAction === 'controlBonus'
                        ? 'Crediting...'
                        : 'Credit Affiliate Commission'}
                    </button>
                  </form>

                  <form
                    onSubmit={handleWalletAdjustSubmit}
                    className="bg-white/95 border-2 border-violet-100 rounded-3xl p-5 shadow-sm space-y-3"
                  >
                    <h3 className="text-sm font-extrabold text-violet-950 flex items-center gap-1.5">
                      <Wallet className="w-4 h-4 text-violet-600" />
                      Manual Wallet Credit / Debit
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setWalletDir('credit')}
                        className={`py-2 text-xs font-bold rounded-xl border ${
                          walletDir === 'credit'
                            ? 'bg-emerald-600 text-white border-transparent'
                            : 'bg-white text-slate-700 border-violet-200'
                        }`}
                      >
                        + Credit Balance
                      </button>
                      <button
                        type="button"
                        onClick={() => setWalletDir('debit')}
                        className={`py-2 text-xs font-bold rounded-xl border ${
                          walletDir === 'debit'
                            ? 'bg-rose-600 text-white border-transparent'
                            : 'bg-white text-slate-700 border-violet-200'
                        }`}
                      >
                        - Debit Balance
                      </button>
                    </div>
                    <input
                      type="number"
                      min={1}
                      step="1"
                      required
                      value={walletAmt}
                      onChange={(e) => setWalletAmt(e.target.value)}
                      placeholder="Amount in ₹"
                      className="w-full px-3 py-2 text-xs font-mono font-bold border border-violet-200 rounded-xl"
                    />
                    <input
                      type="text"
                      required
                      value={walletNote}
                      onChange={(e) => setWalletNote(e.target.value)}
                      placeholder="Reason (e.g. Bonus / Penalty adjustment)"
                      className="w-full px-3 py-2 text-xs border border-violet-200 rounded-xl"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === 'walletAdjust'}
                      className="w-full py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 disabled:opacity-50 rounded-xl shadow-xs"
                    >
                      {busyAction === 'walletAdjust' ? 'Saving...' : 'Apply Wallet Adjustment'}
                    </button>
                  </form>
                </div>

                {/* Danger Zone: Permanently Delete User (Reset to Unknown New User) */}
                <div className="bg-rose-50/80 border-2 border-rose-200 rounded-3xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-extrabold text-rose-900 flex items-center gap-1.5">
                      <Trash2 className="w-4 h-4 text-rose-600" />
                      Delete User Completely (Reset to Fresh New User)
                    </h3>
                    <p className="text-xs text-rose-800/90 max-w-xl">
                      Is user ka poora data (Profile, Wallet, Submitted Links, Duplicate Link Locks,
                      Plans, Training Payment, Referrals, Notifications aur Bank/UPI details)
                      permanently delete ho jayega. User block nahi hoga — wo chahe to dobara bilkul
                      naye user ki tarah fresh account start kar sakta hai.
                    </p>
                  </div>
                  {canDeleteUser(selectedUser) ? (
                    <button
                      type="button"
                      disabled={busyAction === 'deleteUser'}
                      onClick={() => setDeleteConfirmUser(selectedUser)}
                      className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-extrabold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl shadow-sm transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      {busyAction === 'deleteUser' ? 'Deleting...' : 'Delete User Data'}
                    </button>
                  ) : (
                    <span className="shrink-0 text-[11px] font-bold text-rose-700 bg-white border border-rose-200 px-3 py-1.5 rounded-xl">
                      Primary Admin Protected
                    </span>
                  )}
                </div>
              </div>
            ) : null}
          </motion.div>
        )}
      </div>

      {/* Delete User Confirmation Modal */}
      {deleteConfirmUser ? (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (busyAction !== 'deleteUser') setDeleteConfirmUser(null);
          }}
        >
          <div
            className="w-full max-w-md bg-white border-2 border-rose-200 rounded-3xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-extrabold text-slate-900">
                  User Data Permanently Delete Karein?
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Ye action undo nahi ho sakta. Niche diye user ka saara database record wipe ho
                  jayega:
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-rose-50/70 border border-rose-200 p-3.5 text-xs space-y-1">
              <div className="font-extrabold text-slate-900">{deleteConfirmUser.fullName}</div>
              <div className="text-rose-700 font-semibold break-all">{deleteConfirmUser.email}</div>
              <div className="font-mono text-[11px] text-slate-600">
                ID: {deleteConfirmUser.userCode} · Ref: {deleteConfirmUser.referralCode}
              </div>
            </div>

            <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
              <li>Profile, Wallet balance, Transactions, Bank/UPI aur Withdrawals delete honge.</li>
              <li>Saare submitted Facebook links aur unke duplicate locks clear ho jayenge.</li>
              <li>Assigned page name wapas Name Pool me available ho jayega.</li>
              <li className="font-semibold text-emerald-700">
                User block nahi hoga — dobara login karte hi bilkul naye user ki tarah fresh shuru
                hoga.
              </li>
            </ul>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busyAction === 'deleteUser'}
                onClick={() => setDeleteConfirmUser(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === 'deleteUser'}
                onClick={handleConfirmDeleteUser}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-sm disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {busyAction === 'deleteUser' ? 'Deleting All Data...' : 'Yes, Delete Completely'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
