import React, { useState } from 'react';
import {
  Bell,
  CheckCheck,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  PlayCircle,
  Share2,
  Shield,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { markNotificationRead } from '../lib/firestoreService';
import { formatINR, formatTimestamp } from '../lib/utils';
import type { UserNavView } from '../types';

const SIDEBAR_ITEMS: {
  id: UserNavView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    accent: 'from-blue-600 to-indigo-600',
  },
  {
    id: 'payment',
    label: 'Payment',
    icon: CreditCard,
    accent: 'from-pink-600 to-rose-600',
  },
  {
    id: 'affiliate',
    label: 'Affiliate',
    icon: Share2,
    accent: 'from-blue-600 to-pink-600',
  },
  {
    id: 'referrals',
    label: 'My Referrals',
    icon: Users,
    accent: 'from-fuchsia-600 to-pink-600',
  },
  {
    id: 'training',
    label: 'Training Video',
    icon: PlayCircle,
    accent: 'from-rose-600 to-red-600',
  },
  {
    id: 'wallet',
    label: 'Wallet & Withdraw',
    icon: Wallet,
    accent: 'from-blue-600 to-cyan-600',
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    userProfile,
    isAdmin,
    setPortalMode,
    userView,
    setUserView,
    wallet,
    myNotifications,
    handleLogout,
  } = useApp();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadCount = myNotifications.filter((n) => !n.read).length;

  const handleSelectNav = (view: UserNavView) => {
    setUserView(view);
    setMobileMenuOpen(false);
  };

  const handleMarkAllRead = async () => {
    const unread = myNotifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
  };

  const isActiveView = (id: UserNavView) => {
    if (id === 'wallet' && userView === 'withdrawal') return true;
    if (id === 'dashboard' && (userView === 'work-plans' || userView === 'active-pages')) return true;
    return userView === id;
  };

  return (
    <div className="min-h-screen bg-[#f3f6ff] flex flex-col">
      {/* Top Vibrant Chatak Header: Brand | Payment Button | Top Wallet (Withdraw) | Profile */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b-2 border-blue-100 h-16 px-4 sm:px-6 flex items-center justify-between gap-3 shadow-xs">
        {/* Left: Menu + Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileMenuOpen((v) => !v);
              } else {
                setSidebarOpen((v) => !v);
              }
            }}
            aria-label="Toggle navigation menu"
            className="w-10 h-10 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 flex items-center justify-center text-blue-700 transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 via-pink-600 to-rose-600 flex items-center justify-center text-white font-extrabold text-xs shadow-sm">
              FE
            </div>
            <span className="text-base font-extrabold tracking-tight bg-gradient-to-r from-blue-700 via-pink-600 to-rose-600 bg-clip-text text-transparent hidden sm:inline">
              Facebook Earner
            </span>
          </button>
        </div>

        {/* Right: Payment Button + Prominent Top Wallet (Withdraw) + Bell + Admin + Profile */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Direct Payment Page Button */}
          <button
            type="button"
            onClick={() => handleSelectNav('payment')}
            className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-700 hover:to-rose-700 rounded-xl shadow-sm transition-all whitespace-nowrap shrink-0"
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <span>Payment</span>
          </button>

          {/* Top Wallet Balance & Direct Withdraw */}
          <button
            type="button"
            onClick={() => handleSelectNav('wallet')}
            className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-sm transition-all whitespace-nowrap shrink-0"
            title="Open Wallet & Withdraw"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span className="text-xs font-semibold hidden md:inline">Wallet</span>
            <span className="text-xs sm:text-sm font-extrabold font-mono tabular-nums">
              {formatINR(wallet.availableBalance)}
            </span>
          </button>

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Notifications"
              className="relative w-10 h-10 rounded-xl border border-pink-200 bg-pink-50/70 hover:bg-pink-100 flex items-center justify-center text-pink-700 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 ? (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold font-mono flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : null}
            </button>

            {notifOpen ? (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-blue-200 rounded-2xl shadow-xl z-40 overflow-hidden">
                <div className="px-4 py-3 border-b border-blue-100 bg-gradient-to-r from-blue-50 to-pink-50 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    Notifications ({myNotifications.length})
                  </span>
                  <div className="flex items-center gap-3">
                    {unreadCount > 0 ? (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark read
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-500 hover:text-slate-800"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {myNotifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No notifications yet.
                    </div>
                  ) : (
                    myNotifications.slice(0, 15).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          if (!n.read) markNotificationRead(n.id);
                        }}
                        className={`w-full text-left px-4 py-3 hover:bg-blue-50/40 transition-colors ${
                          n.read ? 'bg-white' : 'bg-pink-50/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                          {!n.read ? (
                            <span className="text-[10px] font-bold text-pink-600">New</span>
                          ) : null}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
                        <div className="text-[10px] text-slate-400 mt-1">
                          {formatTimestamp(n.createdAt)}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {/* Admin Panel Switch (Strict Admin Only) */}
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setPortalMode('admin')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-700 to-pink-600 hover:from-violet-800 hover:to-pink-700 rounded-xl shadow-sm transition-all whitespace-nowrap shrink-0"
            >
              <Shield className="w-3.5 h-3.5" />
              Admin
            </button>
          ) : null}

          {/* User Profile Photo Icon */}
          <button
            type="button"
            onClick={() => handleSelectNav('profile')}
            title="Profile & Photo"
            className="w-10 h-10 rounded-xl border-2 border-blue-500 hover:border-pink-500 overflow-hidden bg-blue-50 flex items-center justify-center shrink-0 transition-colors"
          >
            {userProfile?.photoUrl ? (
              <img
                src={userProfile.photoUrl}
                alt={userProfile.fullName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-4 h-4 text-blue-700" />
            )}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Clean Simplified Left Sidebar */}
        <aside
          className={`hidden lg:flex flex-col bg-white border-r border-blue-100 transition-all duration-150 shrink-0 ${
            sidebarOpen ? 'w-64' : 'w-0 overflow-hidden border-r-0'
          }`}
        >
          {/* User Identity Strip */}
          <div className="p-4 border-b border-blue-100 bg-gradient-to-r from-blue-50/80 via-pink-50/50 to-rose-50/60">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl overflow-hidden border-2 border-blue-400 bg-white flex items-center justify-center shrink-0">
                {userProfile?.photoUrl ? (
                  <img
                    src={userProfile.photoUrl}
                    alt={userProfile.fullName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-5 h-5 text-blue-600" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {userProfile?.fullName}
                </div>
                <div className="text-[11px] font-mono text-blue-700 font-semibold truncate">
                  {userProfile?.userCode}
                </div>
              </div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActiveView(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-all whitespace-nowrap ${
                    active
                      ? `bg-gradient-to-r ${item.accent} text-white font-bold shadow-sm`
                      : 'text-slate-700 hover:bg-blue-50 hover:text-blue-800 font-semibold'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-blue-600'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}

            <div className="pt-3 mt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-bold text-rose-700 bg-rose-50/70 hover:bg-rose-100 rounded-xl transition-colors whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Logout</span>
              </button>
            </div>
          </nav>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <div className="lg:hidden fixed inset-0 z-40 flex">
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative w-72 max-w-[82vw] bg-white h-full shadow-2xl flex flex-col z-50">
              <div className="p-4 border-b border-blue-100 bg-gradient-to-r from-blue-600 via-pink-600 to-rose-600 text-white flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold">{userProfile?.fullName}</div>
                  <div className="text-xs font-mono opacity-90">{userProfile?.userCode}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-white/90 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {isAdmin ? (
                <div className="p-3 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setPortalMode('admin');
                    }}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-violet-700 to-pink-600 rounded-xl"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    Switch to Admin Panel
                  </button>
                </div>
              ) : null}

              <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {SIDEBAR_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = isActiveView(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectNav(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl ${
                        active
                          ? `bg-gradient-to-r ${item.accent} text-white font-bold shadow-sm`
                          : 'text-slate-700 hover:bg-blue-50 font-semibold'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
                <div className="pt-3 mt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Logout</span>
                  </button>
                </div>
              </nav>
            </div>
          </div>
        ) : null}

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-7 max-w-[1320px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
