import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  isBootstrapAdminEmail,
  db,
  extractFriendlyFirestoreError,
  handleFirestoreError,
  isOfflineOrTransientFirestoreError,
  OperationType,
} from '../lib/firebase';
import { ensureUserInitialized } from '../lib/firestoreService';
import {
  DEFAULT_ADMIN_SETTINGS,
  deduplicateNameStrings,
  generateDocId,
  getDisplayCurrency,
  sanitizeAdminSettings,
  setDisplayCurrency,
  type DisplayCurrency,
} from '../lib/utils';
import type {
  AdminNavView,
  AdminSettings,
  AffiliateReferral,
  DailyInstruction,
  DailySubmission,
  FacebookPageLink,
  NotificationItem,
  PaymentMethod,
  PlanPagesCount,
  PlanPurchase,
  SupportTicket,
  ToastMessage,
  TrainingPurchase,
  UserNavView,
  UserProfile,
  UserWallet,
  WalletTransaction,
  WeeklyCommission,
  WeeklySalary,
  WeeklyVerification,
  WithdrawalRequest,
} from '../types';

interface AppContextValue {
  firebaseUser: FirebaseUser | null;
  isEmailVerified: boolean;
  authReady: boolean;
  initializingProfile: boolean;
  profileSyncError: string | null;
  retryProfileSync: () => Promise<boolean>;
  userProfile: UserProfile | null;
  isAdmin: boolean;
  portalMode: 'user' | 'admin';
  setPortalMode: (mode: 'user' | 'admin') => void;
  userView: UserNavView;
  setUserView: (view: UserNavView) => void;
  selectedPaymentPlan: PlanPagesCount;
  setSelectedPaymentPlan: (pages: PlanPagesCount) => void;
  adminView: AdminNavView;
  setAdminView: (view: AdminNavView) => void;
  settings: AdminSettings;
  idNamePool: string[];
  wallet: UserWallet;
  paymentMethod: PaymentMethod | null;
  trainingPurchases: TrainingPurchase[];
  planPurchases: PlanPurchase[];
  myPages: FacebookPageLink[];
  dailyInstructions: DailyInstruction[];
  mySubmissions: DailySubmission[];
  myVerifications: WeeklyVerification[];
  mySalaries: WeeklySalary[];
  myReferrals: AffiliateReferral[];
  myCommissions: WeeklyCommission[];
  myTransactions: WalletTransaction[];
  myWithdrawals: WithdrawalRequest[];
  myNotifications: NotificationItem[];
  mySupportTickets: SupportTicket[];
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
  currency: DisplayCurrency;
  setCurrency: (next: DisplayCurrency) => void;
  toggleCurrency: () => void;
  handleLogout: () => Promise<void>;
  setPendingSignupMeta: (meta: { fullName?: string; referralCodeInput?: string }) => void;
}

const EMPTY_WALLET: UserWallet = {
  userId: '',
  availableBalance: 0,
  reservedBalance: 0,
  pendingEarnings: 0,
  totalSalaryIncome: 0,
  totalAffiliateIncome: 0,
  currentWeekEarnings: 0,
  totalWithdrawn: 0,
  lifetimeEarnings: 0,
};

