import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  isBootstrapAdminEmail,
  db,
  handleFirestoreError,
  isOfflineOrTransientFirestoreError,
  OperationType,
} from './firebase';
import {
  calculateWeeklySalary,
  canonicalizeFacebookUrl,
  DEFAULT_ADMIN_SETTINGS,
  deduplicateNameStrings,
  DUPLICATE_FB_ERROR_MESSAGE,
  generateDocId,
  generateShortCode,
  getAffiliateCommissionPercent,
  getCurrentWeekKey,
  getLinkCategoryMeta,
  getPerApprovedPageCommission,
  getPerLinkAmount,
  getTodayDateKey,
  MAX_LINKS_PER_SECTION,
  normalizePoolNameKey,
  normalizeTelegramUsername,
  parseBulkNameListWithStats,
  round2,
  sanitizeAdminSettings,
  sanitizePlanCardConfig,
  sanitizeTelegramCardsConfig,
  TOTAL_LINK_SECTIONS,
  validateFacebookProofUrl,
} from './utils';
import type {
  AdminSettings,
  AssignedNamePoolItem,
  DailyInstruction,
  DailySubmissionStatus,
  FacebookLinkCategory,
  FacebookPageLink,
  FacebookPageStatus,
  PaymentMethod,
  PlanCardConfig,
  PlanPagesCount,
  PlanPurchase,
  TelegramCardsConfig,
  TrainingPurchase,
  UserProfile,
  UserWallet,
  WalletTransactionType,
  WeeklyVerification,
  WithdrawalRequest,
  WithdrawalStatus,
} from '../types';

