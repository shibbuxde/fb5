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
import { isPlanPaymentRequired } from './lib/utils';

function PlatformRouter() {
  const {
    firebaseUser,
    isEmailVerified,
    authReady,
    initializingProfile,
    profileSyncError,
    retryProfileSync,
    handleLogout,
    userProfile,
    settings,
    isAdmin,
    portalMode,
    userView,
    toasts,
    dismissToast,
  } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-vibrant-canvas flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4 bg-white/85 backdrop-blur-md border border-indigo-100 rounded-2xl px-10 py-8 shadow-lg">
          <div className="relative w-12 h-12">
            <div className="absolute inset-0 rounded-full border-3 border-indigo-100" />
            <div className="absolute inset-0 rounded-full border-3 border-transparent border-t-blue-600 border-r-fuchsia-500 animate-spin" />
          </div>
          <div className="text-lg font-extrabold tracking-tight bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 bg-clip-text text-transparent">
            Facebook Earner
          </div>
          <div className="text-xs font-medium text-slate-500">Connecting to your workspace...</div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !isEmailVerified) {
    return (
      <>
        <AuthScreen />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (initializingProfile || !userProfile) {
    return (
      <div className="min-h-screen bg-vibrant-canvas flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white/90 backdrop-blur-md border border-indigo-100 rounded-2xl px-8 py-7 text-center space-y-4 shadow-lg">
          {profileSyncError && !initializingProfile ? (
            <>
              <div className="text-base font-bold text-slate-900">
                {profileSyncError.toLowerCase().includes('permission')
                  ? 'Account Permission Check'
                  : 'Unable to reach server'}
              </div>
              <div className="text-xs text-slate-600 leading-relaxed">{profileSyncError}</div>
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void retryProfileSync()}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-fuchsia-600 to-rose-600 hover:brightness-110 text-white text-xs font-bold shadow-md transition-all"
                >
                  Retry Connection
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                >
                  Sign Out
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-3.5">
              <div className="relative w-11 h-11">
                <div className="absolute inset-0 rounded-full border-3 border-pink-100" />
                <div className="absolute inset-0 rounded-full border-3 border-transparent border-t-fuchsia-600 border-r-blue-600 animate-spin" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-extrabold text-slate-900">Setting up your workspace</div>
                <div className="text-xs text-slate-500">
                  Syncing your unique User ID, wallet, and live settings...
                </div>
              </div>
            </div>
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

  // Enforce Admin Account Suspension
  if (!isAdmin && userProfile.accountStatus === 'suspended') {
    return (
      <div className="min-h-screen bg-vibrant-canvas flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white/95 backdrop-blur-md border border-rose-200 rounded-2xl p-8 text-center space-y-4 shadow-xl">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center font-extrabold text-xl">
            !
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold text-slate-900">Account Suspended</h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your account ({userProfile.email}) has been temporarily suspended by Admin. Please
              contact Support to reactivate your access.
            </p>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:brightness-110 text-white text-xs font-bold shadow-md transition-all"
            >
              Sign Out
            </button>
          </div>
        </div>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  const paymentRequired = isPlanPaymentRequired(settings);

  // Simple, Direct User Portal
  return (
    <>
      <AppShell>
        {userView === 'dashboard' ? (
          <UserDashboardView />
        ) : userView === 'payment' ? (
          paymentRequired ? <PaymentPageView /> : <UserDashboardView />
        ) : userView === 'training' ? (
          <TrainingVideoView />
        ) : userView === 'work-plans' ? (
          paymentRequired ? <WorkPlansView /> : <UserDashboardView />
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
