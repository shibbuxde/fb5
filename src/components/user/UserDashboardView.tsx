import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  History,
  Infinity as InfinityIcon,
  Link2,
  Play,
  Plus,
  ShieldAlert,
  Tag,
  User,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import {
  assignRandomNameFromPool,
  enrollWorkPlan,
  startWorkOnPlan,
  submitFacebookPageLinkAtomic,
  updateUserProfile,
} from '../../lib/firestoreService';
import {
  canonicalizeFacebookUrl,
  compressImageToDataUrl,
  DUPLICATE_FB_ERROR_MESSAGE,
  formatINR,
  getLinkApprovalBadge,
  getLinkCategoryMeta,
  getPerLinkAmount,
  getShuffledIdNamesForUser,
  getSinglePlanConfig,
  hasCustomPerLinkAmount,
  isPlanPaymentRequired,
  MAX_LINKS_PER_SECTION,
  round2,
} from '../../lib/utils';
import type { FacebookLinkCategory } from '../../types';
import { TelegramSupportCards } from './ProfileAndSupportView';

export function UserDashboardView() {
  const {
    userProfile,
    settings,
    idNamePool,
    wallet,
    planPurchases,
    myPages,
    setUserView,
    pushToast,
  } = useApp();

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [enrollingPlan, setEnrollingPlan] = useState(false);

  // Three sections: Facebook Pages, Facebook ID, and Old Facebook ID (up to 500 boxes each)
  const [activeSection, setActiveSection] = useState<FacebookLinkCategory>('facebook_page');
  const [slotInputs, setSlotInputs] = useState<Record<string, string>>({});
  const [slotErrors, setSlotErrors] = useState<Record<string, string>>({});
  const [submittingSlotKey, setSubmittingSlotKey] = useState<string | null>(null);
  const [sectionBoxCounts, setSectionBoxCounts] = useState<Record<FacebookLinkCategory, number>>({
    facebook_page: 10,
    facebook_id: 10,
    old_facebook_id: 10,
  });

  const [globalDuplicateBanner, setGlobalDuplicateBanner] = useState('');
  const [startingWork, setStartingWork] = useState(false);
  const [copiedSlotNameKey, setCopiedSlotNameKey] = useState<string | null>(null);

  const handleCopySlotName = async (slotKey: string, label: string) => {
    try {
      await navigator.clipboard.writeText(label);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = label;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedSlotNameKey(slotKey);
    pushToast('info', 'Copied!', label);
    window.setTimeout(() => {
      setCopiedSlotNameKey((prev) => (prev === slotKey ? null : prev));
    }, 1500);
  };

  const pagesPerLinkRate = getPerLinkAmount(settings, userProfile, 'facebook_page');
  const idPerLinkRate = getPerLinkAmount(settings, userProfile, 'facebook_id');
  const oldIdPerLinkRate = getPerLinkAmount(settings, userProfile, 'old_facebook_id');
  const perLinkRate = getPerLinkAmount(settings, userProfile, activeSection);
  const hasDifferentCategoryRates =
    pagesPerLinkRate !== idPerLinkRate || pagesPerLinkRate !== oldIdPerLinkRate;
  const isCustomRate = hasCustomPerLinkAmount(userProfile);
  const singlePlan = getSinglePlanConfig(settings);
  const paymentRequired = isPlanPaymentRequired(settings);
  const autoAssignTriedRef = useRef<string | null>(null);

  const myShuffledIdNames = useMemo(
    () => (userProfile ? getShuffledIdNamesForUser(userProfile.uid, idNamePool) : []),
    [userProfile, idNamePool],
  );

  useEffect(() => {
    if (!paymentRequired && userProfile && !userProfile.assignedPageName) {
      if (autoAssignTriedRef.current === userProfile.uid) return;
      autoAssignTriedRef.current = userProfile.uid;
      void assignRandomNameFromPool(userProfile).catch(() => {
        // Non-blocking if name pool is empty
      });
    }
  }, [paymentRequired, userProfile]);

  const activePlan =
    planPurchases.find((p) => p.id === userProfile?.activePlanPurchaseId) ||
    planPurchases.find((p) => p.paymentStatus === 'approved') ||
    planPurchases[0] ||
    null;

  const planAllLinks = useMemo(
    () =>
      !paymentRequired
        ? [...myPages].sort((a, b) => a.slotIndex - b.slotIndex)
        : activePlan
          ? myPages
              .filter((p) => p.planPurchaseId === activePlan.id)
              .sort((a, b) => a.slotIndex - b.slotIndex)
          : [],
    [paymentRequired, activePlan, myPages],
  );

  const pageSectionLinks = useMemo(
    () => planAllLinks.filter((p) => (p.linkCategory || 'facebook_page') === 'facebook_page'),
    [planAllLinks],
  );

  const idSectionLinks = useMemo(
    () => planAllLinks.filter((p) => p.linkCategory === 'facebook_id'),
    [planAllLinks],
  );

  const oldIdSectionLinks = useMemo(
    () => planAllLinks.filter((p) => p.linkCategory === 'old_facebook_id'),
    [planAllLinks],
  );

  const activeSectionLinks =
    activeSection === 'facebook_id'
      ? idSectionLinks
      : activeSection === 'old_facebook_id'
        ? oldIdSectionLinks
        : pageSectionLinks;

  const pageBySlot = useMemo(() => {
    const map = new Map<number, (typeof activeSectionLinks)[number]>();
    activeSectionLinks.forEach((p) => map.set(p.slotIndex, p));
    return map;
  }, [activeSectionLinks]);

  const submittedCanonicalKeys = useMemo(() => {
    const keys = new Set<string>();
    myPages.forEach((p) => {
      if (p.canonicalKey) keys.add(p.canonicalKey);
    });
    return keys;
  }, [myPages]);

  const draftCanonicalKeysBySlot = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(slotInputs).forEach(([slotKey, value]) => {
      const trimmed = (value || '').trim();
      if (!trimmed) return;
      const check = canonicalizeFacebookUrl(trimmed);
      if (check.valid && check.canonicalKey) {
        map.set(slotKey, check.canonicalKey);
      }
    });
    return map;
  }, [slotInputs]);

  const highestOccupiedSlot = useMemo(
    () => activeSectionLinks.reduce((max, p) => Math.max(max, p.slotIndex), 0),
    [activeSectionLinks],
  );

  const totalVisibleBoxes = Math.min(
    MAX_LINKS_PER_SECTION,
    Math.max(sectionBoxCounts[activeSection], highestOccupiedSlot, 10),
  );

  if (!userProfile) return null;

  const approvedLinksCount = activeSectionLinks.filter(
    (p) => p.status === 'Approved' || p.status === 'Work Active',
  ).length;
  const pendingLinksCount = activeSectionLinks.filter(
    (p) => p.status === 'Pending Approval',
  ).length;

  const isPlanApproved = activePlan?.paymentStatus === 'approved';
  const isPlanPending = activePlan?.paymentStatus === 'pending';
  const canSubmitLinks = !paymentRequired || Boolean(isPlanApproved && activePlan);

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

  // Single Plan Action: Pay ONCE -> Admin verifies -> Submit UNLIMITED links
  const handleActivatePlan = async () => {
    if (isPlanApproved) {
      document.getElementById('link-submit-section')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    if (isPlanPending && activePlan) {
      pushToast(
        'info',
        'Payment Pending Verification',
        `Your UTR (${activePlan.utrNumber}) is awaiting Admin verification.`,
      );
      setUserView('payment');
      return;
    }

    if (singlePlan.price > 0) {
      setUserView('payment');
      return;
    }

    setEnrollingPlan(true);
    try {
      await enrollWorkPlan(userProfile, settings, 50, '', '');
      pushToast(
        'success',
        'Unlimited Links Plan Activated!',
        'Now submit unlimited unique Facebook Page links below.',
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
      setEnrollingPlan(false);
    }
  };

  const handleAddBoxes = (count: number) => {
    setSectionBoxCounts((prev) => {
      const current = Math.max(prev[activeSection], highestOccupiedSlot, 10);
      const next = Math.min(MAX_LINKS_PER_SECTION, current + count);
      return { ...prev, [activeSection]: next };
    });
  };

  // Submit a specific numbered Link Box slot in Facebook Pages, Facebook ID, or Old Facebook ID section
  const handleSlotBoxSubmit = async (section: FacebookLinkCategory, slotNum: number) => {
    if (paymentRequired && !activePlan) return;
    const key = `${section}:${slotNum}`;
    const raw = (slotInputs[key] || '').trim();
    if (!raw) return;

    const sectionTitle = getLinkCategoryMeta(section).label;

    const localParsed = canonicalizeFacebookUrl(raw);
    if (!localParsed.valid) {
      const errMsg = localParsed.error || `Invalid ${sectionTitle} URL.`;
      setSlotErrors((prev) => ({ ...prev, [key]: errMsg }));
      pushToast('error', `${sectionTitle} #${slotNum} Invalid`, errMsg);
      return;
    }

    if (submittedCanonicalKeys.has(localParsed.canonicalKey)) {
      setSlotErrors((prev) => ({ ...prev, [key]: DUPLICATE_FB_ERROR_MESSAGE }));
      setGlobalDuplicateBanner(DUPLICATE_FB_ERROR_MESSAGE);
      pushToast('error', 'Duplicate Link Blocked', DUPLICATE_FB_ERROR_MESSAGE);
      return;
    }

    const duplicatedInOtherBox = Array.from(draftCanonicalKeysBySlot.entries()).some(
      ([otherKey, otherCanonical]) => otherKey !== key && otherCanonical === localParsed.canonicalKey,
    );
    if (duplicatedInOtherBox) {
      const msg =
        'Ye link aapne kisi dusre box me pehle hi daal rakhi hai, kripya koi aur link daalein.';
      setSlotErrors((prev) => ({ ...prev, [key]: msg }));
      setGlobalDuplicateBanner(msg);
      pushToast('error', 'Duplicate Link Blocked', msg);
      return;
    }

    setSubmittingSlotKey(key);
    setSlotErrors((prev) => ({ ...prev, [key]: '' }));
    setGlobalDuplicateBanner('');
    try {
      const res = await submitFacebookPageLinkAtomic(
        userProfile,
        paymentRequired ? activePlan : activePlan || null,
        slotNum,
        raw,
        section,
      );
      if (!res.success) {
        setSlotErrors((prev) => ({ ...prev, [key]: res.error }));
        if (res.isDuplicate) {
          setGlobalDuplicateBanner(res.error);
          pushToast('error', 'Duplicate Link Blocked', res.error);
        } else {
          pushToast('error', `${sectionTitle} #${slotNum} Rejected`, res.error);
        }
      } else {
        setSlotInputs((prev) => ({ ...prev, [key]: '' }));
        pushToast(
          'success',
          `${sectionTitle} #${slotNum} Submitted (${formatINR(perLinkRate)})`,
          'Status: Pending Admin Approval.',
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not submit link.';
      setSlotErrors((prev) => ({ ...prev, [key]: msg }));
      pushToast('error', 'Error', msg);
    } finally {
      setSubmittingSlotKey(null);
    }
  };

  const handleStartWork = async () => {
    if (!activePlan) return;
    setStartingWork(true);
    try {
      await startWorkOnPlan(userProfile, activePlan);
      pushToast(
        'success',
        'Work Started!',
        'Your Unlimited Links work cycle is live. Keep adding links anytime.',
      );
    } catch (err) {
      pushToast(
        'error',
        'Cannot Start Yet',
        err instanceof Error ? err.message : 'Submit at least 1 Facebook Page link first.',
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

          {/* Right: Direct Wallet Withdraw Button */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full lg:w-auto">
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setUserView('wallet')}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-white/20 hover:bg-white/30 border border-white/35 backdrop-blur-md rounded-xl shadow-lg shadow-blue-950/15 transition-colors whitespace-nowrap"
            >
              <Wallet className="w-4 h-4 text-amber-200" />
              <span className="font-mono tabular-nums">
                Withdraw {formatINR(wallet.availableBalance)}
              </span>
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* 2. SINGLE UNLIMITED LINKS WORK PLAN CARD (HIDDEN WHEN ADMIN REMOVES PAYMENT STEP) */}
      {paymentRequired ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white/95 backdrop-blur-md rounded-3xl border border-fuchsia-200/80 overflow-hidden shadow-lg shadow-fuchsia-500/10"
        >
        <div className="bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 px-6 py-4 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center">
              <InfinityIcon className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/90">
                {singlePlan.card.badgeText}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
                {singlePlan.card.planTitle}
              </h2>
            </div>
          </div>
          {isPlanApproved ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/25 backdrop-blur-xs text-white px-3 py-1 rounded-lg">
              <CheckCircle2 className="w-4 h-4" />
              {singlePlan.card.activeBadgeText}
            </span>
          ) : isPlanPending ? (
            <span className="text-xs font-bold bg-amber-400/90 text-amber-950 px-3 py-1 rounded-lg">
              {singlePlan.card.pendingBadgeText}
            </span>
          ) : null}
        </div>

        <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5 flex-1">
            <div className="rounded-2xl bg-indigo-50/70 border border-indigo-100 p-3 sm:p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">
                {singlePlan.card.feeCardLabel}
              </div>
              <div className="text-lg sm:text-xl font-extrabold font-mono tabular-nums text-indigo-700 mt-1">
                {singlePlan.price > 0 ? formatINR(singlePlan.price) : singlePlan.card.feeCardFreeText}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{singlePlan.card.feeCardNote}</div>
            </div>

            <div className="rounded-2xl bg-blue-50/70 border border-blue-100 p-3 sm:p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="text-[11px] font-semibold text-slate-500">
                  {singlePlan.card.perLinkCardLabel}
                </div>
                {isCustomRate ? (
                  <span className="text-[10px] font-extrabold text-amber-800 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded-md">
                    Custom Rate
                  </span>
                ) : null}
              </div>
              <div className="text-lg sm:text-xl font-extrabold font-mono tabular-nums text-blue-700 mt-1">
                {formatINR(pagesPerLinkRate)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                {hasDifferentCategoryRates && !isCustomRate ? (
                  <span className="font-mono font-semibold text-indigo-700">
                    Pages {formatINR(pagesPerLinkRate)} · ID {formatINR(idPerLinkRate)} · Old ID{' '}
                    {formatINR(oldIdPerLinkRate)}
                  </span>
                ) : (
                  singlePlan.card.perLinkCardNote
                )}
              </div>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-2xl bg-emerald-50/70 border border-emerald-100 p-3 sm:p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">
                {singlePlan.card.affiliateCardLabel}
              </div>
              <div className="text-lg sm:text-xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
                {singlePlan.affiliateCommissionPercent}%
                {singlePlan.card.affiliateCardUnit ? (
                  <span className="text-xs font-sans font-semibold text-emerald-600">
                    {' '}
                    {singlePlan.card.affiliateCardUnit}
                  </span>
                ) : null}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                {singlePlan.card.affiliateCardNote.replace(
                  /\{amount\}/g,
                  formatINR(singlePlan.perApprovedPageCommission),
                )}
              </div>
            </div>
          </div>

          <div className="shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              disabled={enrollingPlan}
              onClick={handleActivatePlan}
              className="w-full lg:w-auto min-h-[48px] px-6 py-3 text-sm font-extrabold text-white bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 hover:brightness-110 disabled:opacity-50 rounded-xl shadow-md shadow-fuchsia-500/25 transition-all whitespace-nowrap"
            >
              {enrollingPlan
                ? 'Activating...'
                : isPlanApproved
                  ? singlePlan.card.activeButtonText.replace(/\{count\}/g, String(planAllLinks.length))
                  : isPlanPending
                    ? singlePlan.card.pendingButtonText
                    : singlePlan.price > 0
                      ? singlePlan.card.activatePaidButtonText.replace(
                          /\{fee\}/g,
                          formatINR(singlePlan.price),
                        )
                      : singlePlan.card.activateFreeButtonText}
            </motion.button>
          </div>
        </div>
      </motion.div>
      ) : null}

      {/* 3. TWO-SECTION FACEBOOK LINK SUBMISSION */}
      {canSubmitLinks ? (
        <motion.div
          id="link-submit-section"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white/95 backdrop-blur-md border border-indigo-100 rounded-3xl overflow-hidden shadow-lg shadow-indigo-500/8"
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-fuchsia-500 to-rose-500" />
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-indigo-100/80">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600">
                  <Link2 className="w-4 h-4" />
                  <span>Facebook Pages, Facebook ID &amp; Old Facebook ID Submission</span>
                </div>
                <h2 className="text-lg font-extrabold tracking-tight text-slate-900 mt-0.5">
                  Submit Links — Pages, IDs &amp; Old Facebook IDs
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Teeno sections me {MAX_LINKS_PER_SECTION}-{MAX_LINKS_PER_SECTION} links tak boxes add karke submit kar sakte hain.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-indigo-200/80 text-xs font-bold text-indigo-800 font-mono tabular-nums">
                  Pages: {pageSectionLinks.length}/{MAX_LINKS_PER_SECTION} · IDs:{' '}
                  {idSectionLinks.length}/{MAX_LINKS_PER_SECTION} · Old IDs:{' '}
                  {oldIdSectionLinks.length}/{MAX_LINKS_PER_SECTION}
                </div>
                {paymentRequired && activePlan && !activePlan.workStarted && planAllLinks.length >= 1 ? (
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
            </div>

            <div className="space-y-5">
              {/* THREE SECTIONS SWITCHER: FACEBOOK PAGES, FACEBOOK ID & OLD FACEBOOK ID */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="grid grid-cols-3 sm:inline-flex items-center gap-1.5 p-1.5 bg-indigo-50/90 border border-indigo-100 rounded-2xl w-full sm:w-auto">
                  {(
                    [
                      {
                        id: 'facebook_page' as const,
                        label: 'Facebook Pages',
                        shortLabel: 'Pages',
                        count: pageSectionLinks.length,
                        icon: FileText,
                      },
                      {
                        id: 'facebook_id' as const,
                        label: 'Facebook ID',
                        shortLabel: 'FB IDs',
                        count: idSectionLinks.length,
                        icon: UserCircle2,
                      },
                      {
                        id: 'old_facebook_id' as const,
                        label: 'Old Facebook ID',
                        shortLabel: 'Old IDs',
                        count: oldIdSectionLinks.length,
                        icon: History,
                      },
                    ] as const
                  ).map((sec) => {
                    const active = activeSection === sec.id;
                    const Icon = sec.icon;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => setActiveSection(sec.id)}
                        className={`relative min-h-[42px] inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 sm:px-3.5 py-2 text-[11px] sm:text-sm font-bold rounded-xl transition-colors whitespace-nowrap ${
                          active ? 'text-white' : 'text-indigo-800 hover:text-indigo-950'
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="linkSectionMode"
                            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                            className={`absolute inset-0 rounded-xl shadow-sm ${
                              sec.id === 'facebook_page'
                                ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-fuchsia-600'
                                : sec.id === 'facebook_id'
                                  ? 'bg-gradient-to-r from-cyan-600 via-blue-600 to-indigo-600'
                                  : 'bg-gradient-to-r from-amber-500 via-orange-600 to-rose-500'
                            }`}
                          />
                        ) : null}
                        <span className="relative z-10 inline-flex items-center gap-1 sm:gap-1.5">
                          <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                          <span className="hidden sm:inline">{sec.label}</span>
                          <span className="sm:hidden">{sec.shortLabel}</span>
                        </span>
                        <span
                          className={`relative z-10 font-mono text-[10px] sm:text-[11px] px-1.5 sm:px-2 py-0.5 rounded-md tabular-nums ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-white text-indigo-700 border border-indigo-200/70'
                          }`}
                        >
                          {sec.count}/{MAX_LINKS_PER_SECTION}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Add Box Controls right next to switcher */}
                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
                  <span className="text-[11px] font-mono font-bold text-slate-500 tabular-nums">
                    Boxes: {totalVisibleBoxes}/{MAX_LINKS_PER_SECTION}
                  </span>
                  <div className="flex items-center gap-2">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.96 }}
                      disabled={totalVisibleBoxes >= MAX_LINKS_PER_SECTION}
                      onClick={() => handleAddBoxes(1)}
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-45 border border-indigo-200 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Box
                    </motion.button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.96 }}
                      disabled={totalVisibleBoxes >= MAX_LINKS_PER_SECTION}
                      onClick={() => handleAddBoxes(10)}
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:brightness-110 disabled:opacity-45 rounded-xl shadow-xs transition-all whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add 10 Boxes
                    </motion.button>
                  </div>
                </div>
              </div>

              {/* SECTION INFO BANNER */}
              {activeSection === 'facebook_page' ? (
                <div className="rounded-2xl bg-gradient-to-r from-violet-50 via-fuchsia-50 to-pink-50 border border-fuchsia-200/80 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <Tag className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-fuchsia-700">
                        Your Assigned Keyword / Page Name (For Facebook Pages Only)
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
                        pushToast(
                          'info',
                          'Copied Assigned Keyword',
                          userProfile.assignedPageName || '',
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 rounded-xl shadow-sm shrink-0 transition-all"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy Keyword
                    </motion.button>
                  ) : null}
                </div>
              ) : activeSection === 'facebook_id' ? (
                <div className="rounded-2xl bg-gradient-to-r from-cyan-50 via-blue-50 to-indigo-50 border border-cyan-200/80 px-4 py-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-600 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <UserCircle2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-blue-950">
                      Facebook ID Submission Section (Up to {MAX_LINKS_PER_SECTION} IDs)
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {myShuffledIdNames.length > 0
                        ? `Aapke ${Math.min(myShuffledIdNames.length, MAX_LINKS_PER_SECTION)} ID boxes ke liye unique names assign ho chuke hain (random order, zero duplicate). Kisi bhi name par tap karke 1-click copy karein.`
                        : 'Yahan apne Facebook ID / Profile links submit karein. Admin jab ID Name Pool me names upload karenge to har box ke saath unique name dikhega.'}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 border border-amber-200/80 px-4 py-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <History className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-amber-950">
                      Old Facebook ID Submission Section (Up to {MAX_LINKS_PER_SECTION} Old IDs)
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Yahan apni purani (Old) Facebook ID / Profile links submit karein. Har unique
                      approved link par aapka per-link payout credit hoga.
                    </div>
                  </div>
                </div>
              )}

              {/* Colorful 3-Card Rate / Pending / Approved Summary for Active Section */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <motion.div
                  whileHover={{ y: -2 }}
                  className="px-4 py-3.5 rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200/80 flex items-center justify-between shadow-2xs"
                >
                  <span className="text-xs font-semibold text-blue-700">
                    Per Link Rate ({getLinkCategoryMeta(activeSection).label})
                  </span>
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

              {globalDuplicateBanner ? (
                <div className="flex items-start gap-3 bg-rose-50 border border-rose-200 rounded-2xl p-4 text-rose-800">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="text-xs font-semibold">{globalDuplicateBanner}</div>
                </div>
              ) : null}

              {/* DYNAMIC NUMBERED LINK BOXES FOR ACTIVE SECTION (UP TO 300) */}
              <div className="space-y-2.5">
                {Array.from({ length: totalVisibleBoxes }, (_, i) => i + 1).map((slotNum) => {
                  const key = `${activeSection}:${slotNum}`;
                  const existing = pageBySlot.get(slotNum);
                  const draftVal = slotInputs[key] || '';
                  const liveCheck = draftVal.trim() ? canonicalizeFacebookUrl(draftVal) : null;
                  const isLiveAlreadySubmitted = Boolean(
                    liveCheck?.valid && submittedCanonicalKeys.has(liveCheck.canonicalKey),
                  );
                  const isLiveDuplicateDraft = Boolean(
                    liveCheck?.valid &&
                      !isLiveAlreadySubmitted &&
                      Array.from(draftCanonicalKeysBySlot.entries()).some(
                        ([otherKey, otherCanonical]) =>
                          otherKey !== key && otherCanonical === liveCheck.canonicalKey,
                      ),
                  );
                  const liveDupError = isLiveAlreadySubmitted
                    ? DUPLICATE_FB_ERROR_MESSAGE
                    : isLiveDuplicateDraft
                      ? 'Ye link aapne kisi dusre box me pehle hi daal rakhi hai, kripya koi aur link daalein.'
                      : '';
                  const slotErr =
                    slotErrors[key] ||
                    liveDupError ||
                    (liveCheck && !liveCheck.valid ? liveCheck.error || '' : '');
                  const isPageSection = activeSection === 'facebook_page';
                  const isOldIdSection = activeSection === 'old_facebook_id';

                  const existingBadge = existing ? getLinkApprovalBadge(existing.status) : null;

                  return (
                    <div
                      key={key}
                      className={`rounded-2xl border p-2.5 sm:p-3 space-y-1.5 transition-all ${
                        existing
                          ? existingBadge?.tone === 'rejected'
                            ? 'border-rose-200/90 bg-gradient-to-r from-rose-50/55 via-white to-rose-50/30 hover:border-rose-300'
                            : 'border-emerald-200/90 bg-gradient-to-r from-emerald-50/40 via-white to-blue-50/40 hover:border-emerald-300'
                          : isPageSection
                            ? 'border-indigo-100 bg-white hover:border-indigo-300 hover:shadow-sm'
                            : isOldIdSection
                              ? 'border-amber-100 bg-white hover:border-amber-300 hover:shadow-sm'
                              : 'border-cyan-100 bg-white hover:border-cyan-300 hover:shadow-sm'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                        <div className="flex items-center gap-2 shrink-0">
                          {isPageSection ? (() => {
                            const slotLabel = userProfile.assignedPageName
                              ? `${userProfile.assignedPageName} ${slotNum}`
                              : `Page ${slotNum}`;
                            const isCopied = copiedSlotNameKey === key;
                            return (
                              <button
                                type="button"
                                onClick={() => handleCopySlotName(key, slotLabel)}
                                title={`Click to copy "${slotLabel}"`}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md max-w-[210px] tabular-nums border transition-all cursor-pointer active:scale-95 ${
                                  isCopied
                                    ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
                                    : 'text-fuchsia-700 bg-gradient-to-r from-violet-50 to-fuchsia-50 border-fuchsia-200 hover:border-fuchsia-400 hover:from-violet-100 hover:to-fuchsia-100'
                                }`}
                              >
                                <span className="truncate">{slotLabel}</span>
                                {isCopied ? (
                                  <Check className="w-3 h-3 shrink-0 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3 shrink-0 text-fuchsia-500" />
                                )}
                              </button>
                            );
                          })() : isOldIdSection ? (
                            <span className="text-xs font-mono font-extrabold px-2.5 py-1 rounded-md text-amber-800 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/90 min-w-20 text-center shrink-0 tabular-nums">
                              Old ID #{slotNum}
                            </span>
                          ) : (() => {
                            const assignedIdName = myShuffledIdNames[slotNum - 1] || '';
                            const isCopied = copiedSlotNameKey === key;
                            if (!assignedIdName) {
                              return (
                                <span className="text-xs font-mono font-extrabold px-2.5 py-1 rounded-md text-cyan-700 bg-cyan-50 border border-cyan-200/80 min-w-14 text-center shrink-0 tabular-nums">
                                  ID {slotNum}
                                </span>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => handleCopySlotName(key, assignedIdName)}
                                title={`ID #${slotNum} — Click to copy "${assignedIdName}"`}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md max-w-[230px] tabular-nums border transition-all cursor-pointer active:scale-95 ${
                                  isCopied
                                    ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
                                    : 'text-cyan-800 bg-gradient-to-r from-cyan-50 to-blue-50 border-cyan-200 hover:border-blue-400 hover:from-cyan-100 hover:to-blue-100'
                                }`}
                              >
                                <span className="font-mono text-[10px] font-extrabold text-cyan-600 shrink-0">
                                  #{slotNum}
                                </span>
                                <span className="truncate">{assignedIdName}</span>
                                {isCopied ? (
                                  <Check className="w-3 h-3 shrink-0 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3 shrink-0 text-cyan-600" />
                                )}
                              </button>
                            );
                          })()}
                        </div>

                        {existing ? (() => {
                          const badge = getLinkApprovalBadge(existing.status);
                          const statusBtnClass =
                            badge.tone === 'approved'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : badge.tone === 'rejected'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                : 'bg-amber-500 text-white border-amber-500 shadow-xs';
                          return (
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
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono text-xs font-extrabold tabular-nums text-indigo-950 bg-indigo-50 border border-indigo-200/80 px-2.5 py-1.5 rounded-lg">
                                  {formatINR(perLinkRate)}
                                </span>
                                <button
                                  type="button"
                                  disabled
                                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border whitespace-nowrap cursor-default ${statusBtnClass}`}
                                >
                                  {badge.tone === 'approved' ? (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  ) : null}
                                  <span>{badge.label}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })() : (
                          <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                            <input
                              type="url"
                              value={draftVal}
                              onChange={(e) => {
                                setSlotInputs((prev) => ({
                                  ...prev,
                                  [key]: e.target.value,
                                }));
                                if (slotErrors[key]) {
                                  setSlotErrors((prev) => ({ ...prev, [key]: '' }));
                                }
                              }}
                              placeholder={
                                isPageSection
                                  ? 'Paste Facebook Page link (facebook.com/yourpage)'
                                  : isOldIdSection
                                    ? 'Paste Old Facebook ID link (facebook.com/profile.php?id=...)'
                                    : 'Paste Facebook ID link (facebook.com/profile.php?id=...)'
                              }
                              className={`flex-1 min-w-0 min-h-[42px] px-3 py-2.5 sm:py-2 text-xs font-mono border rounded-xl focus:outline-none focus:ring-2 transition-colors ${
                                (liveCheck && !liveCheck.valid) || Boolean(slotErr)
                                  ? 'bg-rose-50/50 border-rose-400 focus:bg-white focus:ring-rose-500/20'
                                  : isPageSection
                                    ? 'bg-indigo-50/35 focus:bg-white border-indigo-200/90 focus:border-indigo-500 focus:ring-indigo-500/20'
                                    : isOldIdSection
                                      ? 'bg-amber-50/35 focus:bg-white border-amber-200/90 focus:border-amber-500 focus:ring-amber-500/20'
                                      : 'bg-indigo-50/35 focus:bg-white border-cyan-200/90 focus:border-cyan-500 focus:ring-cyan-500/20'
                              }`}
                            />
                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                              <span className="font-mono text-xs font-extrabold tabular-nums text-indigo-950 bg-indigo-50 border border-indigo-200/80 px-2.5 py-2 sm:py-1.5 rounded-lg">
                                {formatINR(perLinkRate)}
                              </span>
                              <motion.button
                                type="button"
                                whileHover={{ scale: 1.03 }}
                                whileTap={{ scale: 0.95 }}
                                disabled={
                                  submittingSlotKey === key ||
                                  !draftVal.trim() ||
                                  Boolean(liveCheck && !liveCheck.valid)
                                }
                                onClick={() => handleSlotBoxSubmit(activeSection, slotNum)}
                                className={`flex-1 sm:flex-initial min-h-[42px] sm:min-h-[36px] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-45 rounded-xl shadow-xs whitespace-nowrap transition-all ${
                                  isPageSection
                                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600'
                                    : isOldIdSection
                                      ? 'bg-gradient-to-r from-amber-500 to-orange-600'
                                      : 'bg-gradient-to-r from-cyan-600 to-blue-600'
                                }`}
                              >
                                {submittingSlotKey === key ? 'Checking...' : 'Submit'}
                              </motion.button>
                            </div>
                          </div>
                        )}
                      </div>
                      {slotErr ? (
                        <div className="flex items-start gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 font-semibold">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                          <span>{slotErr}</span>
                        </div>
                      ) : null}
                      {existing &&
                      (existingBadge?.tone === 'rejected' || Boolean(existing.rejectionReason)) ? (
                        <div className="flex items-start gap-1.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                          <span>
                            <span className="font-extrabold">Rejected Reason:</span>{' '}
                            {existing.rejectionReason || 'Did not meet guidelines'}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}

                {/* Bottom Add Boxes Bar (up to 300 per section) */}
                <div className="pt-3 flex flex-wrap items-center justify-center gap-2.5">
                  {totalVisibleBoxes < MAX_LINKS_PER_SECTION ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAddBoxes(1)}
                        className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add 1 Box
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddBoxes(10)}
                        className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-fuchsia-600 hover:brightness-110 rounded-xl shadow-sm transition-all"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add 10 Boxes ({totalVisibleBoxes}/{MAX_LINKS_PER_SECTION})
                      </button>
                      {MAX_LINKS_PER_SECTION - totalVisibleBoxes > 10 ? (
                        <button
                          type="button"
                          onClick={() => handleAddBoxes(50)}
                          className="flex-1 sm:flex-initial min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-fuchsia-700 bg-fuchsia-50 hover:bg-fuchsia-100 border border-fuchsia-200 rounded-xl transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add 50 Boxes
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-xl">
                      All {MAX_LINKS_PER_SECTION} boxes added for{' '}
                      {getLinkCategoryMeta(activeSection).pluralLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      ) : null}

      {/* Work Material & Customer Support (Telegram Quick Access) */}
      <TelegramSupportCards compact />
    </div>
  );
}
