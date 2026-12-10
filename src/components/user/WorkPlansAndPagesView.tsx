import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  History,
  Link2,
  Play,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Tag,
  UserCircle2,
  Video,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  enrollWorkPlan,
  startWorkOnPlan,
  submitDailyWorkProof,
  submitFacebookPageLinkAtomic,
} from '../../lib/firestoreService';
import {
  canonicalizeFacebookUrl,
  DUPLICATE_FB_ERROR_MESSAGE,
  formatINR,
  formatTimestamp,
  getLinkApprovalBadge,
  getLinkCategoryMeta,
  getPerLinkAmount,
  getShuffledIdNamesForUser,
  getSinglePlanConfig,
  isPlanPaymentRequired,
  MAX_LINKS_PER_SECTION,
  validateFacebookProofUrl,
} from '../../lib/utils';
import type { FacebookLinkCategory, FacebookPageStatus } from '../../types';
import { EmptyState, LinkAmountStatus, StatusText } from '../CommonUI';

const ALL_PAGE_STATUSES: FacebookPageStatus[] = [
  'Pending Approval',
  'Approved',
  'Work Active',
  'Work Paused',
  'Rejected',
  'Page Deactivated',
  'Work Discontinued',
];

export function WorkPlansView() {
  const {
    userProfile,
    settings,
    idNamePool,
    planPurchases,
    myPages,
    dailyInstructions,
    mySubmissions,
    setUserView,
    pushToast,
  } = useApp();

  const [enrolling, setEnrolling] = useState(false);

  // Three sections: Facebook Pages, Facebook ID, and Old Facebook ID (up to 500 boxes each)
  const [activeSection, setActiveSection] = useState<FacebookLinkCategory>('facebook_page');
  const [slotInputs, setSlotInputs] = useState<Record<string, string>>({});
  const [slotErrors, setSlotErrors] = useState<Record<string, string>>({});
  const [submittingSlotKey, setSubmittingSlotKey] = useState<string | null>(null);
  const [globalDuplicateBanner, setGlobalDuplicateBanner] = useState('');
  const [sectionBoxCounts, setSectionBoxCounts] = useState<Record<FacebookLinkCategory, number>>({
    facebook_page: 10,
    facebook_id: 10,
    old_facebook_id: 10,
  });
  const [copiedSlotNameKey, setCopiedSlotNameKey] = useState<string | null>(null);

  const myShuffledIdNames = useMemo(
    () => (userProfile ? getShuffledIdNamesForUser(userProfile.uid, idNamePool) : []),
    [userProfile, idNamePool],
  );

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

  // Start work & daily submission state
  const [startingWork, setStartingWork] = useState(false);
  const [proofPageId, setProofPageId] = useState('');
  const [proofInstructionId, setProofInstructionId] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofNotes, setProofNotes] = useState('');
  const [submittingProof, setSubmittingProof] = useState(false);

  const activePlan =
    planPurchases.find((p) => p.id === userProfile?.activePlanPurchaseId) ||
    planPurchases.find((p) => p.paymentStatus === 'approved') ||
    planPurchases[0] ||
    null;

  const planAllLinks = useMemo(
    () =>
      activePlan
        ? myPages
            .filter((p) => p.planPurchaseId === activePlan.id)
            .sort((a, b) => a.slotIndex - b.slotIndex)
        : [],
    [activePlan, myPages],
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

  if (!userProfile) return null;

  const approvedWorkPages = planAllLinks.filter(
    (p) => p.status === 'Approved' || p.status === 'Work Active',
  );

  const singlePlan = getSinglePlanConfig(settings);
  const perLinkRate = getPerLinkAmount(settings, userProfile, activeSection);

  const handlePlanSelect = async () => {
    if (singlePlan.price > 0) {
      setUserView('payment');
      return;
    }

    setEnrolling(true);
    try {
      await enrollWorkPlan(userProfile, settings, 50, '', '');
      pushToast(
        'success',
        'Work Plan Activated',
        `Submit up to ${MAX_LINKS_PER_SECTION} links each in Facebook Pages, Facebook ID, and Old Facebook ID below to start work.`,
      );
    } catch (err) {
      pushToast(
        'error',
        'Activation Failed',
        err instanceof Error ? err.message : 'Unable to activate plan.',
      );
    } finally {
      setEnrolling(false);
    }
  };

  const handleAddBoxes = (count: number) => {
    setSectionBoxCounts((prev) => {
      const current = Math.max(prev[activeSection], highestOccupiedSlot, 10);
      const next = Math.min(MAX_LINKS_PER_SECTION, current + count);
      return { ...prev, [activeSection]: next };
    });
  };

  const handleSlotSubmit = async (section: FacebookLinkCategory, slotIndex: number) => {
    if (!activePlan) return;
    const key = `${section}:${slotIndex}`;
    const raw = (slotInputs[key] || '').trim();
    if (!raw) return;
    const sectionTitle = getLinkCategoryMeta(section).label;

    const localParsed = canonicalizeFacebookUrl(raw);
    if (!localParsed.valid) {
      const errMsg = localParsed.error || `Invalid ${sectionTitle} URL.`;
      setSlotErrors((prev) => ({ ...prev, [key]: errMsg }));
      pushToast('error', `${sectionTitle} #${slotIndex} Invalid`, errMsg);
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
    setGlobalDuplicateBanner('');
    setSlotErrors((prev) => ({ ...prev, [key]: '' }));

    try {
      const result = await submitFacebookPageLinkAtomic(
        userProfile,
        activePlan,
        slotIndex,
        raw,
        section,
      );
      if (!result.success) {
        setSlotErrors((prev) => ({ ...prev, [key]: result.error }));
        if (result.isDuplicate) {
          setGlobalDuplicateBanner(result.error);
          pushToast('error', 'Duplicate Link Blocked', result.error);
        } else {
          pushToast('error', `${sectionTitle} #${slotIndex} Rejected`, result.error);
        }
      } else {
        setSlotInputs((prev) => ({ ...prev, [key]: '' }));
        pushToast(
          'success',
          `${sectionTitle} #${slotIndex} Submitted`,
          'Link registered globally and queued for Admin review.',
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Submission error.';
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
      pushToast('success', 'Work Started!', 'Your work cycle is now live.');
    } catch (err) {
      pushToast(
        'error',
        'Cannot Start Work Yet',
        err instanceof Error ? err.message : 'Submit at least 1 Facebook link first.',
      );
    } finally {
      setStartingWork(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    const page = planAllLinks.find((p) => p.id === proofPageId);
    const instruction = dailyInstructions.find((ins) => ins.id === proofInstructionId) || dailyInstructions[0];
    if (!page) {
      pushToast('error', 'Select a Page', 'Choose an approved/active Facebook page first.');
      return;
    }
    if (!instruction) {
      pushToast('error', 'No Daily Task Published', 'Wait for Admin to publish today’s reference video instruction.');
      return;
    }
    const proofCheck = validateFacebookProofUrl(proofUrl);
    if (!proofCheck.valid) {
      pushToast('error', 'Invalid Facebook URL', proofCheck.error || 'Only Facebook video/post URLs are allowed.');
      return;
    }
    setSubmittingProof(true);
    try {
      await submitDailyWorkProof(userProfile, page, instruction, proofCheck.cleanUrl, proofNotes);
      setProofUrl('');
      setProofNotes('');
      pushToast('success', 'Daily Work Proof Submitted', 'Queued for Admin manual verification.');
    } catch (err) {
      pushToast('error', 'Submission Failed', err instanceof Error ? err.message : 'Unable to submit proof.');
    } finally {
      setSubmittingProof(false);
    }
  };

  const totalVisibleBoxes = Math.min(
    MAX_LINKS_PER_SECTION,
    Math.max(sectionBoxCounts[activeSection], highestOccupiedSlot, 10),
  );
  const isCurrentActive = Boolean(activePlan && activePlan.paymentStatus !== 'rejected');

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {singlePlan.card.planTitle}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Sirf ek hi plan hai — one-time payment ke baad aap unlimited unique Facebook Page links
          submit karke apna daily work start kar sakte hain.
        </p>
      </div>

      {/* Single Work Plan Card */}
      <div className="bg-white border border-violet-300 ring-1 ring-violet-500/20 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-xs">
        <div className="space-y-3 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-violet-700">{singlePlan.card.badgeText}</span>
            {isCurrentActive ? (
              <StatusText status={activePlan?.paymentStatus === 'approved' ? 'Active' : 'Pending'} />
            ) : null}
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">{singlePlan.card.planTitle}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500">{singlePlan.card.feeCardLabel}</div>
              <div className="font-mono font-bold text-indigo-700 text-base mt-0.5">
                {singlePlan.price > 0 ? formatINR(singlePlan.price) : singlePlan.card.feeCardFreeText}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500">{singlePlan.card.linksCardLabel}</div>
              <div className="font-bold text-fuchsia-700 text-base mt-0.5">
                {singlePlan.card.linksCardValue}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500">{singlePlan.card.perLinkCardLabel}</div>
              <div className="font-mono font-bold text-slate-900 text-base mt-0.5">
                {formatINR(perLinkRate)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500">{singlePlan.card.affiliateCardLabel}</div>
              <div className="font-mono font-bold text-emerald-700 text-base mt-0.5">
                {singlePlan.affiliateCommissionPercent}% ({formatINR(singlePlan.perApprovedPageCommission)}/pg)
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={enrolling || isCurrentActive}
          onClick={handlePlanSelect}
          className={`px-6 py-3 text-sm font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
            isCurrentActive
              ? 'bg-violet-50 text-violet-800 cursor-default'
              : 'bg-violet-700 hover:bg-violet-800 text-white disabled:opacity-50'
          }`}
        >
          {isCurrentActive
            ? activePlan?.paymentStatus === 'pending'
              ? singlePlan.card.pendingBadgeText
              : singlePlan.card.activeBadgeText
            : singlePlan.price > 0
              ? singlePlan.card.activatePaidButtonText.replace(/\{fee\}/g, formatINR(singlePlan.price))
              : singlePlan.card.activateFreeButtonText}
        </button>
      </div>

      {/* Active Plan Two-Section Link Uploader (Facebook Pages + Facebook ID, up to 300 each) */}
      {activePlan ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-violet-700">Three-Section Link Submission</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  Pages: {pageSectionLinks.length}/{MAX_LINKS_PER_SECTION} · IDs:{' '}
                  {idSectionLinks.length}/{MAX_LINKS_PER_SECTION} · Old IDs:{' '}
                  {oldIdSectionLinks.length}/{MAX_LINKS_PER_SECTION}
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 mt-1">
                Submit Links — Facebook Pages, Facebook ID &amp; Old Facebook ID
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Teeno sections me {MAX_LINKS_PER_SECTION}-{MAX_LINKS_PER_SECTION} links tak boxes add karke submit karein.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {activePlan.paymentStatus === 'pending' ? (
                <StatusText status="Plan Payment Pending Verification" />
              ) : activePlan.workStarted ? (
                <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <CheckCircle2 className="w-4 h-4" />
                  Work Cycle Active ({activePlan.currentWeekKey})
                </span>
              ) : planAllLinks.length >= 1 ? (
                <button
                  type="button"
                  disabled={startingWork}
                  onClick={handleStartWork}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4" />
                  {startingWork ? 'Starting Work...' : 'Start Work Now'}
                </button>
              ) : (
                <div className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2">
                  Submit at least 1 link to unlock Start Work
                </div>
              )}
            </div>
          </div>

          {globalDuplicateBanner ? (
            <div className="flex items-start gap-3 bg-rose-50 border border-rose-300 rounded-xl p-4 text-rose-800">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs font-semibold leading-relaxed">{globalDuplicateBanner}</div>
            </div>
          ) : null}

          {activePlan.paymentStatus === 'approved' ? (
            <>
              {/* THREE SECTIONS SWITCHER */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setActiveSection('facebook_page')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors ${
                      activeSection === 'facebook_page'
                        ? 'bg-violet-700 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Facebook Pages ({pageSectionLinks.length}/{MAX_LINKS_PER_SECTION})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('facebook_id')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors ${
                      activeSection === 'facebook_id'
                        ? 'bg-cyan-700 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    <UserCircle2 className="w-3.5 h-3.5" />
                    Facebook ID ({idSectionLinks.length}/{MAX_LINKS_PER_SECTION})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('old_facebook_id')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors ${
                      activeSection === 'old_facebook_id'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    Old Facebook ID ({oldIdSectionLinks.length}/{MAX_LINKS_PER_SECTION})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-mono font-bold text-slate-500">
                    Boxes: {totalVisibleBoxes}/{MAX_LINKS_PER_SECTION}
                  </span>
                  <button
                    type="button"
                    disabled={totalVisibleBoxes >= MAX_LINKS_PER_SECTION}
                    onClick={() => handleAddBoxes(1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-violet-700 bg-violet-50 hover:bg-violet-100 disabled:opacity-45 border border-violet-200 rounded-lg transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Box
                  </button>
                  <button
                    type="button"
                    disabled={totalVisibleBoxes >= MAX_LINKS_PER_SECTION}
                    onClick={() => handleAddBoxes(10)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-45 rounded-lg transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add 10 Boxes
                  </button>
                </div>
              </div>

              {/* Assigned Keyword Banner ONLY for Facebook Pages section */}
              {activeSection === 'facebook_page' ? (
                <div className="rounded-xl bg-fuchsia-50 border border-fuchsia-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Tag className="w-4 h-4 text-fuchsia-700 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-fuchsia-700">
                        Assigned Keyword / Page Name (For Facebook Pages Only)
                      </div>
                      <div className="text-sm font-extrabold text-violet-950 truncate">
                        {userProfile.assignedPageName || 'Pending Auto-Assignment by Admin'}
                      </div>
                    </div>
                  </div>
                  {userProfile.assignedPageName ? (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(userProfile.assignedPageName || '');
                        pushToast('info', 'Copied Assigned Keyword', userProfile.assignedPageName || '');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-fuchsia-600 hover:bg-fuchsia-700 rounded-lg"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy Keyword
                    </button>
                  ) : null}
                </div>
              ) : activeSection === 'facebook_id' ? (
                <div className="rounded-xl bg-cyan-50 border border-cyan-200 px-4 py-3 text-xs text-cyan-950">
                  <span className="font-bold">
                    Facebook ID Section (Max {MAX_LINKS_PER_SECTION}):
                  </span>{' '}
                  {myShuffledIdNames.length > 0
                    ? `Aapke ${Math.min(myShuffledIdNames.length, MAX_LINKS_PER_SECTION)} ID boxes ke liye unique names assign ho chuke hain (random order, zero duplicate). Kisi bhi name par tap karke copy karein.`
                    : 'Yahan apne Facebook ID / Profile links submit karein. Admin jab ID Name Pool me names upload karenge to har box ke saath unique name dikhega.'}
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950">
                  <span className="font-bold">
                    Old Facebook ID Section (Max {MAX_LINKS_PER_SECTION}):
                  </span>{' '}
                  Yahan apni purani (Old) Facebook ID / Profile links submit karein. Har unique
                  approved link par aapka per-link payout credit hoga.
                </div>
              )}

              {/* Numbered Addable Link Boxes (up to 300 per section) */}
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
                      className={`border rounded-lg p-3 space-y-2 ${
                        existingBadge?.tone === 'rejected'
                          ? 'border-rose-200 bg-rose-50/40'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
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
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold rounded-md max-w-[210px] tabular-nums border transition-all cursor-pointer active:scale-95 ${
                                  isCopied
                                    ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
                                    : 'text-fuchsia-800 bg-fuchsia-50 border-fuchsia-200 hover:border-fuchsia-400 hover:bg-fuchsia-100'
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
                            <div className="text-xs font-mono font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md min-w-20 text-center shrink-0 tabular-nums">
                              Old ID #{slotNum}
                            </div>
                          ) : (() => {
                            const assignedIdName = myShuffledIdNames[slotNum - 1] || '';
                            const isCopied = copiedSlotNameKey === key;
                            if (!assignedIdName) {
                              return (
                                <div className="text-xs font-mono font-bold text-cyan-800 bg-cyan-50 border border-cyan-200 px-2.5 py-1 rounded-md min-w-14 text-center shrink-0 tabular-nums">
                                  ID {slotNum}
                                </div>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => handleCopySlotName(key, assignedIdName)}
                                title={`ID #${slotNum} — Click to copy "${assignedIdName}"`}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold rounded-md max-w-[230px] tabular-nums border transition-all cursor-pointer active:scale-95 ${
                                  isCopied
                                    ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
                                    : 'text-cyan-800 bg-cyan-50 border-cyan-200 hover:border-blue-400 hover:bg-cyan-100'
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
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : badge.tone === 'rejected'
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-amber-500 text-white border-amber-500';
                          return (
                            <div className="flex-1 flex flex-wrap items-center justify-between gap-2 min-w-0">
                              <a
                                href={
                                  existing.rawUrl.startsWith('http')
                                    ? existing.rawUrl
                                    : `https://${existing.rawUrl}`
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-mono text-violet-700 hover:underline truncate flex items-center gap-1.5"
                              >
                                <Link2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{existing.rawUrl}</span>
                              </a>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono text-xs font-extrabold tabular-nums text-slate-900 bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg">
                                  {formatINR(perLinkRate)}
                                </span>
                                <button
                                  type="button"
                                  disabled
                                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-default ${statusBtnClass}`}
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
                          <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2">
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
                                  ? 'https://www.facebook.com/your-page-name'
                                  : isOldIdSection
                                    ? 'https://www.facebook.com/profile.php?id=... (Old ID)'
                                    : 'https://www.facebook.com/profile.php?id=...'
                              }
                              className={`flex-1 px-3 py-2 text-xs font-mono border rounded-lg focus:outline-none focus:ring-2 ${
                                (liveCheck && !liveCheck.valid) || Boolean(slotErr)
                                  ? 'bg-rose-50/50 border-rose-400 focus:bg-white focus:ring-rose-500'
                                  : 'bg-white border-slate-300 focus:ring-violet-600'
                              }`}
                            />
                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                              <span className="font-mono text-xs font-extrabold tabular-nums text-slate-900 bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg">
                                {formatINR(perLinkRate)}
                              </span>
                              <button
                                type="button"
                                disabled={
                                  submittingSlotKey === key ||
                                  !draftVal.trim() ||
                                  Boolean(liveCheck && !liveCheck.valid)
                                }
                                onClick={() => handleSlotSubmit(activeSection, slotNum)}
                                className={`px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                                  isPageSection
                                    ? 'bg-violet-700 hover:bg-violet-800'
                                    : isOldIdSection
                                      ? 'bg-amber-600 hover:bg-amber-700'
                                      : 'bg-cyan-700 hover:bg-cyan-800'
                                }`}
                              >
                                {submittingSlotKey === key ? 'Checking...' : 'Submit Link'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      {slotErr ? (
                        <div className="flex items-start gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-semibold">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                          <span>{slotErr}</span>
                        </div>
                      ) : null}
                      {existing &&
                      (existingBadge?.tone === 'rejected' || Boolean(existing.rejectionReason)) ? (
                        <div className="flex items-start gap-1.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-semibold">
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

                <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                  {totalVisibleBoxes < MAX_LINKS_PER_SECTION ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAddBoxes(1)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-violet-700 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-lg transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add 1 Box
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddBoxes(10)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-violet-700 hover:bg-violet-800 rounded-lg transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add 10 More Boxes ({totalVisibleBoxes}/{MAX_LINKS_PER_SECTION})
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                      Maximum {MAX_LINKS_PER_SECTION} boxes reached for this section
                    </span>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {/* Daily Work Instructions & Video Upload Proof Verification */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Admin Daily Video Instructions &amp; Guidelines
            </h2>
            <Video className="w-4 h-4 text-violet-700" />
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 whitespace-pre-line leading-relaxed">
            {settings.workInstructionsGlobal}
          </div>
          {dailyInstructions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No daily video tasks published yet. Admin will post daily reference videos here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {dailyInstructions.map((ins) => (
                <div key={ins.id} className="py-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{ins.title}</span>
                    <span className="text-xs font-mono text-slate-500">{ins.taskDate}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{ins.description}</p>
                  {ins.guidelines ? (
                    <p className="text-xs text-slate-500 whitespace-pre-line">{ins.guidelines}</p>
                  ) : null}
                  {ins.videoUrl ? (
                    <a
                      href={ins.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:underline"
                    >
                      Watch / Download Official Reference Video
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Submit Daily Video Upload Proof</h2>
          <p className="text-xs text-slate-600">
            Only approved work following Admin&apos;s official video counts toward your verified
            earnings.
          </p>
          <form onSubmit={handleSubmitProof} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Select Approved / Active Facebook Page
              </label>
              <select
                required
                value={proofPageId}
                onChange={(e) => setProofPageId(e.target.value)}
                className="w-full px-3 py-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
              >
                <option value="">-- Choose an approved page ({approvedWorkPages.length} available) --</option>
                {approvedWorkPages.map((p) => (
                  <option key={p.id} value={p.id}>
                    Slot #{p.slotIndex} — {p.normalizedUrl} ({p.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Daily Task Instruction
              </label>
              <select
                value={proofInstructionId}
                onChange={(e) => setProofInstructionId(e.target.value)}
                className="w-full px-3 py-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
              >
                {dailyInstructions.length === 0 ? (
                  <option value="">No instructions published yet</option>
                ) : (
                  dailyInstructions.map((ins) => (
                    <option key={ins.id} value={ins.id}>
                      {ins.taskDate} — {ins.title}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Uploaded Facebook Video / Post URL *
              </label>
              <input
                type="url"
                required
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="https://www.facebook.com/yourpage/videos/..."
                className={`w-full px-3 py-2.5 text-xs font-mono bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                  proofUrl.trim() && !validateFacebookProofUrl(proofUrl).valid
                    ? 'border-rose-400 focus:ring-rose-500'
                    : 'border-slate-300 focus:ring-violet-600'
                }`}
              />
              {proofUrl.trim() && !validateFacebookProofUrl(proofUrl).valid ? (
                <p className="text-[11px] text-rose-700 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{validateFacebookProofUrl(proofUrl).error}</span>
                </p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={proofNotes}
                onChange={(e) => setProofNotes(e.target.value)}
                placeholder="Any verification notes for Admin"
                className="w-full px-3 py-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <button
              type="submit"
              disabled={submittingProof || approvedWorkPages.length === 0 || dailyInstructions.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded-lg transition-colors"
            >
              <Send className="w-4 h-4" />
              {submittingProof ? 'Submitting Proof...' : 'Submit Daily Work'}
            </button>
          </form>

          {/* Recent Submissions */}
          {mySubmissions.length > 0 ? (
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="text-xs font-bold text-slate-900">Recent Daily Submissions</div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                {mySubmissions.slice(0, 10).map((s) => (
                  <div key={s.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {s.instructionTitle || s.workDate}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {s.pageUrl} · {s.workDate}
                      </div>
                      {s.rejectionReason ? (
                        <div className="text-[11px] text-rose-700 mt-0.5">
                          Rejected: {s.rejectionReason}
                        </div>
                      ) : null}
                    </div>
                    <StatusText status={s.status} />
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function MyActivePagesView() {
  const { userProfile, myPages, settings, setUserView } = useApp();
  const paymentRequired = isPlanPaymentRequired(settings);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | FacebookPageStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | FacebookLinkCategory>('ALL');

  const filtered = useMemo(() => {
    return myPages.filter((p) => {
      const cat = p.linkCategory || 'facebook_page';
      if (categoryFilter !== 'ALL' && cat !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          p.rawUrl.toLowerCase().includes(q) ||
          p.normalizedUrl.toLowerCase().includes(q) ||
          String(p.slotIndex).includes(q)
        );
      }
      return true;
    });
  }, [myPages, searchQuery, statusFilter, categoryFilter]);

  const pagesCount = myPages.filter((p) => (p.linkCategory || 'facebook_page') === 'facebook_page').length;
  const idsCount = myPages.filter((p) => p.linkCategory === 'facebook_id').length;
  const oldIdsCount = myPages.filter((p) => p.linkCategory === 'old_facebook_id').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Submitted Pages &amp; IDs
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Individual status tracking across your Facebook Pages, Facebook ID, and Old Facebook ID submissions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setUserView(paymentRequired ? 'work-plans' : 'dashboard')}
          className="px-4 py-2 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-lg transition-colors whitespace-nowrap"
        >
          Manage &amp; Upload Links
        </button>
      </div>

      {/* Section Category Filter */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'ALL' as const, label: `All Links (${myPages.length})` },
            { id: 'facebook_page' as const, label: `Facebook Pages (${pagesCount}/${MAX_LINKS_PER_SECTION})` },
            { id: 'facebook_id' as const, label: `Facebook ID (${idsCount}/${MAX_LINKS_PER_SECTION})` },
            { id: 'old_facebook_id' as const, label: `Old Facebook ID (${oldIdsCount}/${MAX_LINKS_PER_SECTION})` },
          ] as const
        ).map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategoryFilter(c.id)}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors ${
              categoryFilter === c.id
                ? 'bg-indigo-700 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by slot or Facebook URL..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
              statusFilter === 'ALL'
                ? 'bg-violet-700 text-white'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({myPages.length})
          </button>
          {ALL_PAGE_STATUSES.map((st) => {
            const cnt = myPages.filter((p) => p.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                  statusFilter === st
                    ? 'bg-violet-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {st} ({cnt})
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No Links Match This Filter"
          description={
            paymentRequired
              ? 'Submit your unique Facebook Page or Facebook ID links inside Dashboard or Work Plans to track approval status here.'
              : 'Submit your unique Facebook Page or Facebook ID links inside your Dashboard to track approval status here.'
          }
          actionLabel={paymentRequired ? 'Open Work Plans' : 'Open Dashboard'}
          onAction={() => setUserView(paymentRequired ? 'work-plans' : 'dashboard')}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Slot</th>
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4">Facebook Link</th>
                  <th className="py-3 px-4">Amount &amp; Status</th>
                  <th className="py-3 px-4 text-right">Approved Tasks</th>
                  <th className="py-3 px-4">Last Work Date</th>
                  <th className="py-3 px-4">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((p) => {
                  const meta = getLinkCategoryMeta(p.linkCategory);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-700">
                        {meta.slotPrefix} #{String(p.slotIndex).padStart(3, '0')}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                            meta.category === 'facebook_id'
                              ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                              : meta.category === 'old_facebook_id'
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200'
                          }`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <a
                          href={p.rawUrl.startsWith('http') ? p.rawUrl : `https://${p.rawUrl}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-violet-700 hover:underline block truncate"
                        >
                          {p.normalizedUrl}
                        </a>
                        {p.rejectionReason ? (
                          <div className="mt-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-0.5">
                            Rejected Reason: {p.rejectionReason}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4">
                        <LinkAmountStatus
                          amount={getPerLinkAmount(
                            settings,
                            userProfile,
                            p.linkCategory || 'facebook_page',
                          )}
                          status={p.status}
                          compact
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {p.totalApprovedTasks || 0}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{p.lastWorkDate || '—'}</td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {formatTimestamp(p.updatedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
