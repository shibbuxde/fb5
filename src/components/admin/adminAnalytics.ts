import { getTodayDateKey } from '../../lib/utils';
import type { AffiliateReferral, FacebookPageLink, UserProfile } from '../../types';
import type { AdminDataset } from './useAdminData';

export const DAILY_ACTIVE_PAGE_THRESHOLD = 1;

export function toMillis(ts?: { toMillis?: () => number } | null): number {
  if (!ts || typeof ts.toMillis !== 'function') return 0;
  try {
    return ts.toMillis();
  } catch {
    return 0;
  }
}

export function getDateKeyFromMs(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isPageSubmittedToday(page: FacebookPageLink, todayKey: string): boolean {
  const ms = toMillis(page.createdAt);
  if (!ms) return false;
  return getDateKeyFromMs(ms) === todayKey;
}

export interface GmailActivityRow {
  user: UserProfile;
  email: string;
  todayCount: number;
  earlierCount: number;
  totalCount: number;
  approvedCount: number;
  pendingCount: number;
  isActiveToday: boolean; // Active today if at least 1 link was submitted today
  pages: FacebookPageLink[];
  todayPages: FacebookPageLink[];
}

export interface GmailReferralChild {
  uid: string;
  email: string;
  fullName: string;
  userCode: string;
  planPages: number;
  todayLinks: number;
  totalLinks: number;
  isActiveToday: boolean;
  totalCommissionEarned: number;
  lastWeekCommission: number;
  referralRecord?: AffiliateReferral;
}

export interface GmailReferralTreeRow {
  referrer: UserProfile;
  referrerEmail: string;
  totalJoined: number;
  activeJoinedToday: number;
  totalCommissionEarned: number;
  children: GmailReferralChild[];
}

export interface AdminGmailAnalytics {
  todayKey: string;
  userMap: Map<string, UserProfile>;
  todayLinks: FacebookPageLink[];
  earlierLinks: FacebookPageLink[];
  gmailRows: GmailActivityRow[];
  submittingTodayRows: GmailActivityRow[];
  activeUsersToday: GmailActivityRow[];
  referralTree: GmailReferralTreeRow[];
  totalReferralsCount: number;
}

export function computeAdminGmailAnalytics(data: AdminDataset): AdminGmailAnalytics {
  const todayKey = getTodayDateKey();
  const userMap = new Map<string, UserProfile>();
  data.users.forEach((u) => userMap.set(u.uid, u));

  const pagesByUid = new Map<string, FacebookPageLink[]>();
  const todayPagesByUid = new Map<string, FacebookPageLink[]>();
  const todayLinks: FacebookPageLink[] = [];
  const earlierLinks: FacebookPageLink[] = [];

  data.facebookPages.forEach((pg) => {
    const list = pagesByUid.get(pg.userId) || [];
    list.push(pg);
    pagesByUid.set(pg.userId, list);

    if (isPageSubmittedToday(pg, todayKey)) {
      todayLinks.push(pg);
      const tList = todayPagesByUid.get(pg.userId) || [];
      tList.push(pg);
      todayPagesByUid.set(pg.userId, tList);
    } else {
      earlierLinks.push(pg);
    }
  });

  const gmailRows: GmailActivityRow[] = data.users.map((u) => {
    const pages = pagesByUid.get(u.uid) || [];
    const todayPages = todayPagesByUid.get(u.uid) || [];
    const todayCount = todayPages.length;
    const totalCount = pages.length;
    const earlierCount = Math.max(0, totalCount - todayCount);
    const approvedCount = pages.filter(
      (p) => p.status === 'Work Active' || p.status === 'Approved',
    ).length;
    const pendingCount = pages.filter((p) => p.status === 'Pending Approval').length;

    return {
      user: u,
      email: u.email,
      todayCount,
      earlierCount,
      totalCount,
      approvedCount,
      pendingCount,
      isActiveToday: todayCount >= DAILY_ACTIVE_PAGE_THRESHOLD,
      pages,
      todayPages,
    };
  });

  // Sort: highest todayCount first, then highest totalCount
  gmailRows.sort((a, b) => {
    if (b.todayCount !== a.todayCount) return b.todayCount - a.todayCount;
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    return a.email.localeCompare(b.email);
  });

  const gmailRowMap = new Map(gmailRows.map((r) => [r.user.uid, r]));
  const submittingTodayRows = gmailRows.filter((r) => r.todayCount > 0);
  const activeUsersToday = gmailRows.filter((r) => r.isActiveToday);

  // Build Gmail-to-Gmail referral tree combining BOTH users.referredByUid and affiliate_referrals
  const referralByReferredUid = new Map<string, AffiliateReferral>();
  data.affiliateReferrals.forEach((ref) => {
    referralByReferredUid.set(ref.referredUid, ref);
  });

  const childrenMap = new Map<string, Map<string, GmailReferralChild>>();

  const addChild = (parentUid: string, childUid: string, refRec?: AffiliateReferral) => {
    if (!parentUid || !childUid || parentUid === childUid) return;
    const childUser = userMap.get(childUid);
    const childActivity = gmailRowMap.get(childUid);
    const bucket = childrenMap.get(parentUid) || new Map<string, GmailReferralChild>();
    if (!bucket.has(childUid)) {
      bucket.set(childUid, {
        uid: childUid,
        email: childUser?.email || refRec?.referredCode || childUid,
        fullName: childUser?.fullName || refRec?.referredName || 'Creator',
        userCode: childUser?.userCode || refRec?.referredCode || '',
        planPages: childUser?.activePlanPages || refRec?.referredPlanPages || 0,
        todayLinks: childActivity?.todayCount || 0,
        totalLinks: childActivity?.totalCount || 0,
        isActiveToday: Boolean(childActivity?.isActiveToday),
        totalCommissionEarned: refRec?.totalCommissionEarned || 0,
        lastWeekCommission: refRec?.lastWeekCommission || 0,
        referralRecord: refRec,
      });
      childrenMap.set(parentUid, bucket);
    }
  };

  data.affiliateReferrals.forEach((ref) => {
    addChild(ref.referrerUid, ref.referredUid, ref);
  });

  data.users.forEach((u) => {
    if (u.referredByUid) {
      addChild(u.referredByUid, u.uid, referralByReferredUid.get(u.uid));
    }
  });

  const referralTree: GmailReferralTreeRow[] = data.users
    .map((u) => {
      const childMap = childrenMap.get(u.uid);
      const children = childMap
        ? Array.from(childMap.values()).sort((a, b) => b.todayLinks - a.todayLinks || b.totalLinks - a.totalLinks)
        : [];
      const activeJoinedToday = children.filter((c) => c.isActiveToday).length;
      const totalCommissionEarned = children.reduce((sum, c) => sum + c.totalCommissionEarned, 0);
      return {
        referrer: u,
        referrerEmail: u.email,
        totalJoined: children.length,
        activeJoinedToday,
        totalCommissionEarned,
        children,
      };
    })
    .sort((a, b) => {
      if (b.totalJoined !== a.totalJoined) return b.totalJoined - a.totalJoined;
      if (b.activeJoinedToday !== a.activeJoinedToday) return b.activeJoinedToday - a.activeJoinedToday;
      return a.referrerEmail.localeCompare(b.referrerEmail);
    });

  const totalReferralsCount = referralTree.reduce((sum, row) => sum + row.totalJoined, 0);

  return {
    todayKey,
    userMap,
    todayLinks,
    earlierLinks,
    gmailRows,
    submittingTodayRows,
    activeUsersToday,
    referralTree,
    totalReferralsCount,
  };
}