export async function createNotification(
  userId: string,
  eventType: string,
  title: string,
  message: string,
) {
  const id = generateDocId('ntf');
  try {
    await setDoc(doc(db, 'notifications', id), {
      userId,
      eventType,
      title: title.slice(0, 160),
      message: message.slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function logAdminAction(
  adminUid: string,
  adminEmail: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string,
) {
  const id = generateDocId('log');
  try {
    await setDoc(doc(db, 'admin_activity_logs', id), {
      adminUid,
      adminEmail,
      action: action.slice(0, 160),
      targetType: targetType.slice(0, 80),
      targetId: targetId.slice(0, 128),
      details: details.slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admin_activity_logs/${id}`);
  }
}

async function withOfflineRetry<T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries && isOfflineOrTransientFirestoreError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

/**
 * Ensures new user document, zero-initialized wallet, referral code index,
 * referral linkage, and (for bootstrap admin) default global settings exist.
 */
export async function ensureUserInitialized(
  fbUser: FirebaseUser,
  options?: { fullName?: string; referralCodeInput?: string },
): Promise<UserProfile> {
  const uid = fbUser.uid;
  const userRef = doc(db, 'users', uid);
  const isBootstrapAdmin = isBootstrapAdminEmail(fbUser.email) && fbUser.emailVerified;

  // Bootstrap global settings if admin signs in and settings doc doesn't exist yet
  if (isBootstrapAdmin) {
    try {
      const settingsSnap = await withOfflineRetry(() => getDoc(doc(db, 'admin_settings', 'global')), 1);
      if (!settingsSnap.exists()) {
        await setDoc(doc(db, 'admin_settings', 'global'), {
          ...sanitizeAdminSettings(DEFAULT_ADMIN_SETTINGS),
          updatedAt: serverTimestamp(),
        });
      }
      const adminSnap = await withOfflineRetry(() => getDoc(doc(db, 'admins', uid)), 1);
      if (!adminSnap.exists()) {
        await setDoc(doc(db, 'admins', uid), {
          uid,
          email: fbUser.email || BOOTSTRAP_ADMIN_EMAIL,
          addedBy: 'bootstrap',
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn('Admin settings bootstrap warning:', err);
    }
  }

  let existingSnap;
  try {
    existingSnap = await withOfflineRetry(() => getDoc(userRef), 2);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  if (existingSnap.exists()) {
    let profile = existingSnap.data() as UserProfile;
    if (isBootstrapAdmin && (profile.role !== 'admin' || !profile.trainingVerified || profile.trainingStatus !== 'verified')) {
      try {
        await updateDoc(userRef, {
          role: 'admin',
          trainingVerified: true,
          trainingStatus: 'verified',
          updatedAt: serverTimestamp(),
        });
        profile = {
          ...profile,
          role: 'admin',
          trainingVerified: true,
          trainingStatus: 'verified',
        };
      } catch (err) {
        console.warn('Bootstrap admin profile promotion warning:', err);
      }
    }
    // Ensure wallet exists
    try {
      const walletSnap = await withOfflineRetry(() => getDoc(doc(db, 'wallets', uid)), 1);
      if (!walletSnap.exists()) {
        await setDoc(doc(db, 'wallets', uid), {
          userId: uid,
          availableBalance: 0,
          reservedBalance: 0,
          pendingEarnings: 0,
          totalSalaryIncome: 0,
          totalAffiliateIncome: 0,
          currentWeekEarnings: 0,
          totalWithdrawn: 0,
          lifetimeEarnings: 0,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `wallets/${uid}`);
    }
    // Non-blocking self-heal: ensure user's referral_codes lookup doc exists so referral links always resolve
    if (profile.referralCode && /^[A-Z0-9_-]{3,32}$/i.test(profile.referralCode)) {
      const normalizedRefCode = profile.referralCode.trim().toUpperCase();
      try {
        const refCodeRef = doc(db, 'referral_codes', normalizedRefCode);
        const refCodeSnap = await getDoc(refCodeRef);
        if (!refCodeSnap.exists()) {
          await setDoc(refCodeRef, {
            code: normalizedRefCode,
            ownerUid: uid,
            ownerCode: (profile.userCode || generateShortCode('PW-', uid)).slice(0, 32),
            ownerName: (profile.fullName || 'Creator').slice(0, 120),
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.warn('Referral code lookup self-heal warning:', err);
      }
    }
    return profile;
  }

  // Create new profile
  const fullName = (
    options?.fullName?.trim() ||
    fbUser.displayName?.trim() ||
    fbUser.email?.split('@')[0] ||
    'Creator'
  ).slice(0, 120);
  const safeEmail = (fbUser.email?.trim() || `${uid.slice(0, 12)}@user.local`).slice(0, 200);
  const userCode = generateShortCode('PW-', uid);
  const randSuffix = Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, 'X');
  const referralCode = `${generateShortCode('REF', uid)}${randSuffix}`;

  let referredByUid = '';
  let referredByCode = '';
  const candidateRef = options?.referralCodeInput?.trim().toUpperCase();
  if (candidateRef && /^[A-Z0-9_-]{3,32}$/.test(candidateRef)) {
    try {
      const refSnap = await getDoc(doc(db, 'referral_codes', candidateRef));
      if (refSnap.exists()) {
        const refData = refSnap.data();
        const ownerUid = typeof refData.ownerUid === 'string' ? refData.ownerUid.trim() : '';
        const ownerRefCode = typeof refData.code === 'string' ? refData.code.trim().toUpperCase() : '';
        if (
          ownerUid &&
          ownerUid !== uid &&
          /^[a-zA-Z0-9_-]{1,128}$/.test(ownerUid) &&
          /^[A-Z0-9_-]{3,32}$/.test(ownerRefCode)
        ) {
          referredByUid = ownerUid;
          referredByCode = ownerRefCode;
        }
      }
    } catch {
      // Ignore invalid referral lookup
    }
  }

  const newProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> & {
    createdAt: ReturnType<typeof serverTimestamp>;
    updatedAt: ReturnType<typeof serverTimestamp>;
  } = {
    uid,
    userCode,
    fullName,
    email: safeEmail,
    phone: '',
    photoUrl: (fbUser.photoURL || '').slice(0, 250000),
    role: isBootstrapAdmin ? 'admin' : 'user',
    referralCode,
    referredByUid,
    referredByCode,
    trainingVerified: isBootstrapAdmin ? true : false,
    trainingStatus: isBootstrapAdmin ? 'verified' : 'not_purchased',
    activePlanPages: 0,
    activePlanPurchaseId: '',
    accountStatus: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const walletRef = doc(db, 'wallets', uid);
  let walletAlreadyExists = false;
  try {
    const existingWalletSnap = await withOfflineRetry(() => getDoc(walletRef), 1);
    walletAlreadyExists = existingWalletSnap.exists();
  } catch {
    // Proceed to attempt creation
  }

  try {
    const coreBatch = writeBatch(db);
    coreBatch.set(userRef, newProfile);
    if (!walletAlreadyExists) {
      coreBatch.set(walletRef, {
        userId: uid,
        availableBalance: 0,
        reservedBalance: 0,
        pendingEarnings: 0,
        totalSalaryIncome: 0,
        totalAffiliateIncome: 0,
        currentWeekEarnings: 0,
        totalWithdrawn: 0,
        lifetimeEarnings: 0,
        updatedAt: serverTimestamp(),
      });
    }
    await coreBatch.commit();
  } catch (error) {
    // Recover cleanly if a concurrent tab/retry already created the user doc
    try {
      const racedSnap = await getDoc(userRef);
      if (racedSnap.exists()) {
        return racedSnap.data() as UserProfile;
      }
    } catch {
      // Fall through to structured error
    }
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
  }

  // Secondary onboarding records (non-blocking so a collision or pre-existing doc never blocks signup)
  try {
    const refCodeRef = doc(db, 'referral_codes', referralCode);
    const refCodeSnap = await getDoc(refCodeRef);
    if (!refCodeSnap.exists()) {
      await setDoc(refCodeRef, {
        code: referralCode,
        ownerUid: uid,
        ownerCode: userCode,
        ownerName: fullName,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Non-blocking referral code index warning:', err);
  }

  if (referredByUid && referredByCode) {
    try {
      const referralDocId = `${referredByUid}_${uid}`;
      const affiliateRef = doc(db, 'affiliate_referrals', referralDocId);
      const affiliateSnap = await getDoc(affiliateRef);
      if (!affiliateSnap.exists()) {
        await setDoc(affiliateRef, {
          referrerUid: referredByUid,
          referrerCode: referredByCode,
          referredUid: uid,
          referredCode: userCode,
          referredName: fullName,
          referredPlanPages: 0,
          activePagesCount: 0,
          inactivePagesCount: 0,
          trainingVerified: false,
          status: 'pending',
          lastWeekCommission: 0,
          totalCommissionEarned: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn('Non-blocking affiliate referral link warning:', err);
    }
  }

  try {
    const notifId = generateDocId('ntf');
    await setDoc(doc(db, 'notifications', notifId), {
      userId: uid,
      eventType: 'registration_successful',
      title: 'Registration Successful',
      message: `Welcome to Facebook Earner, ${fullName}! Your Unique User ID is ${userCode}.`,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Non-blocking welcome notification warning:', err);
  }

  const createdSnap = await getDoc(userRef);
  return createdSnap.data() as UserProfile;
}

export async function updateUserProfile(
  uid: string,
  updates: { fullName: string; phone: string; photoUrl: string },
) {
  try {
    await updateDoc(doc(db, 'users', uid), {
      fullName: updates.fullName.trim().slice(0, 120),
      phone: updates.phone.trim().slice(0, 30),
      photoUrl: updates.photoUrl.slice(0, 250000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// ==================== PAID TRAINING ====================

export async function submitTrainingPayment(
  user: UserProfile,
  amount: number,
  utrNumber: string,
  receiptUrl: string,
) {
  const purchaseId = generateDocId('trn');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'training_purchases', purchaseId), {
      userId: user.uid,
      userCode: user.userCode,
      userName: user.fullName,
      userEmail: user.email,
      amount: round2(amount),
      utrNumber: utrNumber.trim().slice(0, 100),
      receiptUrl: receiptUrl.slice(0, 300000),
      status: 'pending',
      adminNote: '',
      verifiedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      trainingStatus: 'pending',
      updatedAt: serverTimestamp(),
    });
    const notifId = generateDocId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      userId: user.uid,
      eventType: 'training_payment_received',
      title: 'Training Payment Received',
      message: `Your payment of ₹${amount} (UTR: ${utrNumber.trim()}) has been submitted for Admin verification.`.slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    // Auto-assign a random name from Admin Name Pool on purchase (if available and not already assigned)
    if (!user.assignedPageName) {
      try {
        await assignRandomNameFromPool(user);
      } catch {
        // Non-blocking if name pool is empty
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `training_purchases/${purchaseId}`);
  }
}

export async function adminVerifyTrainingPayment(
  admin: UserProfile,
  purchase: TrainingPurchase,
  decision: 'verified' | 'rejected',
  adminNote: string,
) {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'training_purchases', purchase.id), {
      status: decision,
      adminNote: adminNote.slice(0, 500),
      verifiedBy: admin.uid,
      updatedAt: serverTimestamp(),
    });

    if (decision === 'verified') {
      batch.update(doc(db, 'users', purchase.userId), {
        trainingVerified: true,
        trainingStatus: 'verified',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: purchase.userId,
        eventType: 'training_payment_verified',
        title: 'Training Payment Verified',
        message: 'Your training payment has been verified by Admin.',
        read: false,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: purchase.userId,
        eventType: 'dashboard_unlocked',
        title: 'Dashboard Unlocked',
        message: 'Your Main Dashboard, Work Plans, Affiliate Program, and Wallet are now permanently unlocked.',
        read: false,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'users', purchase.userId), {
        trainingVerified: false,
        trainingStatus: 'not_purchased',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: purchase.userId,
        eventType: 'training_payment_rejected',
        title: 'Training Payment Rejected',
        message: (adminNote || 'Your training payment could not be verified. Please check your UTR and submit again.').slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: `Training Payment ${decision === 'verified' ? 'Verified' : 'Rejected'}`,
      targetType: 'training_purchase',
      targetId: purchase.id,
      details: `${purchase.userCode} (${purchase.userName}) — ₹${purchase.amount} UTR ${purchase.utrNumber}. ${adminNote}`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    // Update referral doc if user was referred & ensure random assigned page name
    if (decision === 'verified') {
      const userSnap = await getDoc(doc(db, 'users', purchase.userId));
      const uData = userSnap.data() as UserProfile | undefined;
      if (uData?.referredByUid) {
        const refDocRef = doc(db, 'affiliate_referrals', `${uData.referredByUid}_${purchase.userId}`);
        const refSnap = await getDoc(refDocRef);
        if (refSnap.exists()) {
          await updateDoc(refDocRef, {
            trainingVerified: true,
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (uData && !uData.assignedPageName) {
        try {
          await assignRandomNameFromPool(uData, false, admin);
        } catch {
          // Non-blocking if pool is empty
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `training_purchases/${purchase.id}`);
  }
}

export async function adminToggleUserTrainingAccess(
  admin: UserProfile,
  targetUser: UserProfile,
  activate: boolean,
) {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      trainingVerified: activate,
      trainingStatus: activate ? 'verified' : 'revoked',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: targetUser.uid,
      eventType: activate ? 'dashboard_unlocked' : 'training_revoked',
      title: activate ? 'Training Access Activated' : 'Training Access Deactivated',
      message: activate
        ? 'Admin has activated your Training Access and unlocked your dashboard.'
        : 'Admin has temporarily deactivated your Training Access. Please contact Support.',
      read: false,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: activate ? 'Activated Training Access' : 'Deactivated Training Access',
      targetType: 'user',
      targetId: targetUser.uid,
      details: `${targetUser.userCode} (${targetUser.fullName})`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    if (activate && !targetUser.assignedPageName) {
      try {
        await assignRandomNameFromPool(targetUser, false, admin);
      } catch {
        // Non-blocking if pool is empty
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

// ==================== WORK PLANS & GLOBAL DUPLICATE-PROOF FB LINKS ====================

export async function enrollWorkPlan(
  user: UserProfile,
  settings: AdminSettings,
  _planPages: PlanPagesCount = 50,
  utrNumber = '',
  receiptUrl = '',
) {
  const planPages: PlanPagesCount = 50;
  const planPrice = Math.max(0, round2(Number(settings.plan50Price) || 0));
  const monthlySalarySnapshot = Math.max(0, Number(settings.plan50MonthlySalary) || 0);
  const weeklyCommissionSnapshot = Math.max(0, Number(settings.plan50WeeklyCommission) || 0);

  const purchaseId = generateDocId('pln');
  const isFree = planPrice <= 0;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'plan_purchases', purchaseId), {
      userId: user.uid,
      userCode: user.userCode,
      userName: user.fullName,
      planPages,
      planPrice,
      monthlySalarySnapshot: round2(monthlySalarySnapshot),
      weeklyCommissionSnapshot: round2(weeklyCommissionSnapshot),
      utrNumber: isFree ? 'FREE-PLAN' : utrNumber.trim().slice(0, 100),
      receiptUrl: isFree ? '' : receiptUrl.slice(0, 300000),
      paymentStatus: isFree ? 'approved' : 'pending',
      workStarted: false,
      workStartedAt: '',
      currentWeekKey: getCurrentWeekKey(),
      submittedPagesCount: 0,
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (isFree) {
      batch.update(doc(db, 'users', user.uid), {
        activePlanPages: planPages,
        activePlanPurchaseId: purchaseId,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: user.uid,
        eventType: 'plan_activated',
        title: 'Unlimited Links Work Plan Activated',
        message:
          'Your Unlimited Links Work Plan is active! Submit unlimited unique Facebook Page links on your Dashboard and start work anytime.',
        read: false,
        createdAt: serverTimestamp(),
      });
    } else {
      if (user.trainingStatus !== 'verified') {
        batch.update(doc(db, 'users', user.uid), {
          trainingStatus: 'pending',
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: user.uid,
        eventType: 'plan_payment_submitted',
        title: 'Work Plan Payment Submitted',
        message: `Payment of ₹${planPrice} (UTR: ${utrNumber.trim()}) submitted. Admin will verify it and unlock your Unlimited Links Work Plan.`.slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    if (isFree && user.referredByUid) {
      try {
        const refDocRef = doc(db, 'affiliate_referrals', `${user.referredByUid}_${user.uid}`);
        const refSnap = await getDoc(refDocRef);
        if (refSnap.exists()) {
          await updateDoc(refDocRef, {
            referredPlanPages: planPages,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking if referral linkage doesn't exist
      }
    }

    if (isFree && !user.assignedPageName) {
      try {
        await assignRandomNameFromPool(user);
      } catch {
        // Non-blocking if name pool is empty
      }
    }

    return purchaseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `plan_purchases/${purchaseId}`);
  }
}

export async function adminVerifyPlanPurchase(
  admin: UserProfile,
  plan: PlanPurchase,
  decision: 'approved' | 'rejected',
  adminNote: string,
) {
  try {
    const safePlanPages = plan.planPages === 100 || plan.planPages === 150 ? plan.planPages : 50;
    const uSnapBefore = await getDoc(doc(db, 'users', plan.userId));
    const uDataBefore = uSnapBefore.exists() ? (uSnapBefore.data() as UserProfile) : null;

    const batch = writeBatch(db);
    batch.update(doc(db, 'plan_purchases', plan.id), {
      paymentStatus: decision,
      adminNote: adminNote.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    if (decision === 'approved') {
      batch.update(doc(db, 'users', plan.userId), {
        activePlanPages: safePlanPages,
        activePlanPurchaseId: plan.id,
        trainingVerified: true,
        trainingStatus: 'verified',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: plan.userId,
        eventType: 'plan_activated',
        title: 'Payment Verified — Unlimited Links Plan Active!',
        message: `Admin verified your ₹${plan.planPrice} payment. Submit unlimited unique Facebook Page links now to start work.`.slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    } else {
      if (!uDataBefore?.trainingVerified) {
        batch.update(doc(db, 'users', plan.userId), {
          trainingStatus: 'not_purchased',
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: plan.userId,
        eventType: 'plan_rejected',
        title: 'Work Plan Payment Rejected',
        message: (adminNote || 'Your plan payment could not be verified. Please check your UTR and resubmit.').slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: `Plan Payment ${decision === 'approved' ? 'Verified & Approved' : 'Rejected'}`,
      targetType: 'plan_purchase',
      targetId: plan.id,
      details: `${plan.userCode} — Unlimited Links Plan (₹${plan.planPrice}, UTR: ${plan.utrNumber}). ${adminNote}`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    if (decision === 'approved') {
      const uSnap = await getDoc(doc(db, 'users', plan.userId));
      const uData = uSnap.data() as UserProfile | undefined;
      if (uData?.referredByUid) {
        const refDocRef = doc(db, 'affiliate_referrals', `${uData.referredByUid}_${plan.userId}`);
        const refSnap = await getDoc(refDocRef);
        if (refSnap.exists()) {
          await updateDoc(refDocRef, {
            trainingVerified: true,
            referredPlanPages: safePlanPages,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (uData && !uData.assignedPageName) {
        try {
          await assignRandomNameFromPool(uData, false, admin);
        } catch {
          // Non-blocking if pool is empty
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `plan_purchases/${plan.id}`);
  }
}

/**
 * STRICT DATABASE-LEVEL GLOBAL DUPLICATE PREVENTION
 * Atomically checks and claims global_facebook_pages/{canonicalKey} inside a Firestore transaction.
 */
export async function submitFacebookPageLinkAtomic(
  user: UserProfile,
  plan: PlanPurchase | null,
  slotIndex: number,
  rawUrl: string,
  linkCategory: FacebookLinkCategory = 'facebook_page',
): Promise<
  { success: true; pageId: string } | { success: false; error: string; isDuplicate?: boolean }
> {
  const sectionLabel = getLinkCategoryMeta(linkCategory).label;

  if (slotIndex < 1 || slotIndex > MAX_LINKS_PER_SECTION) {
    return {
      success: false,
      error: `Maximum ${MAX_LINKS_PER_SECTION} links allowed in the ${sectionLabel} section.`,
    };
  }

  const parsed = canonicalizeFacebookUrl(rawUrl);
  if (!parsed.valid) {
    return { success: false, error: parsed.error || `Invalid ${sectionLabel} URL.` };
  }

  const globalRef = doc(db, 'global_facebook_pages', parsed.canonicalKey);
  const pageId = generateDocId('fbp');
  const pageRef = doc(db, 'facebook_pages', pageId);
  const planRef = plan ? doc(db, 'plan_purchases', plan.id) : null;

  try {
    // Fast global pre-check before starting write transaction
    const existingGlobal = await getDoc(globalRef);
    if (existingGlobal.exists()) {
      return { success: false, isDuplicate: true, error: DUPLICATE_FB_ERROR_MESSAGE };
    }

    await runTransaction(db, async (tx) => {
      const globalSnap = await tx.get(globalRef);
      if (globalSnap.exists()) {
        throw new Error('DUPLICATE_FB_LINK');
      }

      let planData: PlanPurchase | null = null;
      if (planRef) {
        const planSnap = await tx.get(planRef);
        if (!planSnap.exists()) {
          throw new Error('Work plan record not found.');
        }
        planData = planSnap.data() as PlanPurchase;
        if (planData.submittedPagesCount >= MAX_LINKS_PER_SECTION * TOTAL_LINK_SECTIONS) {
          throw new Error(`Maximum ${MAX_LINKS_PER_SECTION} links per section reached.`);
        }
      }

      tx.set(globalRef, {
        canonicalKey: parsed.canonicalKey,
        normalizedUrl: parsed.normalizedUrl,
        rawUrl: parsed.rawUrl,
        linkCategory,
        ownerUserId: user.uid,
        ownerUserCode: user.userCode,
        ownerName: user.fullName,
        pageDocId: pageId,
        createdAt: serverTimestamp(),
      });

      tx.set(pageRef, {
        userId: user.uid,
        userCode: user.userCode,
        userName: user.fullName,
        planPurchaseId: plan ? plan.id : 'direct_access',
        planPages: plan ? plan.planPages : 50,
        slotIndex,
        linkCategory,
        rawUrl: parsed.rawUrl,
        normalizedUrl: parsed.normalizedUrl,
        canonicalKey: parsed.canonicalKey,
        status: 'Pending Approval',
        rejectionReason: '',
        lastWorkDate: '',
        totalApprovedTasks: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (planRef && planData) {
        tx.update(planRef, {
          submittedPagesCount: planData.submittedPagesCount + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await createNotification(
      user.uid,
      'facebook_link_submitted',
      `${sectionLabel} Link Submitted`,
      `${sectionLabel} #${slotIndex} (${parsed.normalizedUrl}) submitted and awaiting manual Admin approval.`,
    );

    return { success: true, pageId };
  } catch (error) {
    if (error instanceof Error && error.message === 'DUPLICATE_FB_LINK') {
      return { success: false, isDuplicate: true, error: DUPLICATE_FB_ERROR_MESSAGE };
    }
    const errMsg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
    if (errMsg.includes('permission') || errMsg.includes('insufficient')) {
      try {
        const recheck = await getDoc(globalRef);
        if (recheck.exists()) {
          return { success: false, isDuplicate: true, error: DUPLICATE_FB_ERROR_MESSAGE };
        }
      } catch {
        // Fall through to standard Firestore error handler
      }
    }
    if (
      error instanceof Error &&
      (error.message.includes('Work plan') || error.message.includes('Maximum'))
    ) {
      return { success: false, error: error.message };
    }
    handleFirestoreError(error, OperationType.WRITE, `global_facebook_pages/${parsed.canonicalKey}`);
  }
}

export async function startWorkOnPlan(user: UserProfile, plan: PlanPurchase) {
  if (plan.submittedPagesCount < 1) {
    throw new Error('Please submit at least 1 Facebook Page link before starting work.');
  }
  try {
    const weekKey = getCurrentWeekKey();
    await updateDoc(doc(db, 'plan_purchases', plan.id), {
      workStarted: true,
      workStartedAt: new Date().toISOString(),
      currentWeekKey: weekKey,
      updatedAt: serverTimestamp(),
    });
    await createNotification(
      user.uid,
      'work_started',
      'Work Cycle Started',
      `Your Unlimited Links work cycle (${weekKey}) has started! You can keep adding more Facebook Page links anytime.`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `plan_purchases/${plan.id}`);
  }
}

export async function adminUpdateFacebookPageStatus(
  admin: UserProfile,
  page: FacebookPageLink,
  status: FacebookPageStatus,
  rejectionReason = '',
): Promise<{ ownerCreditedAmount: number; commissionCreditedAmount: number }> {
  try {
    const isApproving = status === 'Approved' || status === 'Work Active';
    const weekKey = getCurrentWeekKey();
    const pageCategory = page.linkCategory || 'facebook_page';
    const categoryMeta = getLinkCategoryMeta(pageCategory);
    const payoutTxnId = `linkpay_${page.id}`;
    const commDocId = `affpg_${page.id}`;

    let shouldCreditOwner = false;
    let ownerWallet: UserWallet | null = null;
    let shouldCreditCommission = false;
    let referrerUid = '';
    let ownerDisplayName = page.userName || page.userCode;
    let ownerData: UserProfile | null = null;
    let referrerCode = 'REF000';
    let commPct = 10;
    let perLinkAmt = 1.5;
    let commAmount = 0;
    let refWallet: UserWallet | null = null;
    let refLinkExists = false;
    let refLinkPrev: Record<string, unknown> = {};
    const safePlanPages = page.planPages === 100 || page.planPages === 150 ? page.planPages : 50;

    if (isApproving && (!page.payoutCredited || !page.commissionCredited)) {
      const [ownerSnap, settingsSnap, ownerWalletSnap, existingPayoutTxnSnap, existingCommSnap] =
        await Promise.all([
          getDoc(doc(db, 'users', page.userId)),
          getDoc(doc(db, 'admin_settings', 'global')),
          getDoc(doc(db, 'wallets', page.userId)),
          getDoc(doc(db, 'wallet_transactions', payoutTxnId)),
          getDoc(doc(db, 'weekly_commissions', commDocId)),
        ]);

      ownerData = ownerSnap.exists() ? (ownerSnap.data() as UserProfile) : null;
      if (ownerData?.fullName) ownerDisplayName = ownerData.fullName;
      referrerUid = ownerData?.referredByUid || '';

      const liveSettings: AdminSettings = settingsSnap.exists()
        ? { ...DEFAULT_ADMIN_SETTINGS, ...(settingsSnap.data() as Partial<AdminSettings>) }
        : DEFAULT_ADMIN_SETTINGS;
      perLinkAmt = getPerLinkAmount(liveSettings, ownerData, pageCategory);

      if (!page.payoutCredited && !existingPayoutTxnSnap.exists() && perLinkAmt > 0) {
        ownerWallet = ownerWalletSnap.exists()
          ? (ownerWalletSnap.data() as UserWallet)
          : {
              userId: page.userId,
              availableBalance: 0,
              reservedBalance: 0,
              pendingEarnings: 0,
              totalSalaryIncome: 0,
              totalAffiliateIncome: 0,
              currentWeekEarnings: 0,
              totalWithdrawn: 0,
              lifetimeEarnings: 0,
            };
        shouldCreditOwner = true;
      }

      if (
        !page.commissionCredited &&
        referrerUid &&
        referrerUid !== page.userId &&
        !existingCommSnap.exists()
      ) {
        commPct = getAffiliateCommissionPercent(liveSettings);
        commAmount = getPerApprovedPageCommission(liveSettings, ownerData, pageCategory);

        if (commAmount > 0) {
          const [refWalletSnap, refLinkSnap, referrerUserSnap] = await Promise.all([
            getDoc(doc(db, 'wallets', referrerUid)),
            getDoc(doc(db, 'affiliate_referrals', `${referrerUid}_${page.userId}`)),
            getDoc(doc(db, 'users', referrerUid)),
          ]);
          if (referrerUserSnap.exists()) {
            const refUser = referrerUserSnap.data() as UserProfile;
            if (refUser.referralCode && refUser.referralCode.trim().length >= 3) {
              referrerCode = refUser.referralCode.trim().toUpperCase().slice(0, 32);
            }
          } else if (ownerData?.referredByCode && ownerData.referredByCode.trim().length >= 3) {
            referrerCode = ownerData.referredByCode.trim().toUpperCase().slice(0, 32);
          }
          refWallet = refWalletSnap.exists()
            ? (refWalletSnap.data() as UserWallet)
            : {
                userId: referrerUid,
                availableBalance: 0,
                reservedBalance: 0,
                pendingEarnings: 0,
                totalSalaryIncome: 0,
                totalAffiliateIncome: 0,
                currentWeekEarnings: 0,
                totalWithdrawn: 0,
                lifetimeEarnings: 0,
              };
          if (refLinkSnap.exists()) {
            refLinkExists = true;
            refLinkPrev = refLinkSnap.data() as Record<string, unknown>;
          }
          shouldCreditCommission = true;
        }
      }
    }

    const batch = writeBatch(db);
    const pageUpdatePayload: Record<string, unknown> = {
      status,
      rejectionReason: rejectionReason.slice(0, 400),
      updatedAt: serverTimestamp(),
    };
    if (shouldCreditOwner) {
      pageUpdatePayload.payoutCredited = true;
      pageUpdatePayload.payoutAmountCredited = perLinkAmt;
    }
    if (shouldCreditCommission) {
      pageUpdatePayload.commissionCredited = true;
    }
    batch.update(doc(db, 'facebook_pages', page.id), pageUpdatePayload);

    let eventType = 'facebook_link_updated';
    let title = `${categoryMeta.label} Status: ${status}`;
    let message = `${categoryMeta.slotPrefix} #${page.slotIndex} (${page.normalizedUrl}) is now marked as ${status}.`;
    if (status === 'Approved' || status === 'Work Active') {
      eventType = 'facebook_link_approved';
      title = `${categoryMeta.label} Approved`;
      message = shouldCreditOwner
        ? `${categoryMeta.label} (${categoryMeta.slotPrefix} #${page.slotIndex} — ${page.normalizedUrl}) approved! ₹${perLinkAmt.toFixed(2)} instantly credited to your Wallet.`
        : `${categoryMeta.slotPrefix} #${page.slotIndex} (${page.normalizedUrl}) has been approved (${status}).`;
    } else if (status === 'Rejected') {
      eventType = 'facebook_link_rejected';
      title = `${categoryMeta.label} Rejected`;
      message = `${categoryMeta.slotPrefix} #${page.slotIndex} (${page.normalizedUrl}) was rejected. ${rejectionReason || ''}`.trim();
    } else if (status === 'Page Deactivated') {
      eventType = 'page_deactivated';
      title = 'Page Deactivated';
      message = `${categoryMeta.slotPrefix} #${page.slotIndex} (${page.normalizedUrl}) was marked Page Deactivated. Earnings will not accrue for deactivated links.`;
    }

    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: page.userId,
      eventType,
      title: title.slice(0, 120),
      message: message.slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'page_activity_records', generateDocId('par')), {
      pageId: page.id,
      userId: page.userId,
      userCode: page.userCode,
      pageUrl: page.normalizedUrl,
      weekKey,
      previousStatus: page.status,
      newStatus: status,
      reason: rejectionReason.slice(0, 400),
      changedBy: admin.uid,
      createdAt: serverTimestamp(),
    });

    if (shouldCreditOwner && ownerWallet && perLinkAmt > 0) {
      const prevAvail = Number(ownerWallet.availableBalance || 0);
      const prevRes = Number(ownerWallet.reservedBalance || 0);
      const prevPend = Number(ownerWallet.pendingEarnings || 0);
      const prevSalary = Number(ownerWallet.totalSalaryIncome || 0);
      const prevAff = Number(ownerWallet.totalAffiliateIncome || 0);
      const prevWeek = Number(ownerWallet.currentWeekEarnings || 0);
      const prevWithdrawn = Number(ownerWallet.totalWithdrawn || 0);
      const prevLifetime = Number(ownerWallet.lifetimeEarnings || 0);

      batch.set(doc(db, 'wallets', page.userId), {
        userId: page.userId,
        availableBalance: Math.max(0, round2(prevAvail + perLinkAmt)),
        reservedBalance: Math.max(0, round2(prevRes)),
        pendingEarnings: Math.max(0, round2(prevPend)),
        totalSalaryIncome: Math.max(0, round2(prevSalary + perLinkAmt)),
        totalAffiliateIncome: Math.max(0, round2(prevAff)),
        currentWeekEarnings: Math.max(0, round2(prevWeek + perLinkAmt)),
        totalWithdrawn: Math.max(0, round2(prevWithdrawn)),
        lifetimeEarnings: Math.max(0, round2(prevLifetime + perLinkAmt)),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'wallet_transactions', payoutTxnId), {
        txnCode: generateShortCode('TXN-'),
        userId: page.userId,
        type: 'Link Approval Credit' as WalletTransactionType,
        direction: 'credit',
        amount: perLinkAmt,
        description: `Approved ${categoryMeta.label} (${categoryMeta.slotPrefix} #${page.slotIndex}): ${page.normalizedUrl}`.slice(0, 400),
        referenceId: page.id,
        status: 'Completed',
        createdAt: serverTimestamp(),
      });
    }

    if (shouldCreditCommission && referrerUid && refWallet && commAmount > 0) {
      batch.set(doc(db, 'weekly_commissions', commDocId), {
        referrerUid,
        referredUid: page.userId,
        referredName: (ownerDisplayName || 'Creator').slice(0, 120),
        verificationId: `pg_${page.id}`.slice(0, 128),
        weekKey,
        planPages: safePlanPages,
        verifiedActivePages: 1,
        weeklyCommissionRate: commPct,
        amount: commAmount,
        status: 'credited',
        createdAt: serverTimestamp(),
      });

      const prevAvail = Number(refWallet.availableBalance || 0);
      const prevRes = Number(refWallet.reservedBalance || 0);
      const prevPend = Number(refWallet.pendingEarnings || 0);
      const prevSalary = Number(refWallet.totalSalaryIncome || 0);
      const prevAff = Number(refWallet.totalAffiliateIncome || 0);
      const prevWeek = Number(refWallet.currentWeekEarnings || 0);
      const prevWithdrawn = Number(refWallet.totalWithdrawn || 0);
      const prevLifetime = Number(refWallet.lifetimeEarnings || 0);

      batch.set(doc(db, 'wallets', referrerUid), {
        userId: referrerUid,
        availableBalance: Math.max(0, round2(prevAvail + commAmount)),
        reservedBalance: Math.max(0, round2(prevRes)),
        pendingEarnings: Math.max(0, round2(prevPend)),
        totalSalaryIncome: Math.max(0, round2(prevSalary)),
        totalAffiliateIncome: Math.max(0, round2(prevAff + commAmount)),
        currentWeekEarnings: Math.max(0, round2(prevWeek + commAmount)),
        totalWithdrawn: Math.max(0, round2(prevWithdrawn)),
        lifetimeEarnings: Math.max(0, round2(prevLifetime + commAmount)),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'wallet_transactions', generateDocId('txn')), {
        txnCode: generateShortCode('TXN-'),
        userId: referrerUid,
        type: 'Affiliate Commission' as WalletTransactionType,
        direction: 'credit',
        amount: commAmount,
        description: `Affiliate commission (${commPct}% of ₹${perLinkAmt.toFixed(2)}) for approved ${categoryMeta.label} ${page.normalizedUrl} by ${ownerDisplayName}`.slice(0, 400),
        referenceId: page.id,
        status: 'Completed',
        createdAt: serverTimestamp(),
      });

      const refLinkDocRef = doc(db, 'affiliate_referrals', `${referrerUid}_${page.userId}`);
      if (refLinkExists) {
        const prevActive = Number(refLinkPrev.activePagesCount || 0);
        const prevLast = Number(refLinkPrev.lastWeekCommission || 0);
        const prevTotal = Number(refLinkPrev.totalCommissionEarned || 0);
        batch.update(refLinkDocRef, {
          referredPlanPages: safePlanPages,
          activePagesCount: prevActive + 1,
          status: 'active',
          lastWeekCommission: round2(prevLast + commAmount),
          totalCommissionEarned: round2(prevTotal + commAmount),
          updatedAt: serverTimestamp(),
        });
      } else {
        const referredCode = (ownerData?.userCode || page.userCode || 'PW-000').slice(0, 32);
        batch.set(refLinkDocRef, {
          referrerUid,
          referrerCode,
          referredUid: page.userId,
          referredCode: referredCode.length >= 3 ? referredCode : 'PW-000',
          referredName: (ownerDisplayName || 'Creator').slice(0, 120),
          referredPlanPages: safePlanPages,
          activePagesCount: 1,
          inactivePagesCount: 0,
          trainingVerified: Boolean(ownerData?.trainingVerified),
          status: 'active',
          lastWeekCommission: commAmount,
          totalCommissionEarned: commAmount,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: referrerUid,
        eventType: 'affiliate_page_commission',
        title: 'Affiliate Commission Credited',
        message: `₹${commAmount.toFixed(2)} (${commPct}% of ₹${perLinkAmt.toFixed(2)}) credited to your Wallet for approved ${categoryMeta.label} ${page.normalizedUrl} by ${ownerDisplayName}.`.slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: `Page Status -> ${status}`,
      targetType: 'facebook_page',
      targetId: page.id,
      details: `${page.userCode} ${categoryMeta.slotPrefix} #${page.slotIndex} (${page.normalizedUrl})${
        shouldCreditOwner ? ` | Owner Wallet +₹${perLinkAmt.toFixed(2)} (${categoryMeta.shortLabel})` : ''
      }${
        shouldCreditCommission ? ` | Affiliate +₹${commAmount.toFixed(2)} (${commPct}%)` : ''
      } ${rejectionReason}`.trim().slice(0, 1000),
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      ownerCreditedAmount: shouldCreditOwner ? perLinkAmt : 0,
      commissionCreditedAmount: shouldCreditCommission ? commAmount : 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `facebook_pages/${page.id}`);
  }
}

export async function adminBulkApproveUserLinks(
  admin: UserProfile,
  targetUser: UserProfile,
  pages: FacebookPageLink[],
): Promise<{
  approvedCount: number;
  totalOwnerPayoutCredited: number;
  totalCommissionCredited: number;
}> {
  const pagesToApprove = pages.filter(
    (p) => p.userId === targetUser.uid && p.status === 'Pending Approval',
  );
  if (pagesToApprove.length === 0) {
    return { approvedCount: 0, totalOwnerPayoutCredited: 0, totalCommissionCredited: 0 };
  }

  try {
    const weekKey = getCurrentWeekKey();
    const [ownerSnap, settingsSnap, ownerWalletSnap] = await Promise.all([
      getDoc(doc(db, 'users', targetUser.uid)),
      getDoc(doc(db, 'admin_settings', 'global')),
      getDoc(doc(db, 'wallets', targetUser.uid)),
    ]);

    const ownerData = ownerSnap.exists() ? (ownerSnap.data() as UserProfile) : targetUser;
    const ownerDisplayName = (ownerData.fullName || targetUser.fullName || targetUser.userCode).slice(0, 120);
    const referrerUid =
      ownerData.referredByUid && ownerData.referredByUid !== targetUser.uid
        ? ownerData.referredByUid
        : '';

    const liveSettings: AdminSettings = settingsSnap.exists()
      ? { ...DEFAULT_ADMIN_SETTINGS, ...(settingsSnap.data() as Partial<AdminSettings>) }
      : DEFAULT_ADMIN_SETTINGS;
    const commPct = getAffiliateCommissionPercent(liveSettings);

    const ownerWallet: UserWallet = ownerWalletSnap.exists()
      ? (ownerWalletSnap.data() as UserWallet)
      : {
          userId: targetUser.uid,
          availableBalance: 0,
          reservedBalance: 0,
          pendingEarnings: 0,
          totalSalaryIncome: 0,
          totalAffiliateIncome: 0,
          currentWeekEarnings: 0,
          totalWithdrawn: 0,
          lifetimeEarnings: 0,
        };

    // Determine which pages are eligible for instant owner wallet payout (deduplicated via wallet_transactions/linkpay_{id})
    const ownerEligiblePageAmounts = new Map<string, number>();
    const candidateOwnerPages = pagesToApprove.filter((p) => !p.payoutCredited);
    const CHECK_CHUNK = 25;
    for (let i = 0; i < candidateOwnerPages.length; i += CHECK_CHUNK) {
      const slice = candidateOwnerPages.slice(i, i + CHECK_CHUNK);
      const snaps = await Promise.all(
        slice.map((pg) => getDoc(doc(db, 'wallet_transactions', `linkpay_${pg.id}`))),
      );
      snaps.forEach((snap, idx) => {
        if (!snap.exists()) {
          const pg = slice[idx];
          const pgPayout = getPerLinkAmount(
            liveSettings,
            ownerData,
            pg.linkCategory || 'facebook_page',
          );
          if (pgPayout > 0) {
            ownerEligiblePageAmounts.set(pg.id, pgPayout);
          }
        }
      });
    }

    // Determine which pages are eligible for affiliate commission (deduplicated against weekly_commissions)
    const commEligiblePageAmounts = new Map<string, number>();
    let refWallet: UserWallet | null = null;
    let refLinkExists = false;
    let refLinkPrev: Record<string, unknown> = {};
    let referrerCode = 'REF000';

    if (referrerUid && commPct > 0) {
      const candidatePages = pagesToApprove.filter((p) => !p.commissionCredited);
      for (let i = 0; i < candidatePages.length; i += CHECK_CHUNK) {
        const slice = candidatePages.slice(i, i + CHECK_CHUNK);
        const snaps = await Promise.all(
          slice.map((pg) => getDoc(doc(db, 'weekly_commissions', `affpg_${pg.id}`))),
        );
        snaps.forEach((snap, idx) => {
          if (!snap.exists()) {
            const pg = slice[idx];
            const pgComm = getPerApprovedPageCommission(
              liveSettings,
              ownerData,
              pg.linkCategory || 'facebook_page',
            );
            if (pgComm > 0) {
              commEligiblePageAmounts.set(pg.id, pgComm);
            }
          }
        });
      }

      if (commEligiblePageAmounts.size > 0) {
        const [refWalletSnap, refLinkSnap, referrerUserSnap] = await Promise.all([
          getDoc(doc(db, 'wallets', referrerUid)),
          getDoc(doc(db, 'affiliate_referrals', `${referrerUid}_${targetUser.uid}`)),
          getDoc(doc(db, 'users', referrerUid)),
        ]);
        if (referrerUserSnap.exists()) {
          const refUser = referrerUserSnap.data() as UserProfile;
          if (refUser.referralCode && refUser.referralCode.trim().length >= 3) {
            referrerCode = refUser.referralCode.trim().toUpperCase().slice(0, 32);
          }
        } else if (ownerData.referredByCode && ownerData.referredByCode.trim().length >= 3) {
          referrerCode = ownerData.referredByCode.trim().toUpperCase().slice(0, 32);
        }
        refWallet = refWalletSnap.exists()
          ? (refWalletSnap.data() as UserWallet)
          : {
              userId: referrerUid,
              availableBalance: 0,
              reservedBalance: 0,
              pendingEarnings: 0,
              totalSalaryIncome: 0,
              totalAffiliateIncome: 0,
              currentWeekEarnings: 0,
              totalWithdrawn: 0,
              lifetimeEarnings: 0,
            };
        if (refLinkSnap.exists()) {
          refLinkExists = true;
          refLinkPrev = refLinkSnap.data() as Record<string, unknown>;
        }
      }
    }

    // Commit page updates + activity records + owner payout txns + commission records in safe chunks (<= 400 ops/batch)
    const PAGE_CHUNK = 100;
    for (let i = 0; i < pagesToApprove.length; i += PAGE_CHUNK) {
      const chunk = pagesToApprove.slice(i, i + PAGE_CHUNK);
      const batch = writeBatch(db);

      for (const pg of chunk) {
        const pgCategoryMeta = getLinkCategoryMeta(pg.linkCategory || 'facebook_page');
        const pgOwnerAmt = ownerEligiblePageAmounts.get(pg.id) || 0;
        const creditOwnerThisPage = pgOwnerAmt > 0;
        const pgCommAmount = commEligiblePageAmounts.get(pg.id) || 0;
        const creditCommThisPage = pgCommAmount > 0;
        const safePgPlanPages = pg.planPages === 100 || pg.planPages === 150 ? pg.planPages : 50;
        const pageUpdatePayload: Record<string, unknown> = {
          status: 'Work Active' as FacebookPageStatus,
          rejectionReason: '',
          updatedAt: serverTimestamp(),
        };
        if (creditOwnerThisPage) {
          pageUpdatePayload.payoutCredited = true;
          pageUpdatePayload.payoutAmountCredited = pgOwnerAmt;
        }
        if (creditCommThisPage) {
          pageUpdatePayload.commissionCredited = true;
        }
        batch.update(doc(db, 'facebook_pages', pg.id), pageUpdatePayload);

        batch.set(doc(db, 'page_activity_records', generateDocId('par')), {
          pageId: pg.id,
          userId: pg.userId,
          userCode: pg.userCode,
          pageUrl: pg.normalizedUrl,
          weekKey,
          previousStatus: pg.status,
          newStatus: 'Work Active',
          reason: 'Bulk approved by Admin',
          changedBy: admin.uid,
          createdAt: serverTimestamp(),
        });

        if (creditOwnerThisPage) {
          batch.set(doc(db, 'wallet_transactions', `linkpay_${pg.id}`), {
            txnCode: generateShortCode('TXN-'),
            userId: pg.userId,
            type: 'Link Approval Credit' as WalletTransactionType,
            direction: 'credit',
            amount: pgOwnerAmt,
            description: `Approved ${pgCategoryMeta.label} (${pgCategoryMeta.slotPrefix} #${pg.slotIndex}): ${pg.normalizedUrl}`.slice(0, 400),
            referenceId: pg.id,
            status: 'Completed',
            createdAt: serverTimestamp(),
          });
        }

        if (creditCommThisPage && referrerUid) {
          batch.set(doc(db, 'weekly_commissions', `affpg_${pg.id}`), {
            referrerUid,
            referredUid: pg.userId,
            referredName: ownerDisplayName || 'Creator',
            verificationId: `pg_${pg.id}`.slice(0, 128),
            weekKey,
            planPages: safePgPlanPages,
            verifiedActivePages: 1,
            weeklyCommissionRate: commPct,
            amount: pgCommAmount,
            status: 'credited',
            createdAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    }

    // Final summary batch: owner wallet credit, user notification, aggregated affiliate wallet credit, admin log
    const ownerCreditedCount = ownerEligiblePageAmounts.size;
    let totalOwnerPayoutSum = 0;
    ownerEligiblePageAmounts.forEach((amt) => {
      totalOwnerPayoutSum += amt;
    });
    const totalOwnerPayoutCredited = round2(totalOwnerPayoutSum);

    const newlyCreditedCount = commEligiblePageAmounts.size;
    let totalCommissionSum = 0;
    commEligiblePageAmounts.forEach((amt) => {
      totalCommissionSum += amt;
    });
    const totalCommissionCredited = round2(totalCommissionSum);
    const summaryBatch = writeBatch(db);

    if (totalOwnerPayoutCredited > 0) {
      const prevAvail = Number(ownerWallet.availableBalance || 0);
      const prevRes = Number(ownerWallet.reservedBalance || 0);
      const prevPend = Number(ownerWallet.pendingEarnings || 0);
      const prevSalary = Number(ownerWallet.totalSalaryIncome || 0);
      const prevAff = Number(ownerWallet.totalAffiliateIncome || 0);
      const prevWeek = Number(ownerWallet.currentWeekEarnings || 0);
      const prevWithdrawn = Number(ownerWallet.totalWithdrawn || 0);
      const prevLifetime = Number(ownerWallet.lifetimeEarnings || 0);

      summaryBatch.set(doc(db, 'wallets', targetUser.uid), {
        userId: targetUser.uid,
        availableBalance: Math.max(0, round2(prevAvail + totalOwnerPayoutCredited)),
        reservedBalance: Math.max(0, round2(prevRes)),
        pendingEarnings: Math.max(0, round2(prevPend)),
        totalSalaryIncome: Math.max(0, round2(prevSalary + totalOwnerPayoutCredited)),
        totalAffiliateIncome: Math.max(0, round2(prevAff)),
        currentWeekEarnings: Math.max(0, round2(prevWeek + totalOwnerPayoutCredited)),
        totalWithdrawn: Math.max(0, round2(prevWithdrawn)),
        lifetimeEarnings: Math.max(0, round2(prevLifetime + totalOwnerPayoutCredited)),
        updatedAt: serverTimestamp(),
      });
    }

    summaryBatch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: targetUser.uid,
      eventType: 'facebook_link_approved',
      title: 'All Submitted Links Approved',
      message: (totalOwnerPayoutCredited > 0
        ? `${pagesToApprove.length} submitted link(s) approved by Admin! ₹${totalOwnerPayoutCredited.toFixed(2)} instantly credited to your Wallet.`
        : `${pagesToApprove.length} submitted link(s) have been approved by Admin and are now Work Active.`
      ).slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
    });

    if (referrerUid && refWallet && totalCommissionCredited > 0) {
      const prevAvail = Number(refWallet.availableBalance || 0);
      const prevRes = Number(refWallet.reservedBalance || 0);
      const prevPend = Number(refWallet.pendingEarnings || 0);
      const prevSalary = Number(refWallet.totalSalaryIncome || 0);
      const prevAff = Number(refWallet.totalAffiliateIncome || 0);
      const prevWeek = Number(refWallet.currentWeekEarnings || 0);
      const prevWithdrawn = Number(refWallet.totalWithdrawn || 0);
      const prevLifetime = Number(refWallet.lifetimeEarnings || 0);

      summaryBatch.set(doc(db, 'wallets', referrerUid), {
        userId: referrerUid,
        availableBalance: Math.max(0, round2(prevAvail + totalCommissionCredited)),
        reservedBalance: Math.max(0, round2(prevRes)),
        pendingEarnings: Math.max(0, round2(prevPend)),
        totalSalaryIncome: Math.max(0, round2(prevSalary)),
        totalAffiliateIncome: Math.max(0, round2(prevAff + totalCommissionCredited)),
        currentWeekEarnings: Math.max(0, round2(prevWeek + totalCommissionCredited)),
        totalWithdrawn: Math.max(0, round2(prevWithdrawn)),
        lifetimeEarnings: Math.max(0, round2(prevLifetime + totalCommissionCredited)),
        updatedAt: serverTimestamp(),
      });

      summaryBatch.set(doc(db, 'wallet_transactions', generateDocId('txn')), {
        txnCode: generateShortCode('TXN-'),
        userId: referrerUid,
        type: 'Affiliate Commission' as WalletTransactionType,
        direction: 'credit',
        amount: totalCommissionCredited,
        description: `Affiliate commission (${commPct}% across ${newlyCreditedCount} approved links) for ${ownerDisplayName}`.slice(0, 400),
        referenceId: targetUser.uid,
        status: 'Completed',
        createdAt: serverTimestamp(),
      });

      const rawPlanPages = pagesToApprove[0]?.planPages || targetUser.activePlanPages || 50;
      const safePlanPages = rawPlanPages === 100 || rawPlanPages === 150 ? rawPlanPages : 50;
      const refLinkDocRef = doc(db, 'affiliate_referrals', `${referrerUid}_${targetUser.uid}`);

      if (refLinkExists) {
        const prevActive = Number(refLinkPrev.activePagesCount || 0);
        const prevLast = Number(refLinkPrev.lastWeekCommission || 0);
        const prevTotal = Number(refLinkPrev.totalCommissionEarned || 0);
        summaryBatch.update(refLinkDocRef, {
          referredPlanPages: safePlanPages,
          activePagesCount: prevActive + newlyCreditedCount,
          status: 'active',
          lastWeekCommission: round2(prevLast + totalCommissionCredited),
          totalCommissionEarned: round2(prevTotal + totalCommissionCredited),
          updatedAt: serverTimestamp(),
        });
      } else {
        const referredCode = (ownerData.userCode || targetUser.userCode || 'PW-000').slice(0, 32);
        summaryBatch.set(refLinkDocRef, {
          referrerUid,
          referrerCode,
          referredUid: targetUser.uid,
          referredCode: referredCode.length >= 3 ? referredCode : 'PW-000',
          referredName: (ownerDisplayName || 'Creator').slice(0, 120),
          referredPlanPages: safePlanPages,
          activePagesCount: newlyCreditedCount,
          inactivePagesCount: 0,
          trainingVerified: Boolean(ownerData.trainingVerified),
          status: 'active',
          lastWeekCommission: totalCommissionCredited,
          totalCommissionEarned: totalCommissionCredited,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      summaryBatch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: referrerUid,
        eventType: 'affiliate_page_commission',
        title: 'Affiliate Commission Credited',
        message: `₹${totalCommissionCredited.toFixed(2)} (${commPct}% × ${newlyCreditedCount} approved links) credited to your Wallet for ${ownerDisplayName}.`.slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    summaryBatch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: 'Bulk Approve User Links',
      targetType: 'user',
      targetId: targetUser.uid,
      details: `Approved ${pagesToApprove.length} pending link(s) for ${targetUser.email} (${targetUser.userCode})${
        totalOwnerPayoutCredited > 0
          ? ` | Owner Wallet +₹${totalOwnerPayoutCredited.toFixed(2)} (${ownerCreditedCount} links)`
          : ''
      }${
        totalCommissionCredited > 0
          ? ` | Affiliate +₹${totalCommissionCredited.toFixed(2)} (${newlyCreditedCount} links)`
          : ''
      }`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });

    await summaryBatch.commit();

    return {
      approvedCount: pagesToApprove.length,
      totalOwnerPayoutCredited,
      totalCommissionCredited,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `facebook_pages/bulk_${targetUser.uid}`);
  }
}

// ==================== DAILY WORK INSTRUCTIONS & VERIFICATION ====================

export async function adminSaveDailyInstruction(
  admin: UserProfile,
  data: {
    id?: string;
    title: string;
    description: string;
    guidelines: string;
    videoUrl: string;
    taskDate: string;
    isActive: boolean;
  },
  activeUserIds: string[] = [],
) {
  const id = data.id || generateDocId('ins');
  try {
    if (data.id) {
      await updateDoc(doc(db, 'daily_instructions', id), {
        title: data.title.trim().slice(0, 200),
        description: data.description.trim().slice(0, 3000),
        guidelines: data.guidelines.trim().slice(0, 3000),
        videoUrl: data.videoUrl.trim().slice(0, 1000),
        taskDate: data.taskDate.trim().slice(0, 32),
        isActive: data.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'daily_instructions', id), {
        title: data.title.trim().slice(0, 200),
        description: data.description.trim().slice(0, 3000),
        guidelines: data.guidelines.trim().slice(0, 3000),
        videoUrl: data.videoUrl.trim().slice(0, 1000),
        taskDate: data.taskDate.trim().slice(0, 32),
        isActive: data.isActive,
        createdBy: admin.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Notify all verified active creators ("Daily Task Assigned")
      if (data.isActive && activeUserIds.length > 0) {
        const chunkSize = 400;
        for (let i = 0; i < activeUserIds.length; i += chunkSize) {
          const chunk = activeUserIds.slice(i, i + chunkSize);
          const ntfBatch = writeBatch(db);
          chunk.forEach((uid) => {
            ntfBatch.set(doc(db, 'notifications', generateDocId('ntf')), {
              userId: uid,
              eventType: 'daily_task_assigned',
              title: 'Daily Task Assigned',
              message: `New video instruction for ${data.taskDate}: ${data.title.trim().slice(0, 160)}`,
              read: false,
              createdAt: serverTimestamp(),
            });
          });
          await ntfBatch.commit();
        }
      }
    }
    await logAdminAction(
      admin.uid,
      admin.email,
      data.id ? 'Updated Daily Instruction' : 'Published Daily Instruction',
      'daily_instruction',
      id,
      `${data.taskDate}: ${data.title}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `daily_instructions/${id}`);
  }
}

export async function adminDeleteDailyInstruction(
  admin: UserProfile,
  instructionId: string,
  title: string,
) {
  try {
    await deleteDoc(doc(db, 'daily_instructions', instructionId));
    await logAdminAction(
      admin.uid,
      admin.email,
      'Deleted Daily Instruction',
      'daily_instruction',
      instructionId,
      title,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `daily_instructions/${instructionId}`);
  }
}

export async function submitDailyWorkProof(
  user: UserProfile,
  page: FacebookPageLink,
  instruction: DailyInstruction,
  proofUrl: string,
  notes: string,
) {
  const checked = validateFacebookProofUrl(proofUrl);
  if (!checked.valid) {
    throw new Error(checked.error || 'Only valid Facebook video/post URLs are allowed.');
  }

  const id = generateDocId('sub');
  const workDate = getTodayDateKey();
  const weekKey = getCurrentWeekKey();
  try {
    await setDoc(doc(db, 'daily_submissions', id), {
      userId: user.uid,
      userCode: user.userCode,
      userName: user.fullName,
      pageId: page.id,
      pageUrl: page.normalizedUrl,
      instructionId: instruction.id,
      instructionTitle: instruction.title,
      proofUrl: checked.cleanUrl,
      notes: notes.trim().slice(0, 800),
      workDate,
      weekKey,
      status: 'Pending Verification',
      rejectionReason: '',
      verifiedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `daily_submissions/${id}`);
  }
}

export async function adminVerifyDailySubmission(
  admin: UserProfile,
  submissionId: string,
  userId: string,
  pageId: string,
  status: DailySubmissionStatus,
  rejectionReason: string,
) {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'daily_submissions', submissionId), {
      status,
      rejectionReason: rejectionReason.slice(0, 400),
      verifiedBy: admin.uid,
      updatedAt: serverTimestamp(),
    });
    if (status === 'Approved') {
      const pageSnap = await getDoc(doc(db, 'facebook_pages', pageId));
      if (pageSnap.exists()) {
        const pData = pageSnap.data() as FacebookPageLink;
        batch.update(doc(db, 'facebook_pages', pageId), {
          lastWorkDate: getTodayDateKey(),
          totalApprovedTasks: (pData.totalApprovedTasks || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId,
        eventType: 'work_approved',
        title: 'Daily Work Approved',
        message: 'Your submitted video upload proof has been verified and approved by Admin.',
        read: false,
        createdAt: serverTimestamp(),
      });
    } else if (status === 'Rejected') {
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId,
        eventType: 'work_rejected',
        title: 'Daily Work Rejected',
        message: (rejectionReason || 'Your daily submission did not follow the official video instructions.').slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: `Daily Work ${status}`,
      targetType: 'daily_submission',
      targetId: submissionId,
      details: (rejectionReason || `Verified for page ${pageId}`).slice(0, 1000),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `daily_submissions/${submissionId}`);
  }
}

// ==================== 7TH-DAY WEEKLY VERIFICATION, SALARY & AFFILIATE ENGINE ====================

export async function requestWeeklyVerification(
  user: UserProfile,
  plan: PlanPurchase,
  settings: AdminSettings,
  submittedPagesCount: number,
  weekKey: string,
) {
  const verificationId = `${user.uid}_${weekKey}`;
  const existingSnap = await getDoc(doc(db, 'weekly_verifications', verificationId));
  if (existingSnap.exists()) {
    throw new Error(`Weekly verification for cycle ${weekKey} has already been requested or processed.`);
  }

  const monthlySalaryRate =
    plan.planPages === 50
      ? settings.plan50MonthlySalary
      : plan.planPages === 100
        ? settings.plan100MonthlySalary
        : settings.plan150MonthlySalary;
  const weeklyCommissionRate =
    plan.planPages === 50
      ? settings.plan50WeeklyCommission
      : plan.planPages === 100
        ? settings.plan100WeeklyCommission
        : settings.plan150WeeklyCommission;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'weekly_verifications', verificationId), {
      userId: user.uid,
      userCode: user.userCode,
      userName: user.fullName,
      planPurchaseId: plan.id,
      planPages: plan.planPages,
      weekKey,
      totalSubmittedPages: submittedPagesCount,
      verifiedActivePages: 0,
      deactivatedPages: 0,
      rejectedPages: 0,
      monthlySalaryRate,
      weeklyCommissionRate,
      calculatedSalary: 0,
      calculatedCommission: 0,
      referrerUid: user.referredByUid || '',
      status: 'requested',
      adminNotes: '',
      verifiedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: user.uid,
      eventType: 'weekly_verification_started',
      title: 'Weekly Verification Started',
      message: `Your 7-day verification request for week ${weekKey} is queued for manual Admin audit.`,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `weekly_verifications/${verificationId}`);
  }
}

/**
 * Admin executes 7th-day verification for a user & weekKey.
 * Prevents duplicate generation via deterministic verificationId (`{userId}_{weekKey}`).
 * Credits Weekly Salary to worker wallet AND Weekly Affiliate Commission to direct referrer wallet.
 */
export async function adminApproveWeeklyVerification(params: {
  admin: UserProfile;
  targetUser: UserProfile;
  plan: PlanPurchase;
  settings: AdminSettings;
  weekKey: string;
  verifiedActivePages: number;
  deactivatedPages: number;
  rejectedPages: number;
  totalSubmittedPages: number;
  adminNotes: string;
}) {
  const {
    admin,
    targetUser,
    plan,
    settings,
    weekKey,
    verifiedActivePages,
    deactivatedPages,
    rejectedPages,
    totalSubmittedPages,
    adminNotes,
  } = params;

  const verificationId = `${targetUser.uid}_${weekKey}`;
  const verRef = doc(db, 'weekly_verifications', verificationId);
  const existingVer = await getDoc(verRef);
  if (existingVer.exists() && existingVer.data().status === 'approved') {
    throw new Error(`Week ${weekKey} has already been approved and credited. Duplicate weekly payout is blocked.`);
  }

  const monthlySalaryRate =
    plan.planPages === 50
      ? settings.plan50MonthlySalary
      : plan.planPages === 100
        ? settings.plan100MonthlySalary
        : settings.plan150MonthlySalary;
  const commPct = getAffiliateCommissionPercent(settings);
  const weeklyCommissionRate = commPct;

  const calculatedSalary = calculateWeeklySalary(
    monthlySalaryRate,
    plan.planPages,
    verifiedActivePages,
  );
  const referrerUid = targetUser.referredByUid || '';

  // Credit commission ONLY for approved pages that have not already been credited on page approval
  let uncreditedApprovedPages: FacebookPageLink[] = [];
  if (referrerUid && commPct > 0) {
    const pagesSnap = await getDocs(
      query(
        collection(db, 'facebook_pages'),
        where('userId', '==', targetUser.uid),
        where('planPurchaseId', '==', plan.id),
      ),
    );
    uncreditedApprovedPages = pagesSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FacebookPageLink, 'id'>) }))
      .filter(
        (p) =>
          (p.status === 'Approved' || p.status === 'Work Active') &&
          !p.commissionCredited,
      );
  }
  const uncreditedPagesCount = Math.min(verifiedActivePages, uncreditedApprovedPages.length);
  const calculatedCommission =
    referrerUid && uncreditedPagesCount > 0 && commPct > 0
      ? round2(
          uncreditedApprovedPages
            .slice(0, uncreditedPagesCount)
            .reduce(
              (sum, pg) =>
                sum + getPerApprovedPageCommission(settings, targetUser, pg.linkCategory || 'facebook_page'),
              0,
            ),
        )
      : 0;

  try {
    const workerWalletRef = doc(db, 'wallets', targetUser.uid);
    const workerWalletSnap = await getDoc(workerWalletRef);
    const workerWallet: UserWallet = workerWalletSnap.exists()
      ? (workerWalletSnap.data() as UserWallet)
      : {
          userId: targetUser.uid,
          availableBalance: 0,
          reservedBalance: 0,
          pendingEarnings: 0,
          totalSalaryIncome: 0,
          totalAffiliateIncome: 0,
          currentWeekEarnings: 0,
          totalWithdrawn: 0,
          lifetimeEarnings: 0,
        };

    const batch = writeBatch(db);

    if (existingVer.exists()) {
      batch.update(verRef, {
        totalSubmittedPages,
        verifiedActivePages,
        deactivatedPages,
        rejectedPages,
        monthlySalaryRate,
        weeklyCommissionRate,
        calculatedSalary,
        calculatedCommission,
        referrerUid,
        status: 'approved',
        adminNotes: adminNotes.slice(0, 1000),
        verifiedBy: admin.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(verRef, {
        userId: targetUser.uid,
        userCode: targetUser.userCode,
        userName: targetUser.fullName,
        planPurchaseId: plan.id,
        planPages: plan.planPages,
        weekKey,
        totalSubmittedPages,
        verifiedActivePages,
        deactivatedPages,
        rejectedPages,
        monthlySalaryRate,
        weeklyCommissionRate,
        calculatedSalary,
        calculatedCommission,
        referrerUid,
        status: 'approved',
        adminNotes: adminNotes.slice(0, 1000),
        verifiedBy: admin.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 1. Weekly Salary Record + Worker Wallet Credit
    const salaryDocId = `sal_${verificationId}`;
    batch.set(doc(db, 'weekly_salaries', salaryDocId), {
      userId: targetUser.uid,
      userCode: targetUser.userCode,
      userName: targetUser.fullName,
      verificationId,
      weekKey,
      planPages: plan.planPages,
      verifiedActivePages,
      monthlySalaryRate,
      amount: calculatedSalary,
      status: 'credited',
      createdAt: serverTimestamp(),
    });

    batch.set(workerWalletRef, {
      userId: targetUser.uid,
      availableBalance: Math.max(0, round2(Number(workerWallet.availableBalance || 0) + calculatedSalary)),
      reservedBalance: Math.max(0, round2(Number(workerWallet.reservedBalance || 0))),
      pendingEarnings: 0,
      totalSalaryIncome: Math.max(0, round2(Number(workerWallet.totalSalaryIncome || 0) + calculatedSalary)),
      totalAffiliateIncome: Math.max(0, round2(Number(workerWallet.totalAffiliateIncome || 0))),
      currentWeekEarnings: Math.max(
        0,
        round2(Number(workerWallet.currentWeekEarnings || 0) + calculatedSalary),
      ),
      totalWithdrawn: Math.max(0, round2(Number(workerWallet.totalWithdrawn || 0))),
      lifetimeEarnings: Math.max(0, round2(Number(workerWallet.lifetimeEarnings || 0) + calculatedSalary)),
      updatedAt: serverTimestamp(),
    });

    if (calculatedSalary > 0) {
      batch.set(doc(db, 'wallet_transactions', generateDocId('txn')), {
        txnCode: generateShortCode('TXN-'),
        userId: targetUser.uid,
        type: 'Weekly Salary Credit' as WalletTransactionType,
        direction: 'credit',
        amount: calculatedSalary,
        description: `Week ${weekKey} verified salary (${verifiedActivePages}/${plan.planPages} active pages @ ₹${monthlySalaryRate}/mo)`.slice(0, 400),
        referenceId: verificationId,
        status: 'Completed',
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: targetUser.uid,
      eventType: 'weekly_verification_completed',
      title: 'Weekly Verification Completed',
      message: `Your 7-day verification for Week ${weekKey} is completed (${verifiedActivePages}/${plan.planPages} active pages verified).`.slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
    });

    if (calculatedSalary > 0) {
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: targetUser.uid,
        eventType: 'weekly_salary_credited',
        title: 'Weekly Salary Credited',
        message: `₹${calculatedSalary.toFixed(2)} credited to your Available Wallet for Week ${weekKey} (${verifiedActivePages}/${plan.planPages} verified active pages).`.slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    // 2. Direct Referrer Weekly Affiliate Commission (if applicable)
    if (referrerUid && calculatedCommission > 0) {
      const refWalletRef = doc(db, 'wallets', referrerUid);
      const refWalletSnap = await getDoc(refWalletRef);
      const refWallet: UserWallet = refWalletSnap.exists()
        ? (refWalletSnap.data() as UserWallet)
        : {
            userId: referrerUid,
            availableBalance: 0,
            reservedBalance: 0,
            pendingEarnings: 0,
            totalSalaryIncome: 0,
            totalAffiliateIncome: 0,
            currentWeekEarnings: 0,
            totalWithdrawn: 0,
            lifetimeEarnings: 0,
          };

      // Mark those previously uncredited pages so they are never double-credited
      uncreditedApprovedPages.slice(0, uncreditedPagesCount).forEach((pg) => {
        batch.update(doc(db, 'facebook_pages', pg.id), {
          commissionCredited: true,
          updatedAt: serverTimestamp(),
        });
      });

      const commDocId = `com_${verificationId}`;
      batch.set(doc(db, 'weekly_commissions', commDocId), {
        referrerUid,
        referredUid: targetUser.uid,
        referredName: targetUser.fullName,
        verificationId,
        weekKey,
        planPages: plan.planPages,
        verifiedActivePages: uncreditedPagesCount,
        weeklyCommissionRate,
        amount: calculatedCommission,
        status: 'credited',
        createdAt: serverTimestamp(),
      });

      batch.set(refWalletRef, {
        userId: referrerUid,
        availableBalance: Math.max(0, round2(Number(refWallet.availableBalance || 0) + calculatedCommission)),
        reservedBalance: Math.max(0, round2(Number(refWallet.reservedBalance || 0))),
        pendingEarnings: Math.max(0, round2(Number(refWallet.pendingEarnings || 0))),
        totalSalaryIncome: Math.max(0, round2(Number(refWallet.totalSalaryIncome || 0))),
        totalAffiliateIncome: Math.max(0, round2(Number(refWallet.totalAffiliateIncome || 0) + calculatedCommission)),
        currentWeekEarnings: Math.max(0, round2(Number(refWallet.currentWeekEarnings || 0) + calculatedCommission)),
        totalWithdrawn: Math.max(0, round2(Number(refWallet.totalWithdrawn || 0))),
        lifetimeEarnings: Math.max(0, round2(Number(refWallet.lifetimeEarnings || 0) + calculatedCommission)),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'wallet_transactions', generateDocId('txn')), {
        txnCode: generateShortCode('TXN-'),
        userId: referrerUid,
        type: 'Affiliate Commission' as WalletTransactionType,
        direction: 'credit',
        amount: calculatedCommission,
        description: `Affiliate commission (${commPct}% per approved page) from ${targetUser.fullName} (${uncreditedPagesCount} approved page(s))`.slice(0, 400),
        referenceId: verificationId,
        status: 'Completed',
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: referrerUid,
        eventType: 'weekly_commission_credited',
        title: 'Affiliate Commission Credited',
        message: `₹${calculatedCommission.toFixed(2)} (${commPct}% per approved page) credited from ${targetUser.fullName} for ${uncreditedPagesCount} approved page(s).`.slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });

      const refLinkRef = doc(db, 'affiliate_referrals', `${referrerUid}_${targetUser.uid}`);
      const refLinkSnap = await getDoc(refLinkRef);
      if (refLinkSnap.exists()) {
        const prev = refLinkSnap.data();
        batch.update(refLinkRef, {
          referredPlanPages: plan.planPages,
          activePagesCount: verifiedActivePages,
          inactivePagesCount: Math.max(0, plan.planPages - verifiedActivePages),
          status: verifiedActivePages > 0 ? 'active' : 'inactive',
          lastWeekCommission: calculatedCommission,
          totalCommissionEarned: round2((prev.totalCommissionEarned || 0) + calculatedCommission),
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: 'Weekly Verification Approved & Credited',
      targetType: 'weekly_verification',
      targetId: verificationId,
      details: `${targetUser.userCode} Week ${weekKey}: ${verifiedActivePages}/${plan.planPages} pages | Salary ₹${calculatedSalary} | Affiliate ₹${calculatedCommission}`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { calculatedSalary, calculatedCommission };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `weekly_verifications/${verificationId}`);
  }
}

export async function adminRejectWeeklyVerification(params: {
  admin: UserProfile;
  targetUser: UserProfile;
  plan: PlanPurchase;
  settings: AdminSettings;
  weekKey: string;
  verifiedActivePages: number;
  deactivatedPages: number;
  rejectedPages: number;
  totalSubmittedPages: number;
  adminNotes: string;
}) {
  const {
    admin,
    targetUser,
    plan,
    settings,
    weekKey,
    verifiedActivePages,
    deactivatedPages,
    rejectedPages,
    totalSubmittedPages,
    adminNotes,
  } = params;

  const verificationId = `${targetUser.uid}_${weekKey}`;
  const verRef = doc(db, 'weekly_verifications', verificationId);
  const existingVer = await getDoc(verRef);
  if (existingVer.exists() && existingVer.data().status === 'approved') {
    throw new Error(`Week ${weekKey} has already been approved and credited.`);
  }

  const monthlySalaryRate =
    plan.planPages === 50
      ? settings.plan50MonthlySalary
      : plan.planPages === 100
        ? settings.plan100MonthlySalary
        : settings.plan150MonthlySalary;
  const weeklyCommissionRate =
    plan.planPages === 50
      ? settings.plan50WeeklyCommission
      : plan.planPages === 100
        ? settings.plan100WeeklyCommission
        : settings.plan150WeeklyCommission;

  try {
    const batch = writeBatch(db);
    if (existingVer.exists()) {
      batch.update(verRef, {
        totalSubmittedPages,
        verifiedActivePages,
        deactivatedPages,
        rejectedPages,
        monthlySalaryRate,
        weeklyCommissionRate,
        calculatedSalary: 0,
        calculatedCommission: 0,
        status: 'rejected',
        adminNotes: (adminNotes || 'Weekly work audit did not meet verification requirements.').slice(0, 1000),
        verifiedBy: admin.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(verRef, {
        userId: targetUser.uid,
        userCode: targetUser.userCode,
        userName: targetUser.fullName,
        planPurchaseId: plan.id,
        planPages: plan.planPages,
        weekKey,
        totalSubmittedPages,
        verifiedActivePages,
        deactivatedPages,
        rejectedPages,
        monthlySalaryRate,
        weeklyCommissionRate,
        calculatedSalary: 0,
        calculatedCommission: 0,
        referrerUid: targetUser.referredByUid || '',
        status: 'rejected',
        adminNotes: (adminNotes || 'Weekly work audit did not meet verification requirements.').slice(0, 1000),
        verifiedBy: admin.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: targetUser.uid,
      eventType: 'weekly_verification_rejected',
      title: 'Weekly Verification Rejected',
      message: `Your 7-day verification for Week ${weekKey} was rejected. ${adminNotes || 'Please review daily video compliance with Admin.'}`.slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: 'Weekly Verification Rejected',
      targetType: 'weekly_verification',
      targetId: verificationId,
      details: `${targetUser.userCode} Week ${weekKey}: ${adminNotes || 'Rejected'}`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `weekly_verifications/${verificationId}`);
  }
}

// ==================== WALLET, PAYMENT METHODS & WITHDRAWALS ====================

export async function savePaymentMethod(
  uid: string,
  method: Omit<PaymentMethod, 'userId' | 'updatedAt'>,
) {
  try {
    await setDoc(doc(db, 'payment_methods', uid), {
      userId: uid,
      bankHolderName: (method.bankHolderName || '').trim().slice(0, 120),
      bankName: (method.bankName || '').trim().slice(0, 120),
      accountNumber: (method.accountNumber || '').trim().slice(0, 40),
      ifscCode: (method.ifscCode || '').trim().toUpperCase().slice(0, 20),
      upiId: (method.upiId || '').trim().slice(0, 120),
      upiHolderName: (method.upiHolderName || '').trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payment_methods/${uid}`);
  }
}

export async function submitWithdrawalRequest(
  user: UserProfile,
  wallet: UserWallet,
  paymentMethod: PaymentMethod,
  amount: number,
  methodType: 'bank' | 'upi',
  minWithdrawalLimit: number,
) {
  const cleanAmount = round2(amount);
  const effectiveMin = Math.max(1, Number(minWithdrawalLimit) || 1);
  if (!Number.isFinite(cleanAmount) || cleanAmount < effectiveMin) {
    throw new Error(`Minimum withdrawal amount is ₹${effectiveMin}.`);
  }

  if (methodType === 'bank') {
    if (
      !paymentMethod.bankHolderName?.trim() ||
      !paymentMethod.bankName?.trim() ||
      !paymentMethod.accountNumber?.trim() ||
      !paymentMethod.ifscCode?.trim()
    ) {
      throw new Error('Please save complete Bank Account details before requesting a Bank withdrawal.');
    }
  } else {
    if (!paymentMethod.upiId?.trim()) {
      throw new Error('Please save your UPI ID before requesting a UPI withdrawal.');
    }
  }

  const methodSummary =
    methodType === 'bank'
      ? `${paymentMethod.bankName} · A/C ••••${(paymentMethod.accountNumber || '').slice(-4)} (${paymentMethod.ifscCode})`
      : `UPI · ${paymentMethod.upiId}`;

  const withdrawalId = generateDocId('wdr');
  const requestCode = generateShortCode('WDR-');
  const txnId = generateDocId('txn');

  try {
    // Atomic transaction prevents concurrent double-withdrawal race conditions
    const walletRef = doc(db, 'wallets', user.uid);
    const withdrawalRef = doc(db, 'withdrawal_requests', withdrawalId);
    const txnRef = doc(db, 'wallet_transactions', txnId);
    const notifRef = doc(db, 'notifications', generateDocId('ntf'));

    await runTransaction(db, async (tx) => {
      const liveWalletSnap = await tx.get(walletRef);
      const liveWallet = liveWalletSnap.exists() ? (liveWalletSnap.data() as UserWallet) : wallet;
      const liveAvail = Number(liveWallet.availableBalance || 0);
      const liveReserved = Number(liveWallet.reservedBalance || 0);

      if (cleanAmount > liveAvail) {
        throw new Error('Requested amount exceeds your Available Wallet Balance.');
      }

      // Reserve funds atomically from availableBalance -> reservedBalance
      tx.update(walletRef, {
        availableBalance: Math.max(0, round2(liveAvail - cleanAmount)),
        reservedBalance: Math.max(0, round2(liveReserved + cleanAmount)),
        updatedAt: serverTimestamp(),
      });

      tx.set(withdrawalRef, {
        requestCode,
        userId: user.uid,
        userCode: (user.userCode || 'PW-000').slice(0, 32),
        userName: (user.fullName || 'Creator').slice(0, 120),
        amount: cleanAmount,
        methodType,
        methodSummary: methodSummary.slice(0, 300),
        accountHolderName: (
          methodType === 'bank'
            ? paymentMethod.bankHolderName || ''
            : paymentMethod.upiHolderName?.trim() || user.fullName || ''
        ).slice(0, 120),
        bankName: methodType === 'bank' ? (paymentMethod.bankName || '').slice(0, 120) : '',
        accountNumber: methodType === 'bank' ? (paymentMethod.accountNumber || '').slice(0, 40) : '',
        ifscCode: methodType === 'bank' ? (paymentMethod.ifscCode || '').slice(0, 20) : '',
        upiId: methodType === 'upi' ? (paymentMethod.upiId || '').slice(0, 120) : '',
        status: 'Pending',
        utrReference: '',
        adminNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(txnRef, {
        txnCode: generateShortCode('TXN-'),
        userId: user.uid,
        type: 'Withdrawal',
        direction: 'debit',
        amount: cleanAmount,
        description: `Withdrawal request ${requestCode} via ${methodSummary}`.slice(0, 400),
        referenceId: withdrawalId,
        status: 'Pending',
        createdAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        userId: user.uid,
        eventType: 'withdrawal_submitted',
        title: 'Withdrawal Request Submitted',
        message: `Withdrawal ${requestCode} for ₹${cleanAmount.toFixed(2)} has been submitted and reserved.`.slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    });

    return requestCode;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Available Wallet Balance')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `withdrawal_requests/${withdrawalId}`);
  }
}

export async function adminProcessWithdrawal(
  admin: UserProfile,
  req: WithdrawalRequest,
  newStatus: WithdrawalStatus,
  utrReference: string,
  adminNote: string,
) {
  const wasFinalized = req.status === 'Paid' || req.status === 'Rejected';
  if (wasFinalized) {
    throw new Error('This withdrawal request is already finalized.');
  }

  try {
    const reqRef = doc(db, 'withdrawal_requests', req.id);
    const walletRef = doc(db, 'wallets', req.userId);
    const [liveReqSnap, walletSnap] = await Promise.all([getDoc(reqRef), getDoc(walletRef)]);

    if (!liveReqSnap.exists()) {
      throw new Error('Withdrawal request no longer exists.');
    }
    const liveStatus = (liveReqSnap.data() as WithdrawalRequest).status;
    if (liveStatus === 'Paid' || liveStatus === 'Rejected') {
      throw new Error(`This withdrawal request is already finalized (${liveStatus}).`);
    }

    const wallet: UserWallet = walletSnap.exists()
      ? (walletSnap.data() as UserWallet)
      : {
          userId: req.userId,
          availableBalance: 0,
          reservedBalance: 0,
          pendingEarnings: 0,
          totalSalaryIncome: 0,
          totalAffiliateIncome: 0,
          currentWeekEarnings: 0,
          totalWithdrawn: 0,
          lifetimeEarnings: 0,
        };

    const prevAvail = Number(wallet.availableBalance || 0);
    const prevRes = Number(wallet.reservedBalance || 0);
    const prevPend = Number(wallet.pendingEarnings || 0);
    const prevSal = Number(wallet.totalSalaryIncome || 0);
    const prevAff = Number(wallet.totalAffiliateIncome || 0);
    const prevWeek = Number(wallet.currentWeekEarnings || 0);
    const prevWithdrawn = Number(wallet.totalWithdrawn || 0);
    const prevLifetime = Number(wallet.lifetimeEarnings || 0);
    const reqAmt = Math.max(0, round2(Number(req.amount || 0)));

    const cleanUtr = utrReference.trim().slice(0, 100);
    const cleanNote = adminNote.trim().slice(0, 500);

    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: newStatus,
      utrReference: cleanUtr,
      adminNote: cleanNote,
      updatedAt: serverTimestamp(),
    });

    if (newStatus === 'Paid') {
      batch.set(walletRef, {
        userId: req.userId,
        availableBalance: Math.max(0, round2(prevAvail)),
        reservedBalance: Math.max(0, round2(prevRes - reqAmt)),
        pendingEarnings: Math.max(0, round2(prevPend)),
        totalSalaryIncome: Math.max(0, round2(prevSal)),
        totalAffiliateIncome: Math.max(0, round2(prevAff)),
        currentWeekEarnings: Math.max(0, round2(prevWeek)),
        totalWithdrawn: Math.max(0, round2(prevWithdrawn + reqAmt)),
        lifetimeEarnings: Math.max(0, round2(prevLifetime)),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'wallet_transactions', generateDocId('txn')), {
        txnCode: generateShortCode('TXN-'),
        userId: req.userId,
        type: 'Withdrawal',
        direction: 'debit',
        amount: reqAmt,
        description: `Payout completed for ${req.requestCode} (UTR: ${cleanUtr || 'N/A'})`.slice(0, 400),
        referenceId: req.id,
        status: 'Completed',
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: req.userId,
        eventType: 'withdrawal_successful',
        title: 'Withdrawal Successful',
        message: `₹${reqAmt.toFixed(2)} paid for ${req.requestCode}. Reference UTR: ${cleanUtr || 'Processed'}.`.slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    } else if (newStatus === 'Rejected') {
      batch.set(walletRef, {
        userId: req.userId,
        availableBalance: Math.max(0, round2(prevAvail + reqAmt)),
        reservedBalance: Math.max(0, round2(prevRes - reqAmt)),
        pendingEarnings: Math.max(0, round2(prevPend)),
        totalSalaryIncome: Math.max(0, round2(prevSal)),
        totalAffiliateIncome: Math.max(0, round2(prevAff)),
        currentWeekEarnings: Math.max(0, round2(prevWeek)),
        totalWithdrawn: Math.max(0, round2(prevWithdrawn)),
        lifetimeEarnings: Math.max(0, round2(prevLifetime)),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'wallet_transactions', generateDocId('txn')), {
        txnCode: generateShortCode('TXN-'),
        userId: req.userId,
        type: 'Refund',
        direction: 'credit',
        amount: reqAmt,
        description: `Refunded rejected withdrawal ${req.requestCode}: ${cleanNote || 'Returned to available wallet'}`.slice(0, 400),
        referenceId: req.id,
        status: 'Completed',
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: req.userId,
        eventType: 'withdrawal_rejected',
        title: 'Withdrawal Rejected',
        message: `Withdrawal ${req.requestCode} (₹${reqAmt.toFixed(2)}) was rejected and refunded to your Available Balance. ${cleanNote}`.trim().slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    } else if (newStatus === 'Approved' || newStatus === 'Payment Processing') {
      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: req.userId,
        eventType: newStatus === 'Approved' ? 'withdrawal_approved' : 'withdrawal_processing',
        title: newStatus === 'Approved' ? 'Withdrawal Approved' : 'Withdrawal Payment Processing',
        message: `Withdrawal ${req.requestCode} (₹${reqAmt.toFixed(2)}) status is now ${newStatus}. ${cleanNote}`.trim().slice(0, 600),
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: `Withdrawal ${newStatus}`,
      targetType: 'withdrawal_request',
      targetId: req.id,
      details: `${req.requestCode} (${req.userCode}) ₹${reqAmt} UTR: ${cleanUtr || '-'} ${cleanNote}`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    if (error instanceof Error && error.message.includes('already finalized')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `withdrawal_requests/${req.id}`);
  }
}

export async function adminAdjustUserWallet(
  admin: UserProfile,
  targetUser: UserProfile,
  direction: 'credit' | 'debit',
  amount: number,
  description: string,
) {
  const cleanAmount = round2(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error('Adjustment amount must be greater than 0.');
  }
  const cleanDesc = (description.trim() || `Admin ${direction} adjustment`).slice(0, 400);
  try {
    const walletRef = doc(db, 'wallets', targetUser.uid);
    const snap = await getDoc(walletRef);
    const wallet: UserWallet = snap.exists()
      ? (snap.data() as UserWallet)
      : {
          userId: targetUser.uid,
          availableBalance: 0,
          reservedBalance: 0,
          pendingEarnings: 0,
          totalSalaryIncome: 0,
          totalAffiliateIncome: 0,
          currentWeekEarnings: 0,
          totalWithdrawn: 0,
          lifetimeEarnings: 0,
        };

    const prevAvail = Number(wallet.availableBalance || 0);
    const prevRes = Number(wallet.reservedBalance || 0);
    const prevPend = Number(wallet.pendingEarnings || 0);
    const prevSal = Number(wallet.totalSalaryIncome || 0);
    const prevAff = Number(wallet.totalAffiliateIncome || 0);
    const prevWeek = Number(wallet.currentWeekEarnings || 0);
    const prevWithdrawn = Number(wallet.totalWithdrawn || 0);
    const prevLifetime = Number(wallet.lifetimeEarnings || 0);

    const nextAvailable =
      direction === 'credit'
        ? Math.max(0, round2(prevAvail + cleanAmount))
        : Math.max(0, round2(prevAvail - cleanAmount));

    const batch = writeBatch(db);
    batch.set(walletRef, {
      userId: targetUser.uid,
      availableBalance: nextAvailable,
      reservedBalance: Math.max(0, round2(prevRes)),
      pendingEarnings: Math.max(0, round2(prevPend)),
      totalSalaryIncome: Math.max(0, round2(prevSal)),
      totalAffiliateIncome: Math.max(0, round2(prevAff)),
      currentWeekEarnings: Math.max(0, round2(prevWeek)),
      totalWithdrawn: Math.max(0, round2(prevWithdrawn)),
      lifetimeEarnings:
        direction === 'credit'
          ? Math.max(0, round2(prevLifetime + cleanAmount))
          : Math.max(0, round2(prevLifetime)),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'wallet_transactions', generateDocId('txn')), {
      txnCode: generateShortCode('TXN-'),
      userId: targetUser.uid,
      type: 'Admin Adjustment',
      direction,
      amount: cleanAmount,
      description: cleanDesc,
      referenceId: admin.uid,
      status: 'Completed',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: `Admin Wallet ${direction === 'credit' ? 'Credit' : 'Debit'}`,
      targetType: 'wallet',
      targetId: targetUser.uid,
      details: `${targetUser.userCode} ${direction} ₹${cleanAmount}: ${cleanDesc}`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wallets/${targetUser.uid}`);
  }
}

// ==================== SETTINGS, SUPPORT & NOTIFICATIONS ====================

export async function adminSaveSettings(admin: UserProfile, nextSettings: AdminSettings) {
  try {
    if (
      typeof nextSettings.paymentQrImageUrl === 'string' &&
      nextSettings.paymentQrImageUrl.length > 350000
    ) {
      throw new Error(
        'Uploaded QR image is too large. Please re-upload a smaller QR image and save again.',
      );
    }
    const clean = sanitizeAdminSettings(nextSettings);
    const payload = {
      ...clean,
      updatedAt: serverTimestamp(),
    };
    const settingsRef = doc(db, 'admin_settings', 'global');
    try {
      await setDoc(settingsRef, payload);
    } catch (firstErr) {
      const msg = (firstErr instanceof Error ? firstErr.message : String(firstErr || '')).toLowerCase();
      if ((msg.includes('permission') || msg.includes('insufficient')) && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await setDoc(settingsRef, payload);
      } else {
        throw firstErr;
      }
    }
    await logAdminAction(
      admin.uid,
      admin.email,
      'Updated Platform Settings',
      'admin_settings',
      'global',
      `Plan Fee ₹${clean.plan50Price} | Per-Link Pages ₹${clean.perLinkAmount} / ID ₹${clean.perLinkAmountId} / Old ID ₹${clean.perLinkAmountOldId} | Affiliate ${clean.affiliateCommissionPercent}% | TG Work: ${clean.workMaterialTelegram ? '@' + clean.workMaterialTelegram : '-'} | TG Support: ${clean.customerSupportTelegram ? '@' + clean.customerSupportTelegram : '-'}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'admin_settings/global');
  }
}

export async function adminSetRequirePlanPayment(
  admin: UserProfile,
  requirePlanPayment: boolean,
  fallbackSettings: AdminSettings,
) {
  const settingsRef = doc(db, 'admin_settings', 'global');
  const nextFlag = Boolean(requirePlanPayment);
  try {
    const partialPayload = {
      requirePlanPayment: nextFlag,
      updatedAt: serverTimestamp(),
    };
    const fullClean = sanitizeAdminSettings({
      ...fallbackSettings,
      requirePlanPayment: nextFlag,
    });

    const writeToggle = async () => {
      try {
        await updateDoc(settingsRef, partialPayload);
      } catch {
        await setDoc(settingsRef, {
          ...fullClean,
          updatedAt: serverTimestamp(),
        });
      }
    };

    try {
      await writeToggle();
    } catch (firstErr) {
      const msg = (firstErr instanceof Error ? firstErr.message : String(firstErr || '')).toLowerCase();
      if ((msg.includes('permission') || msg.includes('insufficient')) && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await setDoc(settingsRef, {
          ...fullClean,
          updatedAt: serverTimestamp(),
        });
      } else {
        throw firstErr;
      }
    }

    await logAdminAction(
      admin.uid,
      admin.email,
      'Updated Signup Payment Requirement',
      'admin_settings',
      'global',
      nextFlag
        ? 'Signup Plan & Payment step ENABLED (users see Work Plan card & UPI payment).'
        : 'Signup Plan & Payment step REMOVED (plan/payment hidden; users submit links directly).',
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'admin_settings/global');
  }
}

export async function adminSaveTelegramContacts(
  admin: UserProfile,
  workMaterialTelegram: string,
  customerSupportTelegram: string,
  fallbackSettings: AdminSettings,
  telegramCardsConfig?: Partial<TelegramCardsConfig>,
) {
  const cleanWork = normalizeTelegramUsername(workMaterialTelegram).slice(0, 100);
  const cleanSupport = normalizeTelegramUsername(customerSupportTelegram).slice(0, 100);
  const cleanCards = sanitizeTelegramCardsConfig(
    telegramCardsConfig ?? fallbackSettings.telegramCardsConfig,
  );
  const settingsRef = doc(db, 'admin_settings', 'global');
  try {
    const partialPayload = {
      workMaterialTelegram: cleanWork,
      customerSupportTelegram: cleanSupport,
      telegramCardsConfig: cleanCards,
      updatedAt: serverTimestamp(),
    };
    const fullClean = sanitizeAdminSettings({
      ...fallbackSettings,
      workMaterialTelegram: cleanWork,
      customerSupportTelegram: cleanSupport,
      telegramCardsConfig: cleanCards,
    });
    const writeTelegram = async () => {
      try {
        await updateDoc(settingsRef, partialPayload);
      } catch {
        await setDoc(settingsRef, {
          ...fullClean,
          updatedAt: serverTimestamp(),
        });
      }
    };

    try {
      await writeTelegram();
    } catch (firstErr) {
      const msg = (firstErr instanceof Error ? firstErr.message : String(firstErr || '')).toLowerCase();
      if ((msg.includes('permission') || msg.includes('insufficient')) && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await setDoc(settingsRef, {
          ...fullClean,
          updatedAt: serverTimestamp(),
        });
      } else {
        throw firstErr;
      }
    }

    await logAdminAction(
      admin.uid,
      admin.email,
      'Updated Telegram Contacts & Card Texts',
      'admin_settings',
      'global',
      `Work Material (${cleanCards.workMaterialTitle}): ${cleanWork ? '@' + cleanWork : '-'} | Support (${cleanCards.customerSupportTitle}): ${cleanSupport ? '@' + cleanSupport : '-'}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'admin_settings/global');
  }
}

export async function adminSavePlanCardSettings(
  admin: UserProfile,
  updates: {
    planFee: number;
    perLinkAmount: number;
    affiliateCommissionPercent: number;
    planCardConfig: Partial<PlanCardConfig>;
  },
  fallbackSettings: AdminSettings,
) {
  const cleanPrice = Math.max(0, Math.min(1000000, round2(Number(updates.planFee) || 0)));
  const cleanPerLink = Math.max(0, Math.min(10000, round2(Number(updates.perLinkAmount) || 0)));
  const cleanAffiliatePct = Math.max(
    0,
    Math.min(100, round2(Number(updates.affiliateCommissionPercent) || 0)),
  );
  const cleanCard = sanitizePlanCardConfig(updates.planCardConfig);
  const settingsRef = doc(db, 'admin_settings', 'global');

  try {
    const partialPayload = {
      plan50Price: cleanPrice,
      plan100Price: cleanPrice,
      plan150Price: cleanPrice,
      perLinkAmount: cleanPerLink,
      affiliateCommissionPercent: cleanAffiliatePct,
      planCardConfig: cleanCard,
      updatedAt: serverTimestamp(),
    };
    const fullClean = sanitizeAdminSettings({
      ...fallbackSettings,
      plan50Price: cleanPrice,
      plan100Price: cleanPrice,
      plan150Price: cleanPrice,
      perLinkAmount: cleanPerLink,
      affiliateCommissionPercent: cleanAffiliatePct,
      planCardConfig: cleanCard,
    });

    const writePlanBox = async () => {
      try {
        await updateDoc(settingsRef, partialPayload);
      } catch {
        await setDoc(settingsRef, {
          ...fullClean,
          updatedAt: serverTimestamp(),
        });
      }
    };

    try {
      await writePlanBox();
    } catch (firstErr) {
      const msg = (firstErr instanceof Error ? firstErr.message : String(firstErr || '')).toLowerCase();
      if ((msg.includes('permission') || msg.includes('insufficient')) && auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        await setDoc(settingsRef, {
          ...fullClean,
          updatedAt: serverTimestamp(),
        });
      } else {
        throw firstErr;
      }
    }

    await logAdminAction(
      admin.uid,
      admin.email,
      'Updated Work Plan Box & Rates',
      'admin_settings',
      'global',
      `Plan: ${cleanCard.planTitle} | Fee ₹${cleanPrice} | Per-Link ₹${cleanPerLink} | Affiliate ${cleanAffiliatePct}%`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'admin_settings/global');
  }
}

export async function adminUpdateReferralStatus(
  admin: UserProfile,
  referralId: string,
  status: 'pending' | 'active' | 'inactive' | 'flagged',
) {
  try {
    await updateDoc(doc(db, 'affiliate_referrals', referralId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAdminAction(
      admin.uid,
      admin.email,
      `Referral Status -> ${status}`,
      'affiliate_referral',
      referralId,
      `Updated status to ${status}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `affiliate_referrals/${referralId}`);
  }
}

export async function adminUpsertReferralStatus(
  admin: UserProfile,
  referrer: UserProfile,
  referred: UserProfile,
  status: 'pending' | 'active' | 'inactive' | 'flagged',
) {
  const referralId = `${referrer.uid}_${referred.uid}`;
  const refDoc = doc(db, 'affiliate_referrals', referralId);
  try {
    const snap = await getDoc(refDoc);
    if (snap.exists()) {
      await updateDoc(refDoc, {
        status,
        trainingVerified: Boolean(referred.trainingVerified),
        referredPlanPages: referred.activePlanPages || 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        referrerUid: referrer.uid,
        referrerCode: referrer.referralCode,
        referredUid: referred.uid,
        referredCode: referred.userCode,
        referredName: referred.fullName.slice(0, 120),
        referredPlanPages: referred.activePlanPages || 0,
        activePagesCount: 0,
        inactivePagesCount: 0,
        trainingVerified: Boolean(referred.trainingVerified),
        status,
        lastWeekCommission: 0,
        totalCommissionEarned: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await logAdminAction(
      admin.uid,
      admin.email,
      `Referral Status -> ${status}`,
      'affiliate_referral',
      referralId,
      `${referrer.email} -> ${referred.email} set to ${status}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `affiliate_referrals/${referralId}`);
  }
}

export async function adminToggleUserAccountStatus(
  admin: UserProfile,
  targetUser: UserProfile,
  accountStatus: 'active' | 'suspended',
) {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      accountStatus,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: targetUser.uid,
      eventType: accountStatus === 'active' ? 'account_reactivated' : 'account_suspended',
      title: accountStatus === 'active' ? 'Account Activated' : 'Account Suspended',
      message:
        accountStatus === 'active'
          ? 'Your Facebook Earner account has been reactivated by Admin.'
          : 'Your account has been temporarily suspended by Admin. Please contact Support.',
      read: false,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: accountStatus === 'active' ? 'Activated User Account' : 'Suspended User Account',
      targetType: 'user',
      targetId: targetUser.uid,
      details: `${targetUser.email} (${targetUser.userCode}) -> ${accountStatus}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function adminAssignOrChangeReferrer(
  admin: UserProfile,
  targetUser: UserProfile,
  newReferrer: UserProfile | null,
) {
  if (newReferrer && newReferrer.uid === targetUser.uid) {
    throw new Error('A user cannot refer themselves.');
  }

  try {
    const oldReferrerUid = targetUser.referredByUid || '';
    const batch = writeBatch(db);

    batch.update(doc(db, 'users', targetUser.uid), {
      referredByUid: newReferrer ? newReferrer.uid : '',
      referredByCode: newReferrer ? newReferrer.referralCode : '',
      updatedAt: serverTimestamp(),
    });

    if (oldReferrerUid && oldReferrerUid !== newReferrer?.uid) {
      const oldRefDoc = doc(db, 'affiliate_referrals', `${oldReferrerUid}_${targetUser.uid}`);
      const oldSnap = await getDoc(oldRefDoc);
      if (oldSnap.exists()) {
        batch.update(oldRefDoc, {
          status: 'inactive',
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (newReferrer) {
      const newRefDoc = doc(db, 'affiliate_referrals', `${newReferrer.uid}_${targetUser.uid}`);
      const newSnap = await getDoc(newRefDoc);
      const nextStatus = targetUser.activePlanPages ? 'active' : 'pending';
      if (newSnap.exists()) {
        batch.update(newRefDoc, {
          referrerCode: newReferrer.referralCode,
          referredName: targetUser.fullName.slice(0, 120),
          referredPlanPages: targetUser.activePlanPages || 0,
          trainingVerified: Boolean(targetUser.trainingVerified),
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(newRefDoc, {
          referrerUid: newReferrer.uid,
          referrerCode: newReferrer.referralCode,
          referredUid: targetUser.uid,
          referredCode: targetUser.userCode,
          referredName: targetUser.fullName.slice(0, 120),
          referredPlanPages: targetUser.activePlanPages || 0,
          activePagesCount: 0,
          inactivePagesCount: 0,
          trainingVerified: Boolean(targetUser.trainingVerified),
          status: nextStatus,
          lastWeekCommission: 0,
          totalCommissionEarned: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'notifications', generateDocId('ntf')), {
        userId: newReferrer.uid,
        eventType: 'referral_linked',
        title: 'Referral Linked to Your Account',
        message: `${targetUser.fullName} (${targetUser.userCode}) is now linked under your referral network.`,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: newReferrer ? 'Updated User Referrer' : 'Unlinked User Referrer',
      targetType: 'user',
      targetId: targetUser.uid,
      details: newReferrer
        ? `${targetUser.email} referred by ${newReferrer.email} (${newReferrer.referralCode})`
        : `Cleared referrer for ${targetUser.email}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function adminCreditAffiliateBonus(
  admin: UserProfile,
  referrer: UserProfile,
  referred: UserProfile | null,
  amount: number,
  note: string,
) {
  const cleanAmount = round2(amount);
  if (cleanAmount <= 0) throw new Error('Commission amount must be greater than 0.');

  try {
    const walletRef = doc(db, 'wallets', referrer.uid);
    const walletSnap = await getDoc(walletRef);
    const wallet: UserWallet = walletSnap.exists()
      ? (walletSnap.data() as UserWallet)
      : {
          userId: referrer.uid,
          availableBalance: 0,
          reservedBalance: 0,
          pendingEarnings: 0,
          totalSalaryIncome: 0,
          totalAffiliateIncome: 0,
          currentWeekEarnings: 0,
          totalWithdrawn: 0,
          lifetimeEarnings: 0,
        };

    const desc =
      note.trim() ||
      (referred
        ? `Affiliate commission bonus for referring ${referred.fullName} (${referred.userCode})`
        : `Manual affiliate commission credit by Admin`);

    const batch = writeBatch(db);
    batch.set(walletRef, {
      userId: referrer.uid,
      availableBalance: round2(wallet.availableBalance + cleanAmount),
      reservedBalance: round2(wallet.reservedBalance),
      pendingEarnings: round2(wallet.pendingEarnings),
      totalSalaryIncome: round2(wallet.totalSalaryIncome),
      totalAffiliateIncome: round2(wallet.totalAffiliateIncome + cleanAmount),
      currentWeekEarnings: round2(wallet.currentWeekEarnings + cleanAmount),
      totalWithdrawn: round2(wallet.totalWithdrawn),
      lifetimeEarnings: round2(wallet.lifetimeEarnings + cleanAmount),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'wallet_transactions', generateDocId('txn')), {
      txnCode: generateShortCode('TXN-'),
      userId: referrer.uid,
      type: 'Affiliate Commission' as WalletTransactionType,
      direction: 'credit',
      amount: cleanAmount,
      description: desc.slice(0, 400),
      referenceId: referred ? `${referrer.uid}_${referred.uid}` : admin.uid,
      status: 'Completed',
      createdAt: serverTimestamp(),
    });

    if (referred) {
      const refDoc = doc(db, 'affiliate_referrals', `${referrer.uid}_${referred.uid}`);
      const refSnap = await getDoc(refDoc);
      if (refSnap.exists()) {
        const prev = refSnap.data();
        batch.update(refDoc, {
          lastWeekCommission: cleanAmount,
          totalCommissionEarned: round2((prev.totalCommissionEarned || 0) + cleanAmount),
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: referrer.uid,
      eventType: 'affiliate_commission_credited',
      title: 'Affiliate Commission Credited',
      message: `₹${cleanAmount.toFixed(2)} affiliate commission has been credited to your wallet. ${desc}`.slice(
        0,
        600,
      ),
      read: false,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: 'Credited Affiliate Commission',
      targetType: 'wallet',
      targetId: referrer.uid,
      details: `${referrer.email} +₹${cleanAmount}${referred ? ` (from ${referred.email})` : ''}: ${desc}`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `wallets/${referrer.uid}`);
  }
}

export async function submitSupportTicket(
  user: UserProfile,
  subject: string,
  category: string,
  message: string,
) {
  const id = generateDocId('sup');
  try {
    await setDoc(doc(db, 'support_tickets', id), {
      userId: user.uid,
      userCode: user.userCode,
      userName: user.fullName,
      subject: subject.trim().slice(0, 200),
      category: category.trim().slice(0, 60),
      message: message.trim().slice(0, 2000),
      status: 'Open',
      adminReply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `support_tickets/${id}`);
  }
}

export async function adminReplySupportTicket(
  admin: UserProfile,
  ticketId: string,
  reply: string,
  status: 'Replied' | 'Closed',
) {
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      adminReply: reply.trim().slice(0, 2000),
      status,
      updatedAt: serverTimestamp(),
    });
    await logAdminAction(
      admin.uid,
      admin.email,
      `Support Ticket ${status}`,
      'support_ticket',
      ticketId,
      reply.slice(0, 200),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `support_tickets/${ticketId}`);
  }
}

export async function markNotificationRead(notifId: string) {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

// ==================== ADMIN BULK NAME POOL & RANDOM ASSIGNMENT ====================

export async function fetchAssignedNamePool(): Promise<AssignedNamePoolItem[]> {
  try {
    const snap = await getDocs(collection(db, 'assigned_name_pool'));
    const rows = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AssignedNamePoolItem, 'id'>),
    }));
    rows.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'assigned' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'assigned_name_pool');
    return [];
  }
}

export async function adminDeduplicatePageNamePool(
  admin: UserProfile,
): Promise<{ removedCount: number; remainingCount: number }> {
  try {
    const existingSnap = await getDocs(collection(db, 'assigned_name_pool'));
    const byKey = new Map<string, { id: string; status: string; name: string }[]>();

    for (const d of existingSnap.docs) {
      const data = d.data();
      const rawName = String(data?.name || '');
      const key = normalizePoolNameKey(String(data?.normalizedKey || rawName));
      if (!key) continue;
      const list = byKey.get(key) || [];
      list.push({ id: d.id, status: String(data?.status || 'available'), name: rawName });
      byKey.set(key, list);
    }

    const toDeleteIds: string[] = [];
    for (const group of byKey.values()) {
      if (group.length <= 1) continue;
      // Keep assigned entries first, otherwise keep the first entry; remove all redundant available duplicates
      group.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'assigned' ? -1 : 1;
        return a.id.localeCompare(b.id);
      });
      for (let i = 1; i < group.length; i++) {
        // Never silently delete an assigned record in active use; remove duplicate available records
        if (group[i].status !== 'assigned') {
          toDeleteIds.push(group[i].id);
        }
      }
    }

    const CHUNK_SIZE = 400;
    for (let i = 0; i < toDeleteIds.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const id of toDeleteIds.slice(i, i + CHUNK_SIZE)) {
        batch.delete(doc(db, 'assigned_name_pool', id));
      }
      await batch.commit();
    }

    if (toDeleteIds.length > 0) {
      await logAdminAction(
        admin.uid,
        admin.email,
        'Removed Duplicate Page Pool Names',
        'assigned_name_pool',
        'deduplicate',
        `Removed ${toDeleteIds.length} duplicate entries from Page Name Pool.`,
      );
    }

    return {
      removedCount: toDeleteIds.length,
      remainingCount: Math.max(0, existingSnap.docs.length - toDeleteIds.length),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'assigned_name_pool');
    throw error;
  }
}

export async function adminBulkUploadNamePool(
  admin: UserProfile,
  rawText: string,
  onProgress?: (uploaded: number, total: number) => void,
): Promise<{
  totalParsed: number;
  rawValidCount: number;
  inputDuplicatesRemoved: number;
  addedCount: number;
  skippedDuplicates: number;
  cleanedExistingDuplicates: number;
}> {
  const { items: parsed, rawValidCount, inputDuplicatesRemoved } = parseBulkNameListWithStats(rawText);
  if (parsed.length === 0) {
    return {
      totalParsed: 0,
      rawValidCount: 0,
      inputDuplicatesRemoved: 0,
      addedCount: 0,
      skippedDuplicates: 0,
      cleanedExistingDuplicates: 0,
    };
  }

  try {
    // Check existing pool by BOTH doc ID and normalizedKey, and auto-remove any pre-existing duplicates in the pool
    const existingSnap = await getDocs(collection(db, 'assigned_name_pool'));
    const existingIds = new Set<string>();
    const existingNormalizedKeys = new Set<string>();
    const groupedByKey = new Map<string, { id: string; status: string }[]>();

    for (const d of existingSnap.docs) {
      existingIds.add(d.id);
      const data = d.data();
      const key = normalizePoolNameKey(String(data?.normalizedKey || data?.name || ''));
      if (key) {
        existingNormalizedKeys.add(key);
        const list = groupedByKey.get(key) || [];
        list.push({ id: d.id, status: String(data?.status || 'available') });
        groupedByKey.set(key, list);
      }
    }

    // Auto-clean any duplicate available entries that somehow exist in assigned_name_pool
    const duplicateDocIdsToClean: string[] = [];
    for (const group of groupedByKey.values()) {
      if (group.length <= 1) continue;
      group.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'assigned' ? -1 : 1;
        return a.id.localeCompare(b.id);
      });
      for (let i = 1; i < group.length; i++) {
        if (group[i].status !== 'assigned') {
          duplicateDocIdsToClean.push(group[i].id);
        }
      }
    }

    const CHUNK_SIZE = 400;
    for (let i = 0; i < duplicateDocIdsToClean.length; i += CHUNK_SIZE) {
      const cleanBatch = writeBatch(db);
      for (const dupId of duplicateDocIdsToClean.slice(i, i + CHUNK_SIZE)) {
        cleanBatch.delete(doc(db, 'assigned_name_pool', dupId));
      }
      await cleanBatch.commit();
    }

    const toInsert = parsed.filter(
      (item) => !existingIds.has(item.id) && !existingNormalizedKeys.has(item.normalizedKey),
    );
    const skippedDuplicates = parsed.length - toInsert.length;

    let uploaded = 0;
    for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
      const chunk = toInsert.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(doc(db, 'assigned_name_pool', item.id), {
          name: item.name,
          normalizedKey: item.normalizedKey,
          status: 'available',
          assignedToUid: '',
          assignedToEmail: '',
          assignedToName: '',
          assignedToCode: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      uploaded += chunk.length;
      if (onProgress) onProgress(uploaded, toInsert.length);
    }

    if (toInsert.length > 0 || duplicateDocIdsToClean.length > 0) {
      await logAdminAction(
        admin.uid,
        admin.email,
        'Bulk Uploaded Page Name Pool',
        'assigned_name_pool',
        'bulk',
        `Added ${toInsert.length} unique page names (${skippedDuplicates + inputDuplicatesRemoved} duplicates blocked, ${duplicateDocIdsToClean.length} existing pool duplicates auto-removed).`,
      );
    }

    return {
      totalParsed: parsed.length,
      rawValidCount,
      inputDuplicatesRemoved,
      addedCount: toInsert.length,
      skippedDuplicates,
      cleanedExistingDuplicates: duplicateDocIdsToClean.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'assigned_name_pool');
    throw error;
  }
}

export async function assignRandomNameFromPool(
  targetUser: UserProfile,
  forceReassign = false,
  actingAdmin?: UserProfile,
): Promise<{ assigned: boolean; name?: string; alreadyHad?: boolean; reason?: string }> {
  if (!forceReassign && targetUser.assignedPageName?.trim()) {
    return { assigned: true, name: targetUser.assignedPageName, alreadyHad: true };
  }

  try {
    const availQuery = query(
      collection(db, 'assigned_name_pool'),
      where('status', '==', 'available'),
      limit(50),
    );
    const snap = await getDocs(availQuery);
    if (snap.empty) {
      return { assigned: false, reason: 'No available names left in the Admin Name Pool.' };
    }

    const candidates = snap.docs.map((d) => ({
      id: d.id,
      name: String(d.data().name || ''),
    }));
    // Fisher-Yates shuffle for true random selection
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const maxTries = Math.min(5, candidates.length);
    for (let attempt = 0; attempt < maxTries; attempt++) {
      const chosen = candidates[attempt];
      try {
        const result = await runTransaction(db, async (tx) => {
          const userRef = doc(db, 'users', targetUser.uid);
          const poolRef = doc(db, 'assigned_name_pool', chosen.id);
          const userSnap = await tx.get(userRef);
          const poolSnap = await tx.get(poolRef);

          if (!userSnap.exists()) {
            return { assigned: false, reason: 'User account not found.' };
          }
          const uData = userSnap.data() as UserProfile;
          if (!forceReassign && uData.assignedPageName?.trim()) {
            return { assigned: true, name: uData.assignedPageName, alreadyHad: true };
          }
          if (!poolSnap.exists() || poolSnap.data()?.status !== 'available') {
            throw new Error('CANDIDATE_TAKEN');
          }

          // If admin is reassigning, release old pool name back to available
          if (forceReassign && actingAdmin && uData.assignedPageNameId) {
            const oldPoolRef = doc(db, 'assigned_name_pool', uData.assignedPageNameId);
            const oldPoolSnap = await tx.get(oldPoolRef);
            if (oldPoolSnap.exists()) {
              tx.update(oldPoolRef, {
                status: 'available',
                assignedToUid: '',
                assignedToEmail: '',
                assignedToName: '',
                assignedToCode: '',
                updatedAt: serverTimestamp(),
              });
            }
          }

          const finalName = String(poolSnap.data()?.name || chosen.name).slice(0, 120);
          tx.update(poolRef, {
            status: 'assigned',
            assignedToUid: targetUser.uid,
            assignedToEmail: targetUser.email.slice(0, 200),
            assignedToName: targetUser.fullName.slice(0, 120),
            assignedToCode: targetUser.userCode.slice(0, 32),
            updatedAt: serverTimestamp(),
          });
          tx.update(userRef, {
            assignedPageName: finalName,
            assignedPageNameId: chosen.id,
            updatedAt: serverTimestamp(),
          });

          return { assigned: true, name: finalName, alreadyHad: false };
        });

        if (result.assigned && !result.alreadyHad && actingAdmin) {
          await logAdminAction(
            actingAdmin.uid,
            actingAdmin.email,
            forceReassign ? 'Reassigned Random Page Name' : 'Assigned Random Page Name',
            'user',
            targetUser.uid,
            `${targetUser.email} → "${result.name}"`,
          );
        }
        return result;
      } catch (err) {
        if (err instanceof Error && err.message === 'CANDIDATE_TAKEN') {
          continue;
        }
        throw err;
      }
    }

    return { assigned: false, reason: 'Could not claim an available name. Please retry.' };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
    return { assigned: false, reason: 'Assignment failed.' };
  }
}

export async function adminDeletePoolName(admin: UserProfile, item: AssignedNamePoolItem) {
  try {
    await deleteDoc(doc(db, 'assigned_name_pool', item.id));
    await logAdminAction(
      admin.uid,
      admin.email,
      'Deleted Name From Pool',
      'assigned_name_pool',
      item.id,
      item.name,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `assigned_name_pool/${item.id}`);
  }
}

export async function adminAssignRandomNamesToAllUnassigned(
  admin: UserProfile,
  users: UserProfile[],
): Promise<{ assignedCount: number; remainingUnassigned: number }> {
  const unassigned = users.filter((u) => !u.assignedPageName?.trim());
  let assignedCount = 0;
  for (const u of unassigned) {
    const res = await assignRandomNameFromPool(u, false, admin);
    if (res.assigned && !res.alreadyHad) {
      assignedCount++;
    } else if (!res.assigned) {
      break;
    }
  }
  return {
    assignedCount,
    remainingUnassigned: Math.max(0, unassigned.length - assignedCount),
  };
}

// ==================== FACEBOOK ID NAMES POOL (500+ UNIQUE, PER-USER RANDOM ORDER) ====================

const MAX_ID_NAME_POOL_SIZE = 2000;

export async function fetchIdNamePool(): Promise<string[]> {
  try {
    const snap = await getDoc(doc(db, 'id_name_pools', 'global'));
    if (!snap.exists()) return [];
    const raw = snap.data()?.names;
    if (!Array.isArray(raw)) return [];
    return deduplicateNameStrings(raw.map((item) => String(item || ''))).uniqueNames;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'id_name_pools/global');
    return [];
  }
}

export async function adminBulkUploadIdNamePool(
  admin: UserProfile,
  rawText: string,
  mode: 'append' | 'replace' = 'append',
): Promise<{
  rawValidCount: number;
  inputDuplicatesRemoved: number;
  addedCount: number;
  skippedExistingDuplicates: number;
  totalPoolCount: number;
  names: string[];
}> {
  const { items: parsed, rawValidCount, inputDuplicatesRemoved } = parseBulkNameListWithStats(rawText);
  if (parsed.length === 0) {
    const existing = await fetchIdNamePool();
    return {
      rawValidCount: 0,
      inputDuplicatesRemoved: 0,
      addedCount: 0,
      skippedExistingDuplicates: 0,
      totalPoolCount: existing.length,
      names: existing,
    };
  }

  try {
    const existingNames = mode === 'append' ? await fetchIdNamePool() : [];
    const existingKeys = new Set(existingNames.map((n) => normalizePoolNameKey(n)));

    const newUniqueNames: string[] = [];
    let skippedExistingDuplicates = 0;

    for (const item of parsed) {
      if (existingKeys.has(item.normalizedKey)) {
        skippedExistingDuplicates++;
        continue;
      }
      existingKeys.add(item.normalizedKey);
      newUniqueNames.push(item.name);
    }

    const mergedRaw = mode === 'replace' ? newUniqueNames : [...existingNames, ...newUniqueNames];
    const { uniqueNames } = deduplicateNameStrings(mergedRaw);
    const finalNames = uniqueNames.slice(0, MAX_ID_NAME_POOL_SIZE);

    await setDoc(doc(db, 'id_name_pools', 'global'), {
      names: finalNames,
      totalCount: finalNames.length,
      updatedAt: serverTimestamp(),
    });

    await logAdminAction(
      admin.uid,
      admin.email,
      mode === 'replace' ? 'Replaced Facebook ID Name Pool' : 'Bulk Uploaded Facebook ID Name Pool',
      'id_name_pools',
      'global',
      `${mode === 'replace' ? 'Replaced pool with' : 'Added'} ${newUniqueNames.length} unique ID names (${inputDuplicatesRemoved + skippedExistingDuplicates} duplicates blocked). Total pool: ${finalNames.length}.`,
    );

    return {
      rawValidCount,
      inputDuplicatesRemoved,
      addedCount: newUniqueNames.length,
      skippedExistingDuplicates,
      totalPoolCount: finalNames.length,
      names: finalNames,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'id_name_pools/global');
    throw error;
  }
}

export async function adminRemoveIdNameFromPool(
  admin: UserProfile,
  nameToRemove: string,
): Promise<string[]> {
  try {
    const existingNames = await fetchIdNamePool();
    const targetKey = normalizePoolNameKey(nameToRemove);
    const nextNames = existingNames.filter((n) => normalizePoolNameKey(n) !== targetKey);

    await setDoc(doc(db, 'id_name_pools', 'global'), {
      names: nextNames,
      totalCount: nextNames.length,
      updatedAt: serverTimestamp(),
    });

    await logAdminAction(
      admin.uid,
      admin.email,
      'Removed Name From Facebook ID Pool',
      'id_name_pools',
      'global',
      `Removed "${nameToRemove}". Remaining: ${nextNames.length}.`,
    );

    return nextNames;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'id_name_pools/global');
    throw error;
  }
}

export async function adminClearIdNamePool(admin: UserProfile): Promise<void> {
  try {
    await setDoc(doc(db, 'id_name_pools', 'global'), {
      names: [],
      totalCount: 0,
      updatedAt: serverTimestamp(),
    });

    await logAdminAction(
      admin.uid,
      admin.email,
      'Cleared Facebook ID Name Pool',
      'id_name_pools',
      'global',
      'Cleared all names from Facebook ID Name Pool.',
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'id_name_pools/global');
    throw error;
  }
}

export async function adminDeleteUserCompletely(
  admin: UserProfile,
  targetUser: UserProfile,
): Promise<{ deletedRecords: number; releasedNames: number; unlinkedReferrals: number }> {
  const uid = targetUser.uid;
  if (!uid || uid === admin.uid) {
    throw new Error('You cannot delete your own admin account.');
  }
  if (isBootstrapAdminEmail(targetUser.email)) {
    throw new Error('Primary bootstrap admin accounts cannot be deleted.');
  }

  try {
    const deleteRefs = new Map<string, ReturnType<typeof doc>>();
    const addDeleteRef = (col: string, id: string) => {
      if (!id) return;
      const key = `${col}/${id}`;
      if (!deleteRefs.has(key)) {
        deleteRefs.set(key, doc(db, col, id));
      }
    };

    // Direct 1:1 user documents (check existence first for optional ones)
    addDeleteRef('wallets', uid);
    addDeleteRef('payment_methods', uid);

    const trimmedRefCode = targetUser.referralCode?.trim().toUpperCase();
    if (trimmedRefCode && /^[A-Z0-9_-]{3,32}$/.test(trimmedRefCode)) {
      addDeleteRef('referral_codes', trimmedRefCode);
    }

    // Query every collection holding records owned by or tied to this user
    const [
      refCodesSnap,
      trainingSnap,
      plansSnap,
      fbPagesSnap,
      globalPagesSnap,
      dailySubsSnap,
      verifsSnap,
      salariesSnap,
      affAsReferredSnap,
      affAsReferrerSnap,
      commAsReferrerSnap,
      commAsReferredSnap,
      txnsSnap,
      withdrawalsSnap,
      notifsSnap,
      ticketsSnap,
      pageActivitySnap,
      assignedNamesSnap,
      referredChildrenSnap,
      adminDocSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'referral_codes'), where('ownerUid', '==', uid))),
      getDocs(query(collection(db, 'training_purchases'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'plan_purchases'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'facebook_pages'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'global_facebook_pages'), where('ownerUserId', '==', uid))),
      getDocs(query(collection(db, 'daily_submissions'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'weekly_verifications'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'weekly_salaries'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'affiliate_referrals'), where('referredUid', '==', uid))),
      getDocs(query(collection(db, 'affiliate_referrals'), where('referrerUid', '==', uid))),
      getDocs(query(collection(db, 'weekly_commissions'), where('referrerUid', '==', uid))),
      getDocs(query(collection(db, 'weekly_commissions'), where('referredUid', '==', uid))),
      getDocs(query(collection(db, 'wallet_transactions'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'withdrawal_requests'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'notifications'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'support_tickets'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'page_activity_records'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'assigned_name_pool'), where('assignedToUid', '==', uid))),
      getDocs(query(collection(db, 'users'), where('referredByUid', '==', uid))),
      getDoc(doc(db, 'admins', uid)).catch(() => null),
    ]);

    refCodesSnap.docs.forEach((d) => addDeleteRef('referral_codes', d.id));
    trainingSnap.docs.forEach((d) => addDeleteRef('training_purchases', d.id));
    plansSnap.docs.forEach((d) => addDeleteRef('plan_purchases', d.id));
    fbPagesSnap.docs.forEach((d) => {
      addDeleteRef('facebook_pages', d.id);
      const canonicalKey = String(d.data()?.canonicalKey || '').trim();
      if (canonicalKey) {
        addDeleteRef('global_facebook_pages', canonicalKey);
      }
    });
    globalPagesSnap.docs.forEach((d) => addDeleteRef('global_facebook_pages', d.id));
    dailySubsSnap.docs.forEach((d) => addDeleteRef('daily_submissions', d.id));
    verifsSnap.docs.forEach((d) => addDeleteRef('weekly_verifications', d.id));
    salariesSnap.docs.forEach((d) => addDeleteRef('weekly_salaries', d.id));
    affAsReferredSnap.docs.forEach((d) => addDeleteRef('affiliate_referrals', d.id));
    affAsReferrerSnap.docs.forEach((d) => addDeleteRef('affiliate_referrals', d.id));
    commAsReferrerSnap.docs.forEach((d) => addDeleteRef('weekly_commissions', d.id));
    commAsReferredSnap.docs.forEach((d) => addDeleteRef('weekly_commissions', d.id));
    txnsSnap.docs.forEach((d) => addDeleteRef('wallet_transactions', d.id));
    withdrawalsSnap.docs.forEach((d) => addDeleteRef('withdrawal_requests', d.id));
    notifsSnap.docs.forEach((d) => addDeleteRef('notifications', d.id));
    ticketsSnap.docs.forEach((d) => addDeleteRef('support_tickets', d.id));
    pageActivitySnap.docs.forEach((d) => addDeleteRef('page_activity_records', d.id));
    if (adminDocSnap && adminDocSnap.exists()) {
      addDeleteRef('admins', uid);
    }

    // Build queued batch operations (updates + secondary deletes first, user profile delete + log last)
    type PendingOp =
      | { kind: 'delete'; ref: ReturnType<typeof doc> }
      | { kind: 'update'; ref: ReturnType<typeof doc>; payload: Record<string, unknown> };

    const ops: PendingOp[] = [];

    // 1. Release any assigned names back into the Name Pool as available
    const releasedNameIds = new Set<string>();
    assignedNamesSnap.docs.forEach((d) => {
      releasedNameIds.add(d.id);
      ops.push({
        kind: 'update',
        ref: d.ref,
        payload: {
          status: 'available',
          assignedToUid: '',
          assignedToEmail: '',
          assignedToName: '',
          assignedToCode: '',
          updatedAt: serverTimestamp(),
        },
      });
    });
    if (targetUser.assignedPageNameId && !releasedNameIds.has(targetUser.assignedPageNameId)) {
      const extraPoolSnap = await getDoc(doc(db, 'assigned_name_pool', targetUser.assignedPageNameId)).catch(
        () => null,
      );
      if (extraPoolSnap && extraPoolSnap.exists()) {
        releasedNameIds.add(extraPoolSnap.id);
        ops.push({
          kind: 'update',
          ref: extraPoolSnap.ref,
          payload: {
            status: 'available',
            assignedToUid: '',
            assignedToEmail: '',
            assignedToName: '',
            assignedToCode: '',
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    // 2. Unlink any referred children so they do not point to a deleted referrer
    let unlinkedReferrals = 0;
    referredChildrenSnap.docs.forEach((d) => {
      if (d.id === uid) return;
      unlinkedReferrals++;
      ops.push({
        kind: 'update',
        ref: d.ref,
        payload: {
          referredByUid: '',
          referredByCode: '',
          updatedAt: serverTimestamp(),
        },
      });
    });

    // 3. Delete all secondary user records
    deleteRefs.forEach((ref) => {
      ops.push({ kind: 'delete', ref });
    });

    const BATCH_LIMIT = 350;
    for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
      const slice = ops.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const op of slice) {
        if (op.kind === 'delete') {
          batch.delete(op.ref);
        } else {
          batch.update(op.ref, op.payload);
        }
      }
      await batch.commit();
    }

    // 4. Final atomic commit: delete users/{uid} + write immutable admin audit log
    const deletedRecords = deleteRefs.size + 1;
    const finalBatch = writeBatch(db);
    finalBatch.delete(doc(db, 'users', uid));
    finalBatch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: 'Deleted User Completely',
      targetType: 'user',
      targetId: uid,
      details: `Permanently wiped ${targetUser.fullName} (${targetUser.email}, ${targetUser.userCode}) — ${deletedRecords} docs deleted, ${releasedNameIds.size} name(s) returned to pool, ${unlinkedReferrals} referral link(s) unlinked.`.slice(
        0,
        1000,
      ),
      createdAt: serverTimestamp(),
    });
    await finalBatch.commit();

    return {
      deletedRecords,
      releasedNames: releasedNameIds.size,
      unlinkedReferrals,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}

export async function adminSetUserCustomPerLinkRate(
  admin: UserProfile,
  targetUser: UserProfile,
  customRate: number | null,
  category: FacebookLinkCategory = 'facebook_page',
): Promise<number | null> {
  const meta = getLinkCategoryMeta(category);
  let sanitizedRate: number | null = null;
  if (customRate !== null) {
    const parsed = Number(customRate);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000) {
      throw new Error(`Custom ${meta.label} rate must be between ₹0 and ₹10,000.`);
    }
    sanitizedRate = round2(parsed);
  }

  const fieldName =
    category === 'facebook_id'
      ? 'customPerLinkAmountId'
      : category === 'old_facebook_id'
        ? 'customPerLinkAmountOldId'
        : 'customPerLinkAmount';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      [fieldName]: sanitizedRate,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: targetUser.uid,
      eventType: 'custom_rate_updated',
      title:
        sanitizedRate === null
          ? `${meta.label} Rate Reset to Default`
          : `Custom ${meta.label} Rate Updated`,
      message: (
        sanitizedRate === null
          ? `Admin has reset your ${meta.label} payout rate to the standard global rate.`
          : `Admin has set your custom ${meta.label} payout rate to ₹${sanitizedRate.toFixed(2)} per approved link.`
      ).slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action:
        sanitizedRate === null
          ? `Reset User ${meta.label} Rate`
          : `Set Custom ${meta.label} Rate`,
      targetType: 'user',
      targetId: targetUser.uid,
      details: `${targetUser.email} (${targetUser.userCode}) [${meta.label}] -> ${
        sanitizedRate === null ? 'Global Default' : `₹${sanitizedRate.toFixed(2)}/link`
      }`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return sanitizedRate;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function adminSetUserCustomPerLinkRates(
  admin: UserProfile,
  targetUser: UserProfile,
  rates: {
    page: number | null;
    id: number | null;
    oldId: number | null;
  },
): Promise<{ page: number | null; id: number | null; oldId: number | null }> {
  const sanitizeOne = (val: number | null, label: string): number | null => {
    if (val === null) return null;
    const parsed = Number(val);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000) {
      throw new Error(`Custom ${label} rate must be between ₹0 and ₹10,000.`);
    }
    return round2(parsed);
  };

  const clean = {
    page: sanitizeOne(rates.page, 'Facebook Page'),
    id: sanitizeOne(rates.id, 'Facebook ID'),
    oldId: sanitizeOne(rates.oldId, 'Old Facebook ID'),
  };
  const allReset = clean.page === null && clean.id === null && clean.oldId === null;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      customPerLinkAmount: clean.page,
      customPerLinkAmountId: clean.id,
      customPerLinkAmountOldId: clean.oldId,
      updatedAt: serverTimestamp(),
    });

    const summary = `Pages: ${clean.page === null ? 'Default' : `₹${clean.page.toFixed(2)}`} · ID: ${
      clean.id === null ? 'Default' : `₹${clean.id.toFixed(2)}`
    } · Old ID: ${clean.oldId === null ? 'Default' : `₹${clean.oldId.toFixed(2)}`}`;

    batch.set(doc(db, 'notifications', generateDocId('ntf')), {
      userId: targetUser.uid,
      eventType: 'custom_rate_updated',
      title: allReset ? 'Payout Rates Reset to Default' : 'Custom Payout Rates Updated',
      message: (
        allReset
          ? 'Admin has reset your Facebook Pages, Facebook ID, and Old Facebook ID payout rates to the standard global rates.'
          : `Admin updated your custom per-link rates — ${summary}.`
      ).slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'admin_activity_logs', generateDocId('log')), {
      adminUid: admin.uid,
      adminEmail: admin.email,
      action: allReset ? 'Reset User Per-Link Rates' : 'Set Custom Per-Link Rates',
      targetType: 'user',
      targetId: targetUser.uid,
      details: `${targetUser.email} (${targetUser.userCode}) -> ${summary}`.slice(0, 1000),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export type { WeeklyVerification };
