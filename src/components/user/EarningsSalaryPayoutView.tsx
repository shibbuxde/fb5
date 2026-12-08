import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatINR, formatTimestamp, getPerLinkAmount, isPlanPaymentRequired, round2 } from '../../lib/utils';
import { EmptyState, MetricCell } from '../CommonUI';

export function EarningsSalaryPayoutView({
  mode,
}: {
  mode: 'earnings' | 'monthly-salary' | 'weekly-payout';
}) {
  const { userProfile, settings, wallet, myPages, mySalaries, myCommissions, setUserView } =
    useApp();

  const [calcLinks, setCalcLinks] = useState(100);

  if (!userProfile) return null;

  const approvedLinksCount = myPages.filter(
    (p) => p.status === 'Work Active' || p.status === 'Approved',
  ).length;
  const perLinkRate = getPerLinkAmount(settings, userProfile);
  const paymentRequired = isPlanPaymentRequired(settings);
  const estimatedEarnings = round2(calcLinks * perLinkRate);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {mode === 'earnings'
            ? 'My Earnings Summary'
            : mode === 'monthly-salary'
              ? 'Earnings Rate & History'
              : 'Payout Summary'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Every approved link and referred creator approval credits earnings directly to your
          Available Wallet balance.
        </p>
      </div>

      {/* Financial Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCell
          label="Total Link & Salary Income"
          value={formatINR(wallet.totalSalaryIncome)}
          subtext={`${approvedLinksCount} approved links`}
          accent
        />
        <MetricCell
          label="Total Affiliate Income"
          value={formatINR(wallet.totalAffiliateIncome)}
          subtext={`${myCommissions.length} direct commission credits`}
        />
        <MetricCell
          label="Available Wallet Balance"
          value={formatINR(wallet.availableBalance)}
          subtext={`Withdrawn: ${formatINR(wallet.totalWithdrawn)}`}
        />
        <MetricCell
          label="Lifetime Verified Earnings"
          value={formatINR(wallet.lifetimeEarnings)}
          subtext={`Min Withdrawal: ${formatINR(settings.minWithdrawalLimit)}`}
        />
      </div>

      {/* Single Plan Rate Structure + Per-Link Earnings Calculator */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            {paymentRequired ? 'Unlimited Plan Rate Structure' : 'Per-Link Rate Structure'}
          </h2>
          <p className="text-xs text-slate-600">
            {paymentRequired
              ? 'Submit unique Facebook Page & Facebook ID links under our single work plan. Every approved link earns the live per-link rate with no minimum daily count required.'
              : 'Submit unique Facebook Page & Facebook ID links directly from your dashboard. Every approved link earns your live per-link rate with no minimum daily count required.'}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 font-semibold text-slate-600">
                  <th className="py-2.5 px-3">{paymentRequired ? 'Work Plan' : 'Submission Mode'}</th>
                  <th className="py-2.5 px-3 text-right">Link Limit</th>
                  <th className="py-2.5 px-3 text-right">Per-Link Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 px-3 font-semibold text-slate-900">
                    {paymentRequired ? 'Unlimited Links Work Plan' : 'Direct Link Submissions'}
                  </td>
                  <td className="py-3 px-3 text-right font-semibold text-fuchsia-700">Unlimited</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                    {formatINR(perLinkRate)} / Link
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              Verified wallet credits remain permanently saved and can be withdrawn anytime via Bank
              or UPI once your balance reaches {formatINR(settings.minWithdrawalLimit)}.
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Per-Link Earnings Calculator</h2>
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-600">Approved Links</span>
              <input
                type="number"
                min={0}
                max={10000}
                value={calcLinks}
                onChange={(e) => setCalcLinks(Math.max(0, Number(e.target.value) || 0))}
                className="w-24 px-2.5 py-1 text-right text-xs font-mono font-bold text-slate-900 border border-slate-300 rounded-md"
              />
            </div>
            <input
              type="range"
              min={0}
              max={600}
              value={Math.min(calcLinks, 600)}
              onChange={(e) => setCalcLinks(Number(e.target.value))}
              className="w-full accent-violet-700"
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Estimated Earnings</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-violet-700 mt-1">
              {formatINR(estimatedEarnings)}
            </div>
            <div className="text-[11px] font-mono text-slate-500 mt-1">
              {calcLinks} links × {formatINR(perLinkRate)} / link
            </div>
          </div>
        </div>
      </div>

      {/* Direct Credit History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Earnings Credit History</h2>
          <button
            type="button"
            onClick={() => setUserView('withdrawal')}
            className="text-xs font-semibold text-violet-700 hover:underline"
          >
            Go to Withdrawal →
          </button>
        </div>
        {mySalaries.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No Earnings Credits Yet"
              description="Once Admin approves your submitted Facebook links, your credited earnings will appear here and inside your Wallet."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4 text-right">Approved Links</th>
                  <th className="py-3 px-4 text-right">Amount Credited</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {mySalaries.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">{s.weekKey}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      {s.verifiedActivePages}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {formatINR(s.amount)}
                    </td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                      {formatTimestamp(s.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
