import React, { useState } from 'react';
import {
  Bell,
  CheckCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  PlayCircle,
  Send,
  Share2,
  Shield,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { markNotificationRead } from '../lib/firestoreService';
import { formatINR, formatTimestamp, USD_TO_INR_RATE } from '../lib/utils';
import type { UserNavView } from '../types';

const SIDEBAR_ITEMS: {
  id: UserNavView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  activeGradient: string;
  idleIconColor: string;
}[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    activeGradient: 'bg-gradient-to-r from-blue-600 to-indigo-600 shadow-md shadow-blue-500/25',
    idleIconColor: 'text-blue-500',
  },
  {
    id: 'affiliate',
    label: 'Affiliate',
    icon: Share2,
    activeGradient: 'bg-gradient-to-r from-violet-600 to-fuchsia-600 shadow-md shadow-fuchsia-500/25',
    idleIconColor: 'text-fuchsia-500',
  },
  {
    id: 'referrals',
    label: 'My Referrals',
    icon: Users,
    activeGradient: 'bg-gradient-to-r from-indigo-600 to-sky-500 shadow-md shadow-sky-500/25',
    idleIconColor: 'text-indigo-500',
  },
  {
    id: 'training',
    label: 'Training Video',
    icon: PlayCircle,
    activeGradient: 'bg-gradient-to-r from-rose-500 to-orange-500 shadow-md shadow-orange-500/25',
    idleIconColor: 'text-orange-500',
  },
  {
    id: 'wallet',
    label: 'Wallet & Withdraw',
    icon: Wallet,
    activeGradient: 'bg-gradient-to-r from-emerald-600 to-teal-500 shadow-md shadow-emerald-500/25',
    idleIconColor: 'text-emerald-500',
  },
  {
    id: 'support',
    label: 'Work Material & Support',
    icon: Send,
    activeGradient: 'bg-gradient-to-r from-sky-500 to-blue-600 shadow-md shadow-sky-500/25',
    idleIconColor: 'text-sky-500',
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
    currency,
    setCurrency,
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
    <div className="min-h-screen bg-vibrant-canvas flex flex-col">
      {/* Vibrant Frosted Glass Top Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-indigo-100/90 h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 shadow-xs">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-blue-500 via-fuchsia-500 to-rose-500 opacity-75"
        />

        {/* Left: Menu Toggle + Vibrant Gradient Wordmark */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink">
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileMenuOpen((v) => !v);
              } else {
                setSidebarOpen((v) => !v);
              }
            }}
            aria-label="Toggle navigation menu"
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl border border-indigo-200/80 bg-white/90 hover:bg-indigo-50 flex items-center justify-center text-indigo-700 transition-colors shadow-2xs shrink-0"
          >
            <Menu className="w-4 h-4" />
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => handleSelectNav('dashboard')}
            className="text-left min-w-0 truncate"
          >
            <span className="text-[15px] sm:text-lg font-extrabold tracking-tight bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 bg-clip-text text-transparent">
              Facebook Earner
            </span>
          </motion.button>
        </div>

        {/* Right: Currency Switch | Wallet | Notifications | Admin | Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* INR / USD Currency Switch */}
          <div
            role="group"
            aria-label="Currency switcher"
            title={`Switch currency between INR (₹) and USD ($ · $1 = ₹${USD_TO_INR_RATE})`}
            className="inline-flex items-center p-0.5 rounded-xl bg-indigo-50/95 border border-indigo-200/80 shadow-2xs shrink-0"
          >
            <button
              type="button"
              onClick={() => setCurrency('INR')}
              aria-pressed={currency === 'INR'}
              className={`px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-extrabold rounded-[9px] transition-all whitespace-nowrap ${
                currency === 'INR'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-indigo-800'
              }`}
            >
              ₹<span className="hidden sm:inline ml-0.5">INR</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrency('USD')}
              aria-pressed={currency === 'USD'}
              className={`px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-extrabold rounded-[9px] transition-all whitespace-nowrap ${
                currency === 'USD'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-xs'
                  : 'text-slate-600 hover:text-emerald-800'
              }`}
            >
              $<span className="hidden sm:inline ml-0.5">USD</span>
            </button>
          </div>

          <motion.button
            type="button"
            whileHover={{ y: -1, scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => handleSelectNav('wallet')}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 min-h-[38px] text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:brightness-110 rounded-xl shadow-md shadow-indigo-500/25 transition-all whitespace-nowrap shrink-0"
            title="Open Wallet & Withdraw"
          >
            <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-200 shrink-0 hidden sm:block" />
            <span className="text-xs font-medium text-blue-100 hidden md:inline">Wallet</span>
            <span className="text-xs sm:text-sm font-bold font-mono tabular-nums">
              {formatINR(wallet.availableBalance)}
            </span>
          </motion.button>

          {/* Notification Bell */}
          <div className="relative">
            <motion.button
              type="button"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Notifications"
              className="relative w-10 h-10 sm:w-9 sm:h-9 rounded-xl border border-indigo-200/80 bg-white/90 hover:bg-indigo-50 flex items-center justify-center text-indigo-700 transition-colors shadow-2xs"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 ? (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-pink-600 to-rose-600 text-white text-[10px] font-bold font-mono flex items-center justify-center shadow-sm">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : null}
            </motion.button>

            <AnimatePresence>
              {notifOpen ? (
                <>
                  <div
                    className="fixed inset-0 z-30 sm:hidden bg-slate-950/20"
                    onClick={() => setNotifOpen(false)}
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 bg-white/95 backdrop-blur-xl border border-indigo-100 rounded-2xl shadow-2xl shadow-indigo-500/15 z-40 overflow-hidden"
                  >
                  <div className="h-1 bg-gradient-to-r from-blue-500 via-fuchsia-500 to-rose-500" />
                  <div className="px-4 py-3 border-b border-indigo-100/80 bg-gradient-to-r from-blue-50/70 via-fuchsia-50/50 to-rose-50/60 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Notifications ({myNotifications.length})
                    </span>
                    <div className="flex items-center gap-3">
                      {unreadCount > 0 ? (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline"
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
                  <div className="max-h-80 overflow-y-auto divide-y divide-indigo-50">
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
                          className={`w-full text-left px-4 py-3 hover:bg-indigo-50/50 transition-colors ${
                            n.read ? 'bg-white' : 'bg-gradient-to-r from-blue-50/60 to-fuchsia-50/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                            {!n.read ? (
                              <span className="text-[10px] font-bold text-fuchsia-700 bg-fuchsia-100 px-1.5 py-0.5 rounded-md">
                                New
                              </span>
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
                  </motion.div>
                </>
              ) : null}
            </AnimatePresence>
          </div>

          {/* Admin Panel Switch (Strict Admin Only) */}
          {isAdmin ? (
            <motion.button
              type="button"
              whileHover={{ y: -1, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setPortalMode('admin')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 rounded-xl shadow-md shadow-violet-500/25 transition-all whitespace-nowrap shrink-0"
            >
              <Shield className="w-3.5 h-3.5" />
              Admin
            </motion.button>
          ) : null}

          {/* User Profile Avatar */}
          <motion.button
            type="button"
            whileHover={{ scale: 1.07 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => handleSelectNav('profile')}
            title="Profile & Photo"
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl p-[2px] bg-gradient-to-br from-blue-500 via-fuchsia-500 to-rose-500 shadow-sm shrink-0"
          >
            <div className="w-full h-full rounded-[10px] overflow-hidden bg-white flex items-center justify-center">
              {userProfile?.photoUrl ? (
                <img
                  src={userProfile.photoUrl}
                  alt={userProfile.fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-4 h-4 text-indigo-600" />
              )}
            </div>
          </motion.button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Vibrant Left Sidebar */}
        <aside
          className={`hidden lg:flex flex-col bg-white/85 backdrop-blur-xl border-r border-indigo-100/90 transition-all duration-200 shrink-0 ${
            sidebarOpen ? 'w-64' : 'w-0 overflow-hidden border-r-0'
          }`}
        >
          {/* User Identity Strip */}
          <div className="p-4 border-b border-indigo-100/80 bg-gradient-to-br from-blue-50/70 via-fuchsia-50/40 to-rose-50/50">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl p-[2px] bg-gradient-to-br from-blue-500 via-fuchsia-500 to-rose-500 shrink-0 shadow-xs">
                <div className="w-full h-full rounded-[10px] overflow-hidden bg-white flex items-center justify-center">
                  {userProfile?.photoUrl ? (
                    <img
                      src={userProfile.photoUrl}
                      alt={userProfile.fullName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-5 h-5 text-indigo-500" />
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {userProfile?.fullName}
                </div>
                <div className="text-[11px] font-mono text-indigo-600 font-semibold truncate">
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
                <motion.button
                  key={item.id}
                  type="button"
                  whileHover={{ x: 4 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-colors whitespace-nowrap ${
                    active
                      ? `${item.activeGradient} text-white font-semibold`
                      : 'text-slate-700 hover:bg-indigo-50/80 hover:text-indigo-900 font-medium'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-white' : item.idleIconColor}`}
                  />
                  <span className="truncate">{item.label}</span>
                </motion.button>
              );
            })}

            <div className="pt-3 mt-3 border-t border-indigo-100/80">
              <motion.button
                type="button"
                whileHover={{ x: 4 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Logout</span>
              </motion.button>
            </div>
          </nav>
        </aside>

        {/* Animated Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen ? (
            <div className="lg:hidden fixed inset-0 z-40 flex">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 bg-indigo-950/45 backdrop-blur-[3px]"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                className="relative w-72 max-w-[82vw] bg-white h-full shadow-2xl flex flex-col z-50"
              >
                <div className="p-4 bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 animate-gradient-flow text-white flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold">{userProfile?.fullName}</div>
                    <div className="text-xs font-mono text-white/85">{userProfile?.userCode}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 text-white/85 hover:text-white rounded-lg hover:bg-white/15 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {isAdmin ? (
                  <div className="p-3 border-b border-indigo-100/80">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setPortalMode('admin');
                      }}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 rounded-xl shadow-sm transition-all"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      Switch to Admin Panel
                    </button>
                  </div>
                ) : null}

                <nav className="flex-1 overflow-y-auto p-3 space-y-1.5 pb-safe">
                  {SIDEBAR_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = isActiveView(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectNav(item.id)}
                        className={`w-full min-h-[46px] flex items-center gap-3 px-3.5 py-3 text-sm rounded-xl transition-all ${
                          active
                            ? `${item.activeGradient} text-white font-semibold`
                            : 'text-slate-700 hover:bg-indigo-50/80 font-medium'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${active ? 'text-white' : item.idleIconColor}`}
                        />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => handleSelectNav('profile')}
                    className={`w-full min-h-[46px] flex items-center gap-3 px-3.5 py-3 text-sm rounded-xl transition-all ${
                      userView === 'profile'
                        ? 'bg-gradient-to-r from-blue-600 to-fuchsia-600 text-white font-semibold shadow-sm'
                        : 'text-slate-700 hover:bg-indigo-50/80 font-medium'
                    }`}
                  >
                    <User
                      className={`w-4 h-4 shrink-0 ${userView === 'profile' ? 'text-white' : 'text-indigo-500'}`}
                    />
                    <span>Profile &amp; Account</span>
                  </button>
                  <div className="pt-3 mt-3 border-t border-indigo-100/80">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full min-h-[46px] flex items-center gap-3 px-3.5 py-3 text-sm font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>Logout</span>
                    </button>
                  </div>
                </nav>
              </motion.div>
            </div>
          ) : null}
        </AnimatePresence>

        {/* Main Content Viewport with Smooth View Transitions */}
        <main className="flex-1 min-w-0 p-3.5 sm:p-7 pb-24 lg:pb-7 max-w-[1320px] w-full mx-auto">
          <motion.div
            key={userView}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Fixed Thumb-Zone Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xl border-t border-indigo-100/90 shadow-[0_-6px_24px_rgba(79,70,229,0.08)] pb-safe"
      >
        <div className="grid grid-cols-5 px-1.5 pt-1.5">
          {[
            { id: 'dashboard' as const, label: 'Home', icon: LayoutDashboard, color: 'text-blue-600' },
            { id: 'affiliate' as const, label: 'Affiliate', icon: Share2, color: 'text-fuchsia-600' },
            { id: 'wallet' as const, label: 'Wallet', icon: Wallet, color: 'text-emerald-600' },
            { id: 'training' as const, label: 'Training', icon: PlayCircle, color: 'text-rose-600' },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = isActiveView(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectNav(tab.id)}
                className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-colors ${
                  active ? `${tab.color} bg-indigo-50/75 font-bold` : 'text-slate-500 font-medium'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="text-[10px] leading-tight truncate max-w-full">{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-colors ${
              userView === 'referrals' || userView === 'support' || userView === 'profile'
                ? 'text-indigo-700 bg-indigo-50/75 font-bold'
                : 'text-slate-500 font-medium'
            }`}
          >
            <Menu className="w-5 h-5 shrink-0" />
            <span className="text-[10px] leading-tight">More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