const AppContext = createContext<AppContextValue | null>(null);

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } | null }>(
  items: T[],
): T[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return bMs - aMs;
  });
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [initializingProfile, setInitializingProfile] = useState(false);
  const [profileSyncError, setProfileSyncError] = useState<string | null>(null);
  const [initializedUid, setInitializedUid] = useState<string | null>(null);
  const [listenerEpoch, setListenerEpoch] = useState(0);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [portalMode, setPortalMode] = useState<'user' | 'admin'>('user');
  const [userView, setUserView] = useState<UserNavView>('dashboard');
  const [selectedPaymentPlan, setSelectedPaymentPlan] = useState<PlanPagesCount>(50);
  const [adminView, setAdminView] = useState<AdminNavView>('overview');

  const [settings, setSettings] = useState<AdminSettings>(DEFAULT_ADMIN_SETTINGS);
  const [idNamePool, setIdNamePool] = useState<string[]>([]);
  const [wallet, setWallet] = useState<UserWallet>(EMPTY_WALLET);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [trainingPurchases, setTrainingPurchases] = useState<TrainingPurchase[]>([]);
  const [planPurchases, setPlanPurchases] = useState<PlanPurchase[]>([]);
  const [myPages, setMyPages] = useState<FacebookPageLink[]>([]);
  const [dailyInstructions, setDailyInstructions] = useState<DailyInstruction[]>([]);
  const [mySubmissions, setMySubmissions] = useState<DailySubmission[]>([]);
  const [myVerifications, setMyVerifications] = useState<WeeklyVerification[]>([]);
  const [mySalaries, setMySalaries] = useState<WeeklySalary[]>([]);
  const [myReferrals, setMyReferrals] = useState<AffiliateReferral[]>([]);
  const [myCommissions, setMyCommissions] = useState<WeeklyCommission[]>([]);
  const [myTransactions, setMyTransactions] = useState<WalletTransaction[]>([]);
  const [myWithdrawals, setMyWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [myNotifications, setMyNotifications] = useState<NotificationItem[]>([]);
  const [mySupportTickets, setMySupportTickets] = useState<SupportTicket[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [currency, setCurrencyState] = useState<DisplayCurrency>(() => getDisplayCurrency());

  const setCurrency = useCallback((next: DisplayCurrency) => {
    setDisplayCurrency(next);
    setCurrencyState(next);
  }, []);

  const toggleCurrency = useCallback(() => {
    setCurrencyState((prev) => {
      const next: DisplayCurrency = prev === 'INR' ? 'USD' : 'INR';
      setDisplayCurrency(next);
      return next;
    });
  }, []);

  const pendingSignupMetaRef = useRef<{ fullName?: string; referralCodeInput?: string }>({});
  const syncInFlightUidRef = useRef<string | null>(null);
  const listenerRetriesRef = useRef(0);

  const setPendingSignupMeta = useCallback(
    (meta: { fullName?: string; referralCodeInput?: string }) => {
      pendingSignupMetaRef.current = meta;
      const serialized = JSON.stringify(meta);
      try {
        sessionStorage.setItem('pw_pending_signup_meta', serialized);
      } catch {
        // Ignore storage errors
      }
      try {
        localStorage.setItem('pw_pending_signup_meta', serialized);
      } catch {
        // Ignore storage errors
      }
    },
    [],
  );

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = generateDocId('tst');
      setToasts((prev) => [...prev.slice(-4), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Capture ?ref= query parameter on first load and persist across tabs/email verification
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('ref')?.trim();
      if (ref && /^[a-zA-Z0-9_-]{3,32}$/.test(ref)) {
        const normalized = ref.toUpperCase();
        try {
          sessionStorage.setItem('pw_pending_ref', normalized);
        } catch {
          // Ignore
        }
        try {
          localStorage.setItem('pw_pending_ref', normalized);
        } catch {
          // Ignore
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const isUserVerifiedForAccess = useCallback((fbUser: FirebaseUser | null): boolean => {
    if (!fbUser) return false;
    if (fbUser.emailVerified) return true;
    return fbUser.providerData?.some((p) => p.providerId === 'google.com') ?? false;
  }, []);

  const syncUserProfile = useCallback(
    async (fbUser: FirebaseUser) => {
      if (syncInFlightUidRef.current === fbUser.uid) return;
      syncInFlightUidRef.current = fbUser.uid;
      setInitializingProfile(true);
      setProfileSyncError(null);
      try {
        // Ensure the Auth ID token JWT has the latest claims before Firestore writes
        try {
          const tokenResult = await fbUser.getIdTokenResult();
          if (tokenResult.claims.email_verified !== true) {
            await fbUser.getIdToken(true);
          }
        } catch {
          await fbUser.getIdToken(true);
        }

        let storedMeta: { fullName?: string; referralCodeInput?: string } = {};
        let storedRef = '';
        let urlRef = '';
        try {
          const rawUrlRef = new URLSearchParams(window.location.search).get('ref')?.trim() || '';
          if (rawUrlRef && /^[a-zA-Z0-9_-]{3,32}$/.test(rawUrlRef)) {
            urlRef = rawUrlRef.toUpperCase();
          }
        } catch {
          // Ignore URL parse errors
        }
        try {
          storedRef =
            sessionStorage.getItem('pw_pending_ref') ||
            localStorage.getItem('pw_pending_ref') ||
            '';
          const rawMeta =
            sessionStorage.getItem('pw_pending_signup_meta') ||
            localStorage.getItem('pw_pending_signup_meta');
          if (rawMeta) {
            storedMeta = JSON.parse(rawMeta) as { fullName?: string; referralCodeInput?: string };
          }
        } catch {
          // Ignore storage errors
        }

        const meta = pendingSignupMetaRef.current;
        const initOptions = {
          fullName: meta.fullName || storedMeta.fullName,
          referralCodeInput:
            meta.referralCodeInput || storedMeta.referralCodeInput || storedRef || urlRef,
        };

        let initializedProfile: UserProfile;
        try {
          initializedProfile = await ensureUserInitialized(fbUser, initOptions);
        } catch (firstErr) {
          const firstMsg = (firstErr instanceof Error ? firstErr.message : String(firstErr || '')).toLowerCase();
          if (firstMsg.includes('permission') || firstMsg.includes('insufficient')) {
            // Force-refresh auth state & ID token once and let Firestore SDK absorb the fresh JWT
            await fbUser.reload();
            await fbUser.getIdToken(true);
            await new Promise((resolve) => window.setTimeout(resolve, 400));
            initializedProfile = await ensureUserInitialized(fbUser, initOptions);
          } else {
            throw firstErr;
          }
        }

        setUserProfile((prev) => prev || initializedProfile);
        setInitializedUid(fbUser.uid);
        listenerRetriesRef.current = 0;
        pendingSignupMetaRef.current = {};
        try {
          sessionStorage.removeItem('pw_pending_signup_meta');
          sessionStorage.removeItem('pw_pending_ref');
          localStorage.removeItem('pw_pending_signup_meta');
          localStorage.removeItem('pw_pending_ref');
        } catch {
          // Ignore
        }
      } catch (err) {
        console.error('Failed to initialize user profile:', err);
        const friendly = extractFriendlyFirestoreError(
          err,
          'Unable to sync your profile with the database. Please try again.',
        );
        setProfileSyncError(friendly);
        pushToast('error', 'Connection Issue', friendly);
      } finally {
        if (syncInFlightUidRef.current === fbUser.uid) {
          syncInFlightUidRef.current = null;
        }
        setInitializingProfile(false);
      }
    },
    [pushToast],
  );

  const retryProfileSync = useCallback(async (): Promise<boolean> => {
    const activeUser = auth.currentUser || firebaseUser;
    if (!activeUser) return false;
    try {
      await activeUser.reload();
      if (isUserVerifiedForAccess(activeUser)) {
        await activeUser.getIdToken(true);
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
    } catch {
      // Proceed to check current state
    }
    const verified = isUserVerifiedForAccess(activeUser);
    setIsEmailVerified(verified);
    if (!verified) return false;
    setFirebaseUser(activeUser);
    await syncUserProfile(activeUser);
    return true;
  }, [firebaseUser, isUserVerifiedForAccess, syncUserProfile]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      const verified = isUserVerifiedForAccess(fbUser);
      setIsEmailVerified(verified);
      setAuthReady(true);

      if (!fbUser) {
        syncInFlightUidRef.current = null;
        listenerRetriesRef.current = 0;
        setInitializedUid(null);
        setProfileSyncError(null);
        setUserProfile(null);
        setIdNamePool([]);
        setWallet(EMPTY_WALLET);
        setPaymentMethod(null);
        setTrainingPurchases([]);
        setPlanPurchases([]);
        setMyPages([]);
        setDailyInstructions([]);
        setMySubmissions([]);
        setMyVerifications([]);
        setMySalaries([]);
        setMyReferrals([]);
        setMyCommissions([]);
        setMyTransactions([]);
        setMyWithdrawals([]);
        setMyNotifications([]);
        setMySupportTickets([]);
        setPortalMode('user');
        setUserView('dashboard');
        return;
      }

      if (!verified) {
        setInitializedUid(null);
        setProfileSyncError(null);
        return;
      }

      await syncUserProfile(fbUser);
    });
    return () => unsub();
  }, [isUserVerifiedForAccess, syncUserProfile]);

  // Auto-retry profile sync if the browser regains network connectivity
  useEffect(() => {
    const handleOnline = () => {
      if (firebaseUser && isEmailVerified && !userProfile && profileSyncError && !initializingProfile) {
        void syncUserProfile(firebaseUser);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [firebaseUser, isEmailVerified, userProfile, profileSyncError, initializingProfile, syncUserProfile]);

  // Attach real-time Firestore listeners only AFTER profile initialization finishes
  // to avoid competing getDoc + onSnapshot targets on the same user/wallet docs.
  useEffect(() => {
    if (!firebaseUser || !isEmailVerified || initializedUid !== firebaseUser.uid) return;
    const uid = firebaseUser.uid;
    const unsubs: Unsubscribe[] = [];
    let retryTimer: number | null = null;

    const handleListenerError = (error: unknown, op: OperationType, path: string) => {
      if (isOfflineOrTransientFirestoreError(error)) {
        console.warn(`Transient Firestore listener warning (${path}):`, error);
        if (listenerRetriesRef.current < 2 && retryTimer === null) {
          listenerRetriesRef.current += 1;
          retryTimer = window.setTimeout(() => {
            setListenerEpoch((n) => n + 1);
          }, 1500);
        }
        return;
      }
      try {
        handleFirestoreError(error, op, path);
      } catch {
        // Logged by handleFirestoreError; avoid uncaught exception inside SDK callback
      }
    };

    // 1. Global Admin Settings
    unsubs.push(
      onSnapshot(
        doc(db, 'admin_settings', 'global'),
        (snap) => {
          if (snap.exists()) {
            const raw = snap.data() as Partial<AdminSettings>;
            setSettings({
              ...sanitizeAdminSettings(raw),
              updatedAt: raw.updatedAt ?? null,
            });
          } else {
            setSettings(DEFAULT_ADMIN_SETTINGS);
          }
        },
        (error) => handleListenerError(error, OperationType.GET, 'admin_settings/global'),
      ),
    );

    // 1b. Global Facebook ID Name Pool (single compact doc, 1 read)
    unsubs.push(
      onSnapshot(
        doc(db, 'id_name_pools', 'global'),
        (snap) => {
          if (snap.exists()) {
            const raw = snap.data()?.names;
            if (Array.isArray(raw)) {
              setIdNamePool(
                deduplicateNameStrings(raw.map((item) => String(item || ''))).uniqueNames,
              );
            } else {
              setIdNamePool([]);
            }
          } else {
            setIdNamePool([]);
          }
        },
        (error) => handleListenerError(error, OperationType.GET, 'id_name_pools/global'),
      ),
    );

    // 2. User Profile
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setUserProfile(snap.data() as UserProfile);
            setProfileSyncError(null);
          } else if (!snap.metadata.fromCache) {
            // Admin deleted this user's profile: cleanly sign them out so they return as an unknown new user
            pushToast(
              'info',
              'Account Reset',
              'Your account data was cleared by Admin. You can sign in again anytime to start fresh as a new user.',
            );
            void signOut(auth);
          }
        },
        (error) => handleListenerError(error, OperationType.GET, `users/${uid}`),
      ),
    );

    // 3. Wallet
    unsubs.push(
      onSnapshot(
        doc(db, 'wallets', uid),
        (snap) => {
          if (snap.exists()) {
            setWallet(snap.data() as UserWallet);
          }
        },
        (error) => handleListenerError(error, OperationType.GET, `wallets/${uid}`),
      ),
    );

    // 4. Payment Methods
    unsubs.push(
      onSnapshot(
        doc(db, 'payment_methods', uid),
        (snap) => {
          setPaymentMethod(snap.exists() ? (snap.data() as PaymentMethod) : null);
        },
        (error) => handleListenerError(error, OperationType.GET, `payment_methods/${uid}`),
      ),
    );

    // 5. Training Purchases
    unsubs.push(
      onSnapshot(
        query(collection(db, 'training_purchases'), where('userId', '==', uid)),
        (snap) => {
          setTrainingPurchases(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TrainingPurchase, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'training_purchases'),
      ),
    );

    // 6. Plan Purchases
    unsubs.push(
      onSnapshot(
        query(collection(db, 'plan_purchases'), where('userId', '==', uid)),
        (snap) => {
          setPlanPurchases(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PlanPurchase, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'plan_purchases'),
      ),
    );

    // 7. User Facebook Pages
    unsubs.push(
      onSnapshot(
        query(collection(db, 'facebook_pages'), where('userId', '==', uid)),
        (snap) => {
          const pages = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<FacebookPageLink, 'id'>) }))
            .sort((a, b) => a.slotIndex - b.slotIndex);
          setMyPages(pages);
        },
        (error) => handleListenerError(error, OperationType.LIST, 'facebook_pages'),
      ),
    );

    // 8. Active Daily Instructions
    unsubs.push(
      onSnapshot(
        query(collection(db, 'daily_instructions'), where('isActive', '==', true)),
        (snap) => {
          setDailyInstructions(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyInstruction, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'daily_instructions'),
      ),
    );

    // 9. Daily Submissions
    unsubs.push(
      onSnapshot(
        query(collection(db, 'daily_submissions'), where('userId', '==', uid)),
        (snap) => {
          setMySubmissions(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailySubmission, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'daily_submissions'),
      ),
    );

    // 10. Weekly Verifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'weekly_verifications'), where('userId', '==', uid)),
        (snap) => {
          setMyVerifications(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WeeklyVerification, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'weekly_verifications'),
      ),
    );

    // 11. Weekly Salaries
    unsubs.push(
      onSnapshot(
        query(collection(db, 'weekly_salaries'), where('userId', '==', uid)),
        (snap) => {
          setMySalaries(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WeeklySalary, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'weekly_salaries'),
      ),
    );

    // 12. Direct Referrals
    unsubs.push(
      onSnapshot(
        query(collection(db, 'affiliate_referrals'), where('referrerUid', '==', uid)),
        (snap) => {
          setMyReferrals(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AffiliateReferral, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'affiliate_referrals'),
      ),
    );

    // 13. Weekly Commissions
    unsubs.push(
      onSnapshot(
        query(collection(db, 'weekly_commissions'), where('referrerUid', '==', uid)),
        (snap) => {
          setMyCommissions(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WeeklyCommission, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'weekly_commissions'),
      ),
    );

    // 14. Wallet Transactions
    unsubs.push(
      onSnapshot(
        query(collection(db, 'wallet_transactions'), where('userId', '==', uid)),
        (snap) => {
          setMyTransactions(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTransaction, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'wallet_transactions'),
      ),
    );

    // 15. Withdrawals
    unsubs.push(
      onSnapshot(
        query(collection(db, 'withdrawal_requests'), where('userId', '==', uid)),
        (snap) => {
          setMyWithdrawals(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'withdrawal_requests'),
      ),
    );

    // 16. Notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('userId', '==', uid)),
        (snap) => {
          setMyNotifications(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'notifications'),
      ),
    );

    // 17. Support Tickets
    unsubs.push(
      onSnapshot(
        query(collection(db, 'support_tickets'), where('userId', '==', uid)),
        (snap) => {
          setMySupportTickets(
            sortByCreatedDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) })),
            ),
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'support_tickets'),
      ),
    );

    return () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, isEmailVerified, initializedUid, listenerEpoch]);

  const isAdmin = Boolean(
    userProfile?.role === 'admin' ||
      (isBootstrapAdminEmail(firebaseUser?.email) && isEmailVerified),
  );

  const handleLogout = useCallback(async () => {
    await signOut(auth);
    pushToast('info', 'Signed Out', 'You have been securely logged out.');
  }, [pushToast]);

  return (
    <AppContext.Provider
      value={{
        firebaseUser,
        isEmailVerified,
        authReady,
        initializingProfile,
        profileSyncError,
        retryProfileSync,
        userProfile,
        isAdmin,
        portalMode,
        setPortalMode,
        userView,
        setUserView,
        selectedPaymentPlan,
        setSelectedPaymentPlan,
        adminView,
        setAdminView,
        settings,
        idNamePool,
        wallet,
        paymentMethod,
        trainingPurchases,
        planPurchases,
        myPages,
        dailyInstructions,
        mySubmissions,
        myVerifications,
        mySalaries,
        myReferrals,
        myCommissions,
        myTransactions,
        myWithdrawals,
        myNotifications,
        mySupportTickets,
        toasts,
        pushToast,
        dismissToast,
        currency,
        setCurrency,
        toggleCurrency,
        handleLogout,
        setPendingSignupMeta,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
