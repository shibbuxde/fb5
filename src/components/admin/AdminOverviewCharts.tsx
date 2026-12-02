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
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatINR } from '../../lib/utils';
import {
  computeAdminGmailAnalytics,
  DAILY_ACTIVE_PAGE_THRESHOLD,
  getDateKeyFromMs,
  toMillis,
} from './adminAnalytics';
import type { AdminDataset } from './useAdminData';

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
  onNavigate: (view: 'work' | 'wallet-payouts' | 'salary-affiliate') => void;
}) {
  const analytics = useMemo(() => computeAdminGmailAnalytics(data), [data]);

  // 1. 7-Day Daily Links Submitted + Active Users (>=50 pages/day) Trend
  const dailyTrend = useMemo(() => {
    const days = getLast7Days();
    const countsPerDayUser = new Map<string, Map<string, number>>();
    days.forEach((d) => countsPerDayUser.set(d.key, new Map()));

    const linksByDay = new Map<string, number>(days.map((d) => [d.key, 0]));

    data.facebookPages.forEach((pg) => {
      const ms = toMillis(pg.createdAt);
      if (!ms) return;
      const key = getDateKeyFromMs(ms);
      if (!linksByDay.has(key)) return;
      linksByDay.set(key, (linksByDay.get(key) || 0) + 1);
      const uMap = countsPerDayUser.get(key)!;
      uMap.set(pg.userId, (uMap.get(pg.userId) || 0) + 1);
    });

    return days.map((d) => {
      const uMap = countsPerDayUser.get(d.key)!;
      let active50 = 0;
      uMap.forEach((cnt) => {
        if (cnt >= DAILY_ACTIVE_PAGE_THRESHOLD) active50 += 1;
      });
      return {
        label: d.label,
        links: linksByDay.get(d.key) || 0,
        activeUsers: active50,
      };
    });
  }, [data.facebookPages]);

  // 2. Today's Active Users (>=50 pages today) vs Below 50 vs 0 Submitted Donut
  const activeDonut = useMemo(() => {
    const active50 = analytics.activeUsersToday.length;
    const partial = analytics.gmailRows.filter(
      (r) => r.todayCount > 0 && r.todayCount < DAILY_ACTIVE_PAGE_THRESHOLD,
    ).length;
    const zeroToday = analytics.gmailRows.filter((r) => r.todayCount === 0).length;
    return {
      total: analytics.gmailRows.length,
      slices: [
        { name: 'Active (50+ Today)', value: active50, color: '#7c3aed' },
        { name: 'Working (<50 Today)', value: partial, color: '#ec4899' },
        { name: '0 Submitted Today', value: zeroToday, color: '#e9d5ff' },
      ],
    };
  }, [analytics]);

  const pieData =
    activeDonut.total > 0
      ? activeDonut.slices.filter((s) => s.value > 0)
      : [{ name: 'No Users Yet', value: 1, color: '#f3e8ff' }];

  // 3. Top Submitting Gmails Today Bar Chart
  const topGmailsToday = useMemo(() => {
    return analytics.gmailRows.slice(0, 7).map((r) => {
      const shortEmail = r.email.includes('@') ? r.email.split('@')[0] : r.email;
      return {
        gmail: shortEmail.length > 14 ? `${shortEmail.slice(0, 13)}…` : shortEmail,
        fullGmail: r.email,
        today: r.todayCount,
        total: r.totalCount,
        isActive: r.isActiveToday,
      };
    });
  }, [analytics.gmailRows]);

  // 4. Payouts & Wallets Bar Chart (Violet-Pink palette)
  const financeBars = useMemo(() => {
    const walletBal = data.wallets.reduce((s, w) => s + w.availableBalance, 0);
    const salaryCredited = data.weeklySalaries.reduce((s, sal) => s + sal.amount, 0);
    const affiliateCredited = data.weeklyCommissions.reduce((s, c) => s + c.amount, 0);
    const payoutsDone = data.withdrawalRequests
      .filter((w) => w.status === 'Paid')
      .reduce((s, w) => s + w.amount, 0);

    return [
      { name: 'Wallets', amount: Math.round(walletBal), color: '#7c3aed' },
      { name: 'Salaries', amount: Math.round(salaryCredited), color: '#a855f7' },
      { name: 'Affiliate', amount: Math.round(affiliateCredited), color: '#ec4899' },
      { name: 'Paid Out', amount: Math.round(payoutsDone), color: '#db2777' },
    ];
  }, [data.wallets, data.weeklySalaries, data.weeklyCommissions, data.withdrawalRequests]);

  return (
    <div className="space-y-5">
      {/* Row 1: 7-Day Daily Submissions Trend (8 cols) + Active 50+ Today Donut (4 cols) */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 bg-white border-2 border-violet-100 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Last 7 Days Link Submissions &amp; Active Users (50+/day)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily total Facebook links submitted aur kitne users ne 50+ daily target complete kiya.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-violet-600" />
                Links Submitted
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-pink-500" />
                Active Users (50+)
              </span>
            </div>
          </div>

          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="vpGradLinks" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#7c3aed" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="vpGradActive" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ec4899" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#ec4899" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3e8ff" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#6b21a8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#6b21a8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#ddd6fe',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="links"
                  name="Links Submitted"
                  stroke="#7c3aed"
                  strokeWidth={2.5}
                  fill="url(#vpGradLinks)"
                />
                <Area
                  type="monotone"
                  dataKey="activeUsers"
                  name="Active Users (50+)"
                  stroke="#ec4899"
                  strokeWidth={2.5}
                  fill="url(#vpGradActive)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Active Users Today (>=50 pages) Donut */}
        <div className="lg:col-span-4 bg-white border-2 border-pink-100 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Today&apos;s Active Users (50+ Rule)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily 50+ pages = Active User
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('work')}
              className="text-xs font-bold text-pink-600 hover:underline whitespace-nowrap"
            >
              View Gmails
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
                  paddingAngle={activeDonut.total > 0 ? 3 : 0}
                  stroke="none"
                >
                  {pieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                {activeDonut.total > 0 ? (
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#fbcfe8',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                ) : null}
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-extrabold font-mono tabular-nums text-violet-700">
                {analytics.activeUsersToday.length}
              </span>
              <span className="text-[11px] font-semibold text-pink-600">Active (50+)</span>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-violet-100 text-xs">
            {activeDonut.slices.map((s) => {
              const pct =
                activeDonut.total > 0 ? Math.round((s.value / activeDonut.total) * 100) : 0;
              return (
                <div key={s.name} className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.name}
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {s.value} <span className="text-slate-400 font-normal">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Today's Submissions by Gmail Bar Chart (7 cols) + Money & Payouts (5 cols) */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 bg-white border-2 border-violet-100 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Today&apos;s Submitted Pages per Gmail
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Aaj kis Gmail ne kitne links submit kiye (dashed line = 50 active target).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('work')}
              className="text-xs font-bold text-violet-700 hover:underline whitespace-nowrap"
            >
              All Gmails →
            </button>
          </div>

          {topGmailsToday.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
              No Gmail users registered yet.
            </div>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topGmailsToday} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3e8ff" vertical={false} />
                  <XAxis
                    dataKey="gmail"
                    tick={{ fontSize: 11, fill: '#6b21a8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#6b21a8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine
                    y={DAILY_ACTIVE_PAGE_THRESHOLD}
                    stroke="#db2777"
                    strokeDasharray="4 4"
                    label={{
                      value: '50 Active Target',
                      position: 'insideTopRight',
                      fill: '#db2777',
                      fontSize: 10,
                    }}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [Number(value) || 0, 'Links Today']}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullGmail || 'Gmail'
                    }
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#ddd6fe',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="today" radius={[6, 6, 0, 0]} maxBarSize={44}>
                    {topGmailsToday.map((entry) => (
                      <Cell
                        key={entry.fullGmail}
                        fill={entry.isActive ? '#7c3aed' : '#ec4899'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Money & Payouts Overview (Violet-Pink) */}
        <div className="lg:col-span-5 bg-white border-2 border-pink-100 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Money &amp; Payouts (₹)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Wallets, salaries, affiliate commissions, and paid withdrawals.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('wallet-payouts')}
              className="text-xs font-bold text-pink-600 hover:underline whitespace-nowrap"
            >
              Payouts →
            </button>
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financeBars} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#fce7f3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#9d174d' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`
                  }
                  tick={{ fontSize: 11, fill: '#9d174d' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatINR(Number(value) || 0), 'Amount']}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#fbcfe8',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {financeBars.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
