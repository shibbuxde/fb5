import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Lock,
  PlayCircle,
  ShieldCheck,
  Upload,
  Video,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { enrollWorkPlan } from '../lib/firestoreService';
import {
  compressImageToDataUrl,
  copyTextToClipboard,
  formatINR,
  formatTimestamp,
  getPerLinkAmount,
  getSinglePlanConfig,
  isPlanPaymentRequired,
} from '../lib/utils';
import { DefaultPaymentQrSvg, StatusText } from './CommonUI';
import { TelegramSupportCards } from './user/ProfileAndSupportView';

/**
 * Single Unlimited Links Work Plan Payment Page:
 * User signs up -> Pays ONCE for the Unlimited Links Work Plan ->
 * Admin verifies payment -> Unlimited Facebook Page Links & Training Videos unlock automatically (NO extra fees).
 */
export function PaymentPageView() {
  const {
    userProfile,
    settings,
    planPurchases,
    pushToast,
    setUserView,
  } = useApp();

  const [utrNumber, setUtrNumber] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  if (!userProfile) return null;

  const approvedPlan = planPurchases.find((p) => p.paymentStatus === 'approved') || null;
  const pendingPlan = planPurchases.find((p) => p.paymentStatus === 'pending') || null;
  const isVerified = Boolean(approvedPlan);
  const isPending = !isVerified && Boolean(pendingPlan);

  const singlePlan = getSinglePlanConfig(settings);
  const perLinkRate = getPerLinkAmount(settings, userProfile);
  const payableAmount = singlePlan.price;
  const isFreePlan = payableAmount <= 0;

  const handleCopyUpi = () => {
    void copyTextToClipboard(settings.paymentUpiId || 'facebookearner@upi');
    setCopiedUpi(true);
    pushToast('success', 'UPI ID Copied', settings.paymentUpiId || 'facebookearner@upi');
    window.setTimeout(() => setCopiedUpi(false), 1800);
  };

  const handleReceiptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 720, 0.72);
      setReceiptUrl(dataUrl);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read receipt image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFreePlan && utrNumber.trim().length < 4) {
      setError('Please enter a valid 12-digit UPI UTR / Transaction Reference Number.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await enrollWorkPlan(
        userProfile,
        settings,
        50,
        isFreePlan ? '' : utrNumber.trim(),
        isFreePlan ? '' : receiptUrl,
      );
      setUtrNumber('');
      setReceiptUrl('');
      if (isFreePlan) {
        pushToast(
          'success',
          'Unlimited Links Plan Activated!',
          'Now submit unlimited Facebook Page links on your Dashboard to start work.',
        );
        setUserView('dashboard');
      } else {
        pushToast(
          'success',
          'Plan Payment Submitted!',
          'Admin will verify your UTR and unlock unlimited Facebook Page link submissions shortly.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Vibrant Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-white/90">
            <CreditCard className="w-4 h-4" />
            <span>{singlePlan.card.badgeText}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {isVerified
              ? `${singlePlan.card.planTitle} — Active`
              : `${singlePlan.card.planTitle} (${payableAmount > 0 ? formatINR(payableAmount) : singlePlan.card.feeCardFreeText})`}
          </h1>
          <p className="text-xs sm:text-sm text-white/90 max-w-2xl">
            Sirf ek hi plan hai — one-time payment karein aur Admin verification ke baad unlimited
            unique Facebook Page links submit karke apna kaam start karein. Koi extra fee nahi.
          </p>
        </div>
        <div className="shrink-0 bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-4 py-3 text-center">
          <div className="text-[11px] font-semibold text-white/85">Plan Payment Status</div>
          <div className="text-sm font-extrabold mt-0.5">
            {isVerified
              ? 'Verified & Active'
              : isPending
                ? singlePlan.card.pendingBadgeText
                : 'Pay Once & Unlock'}
          </div>
        </div>
      </div>

      {isVerified && approvedPlan ? (
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-emerald-950">
                Payment Verified — {singlePlan.card.planTitle} is Active!
              </div>
              <p className="text-xs text-emerald-800 mt-0.5">
                Aapki payment verify ho chuki hai. Ab Dashboard par jaakar jitne chahein utne unique
                Facebook Page links submit karein aur apna kaam start karein. Koi extra payment nahi
                karna hai.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUserView('dashboard')}
            className="px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:brightness-110 rounded-xl whitespace-nowrap shrink-0"
          >
            Submit Links →
          </button>
        </div>
      ) : null}

      {/* Single Plan Highlights Strip */}
      <div className="bg-white border border-indigo-100 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5 text-xs">
          <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3 sm:p-3.5">
            <div className="text-[11px] sm:text-xs text-slate-500 font-semibold">{singlePlan.card.feeCardLabel}</div>
            <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-indigo-700 mt-0.5">
              {payableAmount > 0 ? formatINR(payableAmount) : singlePlan.card.feeCardFreeText}
            </div>
          </div>
          <div className="rounded-xl bg-fuchsia-50/70 border border-fuchsia-100 p-3 sm:p-3.5">
            <div className="text-[11px] sm:text-xs text-slate-500 font-semibold">{singlePlan.card.linksCardLabel}</div>
            <div className="text-base sm:text-lg font-extrabold text-fuchsia-700 mt-0.5">
              {singlePlan.card.linksCardValue}
            </div>
          </div>
          <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 sm:p-3.5">
            <div className="text-[11px] sm:text-xs text-slate-500 font-semibold">{singlePlan.card.perLinkCardLabel}</div>
            <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-blue-700 mt-0.5">
              {formatINR(perLinkRate)}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3 sm:p-3.5">
            <div className="text-[11px] sm:text-xs text-slate-500 font-semibold">{singlePlan.card.affiliateCardLabel}</div>
            <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-0.5">
              {singlePlan.affiliateCommissionPercent}% ({formatINR(singlePlan.perApprovedPageCommission)}/pg)
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column QR + UTR Submission Split */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live UPI QR Code Card */}
        <div className="lg:col-span-5 bg-white border-2 border-blue-100 rounded-2xl p-6 shadow-xs flex flex-col items-center text-center space-y-4">
          <div className="text-sm font-extrabold text-slate-900">
            1. Scan QR Code to Activate Unlimited Links Plan
          </div>

          <div className="p-3 bg-gradient-to-br from-blue-50 via-pink-50 to-rose-50 border-2 border-pink-200 rounded-2xl">
            {settings.paymentQrImageUrl ? (
              <img
                src={settings.paymentQrImageUrl}
                alt="Official UPI Payment QR Code"
                referrerPolicy="no-referrer"
                className="w-48 h-48 sm:w-56 sm:h-56 object-contain bg-white rounded-xl p-1"
              />
            ) : (
              <DefaultPaymentQrSvg className="w-48 h-48 sm:w-56 sm:h-56" />
            )}
          </div>

          <div className="w-full bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-1.5">
            <div className="text-xs font-semibold text-blue-800">
              Total Payable (Unlimited Links Work Plan)
            </div>
            <div className="text-3xl font-extrabold font-mono tabular-nums text-blue-700">
              {payableAmount > 0 ? formatINR(payableAmount) : '₹0 (Free)'}
            </div>
            <div className="text-xs font-semibold text-slate-800">
              {settings.paymentMerchantName || 'Facebook Earner Operations'}
            </div>
          </div>

          <div className="w-full space-y-1.5">
            <div className="text-xs font-semibold text-slate-500">Official UPI ID</div>
            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
              <span className="text-xs font-mono font-bold text-slate-900 truncate">
                {settings.paymentUpiId || 'facebookearner@upi'}
              </span>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-white bg-pink-600 hover:bg-pink-700 rounded-lg shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedUpi ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">{settings.paymentInstructions}</p>
        </div>

        {/* Right: Submit UTR Form + Plan Payment History */}
        <div className="lg:col-span-7 space-y-6">
          <form
            onSubmit={handleSubmit}
            className="bg-white border-2 border-pink-100 rounded-2xl p-6 shadow-xs space-y-4"
          >
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                2. Submit Payment Proof (UTR / Reference)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {isFreePlan
                  ? 'This Unlimited Links Work Plan is currently free (₹0). Click below to activate immediately.'
                  : `Pay ${formatINR(payableAmount)} via UPI, then submit your 12-digit UTR below for Admin verification.`}
              </p>
            </div>

            {isPending && pendingPlan ? (
              <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <div className="font-bold">
                    Unlimited Links Plan Payment Under Verification
                  </div>
                  <div className="mt-0.5">
                    Amount <span className="font-mono font-bold">{formatINR(pendingPlan.planPrice)}</span> ·
                    UTR <span className="font-mono font-bold">{pendingPlan.utrNumber}</span> is
                    waiting for Admin verification. Verify hote hi aap unlimited links submit kar
                    sakenge.
                  </div>
                </div>
              </div>
            ) : null}

            {!isFreePlan ? (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    UPI UTR / Transaction Reference Number *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isVerified || isPending}
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="e.g., 421983746512"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-600 disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Payment Screenshot (Optional)
                  </label>
                  <label className="flex items-center justify-center gap-2 px-4 py-3.5 border-2 border-dashed border-blue-200 hover:border-pink-400 rounded-xl text-xs font-semibold text-blue-700 hover:text-pink-700 bg-blue-50/40 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4" />
                    <span>
                      {receiptUrl
                        ? 'Screenshot attached — click to change'
                        : 'Upload UPI Payment Screenshot (JPG / PNG)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isVerified || isPending}
                      onChange={handleReceiptFile}
                      className="hidden"
                    />
                  </label>
                  {receiptUrl ? (
                    <div className="mt-2.5 flex items-center gap-3">
                      <img
                        src={receiptUrl}
                        alt="Receipt preview"
                        className="w-16 h-16 object-cover rounded-xl border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => setReceiptUrl('')}
                        className="text-xs font-bold text-rose-700 hover:underline"
                      >
                        Remove screenshot
                      </button>
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}

            {error ? (
              <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || isVerified || isPending}
              className="w-full min-h-[48px] py-3 text-sm font-extrabold text-white bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 hover:brightness-110 disabled:opacity-50 rounded-xl shadow-sm transition-all"
            >
              {isVerified
                ? 'Unlimited Links Plan Verified & Active'
                : isPending
                  ? 'Waiting for Admin Verification...'
                  : submitting
                    ? 'Submitting...'
                    : isFreePlan
                      ? 'Activate Unlimited Links Plan (₹0)'
                      : `Submit Plan Payment (${formatINR(payableAmount)})`}
            </button>
          </form>

          {/* Plan Payment History */}
          <div className="bg-white border border-blue-100 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">Your Payment History</h2>
              <ShieldCheck className="w-4 h-4 text-blue-600" />
            </div>
            {planPurchases.length === 0 ? (
              <p className="text-xs text-slate-500">
                No payments submitted yet. Scan the QR code above, pay once, and submit your UTR to
                unlock unlimited Facebook Page links.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {planPurchases.map((p) => (
                  <div key={p.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        Unlimited Links Plan ·{' '}
                        <span className="font-mono tabular-nums text-indigo-700">
                          {formatINR(p.planPrice)}
                        </span>
                      </span>
                      <StatusText
                        status={
                          p.paymentStatus === 'approved'
                            ? 'Verified'
                            : p.paymentStatus === 'rejected'
                              ? 'Rejected'
                              : 'Pending Verification'
                        }
                      />
                    </div>
                    <div className="text-xs font-mono text-slate-600">UTR: {p.utrNumber}</div>
                    <div className="text-[11px] text-slate-400">
                      Submitted {formatTimestamp(p.createdAt)}
                    </div>
                    {p.adminNote ? (
                      <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        Admin Note: {p.adminNote}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Dedicated Training Video Section — shows all Training Video lessons & Daily Work Video instructions.
 */
export function TrainingVideoView() {
  const { userProfile, settings, dailyInstructions, setUserView } = useApp();

  if (!userProfile) return null;

  const paymentRequired = isPlanPaymentRequired(settings);
  const isVerified = !paymentRequired || userProfile.trainingVerified;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-rose-600 via-pink-600 to-blue-600 p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-white/90">
            <PlayCircle className="w-4 h-4" />
            <span>Official Training Videos</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {settings.trainingTitle}
          </h1>
          <p className="text-xs sm:text-sm text-white/90 max-w-2xl">
            Watch step-by-step Facebook Page training videos and daily work guidelines to earn
            consistently.
          </p>
        </div>
        {!isVerified ? (
          <button
            type="button"
            onClick={() => setUserView('payment')}
            className="px-5 py-2.5 text-xs sm:text-sm font-extrabold text-rose-700 bg-white hover:bg-rose-50 rounded-xl shadow-sm whitespace-nowrap shrink-0"
          >
            Choose Plan &amp; Pay to Unlock Videos
          </button>
        ) : (
          <div className="px-4 py-2 bg-white/15 border border-white/25 rounded-xl text-xs font-bold whitespace-nowrap shrink-0">
            All Videos Unlocked
          </div>
        )}
      </div>

      {/* Work Material & Customer Support Telegram Cards */}
      <TelegramSupportCards compact />

      {/* Training Videos Grid */}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        {settings.trainingContentModules.map((mod, index) => (
          <div
            key={mod.id}
            className="bg-white border-2 border-blue-100 hover:border-pink-300 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs transition-colors"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-pink-600">
                  Video #{index + 1}
                </span>
                <span className="text-xs font-mono font-semibold text-blue-700">
                  {mod.duration}
                </span>
              </div>
              <h2 className="text-base font-extrabold text-slate-900 leading-snug">{mod.title}</h2>
              <p className="text-xs text-slate-600 leading-relaxed">{mod.summary}</p>
            </div>

            {isVerified ? (
              <a
                href={mod.videoUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-pink-600 hover:from-blue-700 hover:to-pink-700 rounded-xl transition-all"
              >
                <PlayCircle className="w-4 h-4" />
                Watch Training Video
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setUserView('payment')}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                Complete Payment to Watch
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Daily Admin Reference Videos & Work Rules */}
      <div className="bg-white border-2 border-blue-100 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Daily Work Videos &amp; Guidelines
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest reference videos and rules published by Admin.
            </p>
          </div>
          <Video className="w-5 h-5 text-pink-600" />
        </div>

        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 text-xs text-slate-700 whitespace-pre-line leading-relaxed">
          {settings.workInstructionsGlobal}
        </div>

        {dailyInstructions.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {dailyInstructions.map((ins) => (
              <div key={ins.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{ins.title}</span>
                    <span className="text-[11px] font-mono text-pink-600 font-semibold">
                      {ins.taskDate}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{ins.description}</p>
                </div>
                {ins.videoUrl ? (
                  <a
                    href={ins.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl whitespace-nowrap shrink-0"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    Watch Video
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// Keep backward-compatible export name
export function TrainingGateView() {
  return <PaymentPageView />;
}
