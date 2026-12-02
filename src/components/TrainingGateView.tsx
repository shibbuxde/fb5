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
import { submitTrainingPayment } from '../lib/firestoreService';
import { compressImageToDataUrl, formatINR, formatTimestamp } from '../lib/utils';
import { DefaultPaymentQrSvg, StatusText } from './CommonUI';

/**
 * Dedicated Payment Page — opens directly when user clicks the Payment button.
 * Displays live Admin UPI QR Code, UPI ID copy, UTR input, receipt upload, and payment history.
 */
export function PaymentPageView() {
  const { userProfile, settings, trainingPurchases, pushToast, setUserView } = useApp();
  const [utrNumber, setUtrNumber] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  if (!userProfile) return null;

  const isVerified = userProfile.trainingVerified;
  const latestPurchase = trainingPurchases[0] || null;
  const isPending =
    !isVerified && (userProfile.trainingStatus === 'pending' || latestPurchase?.status === 'pending');

  const handleCopyUpi = () => {
    navigator.clipboard.writeText(settings.paymentUpiId || 'facebookearner@upi');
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
    if (utrNumber.trim().length < 4) {
      setError('Please enter a valid 12-digit UPI UTR / Transaction Reference Number.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await submitTrainingPayment(userProfile, settings.trainingPrice, utrNumber.trim(), receiptUrl);
      setUtrNumber('');
      setReceiptUrl('');
      pushToast(
        'success',
        'Payment Submitted!',
        'Admin will verify your UTR and activate your account shortly.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Vibrant Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-600 via-pink-600 to-rose-600 p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-white/90">
            <CreditCard className="w-4 h-4" />
            <span>Official UPI Payment Page</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Complete Your Payment ({formatINR(settings.trainingPrice)})
          </h1>
          <p className="text-xs sm:text-sm text-white/90 max-w-2xl">
            Scan the QR code below using PhonePe, Google Pay, or Paytm, pay{' '}
            <span className="font-mono font-bold">{formatINR(settings.trainingPrice)}</span>, and
            submit your UTR number to activate 50 / 100 / 150 Page Management &amp; Training Videos.
          </p>
        </div>
        <div className="shrink-0 bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-4 py-3 text-center">
          <div className="text-[11px] font-semibold text-white/85">Payment Status</div>
          <div className="text-sm font-extrabold mt-0.5">
            {isVerified ? 'Verified & Active' : isPending ? 'Pending Approval' : 'Not Paid Yet'}
          </div>
        </div>
      </div>

      {isVerified ? (
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-emerald-950">
                Your Payment is Verified — Lifetime Access Unlocked!
              </div>
              <p className="text-xs text-emerald-800 mt-0.5">
                You can now select 50, 100, or 150 Page Management on Dashboard, submit Facebook
                page links, and watch all Training Videos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUserView('dashboard')}
            className="px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl whitespace-nowrap shrink-0"
          >
            Go to Dashboard →
          </button>
        </div>
      ) : null}

      {/* Main 2-Column QR + UTR Submission Split */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live UPI QR Code Card */}
        <div className="lg:col-span-5 bg-white border-2 border-blue-100 rounded-2xl p-6 shadow-xs flex flex-col items-center text-center space-y-4">
          <div className="text-sm font-extrabold text-slate-900">Scan QR Code to Pay</div>

          <div className="p-3 bg-gradient-to-br from-blue-50 via-pink-50 to-rose-50 border-2 border-pink-200 rounded-2xl">
            {settings.paymentQrImageUrl ? (
              <img
                src={settings.paymentQrImageUrl}
                alt="Official UPI Payment QR Code"
                referrerPolicy="no-referrer"
                className="w-56 h-56 object-contain bg-white rounded-xl p-1"
              />
            ) : (
              <DefaultPaymentQrSvg className="w-56 h-56" />
            )}
          </div>

          <div className="w-full bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-2">
            <div className="text-xs font-semibold text-blue-800">Payable Amount</div>
            <div className="text-3xl font-extrabold font-mono tabular-nums text-blue-700">
              {formatINR(settings.trainingPrice)}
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

        {/* Right: Submit UTR Form + Payment History */}
        <div className="lg:col-span-7 space-y-6">
          <form
            onSubmit={handleSubmit}
            className="bg-white border-2 border-pink-100 rounded-2xl p-6 shadow-xs space-y-4"
          >
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Submit Payment Proof (UTR / Reference)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                After paying {formatINR(settings.trainingPrice)} via UPI, enter your 12-digit UTR
                number below for quick Admin verification.
              </p>
            </div>

            {isPending ? (
              <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <div className="font-bold">Payment Already Under Review</div>
                  <div className="mt-0.5">
                    UTR <span className="font-mono font-bold">{latestPurchase?.utrNumber}</span> is
                    queued for Admin verification. You will be unlocked right after approval.
                  </div>
                </div>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                UPI UTR / Transaction Reference Number *
              </label>
              <input
                type="text"
                required
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value)}
                placeholder="e.g., 421983746512"
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-600"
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
                <input type="file" accept="image/*" onChange={handleReceiptFile} className="hidden" />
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

            {error ? (
              <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || isVerified}
              className="w-full py-3 text-sm font-extrabold text-white bg-gradient-to-r from-blue-600 via-pink-600 to-rose-600 hover:from-blue-700 hover:via-pink-700 hover:to-rose-700 disabled:opacity-50 rounded-xl shadow-sm transition-all"
            >
              {isVerified
                ? 'Payment Already Verified'
                : submitting
                  ? 'Submitting Payment...'
                  : `Submit ${formatINR(settings.trainingPrice)} Payment`}
            </button>
          </form>

          {/* Payment History */}
          <div className="bg-white border border-blue-100 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">Your Payment History</h2>
              <ShieldCheck className="w-4 h-4 text-blue-600" />
            </div>
            {trainingPurchases.length === 0 ? (
              <p className="text-xs text-slate-500">
                No payments submitted yet. Pay using the QR code above and enter your UTR.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {trainingPurchases.map((p) => (
                  <div key={p.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {formatINR(p.amount)}
                      </span>
                      <StatusText
                        status={
                          p.status === 'verified'
                            ? 'Verified'
                            : p.status === 'rejected'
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

  const isVerified = userProfile.trainingVerified;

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
            Pay {formatINR(settings.trainingPrice)} to Unlock Videos
          </button>
        ) : (
          <div className="px-4 py-2 bg-white/15 border border-white/25 rounded-xl text-xs font-bold whitespace-nowrap shrink-0">
            All Videos Unlocked
          </div>
        )}
      </div>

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
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-pink-600 hover:from-blue-700 hover:to-pink-700 rounded-xl transition-all"
              >
                <PlayCircle className="w-4 h-4" />
                Watch Training Video
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setUserView('payment')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors"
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
