import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, IndianRupee, Share2, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatINR,
  formatTimestamp,
  getAffiliateCommissionPercent,
  getPerApprovedPageCommission,
  getPerLinkAmount,
  getReferralShareUrl,
  isPlanPaymentRequired,
} from '../../lib/utils';
import { EmptyState, StatusText } from '../CommonUI';

export function AffiliateProgramView({ focusReferrals = false }: { focusReferrals?: boolean }) {
  const { userProfile, wallet, settings, myReferrals, myCommissions, pushToast } = useApp();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Per-referred-user actual commission credited map (ensures exact earning per user even if aggregate lags)
  const commissionByReferredUid = useMemo(() => {
    const map = new Map<string, number>();
    myCommissions.forEach((c) => {
      map.set(c.referredUid, (map.get(c.referredUid) || 0) + c.amount);
    });
    return map;
  }, [myCommissions]);

  if (!userProfile) return null;

  const paymentRequired = isPlanPaymentRequired(settings);
  const referralLink = getReferralShareUrl(userProfile.referralCode);
  const perLinkRate = getPerLinkAmount(settings);
  const affiliatePct = getAffiliateCommissionPercent(settings);
  const perApprovedPageComm = getPerApprovedPageCommission(settings);
  const totalReferrals = myReferrals.length;
  const activeReferrals = myReferrals.filter((r) => r.status === 'active').length;
  const totalAffiliateEarned = Math.max(
    wallet?.totalAffiliateIncome || 0,
    myCommissions.reduce((acc, c) => acc + c.amount, 0),
    myReferrals.reduce((acc, r) => acc + (r.totalCommissionEarned || 0), 0),
  );
  const lastWeekEarned = myReferrals.reduce((acc, r) => acc + (r.lastWeekCommission || 0), 0);

  const safeCopyText = async (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch {
      // Fallback below
    }
    const ta = document.createElement('textarea');
    ta.value = text;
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
  };

  const copyLink = () => {
    void safeCopyText(referralLink);
    setCopiedLink(true);
    pushToast('success', 'Referral Link Copied!', 'Share it on WhatsApp or Facebook.');
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const copyCode = () => {
    void safeCopyText(userProfile.referralCode);
    setCopiedCode(true);
    pushToast('success', 'Referral Code Copied!', userProfile.referralCode);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const shareText = `Join Facebook Earner and earn weekly income managing Facebook Pages! Join using my referral link: ${referralLink}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(referralLink)}`;

  return (
    <div className="space-y-6">
      {/* Vibrant Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 p-4 sm:p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-white/90">
            {focusReferrals ? <Users className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            <span>{focusReferrals ? 'My Downline & Per-User Earnings' : 'Affiliate Program'}</span>
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight">
            {focusReferrals ? 'My Referrals' : 'Affiliate / Refer & Earn'}
          </h1>
          <p className="text-xs sm:text-sm text-white/90 max-w-2xl">
            {focusReferrals
              ? 'Yahan dekhein aapke neeche kon-kon se users jude hain aur unke jitne pages approve hue hain uske hisaab se aapko kitna affiliate commission mila hai.'
              : `Apna referral link share karein — aapke referred user ke jitne pages Admin approve karega, har approved page par aapko ${affiliatePct}% (${formatINR(perApprovedPageComm)} / approved page) direct affiliate commission milega.`}
          </p>
        </div>
        <div className="shrink-0 bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-4 sm:px-5 py-3 text-left sm:text-right">
          <div className="text-[11px] font-semibold text-white/85">Total Affiliate Earning</div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-0.5">
            {formatINR(totalAffiliateEarned)}
          </div>
        </div>
      </div>

      {/* Simple 3-KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border-2 border-blue-100 rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] sm:text-xs font-bold text-blue-700">Users Joined</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 mt-1">
            {totalReferrals}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-1">
            Active: <span className="font-bold text-emerald-700">{activeReferrals}</span> · Pending:{' '}
            <span className="font-bold text-slate-700">{totalReferrals - activeReferrals}</span>
          </div>
        </div>

        <div className="bg-white border-2 border-pink-100 rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] sm:text-xs font-bold text-pink-700">Last Week Earned</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-pink-600 mt-1">
            {formatINR(lastWeekEarned)}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-1">Latest verified cycle</div>
        </div>

        <div className="col-span-2 sm:col-span-1 bg-white border-2 border-rose-100 rounded-2xl p-4 sm:p-5">
          <div className="text-[11px] sm:text-xs font-bold text-rose-700">Total Paid Affiliate Earning</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
            {formatINR(totalAffiliateEarned)}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-500 mt-1">
            {myCommissions.length} commission credit(s) in Wallet
          </div>
        </div>
      </div>

      {/* Share Referral Link Card */}
      <div className="bg-white border-2 border-blue-100 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Your Referral Link &amp; Code</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Share this link so new users automatically join under your account.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500">Code:</span>
            <span className="text-sm font-mono font-extrabold text-pink-700 bg-pink-50 border border-pink-200 rounded-xl px-3.5 py-1.5">
              {userProfile.referralCode}
            </span>
            <button
              type="button"
              onClick={copyCode}
              className="p-2 text-blue-700 hover:bg-blue-50 border border-blue-200 rounded-xl transition-colors"
              title="Copy Referral Code"
            >
              {copiedCode ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            readOnly
            value={referralLink}
            className="flex-1 min-h-[44px] px-3.5 py-2.5 text-xs font-mono bg-blue-50/50 border border-blue-200 rounded-xl text-slate-800"
          />
          <button
            type="button"
            onClick={copyLink}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-extrabold text-white bg-gradient-to-r from-blue-600 to-pink-600 hover:from-blue-700 hover:to-pink-700 rounded-xl shadow-xs whitespace-nowrap"
          >
            {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copiedLink ? 'Copied!' : 'Copy Link'}
          </button>
          <div className="grid grid-cols-2 sm:flex gap-2.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-extrabold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            <a
              href={facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-extrabold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl whitespace-nowrap"
            >
              Facebook
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>

      {/* Commission Rates (Shown on Affiliate View) */}
      {!focusReferrals ? (
        <div className="bg-white border-2 border-pink-100 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Per Approved Page Affiliate Commission
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Aapke referred user ke jitne pages Admin approve karega, usi hisaab se har approved
                page par direct commission Wallet me credit hoga.
              </p>
            </div>
            <IndianRupee className="w-5 h-5 text-pink-600" />
          </div>
          <div className="rounded-2xl border border-fuchsia-200 overflow-hidden bg-gradient-to-r from-blue-50/50 via-fuchsia-50/50 to-rose-50/50">
            <div className="bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 px-5 py-2.5 text-white text-xs font-extrabold">
              Direct Per-Page Approval Commission Rate
            </div>
            <div className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-3xl font-extrabold font-mono tabular-nums text-slate-900">
                  {affiliatePct}%
                  <span className="text-xs font-sans font-medium text-slate-500">
                    {' '}
                    per approved page
                  </span>
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  {affiliatePct}% of {formatINR(perLinkRate)} per-link rate ={' '}
                  <span className="font-mono font-bold text-emerald-700">
                    {formatINR(perApprovedPageComm)}
                  </span>{' '}
                  credited automatically on every approved page
                </div>
              </div>
              <div className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                {formatINR(perApprovedPageComm)} / approved page
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Exact Per-User Joined List & Earning From Each User */}
      <div className="bg-white border-2 border-blue-100 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-6 py-4 bg-gradient-to-r from-blue-50 via-pink-50 to-rose-50 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Users Joined Under You &amp; Earning Per User ({myReferrals.length})
            </h2>
            <p className="text-xs text-slate-600">
              {paymentRequired
                ? 'Har user ka naam, plan, active pages, aur us user se mila total affiliate commission.'
                : 'Har user ka naam, active pages, aur us user se mila total affiliate commission.'}
            </p>
          </div>
        </div>

        {myReferrals.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Abhi Koi User Join Nahi Hua Hai"
              description="Upar apna referral link copy karke WhatsApp ya Facebook par share karein. Jaise hi koi join karega, uska naam aur usse hone wali affiliate earning yahan dikhne lagegi."
              actionLabel="Copy Referral Link"
              onAction={copyLink}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                  <th className="py-3 px-4">Joined User</th>
                  {paymentRequired ? <th className="py-3 px-4">Plan</th> : null}
                  <th className="py-3 px-4 text-right">Active Pages</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Last Week Earning</th>
                  <th className="py-3 px-4 text-right">Total Earning From User</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myReferrals.map((r) => {
                  const earnedFromUser = Math.max(
                    r.totalCommissionEarned || 0,
                    commissionByReferredUid.get(r.referredUid) || 0,
                  );
                  return (
                    <tr key={r.id} className="hover:bg-blue-50/30">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{r.referredName}</div>
                        <div className="font-mono text-[11px] text-blue-700">{r.referredCode}</div>
                      </td>
                      {paymentRequired ? (
                        <td className="py-3.5 px-4 font-mono font-semibold text-slate-700">
                          {r.referredPlanPages ? `${r.referredPlanPages} Pages` : 'Not selected'}
                        </td>
                      ) : null}
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                        {r.activePagesCount || 0}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusText status={r.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatINR(r.lastWeekCommission || 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-extrabold text-pink-600 text-sm">
                        {formatINR(earnedFromUser)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Commission Credit History */}
      {myCommissions.length > 0 ? (
        <div className="bg-white border border-blue-100 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-extrabold text-slate-900">
              Affiliate Commission Payout History ({myCommissions.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600">
                  <th className="py-3 px-4">Week</th>
                  <th className="py-3 px-4">From User</th>
                  <th className="py-3 px-4 text-right">Active Pages</th>
                  <th className="py-3 px-4 text-right">Earned</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myCommissions.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">{c.weekKey}</td>
                    <td className="py-3 px-4 font-semibold text-slate-800">
                      {c.referredName || c.referredUid}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {c.verifiedActivePages}{' '}
                      {c.verifiedActivePages === 1 ? 'Approved Page' : 'Approved Pages'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-extrabold text-emerald-700">
                      +{formatINR(c.amount)}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{formatTimestamp(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
