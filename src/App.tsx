import React from 'react';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { ToastStack } from './components/CommonUI';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PaymentPageView, TrainingVideoView } from './components/TrainingGateView';
import { AdminPanel } from './components/admin/AdminPanel';
import { AffiliateProgramView } from './components/user/AffiliateAndReferralsView';
import { EarningsSalaryPayoutView } from './components/user/EarningsSalaryPayoutView';
import { ProfileSettingsView, SupportView } from './components/user/ProfileAndSupportView';
import { UserDashboardView } from './components/user/UserDashboardView';
import { WalletAndWithdrawalView } from './components/user/WalletAndWithdrawalView';
import { MyActivePagesView, WorkPlansView } from './components/user/WorkPlansAndPagesView';
import { AppProvider, useApp } from './context/AppContext';

function PlatformRouter() {
  const {
    firebaseUser,
    authReady,
    initializingProfile,
    profileSyncError,
    retryProfileSync,
    handleLogout,
    userProfile,
    isAdmin,
    portalMode,
    userView,
    toasts,
    dismissToast,
  } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-pink-50 to-rose-50 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600 via-fuchsia-600 to-rose-600 text-white font-bold text-sm flex items-center justify-center shadow-md">
            FE
          </div>
          <div className="text-sm font-semibold text-slate-700">Connecting to Facebook Earner...</div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified) {
    return (
      <>
        <AuthScreen />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (initializingProfile || !userProfile) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-pink-50 to-rose-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-blue-200 rounded-2xl px-8 py-6 text-center space-y-4 shadow-sm">
          {profileSyncError && !initializingProfile ? (
            <>
              <div className="text-base font-bold text-slate-900">Unable to reach server</div>
              <div className="text-xs text-slate-600 leading-relaxed">{profileSyncError}</div>
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void retryProfileSync()}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-rose-600 text-white text-xs font-semibold shadow-sm hover:opacity-95 transition"
                >
                  Retry Connection
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition"
                >
                  Sign Out
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="text-sm font-bold text-slate-900">Setting up your workspace</div>
              <div className="text-xs text-slate-500">
                Syncing your unique User ID, wallet, and live settings...
              </div>
            </>
          )}
        </div>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // Vibrant Violet-Pink Admin Panel Mode
  if (isAdmin && portalMode === 'admin') {
    return (
      <>
        <AdminPanel />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Simple, Direct User Portal (Land directly on Dashboard with Photo Upload + Payment + 50/100/150 Blocks)
  return (
    <>
      <AppShell>
        {userView === 'dashboard' ? (
          <UserDashboardView />
        ) : userView === 'payment' ? (
          <PaymentPageView />
        ) : userView === 'training' ? (
          <TrainingVideoView />
        ) : userView === 'work-plans' ? (
          <WorkPlansView />
        ) : userView === 'active-pages' ? (
          <MyActivePagesView />
        ) : userView === 'affiliate' ? (
          <AffiliateProgramView />
        ) : userView === 'referrals' ? (
          <AffiliateProgramView focusReferrals />
        ) : userView === 'earnings' ? (
          <EarningsSalaryPayoutView mode="earnings" />
        ) : userView === 'monthly-salary' ? (
          <EarningsSalaryPayoutView mode="monthly-salary" />
        ) : userView === 'weekly-payout' ? (
          <EarningsSalaryPayoutView mode="weekly-payout" />
        ) : userView === 'wallet' ? (
          <WalletAndWithdrawalView mode="wallet" />
        ) : userView === 'withdrawal' ? (
          <WalletAndWithdrawalView mode="withdrawal" />
        ) : userView === 'profile' ? (
          <ProfileSettingsView />
        ) : (
          <SupportView />
        )}
      </AppShell>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <PlatformRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
