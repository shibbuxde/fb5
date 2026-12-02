import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Link2,
  Play,
  ShieldAlert,
  Tag,
  Upload,
  User,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import {
  enrollWorkPlan,
  startWorkOnPlan,
  submitFacebookPageLinkAtomic,
  updateUserProfile,
} from '../../lib/firestoreService';
import {
  canonicalizeFacebookUrl,
  compressImageToDataUrl,
  formatINR,
  getPerLinkAmount,
  getPlanConfig,
  round2,
} from '../../lib/utils';
import type { PlanPagesCount } from '../../types';
import { LinkAmountStatus, PaymentQrModal } from '../CommonUI';

const PLAN_THEMES: Record<
  PlanPagesCount,
  {
    headerBg: string;
    borderActive: string;
    borderIdle: string;
    buttonCls: string;
    salaryText: string;
    pillBg: string;
    badgeText: string;
  }
> = {
  50: {
    headerBg: 'bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-500',
    borderActive: 'border-blue-500 ring-2 ring-blue-500/25 shadow-lg shadow-blue-500/15',
    borderIdle: 'border-blue-200/80 hover:border-blue-400 hover:shadow-xl hover:shadow-blue-500/15',
    buttonCls:
      'bg-gradient-to-r from-blue-600 to-cyan-500 hover:brightness-110 text-white shadow-md shadow-blue-500/25',
    salaryText: 'from-blue-700 to-cyan-600',
    pillBg: 'bg-blue-50 text-blue-700 border-blue-200',
    badgeText: 'Starter Plan',
  },
  100: {
    headerBg: 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500',
    borderActive: 'border-fuchsia-500 ring-2 ring-fuchsia-500/25 shadow-lg shadow-fuchsia-500/15',
    borderIdle:
      'border-fuchsia-200/80 hover:border-fuchsia-400 hover:shadow-xl hover:shadow-fuchsia-500/15',
    buttonCls:
      'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 hover:brightness-110 text-white shadow-md shadow-fuchsia-500/25',
    salaryText: 'from-violet-700 via-fuchsia-600 to-pink-600',
    pillBg: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
    badgeText: 'Most Popular',
  },
  150: {
    headerBg: 'bg-gradient-to-r from-rose-600 via-red-500 to-orange-500',
    borderActive: 'border-rose-500 ring-2 ring-rose-500/25 shadow-lg shadow-rose-500/15',
    borderIdle: 'border-rose-200/80 hover:border-rose-400 hover:shadow-xl hover:shadow-rose-500/15',
    buttonCls:
      'bg-gradient-to-r from-rose-600 via-red-500 to-orange-500 hover:brightness-110 text-white shadow-md shadow-rose-500/25',
    salaryText: 'from-rose-700 to-orange-600',
    pillBg: 'bg-rose-50 text-rose-700 border-rose-200',
    badgeText: 'Pro Earner',
  },
};

