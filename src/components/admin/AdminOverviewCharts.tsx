import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatINR } from '../../lib/utils';
import type { AdminDataset } from './useAdminData';

function toMillis(ts?: { toMillis?: () => number } | null): number {
  if (!ts || typeof ts.toMillis !== 'function') return 0;
  try {
    return ts.toMillis();
  } catch {
    return 0;
  }
}

function getDateKeyFromMs(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getLast7Days(): { key: string; label: string }[] {
  const days: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = getDateKeyFromMs(d.getTime());
    const label =
      i === 0
        ? 'Today'
        : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    days.push({ key, label });
  }
  return days;
}

export function AdminOverviewCharts({
  data,
  onNavigate,
}: {
  data: AdminDataset;
  onNavigate: (view: 'work' | 'wallet-payouts' | 'training') => void;
}) {
  // 1. 7-Day Activity Trend (Users, FB Pages Submitted, Daily Video Proofs)
  const activityTrend = useMemo(() => {
    const days = getLast7Days();
    const map = new Map(
      days.map((d) => [d.key, { label: d.label, users: 0, pages: 0, proofs: 0 }]),
    );

    data.users.forEach((u) => {
      const ms = toMillis(u.createdAt);
      if (!ms) return;
      const bucket = map.get(getDateKeyFromMs(ms));
      if (bucket) bucket.users += 1;
    });

    data.facebookPages.forEach((p) => {
      const ms = toMillis(p.createdAt);
      if (!ms) return;
      const bucket = map.get(getDateKeyFromMs(ms));
      if (bucket) bucket.pages += 1;
    });

    data.dailySubmissions.forEach((s) => {
      const key = s.workDate || (toMillis(s.createdAt) ? getDateKeyFromMs(toMillis(s.createdAt)) : '');
      const bucket = key ? map.get(key) : undefined;
      if (bucket) bucket.proofs += 1;
    });

    return days.map((d) => map.get(d.key)!);
  }, [data.users, data.facebookPages, data.dailySubmissions]);

  // 2. Facebook Page Health Donut
  const pageHealth = useMemo(() => {
    const active = data.facebookPages.filter(
      (p) => p.status === 'Work Active' || p.status === 'Approved',
    ).length;
    const pending = data.facebookPages.filter((p) => p.status === 'Pending Approval').length;
    const inactive = data.facebookPages.filter(
      (p) =>
        p.status === 'Rejected' ||
        p.status === 'Page Deactivated' ||
        p.status === 'Work Discontinued' ||
        p.status === 'Work Paused',
    ).length;

    return {
      total: data.facebookPages.length,
      slices: [
        { name: 'Active', value: active, color: '#10b981' },
        { name: 'Pending', value: pending, color: '#f59e0b' },
        { name: 'Inactive / Rejected', value: inactive, color: '#f43f5e' },
      ],
    };
  }, [data.facebookPages]);

  // 3. Financial Overview Bar Chart
  const financeBars = useMemo(() => {
    const walletBal = data.wallets.reduce((s, w) => s + w.availableBalance, 0);
    const salaryCredited = data.weeklySalaries.reduce((s, sal) => s + sal.amount, 0);
    const affiliateCredited = data.weeklyCommissions.reduce((s, c) => s + c.amount, 0);
    const payoutsDone = data.withdrawalRequests
      .filter((w) => w.status === 'Paid')
      .reduce((s, w) => s + w.amount, 0);

    return [
      { name: 'Wallets', amount: Math.round(walletBal), color: '#6d28d9' },
      { name: 'Salaries', amount: Math.round(salaryCredited), color: '#2563eb' },
      { name: 'Affiliate', amount: Math.round(affiliateCredited), color: '#0d9488' },
      { name: 'Paid Out', amount: Math.round(payoutsDone), color: '#16a34a' },
    ];
  }, [data.wallets, data.weeklySalaries, data.weeklyCommissions, data.withdrawalRequests]);

  // 4. Work Plans Distribution + Creator Funnel
  const planBars = useMemo(() => {
    const approved = data.planPurchases.filter((p) => p.paymentStatus === 'approved');
    return [
      {
        name: '50 Pages',
        creators: approved.filter((p) => p.planPages === 50).length,
        color: '#8b5cf6',
      },
      {
        name: '100 Pages',
        creators: approved.filter((p) => p.planPages === 100).length,
        color: '#6d28d9',
      },
      {
        name: '150 Pages',
        creators: approved.filter((p) => p.planPages === 150).length,
        color: '#4c1d95',
      },
    ];
  }, [data.planPurchases]);

  const funnel = useMemo(() => {
    const registered = data.users.length;
    const verified = data.users.filter((u) => u.trainingVerified).length;
    const enrolled = data.users.filter((u) => (u.activePlanPages || 0) > 0).length;
    const verifiedPct = registered > 0 ? Math.round((verified / registered) * 100) : 0;
    const enrolledPct = registered > 0 ? Math.round((enrolled / registered) * 100) : 0;
    return { registered, verified, enrolled, verifiedPct, enrolledPct };
  }, [data.users]);

  const pieData =
    pageHealth.total > 0
      ? pageHealth.slices.filter((s) => s.value > 0)
      : [{ name: 'No Pages Yet', value: 1, color: '#e2e8f0' }];

  return (
    <div className="space-y-5">
      {/* Row 1: 7-Day Activity Trend (8 cols) + Page Health Donut (4 cols) */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Last 7 Days Activity</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily new signups, Facebook page submissions, and video proofs.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-violet-700" />
                Signups
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                FB Pages
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                Video Proofs
              </span>
            </div>
          </div>

          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradUsers" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6d28d9" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#6d28d9" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradPages" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradProofs" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#e2e8f0',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="users"
                  name="Signups"
                  stroke="#6d28d9"
                  strokeWidth={2}
                  fill="url(#gradUsers)"
                />
                <Area
                  type="monotone"
                  dataKey="pages"
                  name="FB Pages"
                  stroke="#2563eb"
                  strokeWidth={2}
                  fill="url(#gradPages)"
                />
                <Area
                  type="monotone"
                  dataKey="proofs"
                  name="Video Proofs"
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#gradProofs)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Facebook Page Status Donut */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Facebook Pages Status</h2>
              <p className="text-xs text-slate-500 mt-0.5">Active vs pending vs inactive pages</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('work')}
              className="text-xs font-semibold text-violet-700 hover:underline whitespace-nowrap"
            >
              Review
            </button>
          </div>

          <div className="relative h-[170px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={74}
                  paddingAngle={pageHealth.total > 0 ? 2 : 0}
                  stroke="none"
                >
                  {pieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                {pageHealth.total > 0 ? (
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                    }}
                  />
                ) : null}
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {pageHealth.total}
              </span>
              <span className="text-[11px] text-slate-500">Total Pages</span>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
            {pageHealth.slices.map((s) => {
              const pct = pageHealth.total > 0 ? Math.round((s.value / pageHealth.total) * 100) : 0;
              return (
                <div key={s.name} className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-600">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.name}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {s.value}{' '}
                    <span className="text-slate-400 font-normal">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Money & Payouts Chart (6 cols) + Work Plans & Creator Funnel (6 cols) */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Money &amp; Payout Overview (₹)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare user wallet balances, credited salaries, affiliate payouts, and withdrawals.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('wallet-payouts')}
              className="text-xs font-semibold text-violet-700 hover:underline whitespace-nowrap"
            >
              Payouts
            </button>
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financeBars} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatINR(Number(value) || 0), 'Amount']}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#e2e8f0',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {financeBars.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Work Plans Breakdown + Creator Onboarding Funnel */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Work Plans &amp; Creator Funnel
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                How many users completed training and which work plan they chose.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('training')}
              className="text-xs font-semibold text-violet-700 hover:underline whitespace-nowrap"
            >
              Users
            </button>
          </div>

          {/* Clean 3-Stage Creator Conversion Progress Bars */}
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">1. Registered Users</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {funnel.registered} (100%)
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-slate-800 rounded-full"
                  style={{ width: funnel.registered > 0 ? '100%' : '0%' }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">2. Training Verified</span>
                <span className="font-mono tabular-nums font-bold text-violet-700">
                  {funnel.verified} ({funnel.verifiedPct}%)
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-violet-700 rounded-full transition-all"
                  style={{ width: `${funnel.verifiedPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">3. Enrolled in a Work Plan</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700">
                  {funnel.enrolled} ({funnel.enrolledPct}%)
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all"
                  style={{ width: `${funnel.enrolledPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Active Plans Mini Bar Chart */}
          <div className="pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Active Creators by Plan Size
            </div>
            <div className="h-[115px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={planBars} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [Number(value) || 0, 'Active Creators']}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="creators" radius={[5, 5, 0, 0]} maxBarSize={42}>
                    {planBars.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
