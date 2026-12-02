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
  Sparkles,
  Upload,
  User,
  Wallet,
} from 'lucide-react';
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
    headerGrad: string;
    borderActive: string;
    borderIdle: string;
    buttonCls: string;
    labelText: string;
    badgeText: string;
  }
> = {
  50: {
    headerGrad: 'from-blue-600 to-sky-500',
    borderActive: 'border-blue-600 ring-2 ring-blue-500/25',
    borderIdle: 'border-blue-200 hover:border-blue-400',
    buttonCls: 'bg-blue-600 hover:bg-blue-700 text-white',
    labelText: 'text-blue-700',
    badgeText: 'Starter Plan',
  },
  100: {
    headerGrad: 'from-fuchsia-600 to-pink-500',
    borderActive: 'border-pink-600 ring-2 ring-pink-500/25',
    borderIdle: 'border-pink-200 hover:border-pink-400',
    buttonCls: 'bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-700 hover:to-pink-700 text-white',
    labelText: 'text-pink-700',
    badgeText: 'Most Popular',
  },
  150: {
    headerGrad: 'from-rose-600 to-red-500',
    borderActive: 'border-rose-600 ring-2 ring-rose-500/25',
    borderIdle: 'border-rose-200 hover:border-rose-400',
    buttonCls: 'bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white',
    labelText: 'text-rose-700',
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
      {/* 1. SUPER SIMPLE TOP CARD: Profile Photo Upload + Direct Payment + Wallet Withdraw */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Left: Profile Photo + Upload Photo Button */}
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div className="w-20 h-20 rounded-2xl border-3 border-white/80 bg-white/15 overflow-hidden flex items-center justify-center shadow-md">
                {userProfile.photoUrl ? (
                  <img
                    src={userProfile.photoUrl}
                    alt={userProfile.fullName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-9 h-9 text-white/90" />
                )}
              </div>
              <label
                title="Upload Profile Photo"
                className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-xl bg-white text-pink-600 hover:bg-pink-50 shadow-md flex items-center justify-center cursor-pointer transition-colors"
              >
                <Camera className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingPhoto}
                  onChange={handleInstantPhotoUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="min-w-0 space-y-1">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                {userProfile.fullName}
              </h1>
              <div className="text-xs text-white/90 truncate">{userProfile.email}</div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white/20 hover:bg-white/30 border border-white/35 rounded-lg cursor-pointer transition-colors">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{uploadingPhoto ? 'Uploading...' : userProfile.photoUrl ? 'Change Photo' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingPhoto}
                    onChange={handleInstantPhotoUpload}
                    className="hidden"
                  />
                </label>
                <span className="text-[11px] font-mono font-bold bg-black/20 px-2.5 py-1.5 rounded-lg">
                  ID: {userProfile.userCode}
                </span>
                {userProfile.assignedPageName ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold bg-amber-300 text-slate-950 px-2.5 py-1.5 rounded-lg shadow-xs">
                    <Sparkles className="w-3 h-3" />
                    Assigned Name: {userProfile.assignedPageName}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Right: Direct Payment Button + Direct Wallet Withdraw Button */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setUserView('payment')}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-extrabold text-rose-700 bg-white hover:bg-rose-50 rounded-xl shadow-sm transition-colors whitespace-nowrap"
            >
              <CreditCard className="w-4 h-4" />
              {userProfile.trainingVerified
                ? 'Payment Verified ✓'
                : userProfile.trainingStatus === 'pending'
                  ? 'Payment Pending'
                  : `Payment (${formatINR(settings.trainingPrice)})`}
            </button>

            <button
              type="button"
              onClick={() => setUserView('wallet')}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-extrabold text-white bg-blue-950/40 hover:bg-blue-950/60 border border-white/30 rounded-xl transition-colors whitespace-nowrap"
            >
              <Wallet className="w-4 h-4" />
              <span>Withdraw {formatINR(wallet.availableBalance)}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. THREE VIBRANT BLOCKS: 50 / 100 / 150 PAGE MANAGEMENT */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Page Management Plans (50 / 100 / 150)
            </h2>
            <p className="text-xs text-slate-600">
              Apna plan choose karo aur neeche apne Facebook Page links submit karo.
            </p>
          </div>
          {!userProfile.trainingVerified ? (
            <button
              type="button"
              onClick={() => setUserView('payment')}
              className="text-xs font-bold text-pink-600 hover:underline whitespace-nowrap"
            >
              Complete Payment First →
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {([50, 100, 150] as PlanPagesCount[]).map((pages) => {
            const cfg = getPlanConfig(settings, pages);
            const theme = PLAN_THEMES[pages];
            const isCurrent =
              activePlan?.planPages === pages && activePlan?.paymentStatus !== 'rejected';

            return (
              <div
                key={pages}
                className={`bg-white rounded-2xl border-2 overflow-hidden shadow-xs flex flex-col justify-between transition-all ${
                  isCurrent ? theme.borderActive : theme.borderIdle
                }`}
              >
                {/* Colorful Vibrant Top Strip */}
                <div className={`bg-gradient-to-r ${theme.headerGrad} px-5 py-4 text-white`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white/90">{theme.badgeText}</span>
                    {isCurrent ? (
                      <span className="text-[11px] font-extrabold bg-white/25 px-2.5 py-0.5 rounded-md">
                        Selected
                      </span>
                    ) : null}
                  </div>
                  <div className="text-2xl font-extrabold tracking-tight mt-1">
                    {pages} Page Management
                  </div>
                </div>

                <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div>
                      <div className="text-xs font-semibold text-slate-500">Monthly Salary</div>
                      <div className="text-3xl font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                        {formatINR(cfg.monthlySalary)}
                        <span className="text-xs font-sans font-medium text-slate-500"> / mo</span>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Facebook Pages</span>
                        <span className={`font-mono font-bold ${theme.labelText}`}>
                          {pages} Unique Links
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Affiliate Earning</span>
                        <span className="font-mono font-bold text-emerald-700">
                          {formatINR(cfg.weeklyCommission)} / week
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={enrollingPlan === pages}
                    onClick={() => handleSelectBlock(pages)}
                    className={`w-full py-2.5 px-4 text-xs sm:text-sm font-extrabold rounded-xl shadow-xs transition-all whitespace-nowrap ${theme.buttonCls}`}
                  >
                    {enrollingPlan === pages
                      ? 'Activating...'
                      : isCurrent
                        ? `Add Links (${planPages.length}/${pages}) ↓`
                        : !userProfile.trainingVerified
                          ? `Pay & Unlock ${pages} Pages`
                          : `Select ${pages} Pages`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. DIRECT FACEBOOK PAGE LINK SUBMISSION SECTION RIGHT BELOW THE 3 BLOCKS */}
      <div
        id="link-submit-section"
        className="bg-white border-2 border-blue-100 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-blue-100">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-blue-700">
              <Link2 className="w-4 h-4" />
              <span>Facebook Page Link Submission</span>
            </div>
            <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
              {activePlan
                ? `Submit Your ${activePlan.planPages} Facebook Page Links`
                : 'Select 50, 100, or 150 Page Management Above to Submit Links'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Sirf valid Facebook Page links allowed hain. Duplicate links automatically block ho
              jate hain.
            </p>
          </div>

          {activePlan ? (
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-xs font-bold text-blue-800 font-mono tabular-nums">
                Submitted: {planPages.length} / {activePlan.planPages}
              </div>
              {activePlan.workStarted ? (
                <span className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <CheckCircle2 className="w-4 h-4" />
                  Work Active
                </span>
              ) : allLinksUploaded ? (
                <button
                  type="button"
                  disabled={startingWork}
                  onClick={handleStartWork}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs"
                >
                  <Play className="w-3.5 h-3.5" />
                  {startingWork ? 'Starting...' : 'Start Work Now'}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {!userProfile.trainingVerified ? (
          <div className="rounded-xl bg-gradient-to-r from-pink-50 to-rose-50 border border-pink-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-extrabold text-rose-900">
                Payment Verification Required to Submit Facebook Links
              </div>
              <p className="text-xs text-rose-800">
                Click Payment below, scan the QR code to pay {formatINR(settings.trainingPrice)}, and
                once verified you can submit 50 / 100 / 150 links here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUserView('payment')}
              className="px-5 py-2.5 text-xs font-extrabold text-white bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-700 hover:to-rose-700 rounded-xl whitespace-nowrap shrink-0"
            >
              Open Payment Page →
            </button>
          </div>
        ) : !activePlan ? (
          <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-5 text-center space-y-2">
            <div className="text-sm font-bold text-blue-950">
              Upar 50, 100, ya 150 Page Management block par click karein
            </div>
            <p className="text-xs text-blue-800">
              Plan select karte hi yahan Facebook Page link daalne ka box khul jayega.
            </p>
          </div>
        ) : activePlan.paymentStatus === 'pending' ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs font-semibold text-amber-900">
            Your {activePlan.planPages} Pages plan payment is waiting for Admin verification.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Assigned Name Strip right above Link Boxes */}
            <div className="rounded-xl bg-gradient-to-r from-violet-50 via-fuchsia-50 to-pink-50 border-2 border-fuchsia-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-fuchsia-600 to-pink-600 text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-fuchsia-800">
                    Your Assigned Page Name
                  </div>
                  <div className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    {userProfile.assignedPageName || 'Pending Auto-Assignment by Admin'}
                  </div>
                </div>
              </div>
              {userProfile.assignedPageName ? (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(userProfile.assignedPageName || '');
                    pushToast('info', 'Copied Assigned Name', userProfile.assignedPageName || '');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-fuchsia-800 bg-white hover:bg-fuchsia-100 border border-fuchsia-200 rounded-lg shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Name
                </button>
              ) : null}
            </div>

            {/* Per-Link Rate & Pending/Approved Earnings Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-bold text-blue-900">Per Link Rate</span>
                <span className="text-base font-extrabold font-mono tabular-nums text-blue-700">
                  {formatINR(perLinkRate)} / Link
                </span>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900">
                  Pending ({pendingLinksCount})
                </span>
                <span className="text-base font-extrabold font-mono tabular-nums text-amber-700">
                  {formatINR(round2(pendingLinksCount * perLinkRate))}
                </span>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-900">
                  Approved ({approvedLinksCount})
                </span>
                <span className="text-base font-extrabold font-mono tabular-nums text-emerald-700">
                  {formatINR(round2(approvedLinksCount * perLinkRate))}
                </span>
              </div>
            </div>

            {/* Progress Bar */}
            <div>
              <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 via-pink-600 to-rose-600 rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, (planPages.length / activePlan.planPages) * 100)}%`,
                  }}
                />
              </div>
            </div>

            {globalDuplicateBanner ? (
              <div className="flex items-start gap-3 bg-rose-50 border border-rose-300 rounded-xl p-4 text-rose-800">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="text-xs font-semibold">{globalDuplicateBanner}</div>
              </div>
            ) : null}

            {/* Link Boxes / Single / Bulk Mode Switcher */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-blue-50 border border-blue-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setEntryMode('boxes')}
                    className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      entryMode === 'boxes'
                        ? 'bg-gradient-to-r from-blue-600 to-pink-600 text-white shadow-xs'
                        : 'text-slate-700 hover:text-blue-700'
                    }`}
                  >
                    Link Boxes (1–{activePlan.planPages})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('single')}
                    className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      entryMode === 'single'
                        ? 'bg-gradient-to-r from-blue-600 to-pink-600 text-white shadow-xs'
                        : 'text-slate-700 hover:text-blue-700'
                    }`}
                  >
                    Quick Single Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode('bulk')}
                    className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      entryMode === 'bulk'
                        ? 'bg-gradient-to-r from-blue-600 to-pink-600 text-white shadow-xs'
                        : 'text-slate-700 hover:text-blue-700'
                    }`}
                  >
                    Bulk Paste
                  </button>
                </div>

                {entryMode === 'boxes' && totalSlotPages > 1 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Array.from({ length: totalSlotPages }, (_, idx) => idx + 1).map((pg) => (
                      <button
                        key={pg}
                        type="button"
                        onClick={() => setVisibleSlotPage(pg)}
                        className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border transition-colors ${
                          visibleSlotPage === pg
                            ? 'bg-gradient-to-r from-blue-600 to-pink-600 text-white border-transparent'
                            : 'bg-white text-slate-700 border-blue-200 hover:bg-blue-50'
                        }`}
                      >
                        {(pg - 1) * slotsPerPage + 1}–
                        {Math.min(activePlan.planPages, pg * slotsPerPage)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* MODE 1: NUMBERED LINK PASTE BOXES WITH AMOUNT + PENDING/APPROVED BESIDE EVERY BOX */}
              {entryMode === 'boxes' ? (
                <div className="space-y-2">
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
                          className="rounded-xl border border-blue-100 bg-slate-50/70 p-2.5 sm:p-3 space-y-1.5 hover:border-blue-300 transition-colors"
                        >
                          <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs font-mono font-extrabold text-blue-700 w-12 shrink-0">
                                #{String(slotNum).padStart(3, '0')}
                              </span>
                              {userProfile.assignedPageName ? (
                                <span
                                  title={`Assigned Name: ${userProfile.assignedPageName}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-extrabold text-fuchsia-800 bg-fuchsia-50 border border-fuchsia-200 rounded-lg max-w-[160px] truncate"
                                >
                                  <Sparkles className="w-3 h-3 shrink-0 text-pink-600" />
                                  <span className="truncate">{userProfile.assignedPageName}</span>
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
                                  className="font-mono text-xs font-semibold text-slate-800 hover:text-pink-600 hover:underline truncate inline-flex items-center gap-1 min-w-0"
                                >
                                  <span className="truncate">{existing.normalizedUrl}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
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
                                  className={`flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-white border-2 rounded-lg focus:outline-none focus:ring-2 ${
                                    liveCheck && !liveCheck.valid
                                      ? 'border-rose-400 focus:ring-rose-500/20'
                                      : 'border-blue-200 focus:border-blue-500 focus:ring-blue-500/20'
                                  }`}
                                />
                                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                  <LinkAmountStatus
                                    amount={perLinkRate}
                                    status="Pending Approval"
                                    compact
                                  />
                                  <button
                                    type="button"
                                    disabled={
                                      submittingSlot === slotNum ||
                                      !draftVal.trim() ||
                                      Boolean(liveCheck && !liveCheck.valid)
                                    }
                                    onClick={() => handleSlotBoxSubmit(slotNum)}
                                    className="px-3.5 py-2 text-xs font-extrabold text-white bg-gradient-to-r from-blue-600 to-pink-600 hover:from-blue-700 hover:to-pink-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                                  >
                                    {submittingSlot === slotNum ? 'Saving...' : 'Submit'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          {slotErr ? (
                            <div className="flex items-start gap-1.5 text-[11px] text-rose-700 font-medium md:pl-18">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>{slotErr}</span>
                            </div>
                          ) : null}
                          {existing?.rejectionReason ? (
                            <div className="text-[11px] text-rose-700 font-medium md:pl-18">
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
                  <form onSubmit={handleSingleSubmit} className="space-y-2">
                    <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                      {userProfile.assignedPageName ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-extrabold text-fuchsia-800 bg-fuchsia-50 border-2 border-fuchsia-200 rounded-xl whitespace-nowrap shrink-0">
                          <Sparkles className="w-3.5 h-3.5 text-pink-600 shrink-0" />
                          <span>{userProfile.assignedPageName}</span>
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
                        className={`flex-1 px-4 py-3 text-xs sm:text-sm font-mono bg-slate-50 border-2 rounded-xl focus:outline-none focus:ring-2 ${
                          liveSingleCheck && !liveSingleCheck.valid
                            ? 'border-rose-400 focus:ring-rose-500'
                            : 'border-blue-200 focus:border-blue-500 focus:ring-blue-500/20'
                        }`}
                      />
                      <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
                        <LinkAmountStatus amount={perLinkRate} status="Pending Approval" />
                        <button
                          type="submit"
                          disabled={
                            submittingSingle ||
                            !singleLink.trim() ||
                            Boolean(liveSingleCheck && !liveSingleCheck.valid)
                          }
                          className="px-5 py-3 text-xs sm:text-sm font-extrabold text-white bg-gradient-to-r from-blue-600 via-pink-600 to-rose-600 hover:from-blue-700 hover:via-pink-700 hover:to-rose-700 disabled:opacity-50 rounded-xl shadow-sm whitespace-nowrap shrink-0"
                        >
                          {submittingSingle ? 'Submitting...' : `Submit (#${nextOpenSlot})`}
                        </button>
                      </div>
                    </div>
                    {singleError || (liveSingleCheck && !liveSingleCheck.valid) ? (
                      <div className="flex items-start gap-1.5 text-xs text-rose-700 font-medium">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{singleError || liveSingleCheck?.error}</span>
                      </div>
                    ) : null}
                  </form>
                ) : (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-bold text-emerald-800">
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
                    className="w-full p-3.5 text-xs font-mono bg-slate-50 border-2 border-blue-200 rounded-xl focus:outline-none focus:border-pink-500"
                  />
                  <button
                    type="button"
                    disabled={bulkRunning || !bulkText.trim()}
                    onClick={handleBulkSubmit}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-gradient-to-r from-blue-600 via-pink-600 to-rose-600 hover:from-blue-700 hover:via-pink-700 hover:to-rose-700 disabled:opacity-50 rounded-xl shadow-sm"
                  >
                    <Upload className="w-4 h-4" />
                    {bulkRunning ? 'Validating & Uploading...' : 'Submit All Facebook Links'}
                  </button>
                  {bulkSummary ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5">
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
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-bold text-emerald-800">
                  All {activePlan.planPages} Facebook Page links have been submitted!
                </div>
              )}
            </div>

            {/* Submitted Links List (Always shows Amount + Pending / Approved right beside each link) */}
            {planPages.length > 0 && entryMode !== 'boxes' ? (
              <div className="border border-blue-100 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-gradient-to-r from-blue-50 to-pink-50 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-900">
                    Your Submitted Facebook Links ({planPages.length})
                  </span>
                  <span className="text-[11px] font-mono font-bold text-blue-700">
                    {formatINR(perLinkRate)} / Link
                  </span>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {planPages.map((pg) => (
                    <div
                      key={pg.id}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-blue-50/30"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono font-bold text-blue-700 shrink-0">
                          #{String(pg.slotIndex).padStart(3, '0')}
                        </span>
                        {userProfile.assignedPageName ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-extrabold text-fuchsia-800 bg-fuchsia-50 border border-fuchsia-200 rounded-md shrink-0 max-w-[140px] truncate">
                            <span className="truncate">{userProfile.assignedPageName}</span>
                          </span>
                        ) : null}
                        <a
                          href={pg.rawUrl.startsWith('http') ? pg.rawUrl : `https://${pg.rawUrl}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-slate-800 hover:text-pink-600 hover:underline truncate inline-flex items-center gap-1"
                        >
                          <span className="truncate">{pg.normalizedUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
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