export function UserDashboardView() {
  const {
    userProfile,
    settings,
    wallet,
    planPurchases,
    myPages,
    setUserView,
    pushToast,
  } = useApp();

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [enrollingPlan, setEnrollingPlan] = useState<PlanPagesCount | null>(null);
  const [selectedPlanToBuy, setSelectedPlanToBuy] = useState<PlanPagesCount | null>(null);

  // Direct link submission right below the 3 blocks
  const [entryMode, setEntryMode] = useState<'boxes' | 'single' | 'bulk'>('boxes');
  const [slotInputs, setSlotInputs] = useState<Record<number, string>>({});
  const [slotErrors, setSlotErrors] = useState<Record<number, string>>({});
  const [submittingSlot, setSubmittingSlot] = useState<number | null>(null);
  const [visibleSlotPage, setVisibleSlotPage] = useState(1);

  const [singleLink, setSingleLink] = useState('');
  const [singleError, setSingleError] = useState('');
  const [submittingSingle, setSubmittingSingle] = useState(false);

  const [bulkText, setBulkText] = useState('');
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<{ added: number; errors: string[] } | null>(null);
  const [globalDuplicateBanner, setGlobalDuplicateBanner] = useState('');
  const [startingWork, setStartingWork] = useState(false);

  const perLinkRate = getPerLinkAmount(settings);

  const activePlan =
    planPurchases.find((p) => p.id === userProfile?.activePlanPurchaseId) ||
    planPurchases.find((p) => p.paymentStatus === 'approved') ||
    planPurchases[0] ||
    null;

  const planPages = useMemo(
    () =>
      activePlan
        ? myPages
            .filter((p) => p.planPurchaseId === activePlan.id)
            .sort((a, b) => a.slotIndex - b.slotIndex)
        : [],
    [activePlan, myPages],
  );

  const pageBySlot = useMemo(() => {
    const map = new Map<number, (typeof planPages)[number]>();
    planPages.forEach((p) => map.set(p.slotIndex, p));
    return map;
  }, [planPages]);

  const occupiedSlots = useMemo(() => new Set(planPages.map((p) => p.slotIndex)), [planPages]);

  const nextOpenSlot = useMemo(() => {
    if (!activePlan) return 1;
    for (let s = 1; s <= activePlan.planPages; s++) {
      if (!occupiedSlots.has(s)) return s;
    }
    return null;
  }, [activePlan, occupiedSlots]);

  if (!userProfile) return null;

  const liveSingleCheck = singleLink.trim() ? canonicalizeFacebookUrl(singleLink) : null;
  const allLinksUploaded = Boolean(activePlan && planPages.length >= activePlan.planPages);
  const approvedLinksCount = planPages.filter(
    (p) => p.status === 'Approved' || p.status === 'Work Active',
  ).length;
  const pendingLinksCount = planPages.filter((p) => p.status === 'Pending Approval').length;
  const slotsPerPage = 25;
  const totalSlotPages = activePlan ? Math.ceil(activePlan.planPages / slotsPerPage) : 1;
  const startSlot = (visibleSlotPage - 1) * slotsPerPage + 1;
  const endSlot = activePlan ? Math.min(activePlan.planPages, visibleSlotPage * slotsPerPage) : 25;

  // 1-Click Photo Upload right on Dashboard
  const handleInstantPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageToDataUrl(file, 360, 0.8);
      await updateUserProfile(userProfile.uid, {
        fullName: userProfile.fullName,
        phone: userProfile.phone || '',
        photoUrl: compressed,
      });
      pushToast('success', 'Profile Photo Updated!', 'Your new photo is saved.');
    } catch (err) {
      pushToast(
        'error',
        'Photo Upload Failed',
        err instanceof Error ? err.message : 'Unable to upload photo.',
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Click any of the 3 blocks (50 / 100 / 150 Page Management)
  const handleSelectBlock = async (pagesCount: PlanPagesCount) => {
    if (!userProfile.trainingVerified) {
      pushToast(
        'info',
        'Complete Payment First',
        `Pay ${formatINR(settings.trainingPrice)} on the Payment page to activate ${pagesCount} Pages Management.`,
      );
      setUserView('payment');
      return;
    }

    if (activePlan && activePlan.paymentStatus !== 'rejected') {
      document.getElementById('link-submit-section')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const cfg = getPlanConfig(settings, pagesCount);
    if (cfg.price <= 0) {
      setEnrollingPlan(pagesCount);
      try {
        await enrollWorkPlan(userProfile, settings, pagesCount, '', '');
        pushToast(
          'success',
          `${pagesCount} Pages Management Activated!`,
          'Now paste your Facebook Page links below.',
        );
        window.setTimeout(() => {
          document.getElementById('link-submit-section')?.scrollIntoView({ behavior: 'smooth' });
        }, 150);
      } catch (err) {
        pushToast(
          'error',
          'Activation Failed',
          err instanceof Error ? err.message : 'Could not activate plan.',
        );
      } finally {
        setEnrollingPlan(null);
      }
    } else {
      setSelectedPlanToBuy(pagesCount);
    }
  };

  const handlePlanQrSubmit = async (utrNumber: string, receiptUrl: string) => {
    if (!selectedPlanToBuy) return;
    setEnrollingPlan(selectedPlanToBuy);
    try {
      await enrollWorkPlan(userProfile, settings, selectedPlanToBuy, utrNumber, receiptUrl);
      setSelectedPlanToBuy(null);
      pushToast('success', 'Plan Payment Submitted', 'Admin will approve your plan shortly.');
    } catch (err) {
      pushToast(
        'error',
        'Submission Failed',
        err instanceof Error ? err.message : 'Could not submit payment.',
      );
    } finally {
      setEnrollingPlan(null);
    }
  };

  // Submit a specific numbered Link Box slot
  const handleSlotBoxSubmit = async (slotNum: number) => {
    if (!activePlan) return;
    const raw = (slotInputs[slotNum] || '').trim();
    if (!raw) return;

    setSubmittingSlot(slotNum);
    setSlotErrors((prev) => ({ ...prev, [slotNum]: '' }));
    setGlobalDuplicateBanner('');
    try {
      const res = await submitFacebookPageLinkAtomic(userProfile, activePlan, slotNum, raw);
      if (!res.success) {
        setSlotErrors((prev) => ({ ...prev, [slotNum]: res.error }));
        if (res.error.includes('Duplicate links are not allowed')) {
          setGlobalDuplicateBanner(res.error);
        }
        pushToast('error', `Link #${slotNum} Rejected`, res.error);
      } else {
        setSlotInputs((prev) => ({ ...prev, [slotNum]: '' }));
        pushToast(
          'success',
          `Page #${slotNum} Submitted (${formatINR(perLinkRate)})`,
          'Status: Pending Admin Approval.',
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not submit link.';
      setSlotErrors((prev) => ({ ...prev, [slotNum]: msg }));
      pushToast('error', 'Error', msg);
    } finally {
      setSubmittingSlot(null);
    }
  };

  // Submit 1 Facebook Page link into the next open slot
  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlan || !nextOpenSlot) return;
    const raw = singleLink.trim();
    if (!raw) return;

    setSubmittingSingle(true);
    setSingleError('');
    setGlobalDuplicateBanner('');
    try {
      const res = await submitFacebookPageLinkAtomic(userProfile, activePlan, nextOpenSlot, raw);
      if (!res.success) {
        setSingleError(res.error);
        if (res.error.includes('Duplicate links are not allowed')) {
          setGlobalDuplicateBanner(res.error);
        }
        pushToast('error', 'Link Rejected', res.error);
      } else {
        setSingleLink('');
        pushToast(
          'success',
          `Page #${nextOpenSlot} Submitted (${formatINR(perLinkRate)})`,
          'Status: Pending Admin Approval.',
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not submit link.';
      setSingleError(msg);
      pushToast('error', 'Error', msg);
    } finally {
      setSubmittingSingle(false);
    }
  };

  // Bulk Paste multiple Facebook Page links at once
  const handleBulkSubmit = async () => {
    if (!activePlan) return;
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    setBulkRunning(true);
    setGlobalDuplicateBanner('');
    const errors: string[] = [];
    let added = 0;

    const openSlots: number[] = [];
    for (let s = 1; s <= activePlan.planPages; s++) {
      if (!occupiedSlots.has(s)) openSlots.push(s);
    }

    for (let i = 0; i < lines.length && i < openSlots.length; i++) {
      const res = await submitFacebookPageLinkAtomic(userProfile, activePlan, openSlots[i], lines[i]);
      if (res.success) {
        added++;
      } else {
        errors.push(`Line ${i + 1}: ${res.error}`);
        if (res.error.includes('Duplicate links are not allowed')) {
          setGlobalDuplicateBanner(res.error);
        }
      }
    }

    setBulkSummary({ added, errors });
    setBulkRunning(false);
    if (added > 0) {
      setBulkText('');
      pushToast(
        'success',
        `${added} Facebook Links Added!`,
        errors.length ? `${errors.length} link(s) skipped.` : 'All links saved cleanly.',
      );
    } else if (errors.length > 0) {
      pushToast('error', 'Links Rejected', errors[0]);
    }
  };

  const handleStartWork = async () => {
    if (!activePlan) return;
    setStartingWork(true);
    try {
      await startWorkOnPlan(userProfile, activePlan);
      pushToast('success', 'Work Started!', `Your ${activePlan.planPages} Pages work is now live.`);
    } catch (err) {
      pushToast(
        'error',
        'Cannot Start Yet',
        err instanceof Error ? err.message : 'Upload all required links first.',
      );
    } finally {
      setStartingWork(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. VIBRANT ANIMATED HERO PROFILE & QUICK ACTIONS CARD */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-3xl bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 animate-gradient-flow p-5 sm:p-7 text-white shadow-xl shadow-fuchsia-500/20 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-12 w-72 h-72 rounded-full bg-amber-300/30 blur-3xl animate-float-slow"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-12 w-64 h-64 rounded-full bg-cyan-300/25 blur-3xl animate-float-delayed"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Left: Profile Photo + Identity */}
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-2xl border-2 border-white/60 bg-white/15 backdrop-blur-md overflow-hidden flex items-center justify-center shadow-lg">
                {userProfile.photoUrl ? (
                  <img
                    src={userProfile.photoUrl}
                    alt={userProfile.fullName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-8 h-8 text-white" />
                )}
              </div>
              <label
                title="Upload Profile Photo"
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-rose-500 text-white hover:brightness-110 shadow-md flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
              >
                <Camera className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingPhoto}
                  onChange={handleInstantPhotoUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="min-w-0 space-y-1.5">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate drop-shadow-xs">
                {userProfile.fullName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/90">
                <span className="truncate">{userProfile.email}</span>
                <span aria-hidden="true" className="text-white/50">·</span>
                <span className="font-mono font-bold text-cyan-200">
                  ID: {userProfile.userCode}
                </span>
                {userProfile.assignedPageName ? (
                  <>
                    <span aria-hidden="true" className="text-white/50">·</span>
                    <span className="font-bold text-amber-200 bg-white/15 px-2 py-0.5 rounded-md">
                      Assigned: {userProfile.assignedPageName}
                    </span>
                  </>
                ) : null}
              </div>
              <div className="pt-0.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/30 backdrop-blur-sm rounded-lg cursor-pointer transition-all">
                  <Camera className="w-3.5 h-3.5" />
                  <span>
                    {uploadingPhoto
                      ? 'Uploading...'
                      : userProfile.photoUrl
                        ? 'Change Photo'
                        : 'Upload Photo'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingPhoto}
                    onChange={handleInstantPhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Right: Direct Payment Button + Direct Wallet Withdraw Button */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setUserView('payment')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-rose-700 bg-white hover:bg-rose-50 rounded-xl shadow-lg shadow-rose-950/20 transition-colors whitespace-nowrap"
            >
              <CreditCard className="w-4 h-4 text-rose-600" />
              {userProfile.trainingVerified
                ? 'Payment Verified'
                : userProfile.trainingStatus === 'pending'
                  ? 'Payment Pending'
                  : `Payment (${formatINR(settings.trainingPrice)})`}
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setUserView('wallet')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-white/20 hover:bg-white/30 border border-white/35 backdrop-blur-md rounded-xl shadow-lg shadow-blue-950/15 transition-colors whitespace-nowrap"
            >
              <Wallet className="w-4 h-4 text-amber-200" />
              <span className="font-mono tabular-nums">
                Withdraw {formatINR(wallet.availableBalance)}
              </span>
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* 2. THREE VIBRANT ANIMATED PLAN CARDS: 50 / 100 / 150 PAGE MANAGEMENT */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight bg-gradient-to-r from-blue-700 via-fuchsia-600 to-rose-600 bg-clip-text text-transparent">
              Page Management Plans (50 / 100 / 150)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Apna plan choose karo aur neeche apne Facebook Page links submit karo.
            </p>
          </div>
          {!userProfile.trainingVerified ? (
            <button
              type="button"
              onClick={() => setUserView('payment')}
              className="text-xs font-bold text-rose-600 hover:text-rose-700 hover:underline whitespace-nowrap"
            >
              Complete Payment First →
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {([50, 100, 150] as PlanPagesCount[]).map((pages, idx) => {
            const cfg = getPlanConfig(settings, pages);
            const theme = PLAN_THEMES[pages];
            const isCurrent =
              activePlan?.planPages === pages && activePlan?.paymentStatus !== 'rejected';

            return (
              <motion.div
                key={pages}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, delay: idx * 0.08, ease: [0.16, 1, 0.3, 1] }}
                whileHover={{ y: -6, scale: 1.01 }}
                className={`bg-white/95 backdrop-blur-md rounded-2xl border overflow-hidden shadow-md flex flex-col justify-between transition-shadow ${
                  isCurrent ? theme.borderActive : theme.borderIdle
                }`}
              >
                {/* Colorful Gradient Card Banner */}
                <div className={`${theme.headerBg} px-5 py-4 text-white relative overflow-hidden`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white/90">
                      {theme.badgeText}
                    </span>
                    {isCurrent ? (
                      <span className="text-[11px] font-bold bg-white/25 backdrop-blur-xs text-white px-2.5 py-0.5 rounded-md whitespace-nowrap">
                        Active Plan
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xl font-extrabold tracking-tight mt-1">
                    {pages} Page Management
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-5 flex-1 flex flex-col justify-between">
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-500">Monthly Salary</div>
                      <div
                        className={`text-3xl font-extrabold font-mono tabular-nums bg-gradient-to-r ${theme.salaryText} bg-clip-text text-transparent mt-0.5`}
                      >
                        {formatINR(cfg.monthlySalary)}
                        <span className="text-xs font-sans font-semibold text-slate-400">
                          {' '}
                          / mo
                        </span>
                      </div>
                    </div>

                    <div className="pt-3.5 border-t border-indigo-100/80 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">Facebook Pages</span>
                        <span
                          className={`font-mono font-bold px-2 py-0.5 rounded-md border tabular-nums ${theme.pillBg}`}
                        >
                          {pages} Unique Links
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-medium">Affiliate Earning</span>
                        <span className="font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
                          {formatINR(cfg.weeklyCommission)} / week
                        </span>
                      </div>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    disabled={enrollingPlan === pages}
                    onClick={() => handleSelectBlock(pages)}
                    className={`w-full py-2.5 px-4 text-xs sm:text-sm font-bold rounded-xl transition-all whitespace-nowrap ${theme.buttonCls}`}
                  >
                    {enrollingPlan === pages
                      ? 'Activating...'
                      : isCurrent
                        ? `Add Links (${planPages.length}/${pages}) ↓`
                        : !userProfile.trainingVerified
                          ? `Pay & Unlock ${pages} Pages`
                          : `Select ${pages} Pages`}
                  </motion.button>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* 3. VIBRANT FACEBOOK PAGE LINK SUBMISSION SECTION */}
      <motion.div
        id="link-submit-section"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="bg-white/95 backdrop-blur-md border border-indigo-100 rounded-3xl overflow-hidden shadow-lg shadow-indigo-500/8"
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-fuchsia-500 to-rose-500" />
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-indigo-100/80">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600">
                <Link2 className="w-4 h-4" />
                <span>Facebook Page Link Submission</span>
              </div>
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900 mt-0.5">
                {activePlan
                  ? `Submit Your ${activePlan.planPages} Facebook Page Links`
                  : 'Select 50, 100, or 150 Page Management Above to Submit Links'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sirf valid Facebook Page links allowed hain. Duplicate links automatically block ho
                jate hain.
              </p>
            </div>

            {activePlan ? (
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-indigo-200/80 text-xs font-bold text-indigo-800 font-mono tabular-nums">
                  Submitted: {planPages.length} / {activePlan.planPages}
                </div>
                {activePlan.workStarted ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <CheckCircle2 className="w-4 h-4" />
                    Work Active
                  </span>
                ) : allLinksUploaded ? (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    disabled={startingWork}
                    onClick={handleStartWork}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 rounded-xl shadow-md shadow-emerald-500/25 transition-all"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {startingWork ? 'Starting...' : 'Start Work Now'}
                  </motion.button>
                ) : null}
              </div>
            ) : null}
          </div>

          {!userProfile.trainingVerified ? (
            <div className="rounded-2xl bg-gradient-to-r from-rose-50 via-pink-50 to-orange-50 border border-rose-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-extrabold text-rose-950">
                  Payment Verification Required to Submit Facebook Links
                </div>
                <p className="text-xs text-rose-800/85">
                  Click Payment below, scan the QR code to pay {formatINR(settings.trainingPrice)},
                  and once verified you can submit 50 / 100 / 150 links here.
                </p>
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => setUserView('payment')}
                className="px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-pink-600 to-rose-600 hover:brightness-110 rounded-xl shadow-md shadow-rose-500/25 whitespace-nowrap shrink-0 transition-all"
              >
                Open Payment Page →
              </motion.button>
            </div>
          ) : !activePlan ? (
            <div className="rounded-2xl bg-gradient-to-br from-blue-50/70 via-fuchsia-50/40 to-rose-50/60 border border-indigo-200/80 p-6 text-center space-y-1.5">
              <div className="text-sm font-extrabold text-indigo-950">
                Upar 50, 100, ya 150 Page Management block par click karein
              </div>
              <p className="text-xs text-slate-600">
                Plan select karte hi yahan Facebook Page link daalne ka box khul jayega.
              </p>
            </div>
          ) : activePlan.paymentStatus === 'pending' ? (
            <div className="rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 p-4 text-xs font-bold text-amber-900">
              Your {activePlan.planPages} Pages plan payment is waiting for Admin verification.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Colorful Assigned Name Banner */}
              <div className="rounded-2xl bg-gradient-to-r from-violet-50 via-fuchsia-50 to-pink-50 border border-fuchsia-200/80 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Tag className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-fuchsia-700">
                      Your Assigned Page Name
                    </div>
                    <div className="text-sm sm:text-base font-extrabold text-violet-950 truncate">
                      {userProfile.assignedPageName || 'Pending Auto-Assignment by Admin'}
                    </div>
                  </div>
                </div>
                {userProfile.assignedPageName ? (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      navigator.clipboard.writeText(userProfile.assignedPageName || '');
                      pushToast('info', 'Copied Assigned Name', userProfile.assignedPageName || '');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 rounded-xl shadow-sm shrink-0 transition-all"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Name
                  </motion.button>
                ) : null}
              </div>

              {/* Colorful 3-Card Rate / Pending / Approved Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <motion.div
                  whileHover={{ y: -2 }}
                  className="px-4 py-3.5 rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200/80 flex items-center justify-between shadow-2xs"
                >
                  <span className="text-xs font-semibold text-blue-700">Per Link Rate</span>
                  <span className="text-sm font-extrabold font-mono tabular-nums text-blue-900">
                    {formatINR(perLinkRate)} / Link
                  </span>
                </motion.div>
                <motion.div
                  whileHover={{ y: -2 }}
                  className="px-4 py-3.5 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200/80 flex items-center justify-between shadow-2xs"
                >
                  <span className="text-xs font-semibold text-amber-800">
                    Pending ({pendingLinksCount})
                  </span>
                  <span className="text-sm font-extrabold font-mono tabular-nums text-amber-900">
                    {formatINR(round2(pendingLinksCount * perLinkRate))}
                  </span>
                </motion.div>
                <motion.div
                  whileHover={{ y: -2 }}
                  className="px-4 py-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200/80 flex items-center justify-between shadow-2xs"
                >
                  <span className="text-xs font-semibold text-emerald-700">
                    Approved ({approvedLinksCount})
                  </span>
                  <span className="text-sm font-extrabold font-mono tabular-nums text-emerald-900">
                    {formatINR(round2(approvedLinksCount * perLinkRate))}
                  </span>
                </motion.div>
              </div>

              {/* Shimmering Gradient Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>Submission Progress</span>
                  <span className="font-mono font-bold text-indigo-700 tabular-nums">
                    {Math.round((planPages.length / activePlan.planPages) * 100)}%
                  </span>
                </div>
                <div className="h-2.5 bg-indigo-100/80 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 animate-shimmer-bar rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, (planPages.length / activePlan.planPages) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              {globalDuplicateBanner ? (
                <div className="flex items-start gap-3 bg-rose-50 border border-rose-200 rounded-2xl p-4 text-rose-800">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="text-xs font-semibold">{globalDuplicateBanner}</div>
                </div>
              ) : null}

              {/* Animated Mode Switcher */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex flex-wrap items-center gap-1 p-1.5 bg-indigo-50/90 border border-indigo-100 rounded-2xl">
                    {(
                      [
                        { id: 'boxes', label: `Link Boxes (1–${activePlan.planPages})` },
                        { id: 'single', label: 'Quick Single Link' },
                        { id: 'bulk', label: 'Bulk Paste' },
                      ] as const
                    ).map((tab) => {
                      const active = entryMode === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setEntryMode(tab.id)}
                          className={`relative px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap ${
                            active ? 'text-white' : 'text-indigo-800 hover:text-indigo-950'
                          }`}
                        >
                          {active ? (
                            <motion.span
                              layoutId="linkEntryMode"
                              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                              className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-fuchsia-600 shadow-sm"
                            />
                          ) : null}
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {entryMode === 'boxes' && totalSlotPages > 1 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {Array.from({ length: totalSlotPages }, (_, idx) => idx + 1).map((pg) => (
                        <motion.button
                          key={pg}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          onClick={() => setVisibleSlotPage(pg)}
                          className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border transition-all ${
                            visibleSlotPage === pg
                              ? 'bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-white border-transparent shadow-sm'
                              : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                          }`}
                        >
                          {(pg - 1) * slotsPerPage + 1}–
                          {Math.min(activePlan.planPages, pg * slotsPerPage)}
                        </motion.button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* MODE 1: NUMBERED LINK PASTE BOXES WITH ASSIGNED NAME + AMOUNT + PENDING/APPROVED */}
                {entryMode === 'boxes' ? (
                  <div className="space-y-2.5">
                    {Array.from({ length: endSlot - startSlot + 1 }, (_, i) => startSlot + i).map(
                      (slotNum) => {
                        const existing = pageBySlot.get(slotNum);
                        const draftVal = slotInputs[slotNum] || '';
                        const liveCheck = draftVal.trim() ? canonicalizeFacebookUrl(draftVal) : null;
                        const slotErr =
                          slotErrors[slotNum] ||
                          (liveCheck && !liveCheck.valid ? liveCheck.error || '' : '');

                        return (
                          <div
                            key={slotNum}
                            className={`rounded-2xl border p-2.5 sm:p-3 space-y-1.5 transition-all ${
                              existing
                                ? 'border-emerald-200/90 bg-gradient-to-r from-emerald-50/40 via-white to-blue-50/40 hover:border-emerald-300'
                                : 'border-indigo-100 bg-white hover:border-indigo-300 hover:shadow-sm'
                            }`}
                          >
                            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs font-mono font-extrabold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md w-12 text-center shrink-0 tabular-nums">
                                  #{String(slotNum).padStart(3, '0')}
                                </span>
                                {userProfile.assignedPageName ? (
                                  <span
                                    title={`Assigned Name: ${userProfile.assignedPageName}`}
                                    className="px-2.5 py-0.5 text-[11px] font-bold text-fuchsia-700 bg-gradient-to-r from-violet-50 to-fuchsia-50 border border-fuchsia-200 rounded-md max-w-[155px] truncate"
                                  >
                                    {userProfile.assignedPageName}
                                  </span>
                                ) : null}
                              </div>

                              {existing ? (
                                <div className="flex-1 flex flex-wrap items-center justify-between gap-2.5 min-w-0">
                                  <a
                                    href={
                                      existing.rawUrl.startsWith('http')
                                        ? existing.rawUrl
                                        : `https://${existing.rawUrl}`
                                    }
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono text-xs font-semibold text-indigo-900 hover:text-fuchsia-700 hover:underline truncate inline-flex items-center gap-1 min-w-0"
                                  >
                                    <span className="truncate">{existing.normalizedUrl}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0 text-indigo-400" />
                                  </a>
                                  <LinkAmountStatus amount={perLinkRate} status={existing.status} />
                                </div>
                              ) : (
                                <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                                  <input
                                    type="url"
                                    value={draftVal}
                                    onChange={(e) => {
                                      setSlotInputs((prev) => ({
                                        ...prev,
                                        [slotNum]: e.target.value,
                                      }));
                                      if (slotErrors[slotNum]) {
                                        setSlotErrors((prev) => ({ ...prev, [slotNum]: '' }));
                                      }
                                    }}
                                    placeholder="Paste Facebook Page link (https://www.facebook.com/...)"
                                    className={`flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-indigo-50/35 focus:bg-white border rounded-xl focus:outline-none focus:ring-2 transition-colors ${
                                      liveCheck && !liveCheck.valid
                                        ? 'border-rose-400 focus:ring-rose-500/20'
                                        : 'border-indigo-200/90 focus:border-indigo-500 focus:ring-indigo-500/20'
                                    }`}
                                  />
                                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                    <LinkAmountStatus
                                      amount={perLinkRate}
                                      status="Pending Approval"
                                      compact
                                    />
                                    <motion.button
                                      type="button"
                                      whileHover={{ scale: 1.03 }}
                                      whileTap={{ scale: 0.95 }}
                                      disabled={
                                        submittingSlot === slotNum ||
                                        !draftVal.trim() ||
                                        Boolean(liveCheck && !liveCheck.valid)
                                      }
                                      onClick={() => handleSlotBoxSubmit(slotNum)}
                                      className="px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:brightness-110 disabled:opacity-45 rounded-xl shadow-xs whitespace-nowrap transition-all"
                                    >
                                      {submittingSlot === slotNum ? 'Saving...' : 'Submit'}
                                    </motion.button>
                                  </div>
                                </div>
                              )}
                            </div>
                            {slotErr ? (
                              <div className="flex items-start gap-1.5 text-[11px] text-rose-700 font-semibold md:pl-14">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{slotErr}</span>
                              </div>
                            ) : null}
                            {existing?.rejectionReason ? (
                              <div className="text-[11px] text-rose-700 font-semibold md:pl-14">
                                Reason: {existing.rejectionReason}
                              </div>
                            ) : null}
                          </div>
                        );
                      },
                    )}
                  </div>
                ) : entryMode === 'single' ? (
                  !allLinksUploaded ? (
                    <form onSubmit={handleSingleSubmit} className="space-y-2.5">
                      <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                        {userProfile.assignedPageName ? (
                          <span className="px-3 py-2.5 text-xs font-bold text-fuchsia-700 bg-gradient-to-r from-violet-50 to-fuchsia-50 border border-fuchsia-200 rounded-xl whitespace-nowrap shrink-0">
                            {userProfile.assignedPageName}
                          </span>
                        ) : null}
                        <input
                          type="url"
                          required
                          value={singleLink}
                          onChange={(e) => {
                            setSingleLink(e.target.value);
                            if (singleError) setSingleError('');
                          }}
                          placeholder={`Paste Facebook Page URL for Slot #${nextOpenSlot} (e.g. https://www.facebook.com/yourpage)`}
                          className={`flex-1 px-4 py-2.5 text-xs sm:text-sm font-mono bg-indigo-50/35 focus:bg-white border rounded-xl focus:outline-none focus:ring-2 transition-colors ${
                            liveSingleCheck && !liveSingleCheck.valid
                              ? 'border-rose-400 focus:ring-rose-500/20'
                              : 'border-indigo-200 focus:border-indigo-500 focus:ring-indigo-500/20'
                          }`}
                        />
                        <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
                          <LinkAmountStatus amount={perLinkRate} status="Pending Approval" />
                          <motion.button
                            type="submit"
                            whileHover={{ scale: 1.03 }}
                            whileTap={{ scale: 0.96 }}
                            disabled={
                              submittingSingle ||
                              !singleLink.trim() ||
                              Boolean(liveSingleCheck && !liveSingleCheck.valid)
                            }
                            className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-fuchsia-600 hover:brightness-110 disabled:opacity-45 rounded-xl shadow-md shadow-indigo-500/25 whitespace-nowrap shrink-0 transition-all"
                          >
                            {submittingSingle ? 'Submitting...' : `Submit (#${nextOpenSlot})`}
                          </motion.button>
                        </div>
                      </div>
                      {singleError || (liveSingleCheck && !liveSingleCheck.valid) ? (
                        <div className="flex items-start gap-1.5 text-xs text-rose-700 font-semibold">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{singleError || liveSingleCheck?.error}</span>
                        </div>
                      ) : null}
                    </form>
                  ) : (
                    <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 p-4 text-xs font-bold text-emerald-800">
                      All {activePlan.planPages} Facebook Page links have been submitted!
                    </div>
                  )
                ) : !allLinksUploaded ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>Har submitted link ke samne rate aur status automatic dikhega:</span>
                      <LinkAmountStatus amount={perLinkRate} status="Pending Approval" compact />
                    </div>
                    <textarea
                      rows={6}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={`Paste up to ${activePlan.planPages - planPages.length} Facebook Page links (one per line):\nhttps://www.facebook.com/page1\nhttps://www.facebook.com/page2`}
                      className="w-full p-3.5 text-xs font-mono bg-indigo-50/35 focus:bg-white border border-indigo-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors"
                    />
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      disabled={bulkRunning || !bulkText.trim()}
                      onClick={handleBulkSubmit}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-fuchsia-600 hover:brightness-110 disabled:opacity-45 rounded-xl shadow-md shadow-indigo-500/25 transition-all"
                    >
                      <Upload className="w-4 h-4" />
                      {bulkRunning ? 'Validating & Uploading...' : 'Submit All Facebook Links'}
                    </motion.button>
                    {bulkSummary ? (
                      <div className="bg-indigo-50/50 border border-indigo-100 rounded-2xl p-3.5 text-xs space-y-1.5">
                        <div className="font-bold text-emerald-700">
                          Added {bulkSummary.added} unique Facebook Page link(s).
                        </div>
                        {bulkSummary.errors.length > 0 ? (
                          <div className="text-rose-700 space-y-0.5">
                            <div className="font-bold">Skipped ({bulkSummary.errors.length}):</div>
                            {bulkSummary.errors.slice(0, 8).map((err, i) => (
                              <div key={i}>{err}</div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 p-4 text-xs font-bold text-emerald-800">
                    All {activePlan.planPages} Facebook Page links have been submitted!
                  </div>
                )}
              </div>

              {/* Submitted Links List */}
              {planPages.length > 0 && entryMode !== 'boxes' ? (
                <div className="border border-indigo-100 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 bg-gradient-to-r from-blue-50/80 via-fuchsia-50/50 to-rose-50/60 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-indigo-950">
                      Your Submitted Facebook Links ({planPages.length})
                    </span>
                    <span className="text-[11px] font-mono font-bold text-indigo-700 tabular-nums">
                      {formatINR(perLinkRate)} / Link
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-indigo-50">
                    {planPages.map((pg) => (
                      <div
                        key={pg.id}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-indigo-50/40 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono font-bold text-indigo-600 shrink-0 tabular-nums">
                            #{String(pg.slotIndex).padStart(3, '0')}
                          </span>
                          {userProfile.assignedPageName ? (
                            <span className="px-2 py-0.5 text-[11px] font-bold text-fuchsia-700 bg-fuchsia-50 border border-fuchsia-200 rounded-md shrink-0 max-w-[140px] truncate">
                              {userProfile.assignedPageName}
                            </span>
                          ) : null}
                          <a
                            href={pg.rawUrl.startsWith('http') ? pg.rawUrl : `https://${pg.rawUrl}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-indigo-900 hover:text-fuchsia-700 hover:underline truncate inline-flex items-center gap-1"
                          >
                            <span className="truncate">{pg.normalizedUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0 text-indigo-400" />
                          </a>
                        </div>
                        <LinkAmountStatus amount={perLinkRate} status={pg.status} compact />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </motion.div>

      <PaymentQrModal
        open={selectedPlanToBuy !== null}
        onClose={() => setSelectedPlanToBuy(null)}
        title={`Activate ${selectedPlanToBuy || ''} Page Management`}
        amount={selectedPlanToBuy ? getPlanConfig(settings, selectedPlanToBuy).price : 0}
        settings={settings}
        submitting={enrollingPlan !== null}
        onSubmit={handlePlanQrSubmit}
      />
    </div>
  );
}
