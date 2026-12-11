import { Timestamp } from 'firebase/firestore';
import type {
  AdminSettings,
  FacebookLinkCategory,
  FacebookPageLink,
  PlanCardConfig,
  PlanPagesCount,
  TelegramCardsConfig,
  UserProfile,
} from '../types';

import authEditorialWorkspace from '../assets/images/auth_editorial_workspace_1795276290450.jpg';
import trainingBannerHero from '../assets/images/training_banner_hero_1795276292526.jpg';

export const DEFAULT_TRAINING_BANNER = trainingBannerHero;
export const AUTH_SHOWCASE_IMAGE = authEditorialWorkspace;

export async function copyTextToClipboard(text: string): Promise<boolean> {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to legacy textarea fallback
  }
  try {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const MAX_LINKS_PER_SECTION = 500;
export const TOTAL_LINK_SECTIONS = 3;

export function getLinkCategoryMeta(category?: FacebookLinkCategory): {
  category: FacebookLinkCategory;
  label: string;
  pluralLabel: string;
  shortLabel: string;
  slotPrefix: string;
} {
  if (category === 'facebook_id') {
    return {
      category: 'facebook_id',
      label: 'Facebook ID',
      pluralLabel: 'Facebook IDs',
      shortLabel: 'FB ID',
      slotPrefix: 'ID',
    };
  }
  if (category === 'old_facebook_id') {
    return {
      category: 'old_facebook_id',
      label: 'Old Facebook ID',
      pluralLabel: 'Old Facebook IDs',
      shortLabel: 'Old FB ID',
      slotPrefix: 'OLD',
    };
  }
  return {
    category: 'facebook_page',
    label: 'Facebook Page',
    pluralLabel: 'Facebook Pages',
    shortLabel: 'FB Page',
    slotPrefix: 'PG',
  };
}

export const DUPLICATE_FB_ERROR_MESSAGE =
  'Ye link pehle hi submit ho chuki hai, kripya koi aur link daalein. (Duplicate links are not allowed.)';

export const DEFAULT_ADMIN_SETTINGS: AdminSettings = {
  trainingTitle: 'Facebook Pages Monetization & Daily Video Publishing Mastery',
  trainingDescription:
    'Complete step-by-step operational training covering compliant Facebook Page setup, daily video formatting, copyright-safe publishing workflows, and how to submit unlimited unique Facebook Pages under our single work plan for instant per-link earnings and direct affiliate commissions.',
  trainingBenefits: [
    'Lifetime access to updated Facebook Page publishing SOPs and daily video checklists',
    'Unlocks our single Unlimited Links Work Plan — submit unlimited unique Facebook Page links with zero extra fees',
    'Direct Affiliate Partner activation earning instant commission per approved referred link',
    'Transparent per-link approval workflow so every verified link credits your wallet directly',
    'Priority onboarding review and dedicated Bank / UPI payout support',
  ],
  trainingAccessDetails:
    'One-time plan fee. Once your payment is verified by Admin, your Unlimited Links Work Plan and Training Videos remain unlocked permanently with zero extra charges.',
  trainingContentModules: [
    {
      id: 'mod-1',
      title: '01. Facebook Page Setup & Compliance Checklist',
      duration: '14 min',
      summary:
        'Configure page category, bio, profile branding, and Page Quality hygiene so pages stay active and compliant.',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    },
    {
      id: 'mod-2',
      title: '02. Following Admin Daily Video Instructions',
      duration: '18 min',
      summary:
        'How to download the daily official reference video, apply approved captions/hashtags, and publish without triggering policy strikes.',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    },
    {
      id: 'mod-3',
      title: '03. Submitting Links & Bank/UPI Withdrawals',
      duration: '12 min',
      summary:
        'How submitted links are approved by Admin, how per-link earnings and affiliate commissions credit to your wallet, and how to request Bank/UPI payouts.',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    },
  ],
  trainingPrice: 299,
  trainingThumbnailUrl: DEFAULT_TRAINING_BANNER,
  paymentQrImageUrl: '',
  paymentUpiId: 'facebookearner@upi',
  paymentMerchantName: 'Facebook Earner Operations',
  paymentInstructions:
    'Scan the QR code using GPay, PhonePe, Paytm, or any UPI app, pay the exact amount shown, and submit your 12-digit UTR / Reference Number below for Admin verification.',
  plan50Price: 299,
  plan100Price: 499,
  plan150Price: 699,
  plan50MonthlySalary: 5500,
  plan100MonthlySalary: 11500,
  plan150MonthlySalary: 18000,
  plan50WeeklyCommission: 200,
  plan100WeeklyCommission: 500,
  plan150WeeklyCommission: 750,
  perLinkAmount: 1.5,
  perLinkAmountId: 1.5,
  perLinkAmountOldId: 1.5,
  affiliateCommissionPercent: 10,
  minWithdrawalLimit: 500,
  weeklyPayoutDay: 'Sunday',
  weeklyPayoutTime: '10:00 AM - 08:00 PM IST',
  workDurationDays: 7,
  workInstructionsGlobal:
    '1. Upload ONLY the official Admin reference video assigned for today.\n2. Do not upload third-party, unrelated, or watermarked content.\n3. Submit your live Facebook links cleanly inside your Dashboard.\n4. Every approved link credits earnings and affiliate commission directly to your Wallet.',
  workMaterialTelegram: '',
  customerSupportTelegram: '',
  telegramCardsConfig: {
    workMaterialLabel: 'Telegram · Work Material',
    workMaterialTitle: 'Work Material',
    workMaterialDescription: 'Get daily work material, videos, and guidelines directly on Telegram.',
    workMaterialButtonText: 'Open Work Material',
    workMaterialEmptyText: 'Work Material Telegram username will be updated by Admin shortly.',
    customerSupportLabel: 'Telegram · Customer Support',
    customerSupportTitle: 'Customer Support',
    customerSupportDescription:
      'Need fast help with link approvals, rejected links, or withdrawals? Message us on Telegram.',
    customerSupportButtonText: 'Contact Support',
    customerSupportEmptyText: 'Customer Support Telegram username will be updated by Admin shortly.',
  },
  planCardConfig: {
    badgeText: 'Single Official Work Plan · Zero Extra Fees',
    planTitle: 'Unlimited Links Page Management Plan',
    activeBadgeText: 'Active · Unlimited Links Unlocked',
    pendingBadgeText: 'Payment Pending Verification',
    feeCardLabel: 'One-Time Plan Fee',
    feeCardFreeText: 'Free (₹0)',
    feeCardNote: 'Pay once, no extra charge',
    linksCardLabel: 'Facebook Page Links',
    linksCardValue: 'Unlimited',
    linksCardNote: 'Submit as many as you want',
    perLinkCardLabel: 'Per-Link Rate',
    perLinkCardNote: 'Per approved Facebook link',
    affiliateCardLabel: 'Affiliate Commission',
    affiliateCardUnit: '/ page',
    affiliateCardNote: '{amount} per approved page',
    activatePaidButtonText: 'Activate Plan & Pay {fee}',
    activateFreeButtonText: 'Activate Work Plan (₹0)',
    pendingButtonText: 'View Pending Payment →',
    activeButtonText: 'Submit Links ({count} Added) ↓',
  },
  requirePlanPayment: true,
};

export const DEFAULT_TELEGRAM_CARDS_CONFIG: TelegramCardsConfig =
  DEFAULT_ADMIN_SETTINGS.telegramCardsConfig!;

export const DEFAULT_PLAN_CARD_CONFIG: PlanCardConfig =
  DEFAULT_ADMIN_SETTINGS.planCardConfig!;

export function sanitizeTelegramCardsConfig(
  input?: Partial<TelegramCardsConfig> | null,
): TelegramCardsConfig {
  const src = input || {};
  const def = DEFAULT_TELEGRAM_CARDS_CONFIG;
  const cleanStr = (val: unknown, fallback: string, maxLen: number) => {
    const s = typeof val === 'string' ? val.trim() : '';
    return (s || fallback).slice(0, maxLen);
  };
  return {
    workMaterialLabel: cleanStr(src.workMaterialLabel, def.workMaterialLabel, 100),
    workMaterialTitle: cleanStr(src.workMaterialTitle, def.workMaterialTitle, 120),
    workMaterialDescription: cleanStr(src.workMaterialDescription, def.workMaterialDescription, 600),
    workMaterialButtonText: cleanStr(src.workMaterialButtonText, def.workMaterialButtonText, 80),
    workMaterialEmptyText: cleanStr(src.workMaterialEmptyText, def.workMaterialEmptyText, 300),
    customerSupportLabel: cleanStr(src.customerSupportLabel, def.customerSupportLabel, 100),
    customerSupportTitle: cleanStr(src.customerSupportTitle, def.customerSupportTitle, 120),
    customerSupportDescription: cleanStr(
      src.customerSupportDescription,
      def.customerSupportDescription,
      600,
    ),
    customerSupportButtonText: cleanStr(
      src.customerSupportButtonText,
      def.customerSupportButtonText,
      80,
    ),
    customerSupportEmptyText: cleanStr(
      src.customerSupportEmptyText,
      def.customerSupportEmptyText,
      300,
    ),
  };
}

export function sanitizePlanCardConfig(
  input?: Partial<PlanCardConfig> | null,
): PlanCardConfig {
  const src = input || {};
  const def = DEFAULT_PLAN_CARD_CONFIG;
  const cleanStr = (val: unknown, fallback: string, maxLen: number) => {
    const s = typeof val === 'string' ? val.trim() : '';
    return (s || fallback).slice(0, maxLen);
  };
  return {
    badgeText: cleanStr(src.badgeText, def.badgeText, 120),
    planTitle: cleanStr(src.planTitle, def.planTitle, 140),
    activeBadgeText: cleanStr(src.activeBadgeText, def.activeBadgeText, 100),
    pendingBadgeText: cleanStr(src.pendingBadgeText, def.pendingBadgeText, 100),
    feeCardLabel: cleanStr(src.feeCardLabel, def.feeCardLabel, 80),
    feeCardFreeText: cleanStr(src.feeCardFreeText, def.feeCardFreeText, 80),
    feeCardNote: cleanStr(src.feeCardNote, def.feeCardNote, 160),
    linksCardLabel: cleanStr(src.linksCardLabel, def.linksCardLabel, 80),
    linksCardValue: cleanStr(src.linksCardValue, def.linksCardValue, 80),
    linksCardNote: cleanStr(src.linksCardNote, def.linksCardNote, 160),
    perLinkCardLabel: cleanStr(src.perLinkCardLabel, def.perLinkCardLabel, 80),
    perLinkCardNote: cleanStr(src.perLinkCardNote, def.perLinkCardNote, 160),
    affiliateCardLabel: cleanStr(src.affiliateCardLabel, def.affiliateCardLabel, 80),
    affiliateCardUnit: cleanStr(src.affiliateCardUnit, def.affiliateCardUnit, 40),
    affiliateCardNote: cleanStr(src.affiliateCardNote, def.affiliateCardNote, 160),
    activatePaidButtonText: cleanStr(src.activatePaidButtonText, def.activatePaidButtonText, 100),
    activateFreeButtonText: cleanStr(src.activateFreeButtonText, def.activateFreeButtonText, 100),
    pendingButtonText: cleanStr(src.pendingButtonText, def.pendingButtonText, 100),
    activeButtonText: cleanStr(src.activeButtonText, def.activeButtonText, 100),
  };
}

export function normalizeTelegramUsername(input?: string): string {
  if (!input) return '';
  let cleaned = input.trim();
  cleaned = cleaned.replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i, '');
  cleaned = cleaned.replace(/^(t\.me|telegram\.me)\//i, '');
  cleaned = cleaned.split(/[/?#]/)[0] || '';
  cleaned = cleaned.replace(/^@+/, '');
  cleaned = cleaned.replace(/[^a-zA-Z0-9_]/g, '');
  return cleaned.slice(0, 64);
}

export function formatTelegramHandle(input?: string): string {
  const clean = normalizeTelegramUsername(input);
  return clean ? `@${clean}` : '';
}

export function getTelegramUrl(input?: string): string {
  const clean = normalizeTelegramUsername(input);
  return clean ? `https://t.me/${clean}` : '';
}

export function isPlanPaymentRequired(
  settings?: Pick<AdminSettings, 'requirePlanPayment'> | null,
): boolean {
  return settings?.requirePlanPayment !== false;
}

type CustomPerLinkUser = Pick<
  UserProfile,
  'customPerLinkAmount' | 'customPerLinkAmountId' | 'customPerLinkAmountOldId'
>;

function isValidCustomRateNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function hasCustomPerLinkAmount(
  user?: CustomPerLinkUser | null,
  category?: FacebookLinkCategory,
): boolean {
  if (!user) return false;
  if (category === 'facebook_id') {
    return isValidCustomRateNumber(user.customPerLinkAmountId);
  }
  if (category === 'old_facebook_id') {
    return isValidCustomRateNumber(user.customPerLinkAmountOldId);
  }
  if (category === 'facebook_page') {
    return isValidCustomRateNumber(user.customPerLinkAmount);
  }
  return (
    isValidCustomRateNumber(user.customPerLinkAmount) ||
    isValidCustomRateNumber(user.customPerLinkAmountId) ||
    isValidCustomRateNumber(user.customPerLinkAmountOldId)
  );
}

export function getPerLinkAmount(
  settings: AdminSettings,
  user?: CustomPerLinkUser | null,
  category: FacebookLinkCategory = 'facebook_page',
): number {
  if (category === 'facebook_id') {
    if (isValidCustomRateNumber(user?.customPerLinkAmountId)) {
      return round2(Math.max(0, Math.min(10000, user.customPerLinkAmountId)));
    }
    if (
      typeof settings.perLinkAmountId === 'number' &&
      Number.isFinite(settings.perLinkAmountId)
    ) {
      return round2(Math.max(0, Math.min(10000, settings.perLinkAmountId)));
    }
  } else if (category === 'old_facebook_id') {
    if (isValidCustomRateNumber(user?.customPerLinkAmountOldId)) {
      return round2(Math.max(0, Math.min(10000, user.customPerLinkAmountOldId)));
    }
    if (
      typeof settings.perLinkAmountOldId === 'number' &&
      Number.isFinite(settings.perLinkAmountOldId)
    ) {
      return round2(Math.max(0, Math.min(10000, settings.perLinkAmountOldId)));
    }
  } else {
    if (isValidCustomRateNumber(user?.customPerLinkAmount)) {
      return round2(Math.max(0, Math.min(10000, user.customPerLinkAmount)));
    }
  }
  return typeof settings.perLinkAmount === 'number' && Number.isFinite(settings.perLinkAmount)
    ? round2(Math.max(0, Math.min(10000, settings.perLinkAmount)))
    : 1.5;
}

export function getAffiliateCommissionPercent(settings: AdminSettings): number {
  if (
    typeof settings.affiliateCommissionPercent === 'number' &&
    Number.isFinite(settings.affiliateCommissionPercent)
  ) {
    return Math.max(0, Math.min(100, round2(settings.affiliateCommissionPercent)));
  }
  return 10;
}

export function getPerApprovedPageCommission(
  settings: AdminSettings,
  user?: CustomPerLinkUser | null,
  category: FacebookLinkCategory = 'facebook_page',
): number {
  const perLink = getPerLinkAmount(settings, user, category);
  const pct = getAffiliateCommissionPercent(settings);
  return round2((perLink * pct) / 100);
}

export function calculateLinksTotalAmount(
  links: Pick<FacebookPageLink, 'linkCategory'>[],
  settings: AdminSettings,
  user?: CustomPerLinkUser | null,
): number {
  let total = 0;
  for (const link of links) {
    total += getPerLinkAmount(settings, user, link.linkCategory || 'facebook_page');
  }
  return round2(total);
}

export function getLinkApprovalBadge(status?: string): {
  label: string;
  tone: 'pending' | 'approved' | 'rejected';
} {
  if (status === 'Approved' || status === 'Work Active') {
    return { label: 'Approved', tone: 'approved' };
  }
  if (status === 'Rejected' || status === 'Page Deactivated' || status === 'Work Discontinued') {
    return { label: status === 'Rejected' ? 'Rejected' : status, tone: 'rejected' };
  }
  return { label: 'Pending', tone: 'pending' };
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export type DisplayCurrency = 'INR' | 'USD';

export const USD_TO_INR_RATE = 85;
const CURRENCY_STORAGE_KEY = 'fb_earner_display_currency';

function loadInitialCurrency(): DisplayCurrency {
  if (typeof window === 'undefined') return 'INR';
  try {
    const saved = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    return saved === 'USD' ? 'USD' : 'INR';
  } catch {
    return 'INR';
  }
}

let activeDisplayCurrency: DisplayCurrency = loadInitialCurrency();

export function getDisplayCurrency(): DisplayCurrency {
  return activeDisplayCurrency;
}

export function setDisplayCurrency(currency: DisplayCurrency): void {
  activeDisplayCurrency = currency === 'USD' ? 'USD' : 'INR';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, activeDisplayCurrency);
    } catch {
      // Ignore storage errors
    }
  }
}

export function formatINR(
  amount: number | undefined | null,
  forceCurrency?: DisplayCurrency,
): string {
  const num = Number.isFinite(amount) ? Number(amount) : 0;
  const mode = forceCurrency ?? activeDisplayCurrency;
  if (mode === 'USD') {
    const usd = num / USD_TO_INR_RATE;
    const isTiny = Math.abs(usd) > 0 && Math.abs(usd) < 0.01;
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: isTiny ? 4 : 2,
    }).format(usd);
  }
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Weekly salary formula:
 * Monthly Salary ÷ Base Plan Pages × Verified Active Pages × 12 ÷ 52
 * Supports unlimited verified active pages without clamping.
 */
export function calculateWeeklySalary(
  monthlySalary: number,
  totalPlanPages: number,
  verifiedActivePages: number,
): number {
  if (totalPlanPages <= 0 || verifiedActivePages <= 0 || monthlySalary <= 0) return 0;
  return round2((monthlySalary / totalPlanPages) * verifiedActivePages * (12 / 52));
}

/**
 * Weekly commission formula:
 * Plan Weekly Commission Rate ÷ Base Plan Pages × Verified Active Pages
 * Supports unlimited verified active pages without clamping.
 */
export function calculateWeeklyCommission(
  weeklyCommissionRate: number,
  totalPlanPages: number,
  verifiedActivePages: number,
): number {
  if (totalPlanPages <= 0 || verifiedActivePages <= 0 || weeklyCommissionRate <= 0) return 0;
  return round2((weeklyCommissionRate / totalPlanPages) * verifiedActivePages);
}

export function getSinglePlanConfig(settings: AdminSettings) {
  const price = Math.max(0, Number(settings.plan50Price) || 0);
  const monthlySalary = Math.max(0, Number(settings.plan50MonthlySalary) || 0);
  const weeklyCommission = Math.max(0, Number(settings.plan50WeeklyCommission) || 0);
  const affiliateCommissionPercent = getAffiliateCommissionPercent(settings);
  const perApprovedPageCommission = getPerApprovedPageCommission(settings);
  const card = sanitizePlanCardConfig(settings.planCardConfig);
  return {
    pages: 50 as PlanPagesCount,
    title: card.planTitle,
    subtitle: card.badgeText,
    card,
    price,
    monthlySalary,
    weeklyCommission,
    affiliateCommissionPercent,
    perApprovedPageCommission,
    maxWeeklySalary: calculateWeeklySalary(monthlySalary, 50, 50),
  };
}

export function getPlanConfig(settings: AdminSettings, _pages?: PlanPagesCount) {
  return getSinglePlanConfig(settings);
}

/**
 * Canonical Facebook Page URL normalizer.
 * Strictly allows ONLY Facebook Page URLs (facebook.com / fb.com / fb.me).
 * Defeats www/m/mbasic/mobile/web variations, http/https, trailing slashes, ?fbclid/?utm_* params,
 * and unifies all numeric Page ID URL formats (profile.php?id=, /pages/.../ID, /people/.../ID, /ID)
 * into the exact same canonicalKey so NO two users can ever submit the same page.
 */
export function canonicalizeFacebookUrl(input: string): {
  valid: boolean;
  error?: string;
  rawUrl: string;
  normalizedUrl: string;
  canonicalKey: string;
} {
  const trimmed = input.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a Facebook Page URL.', rawUrl: '', normalizedUrl: '', canonicalKey: '' };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      error: 'URL cannot contain spaces. Enter a valid Facebook Page URL (e.g., https://www.facebook.com/yourpagename).',
      rawUrl: trimmed,
      normalizedUrl: '',
      canonicalKey: '',
    };
  }

  let withProtocol = trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(withProtocol)) {
    if (!/^https?:\/\//i.test(withProtocol)) {
      return {
        valid: false,
        error: 'Only valid http/https Facebook Page URLs are allowed.',
        rawUrl: trimmed,
        normalizedUrl: '',
        canonicalKey: '',
      };
    }
  } else {
    withProtocol = `https://${withProtocol}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return {
      valid: false,
      error: 'Invalid URL format. Example: https://www.facebook.com/yourpagename',
      rawUrl: trimmed,
      normalizedUrl: '',
      canonicalKey: '',
    };
  }

  if (parsed.username || parsed.password || parsed.port) {
    return {
      valid: false,
      error: 'Invalid Facebook Page URL format.',
      rawUrl: trimmed,
      normalizedUrl: '',
      canonicalKey: '',
    };
  }

  const rawHost = parsed.hostname.toLowerCase();
  const host = rawHost.replace(/^(www|m|mbasic|mobile|web|touch|l)\./, '');
  if (host !== 'facebook.com' && host !== 'fb.com' && host !== 'fb.me') {
    return {
      valid: false,
      error: 'Only Facebook Page URLs (facebook.com, fb.com, fb.me) are allowed. Other websites are blocked.',
      rawUrl: trimmed,
      normalizedUrl: '',
      canonicalKey: '',
    };
  }

  const rawPath = parsed.pathname.replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
  const segments = rawPath
    ? rawPath.split('/').map((s) => {
        try {
          return decodeURIComponent(s).toLowerCase();
        } catch {
          return s.toLowerCase();
        }
      })
    : [];

  let identifier = '';

  // Case 1: profile.php?id=123456789
  if (segments[0] === 'profile.php') {
    const idParam = parsed.searchParams.get('id')?.trim();
    if (!idParam || !/^\d{5,}$/.test(idParam)) {
      return {
        valid: false,
        error: 'Facebook profile.php links must include a valid numeric id parameter.',
        rawUrl: trimmed,
        normalizedUrl: '',
        canonicalKey: '',
      };
    }
    identifier = `id_${idParam}`;
  } else if (segments[0] === 'pages' || segments[0] === 'p' || segments[0] === 'pg') {
    // Case 2: /pages/Page-Name/123456789(/about) or /pg/pagename or /p/Page-Name-123456789
    const numericSeg = segments.slice(1).find((seg) => /(\d{6,})$/.test(seg));
    const numericTail = numericSeg?.match(/(\d{6,})$/);
    if (numericTail) {
      identifier = `id_${numericTail[1]}`;
    } else if (segments[1] && segments[1] !== 'category') {
      identifier = segments[1];
    } else if (segments[segments.length - 1]) {
      identifier = segments[segments.length - 1];
    }
  } else if (segments[0] === 'people' && segments.length >= 3) {
    // Case 3: /people/Name/1000834...
    const numericId = segments[2].match(/^(\d{5,})$/);
    identifier = numericId ? `id_${numericId[1]}` : segments[2];
  } else if (segments.length >= 1) {
    // Case 4: /pagename or /123456789 (strip trailing /about, /videos, /reels, /posts, /photos)
    const first = segments[0];
    identifier = /^\d{5,}$/.test(first) ? `id_${first}` : first;
  }

  const blockedSlugs = new Set([
    'home',
    'home.php',
    'watch',
    'marketplace',
    'groups',
    'gaming',
    'login',
    'login.php',
    'reg',
    'r.php',
    'recover',
    'share',
    'sharer',
    'sharer.php',
    'reel',
    'reels',
    'stories',
    'events',
    'friends',
    'messages',
    'notifications',
    'settings',
    'help',
    'privacy',
    'policies',
    'business',
    'ads',
    'hashtag',
    'search',
    'photo',
    'photo.php',
    'video.php',
  ]);

  if (!identifier || blockedSlugs.has(identifier)) {
    return {
      valid: false,
      error: 'Please enter a specific Facebook Page URL (e.g., https://www.facebook.com/yourpagename), not a generic Facebook home, share, group, or login link.',
      rawUrl: trimmed,
      normalizedUrl: '',
      canonicalKey: '',
    };
  }

  const safeIdentifier = identifier.replace(/[^a-z0-9._-]/g, '');
  if (!safeIdentifier || safeIdentifier.length < 2) {
    return {
      valid: false,
      error: 'Please enter a valid Facebook Page username or ID.',
      rawUrl: trimmed,
      normalizedUrl: '',
      canonicalKey: '',
    };
  }

  // Canonical https rawUrl (ensures clean https + lowercase Facebook host for Firestore rule regex)
  const cleanRawUrl = `https://${rawHost}${parsed.pathname}${parsed.search}`.slice(0, 600);
  const normalizedUrl = `facebook.com/${safeIdentifier}`;
  const slug = safeIdentifier.replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

  // Deterministic FNV-1a dual hash suffix to prevent collisions on punctuation differences
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < normalizedUrl.length; i++) {
    const c = normalizedUrl.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  const hashHex = `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
  const canonicalKey = `fb_${slug.slice(0, 72)}_${hashHex}`;

  return {
    valid: true,
    rawUrl: cleanRawUrl,
    normalizedUrl,
    canonicalKey,
  };
}

/**
 * Strict Facebook-only validator for Daily Video / Post Proof URLs.
 * Allows facebook.com, fb.com, fb.me, and fb.watch video/reel/post links only.
 */
export function validateFacebookProofUrl(input: string): {
  valid: boolean;
  error?: string;
  cleanUrl: string;
} {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return {
      valid: false,
      error: 'Please enter a valid Facebook video/post URL (no spaces).',
      cleanUrl: '',
    };
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return {
      valid: false,
      error: 'Invalid URL format. Example: https://www.facebook.com/yourpage/videos/123456',
      cleanUrl: '',
    };
  }
  if (parsed.username || parsed.password || parsed.port) {
    return { valid: false, error: 'Invalid Facebook URL format.', cleanUrl: '' };
  }
  const rawHost = parsed.hostname.toLowerCase();
  const host = rawHost.replace(/^(www|m|mbasic|mobile|web|touch|l)\./, '');
  if (host !== 'facebook.com' && host !== 'fb.com' && host !== 'fb.me' && host !== 'fb.watch') {
    return {
      valid: false,
      error: 'Only Facebook video/post URLs (facebook.com, fb.watch, fb.com) are allowed.',
      cleanUrl: '',
    };
  }
  const pathClean = parsed.pathname.replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
  if (!pathClean) {
    return {
      valid: false,
      error: 'Please paste the full link to your uploaded Facebook video or post.',
      cleanUrl: '',
    };
  }
  return {
    valid: true,
    cleanUrl: `https://${rawHost}${parsed.pathname}${parsed.search}`.slice(0, 600),
  };
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function formatTimestamp(ts?: Timestamp | null | string): string {
  if (!ts) return '—';
  const date = typeof ts === 'string' ? new Date(ts) : ts.toDate ? ts.toDate() : new Date();
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function generateShortCode(prefix: string, seed?: string): string {
  const randomPart = seed
    ? Math.abs(
        seed.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0),
      )
        .toString(36)
        .toUpperCase()
        .slice(0, 6)
        .padStart(6, 'X')
    : Math.random().toString(36).substring(2, 8).toUpperCase();
  return `${prefix}${randomPart}`;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/**
 * Compresses an uploaded image file to a lightweight WebP/JPEG data URL
 * so Admin QR codes, Training Thumbnails, Avatars, and Receipts stay safely under Firestore limits.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 900,
  quality = 0.78,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const MAX_DATA_URL_LEN = 300000;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        const qualities = [0.65, 0.5, 0.38, 0.28];
        for (const q of qualities) {
          if (dataUrl.length <= MAX_DATA_URL_LEN) break;
          dataUrl = canvas.toDataURL('image/jpeg', q);
        }
        if (dataUrl.length > MAX_DATA_URL_LEN) {
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.max(1, Math.round(width * 0.6));
          smallCanvas.height = Math.max(1, Math.round(height * 0.6));
          const smallCtx = smallCanvas.getContext('2d');
          if (smallCtx) {
            smallCtx.fillStyle = '#FFFFFF';
            smallCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
            smallCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
            dataUrl = smallCanvas.toDataURL('image/jpeg', 0.45);
          }
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function clampRuleNum(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, round2(n)));
}

/**
 * Strictly whitelists and sanitizes AdminSettings to match firestore.rules isValidAdminSettings()
 * and firebase-blueprint.json verbatim — stripping unknown/legacy keys and clamping bounds.
 */
export function sanitizeAdminSettings(
  input: Partial<AdminSettings> | null | undefined,
): Omit<AdminSettings, 'updatedAt'> {
  const src = input || {};
  const def = DEFAULT_ADMIN_SETTINGS;

  const trainingTitle =
    String(src.trainingTitle ?? def.trainingTitle)
      .trim()
      .slice(0, 200) || def.trainingTitle.slice(0, 200);
  const trainingDescription =
    String(src.trainingDescription ?? def.trainingDescription)
      .trim()
      .slice(0, 4000) || def.trainingDescription.slice(0, 4000);

  const rawBenefits = Array.isArray(src.trainingBenefits)
    ? src.trainingBenefits
    : def.trainingBenefits;
  const trainingBenefits = rawBenefits
    .slice(0, 20)
    .map((b) => String(b ?? '').trim().slice(0, 400))
    .filter((b) => b.length > 0);

  const trainingAccessDetails = String(
    src.trainingAccessDetails ?? def.trainingAccessDetails,
  ).slice(0, 2000);

  const rawModules = Array.isArray(src.trainingContentModules)
    ? src.trainingContentModules
    : def.trainingContentModules;
  const trainingContentModules = rawModules
    .slice(0, 30)
    .filter((m): m is NonNullable<typeof m> => Boolean(m && typeof m === 'object'))
    .map((m, idx) => ({
      id: String(m.id || `mod-${idx + 1}`).slice(0, 80),
      title: String(m.title || `Module ${idx + 1}`).slice(0, 200),
      duration: String(m.duration || '10 min').slice(0, 40),
      summary: String(m.summary || '').slice(0, 1000),
      videoUrl: String(m.videoUrl || '').slice(0, 1000),
    }));

  const rawThumb = String(src.trainingThumbnailUrl ?? def.trainingThumbnailUrl);
  const trainingThumbnailUrl =
    !rawThumb || rawThumb.startsWith('/src/assets/')
      ? DEFAULT_TRAINING_BANNER
      : rawThumb.length <= 350000
        ? rawThumb
        : DEFAULT_TRAINING_BANNER;

  const rawQr = String(src.paymentQrImageUrl ?? def.paymentQrImageUrl);
  const paymentQrImageUrl = rawQr.length <= 350000 ? rawQr : '';

  const weeklyPayoutDay =
    String(src.weeklyPayoutDay ?? def.weeklyPayoutDay)
      .trim()
      .slice(0, 30) || 'Sunday';
  const weeklyPayoutTime =
    String(src.weeklyPayoutTime ?? def.weeklyPayoutTime)
      .trim()
      .slice(0, 40) || '10:00 AM - 08:00 PM IST';

  const workDurationDays = Math.round(
    clampRuleNum(src.workDurationDays, def.workDurationDays, 1, 31),
  );

  return {
    trainingTitle,
    trainingDescription,
    trainingBenefits,
    trainingAccessDetails,
    trainingContentModules,
    trainingPrice: clampRuleNum(src.trainingPrice, def.trainingPrice, 0, 1000000),
    trainingThumbnailUrl,
    paymentQrImageUrl,
    paymentUpiId: String(src.paymentUpiId ?? def.paymentUpiId).slice(0, 120),
    paymentMerchantName: String(src.paymentMerchantName ?? def.paymentMerchantName).slice(0, 120),
    paymentInstructions: String(src.paymentInstructions ?? def.paymentInstructions).slice(0, 1000),
    plan50Price: clampRuleNum(src.plan50Price, def.plan50Price, 0, 1000000),
    plan100Price: clampRuleNum(src.plan100Price, def.plan100Price, 0, 1000000),
    plan150Price: clampRuleNum(src.plan150Price, def.plan150Price, 0, 1000000),
    plan50MonthlySalary: clampRuleNum(src.plan50MonthlySalary, def.plan50MonthlySalary, 0, 1000000),
    plan100MonthlySalary: clampRuleNum(
      src.plan100MonthlySalary,
      def.plan100MonthlySalary,
      0,
      1000000,
    ),
    plan150MonthlySalary: clampRuleNum(
      src.plan150MonthlySalary,
      def.plan150MonthlySalary,
      0,
      1000000,
    ),
    plan50WeeklyCommission: clampRuleNum(
      src.plan50WeeklyCommission,
      def.plan50WeeklyCommission,
      0,
      1000000,
    ),
    plan100WeeklyCommission: clampRuleNum(
      src.plan100WeeklyCommission,
      def.plan100WeeklyCommission,
      0,
      1000000,
    ),
    plan150WeeklyCommission: clampRuleNum(
      src.plan150WeeklyCommission,
      def.plan150WeeklyCommission,
      0,
      1000000,
    ),
    perLinkAmount: clampRuleNum(src.perLinkAmount, def.perLinkAmount, 0, 10000),
    perLinkAmountId: clampRuleNum(
      src.perLinkAmountId,
      clampRuleNum(src.perLinkAmount, def.perLinkAmount, 0, 10000),
      0,
      10000,
    ),
    perLinkAmountOldId: clampRuleNum(
      src.perLinkAmountOldId,
      clampRuleNum(src.perLinkAmount, def.perLinkAmount, 0, 10000),
      0,
      10000,
    ),
    affiliateCommissionPercent: clampRuleNum(
      src.affiliateCommissionPercent,
      def.affiliateCommissionPercent ?? 10,
      0,
      100,
    ),
    minWithdrawalLimit: clampRuleNum(src.minWithdrawalLimit, def.minWithdrawalLimit, 0, 1000000),
    weeklyPayoutDay,
    weeklyPayoutTime,
    workDurationDays,
    workInstructionsGlobal: String(
      src.workInstructionsGlobal ?? def.workInstructionsGlobal,
    ).slice(0, 5000),
    workMaterialTelegram: normalizeTelegramUsername(src.workMaterialTelegram).slice(0, 100),
    customerSupportTelegram: normalizeTelegramUsername(src.customerSupportTelegram).slice(0, 100),
    telegramCardsConfig: sanitizeTelegramCardsConfig(src.telegramCardsConfig),
    planCardConfig: sanitizePlanCardConfig(src.planCardConfig),
    requirePlanPayment: src.requirePlanPayment !== false,
  };
}

export function getReferralShareUrl(referralCode: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?ref=${encodeURIComponent(referralCode)}`;
}

export function normalizePoolNameKey(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function cleanRawPoolLine(raw: string): string {
  return raw
    .replace(/^\s*(?:\d+[\.\)\:\-\s]+|[\-\*\•\–\—\>]+\s*)/, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Deduplicates an array of name strings case-insensitively and whitespace-insensitively,
 * preserving the first occurrence of every unique name.
 */
export function deduplicateNameStrings(names: string[]): {
  uniqueNames: string[];
  duplicateCount: number;
} {
  const seen = new Set<string>();
  const uniqueNames: string[] = [];
  let duplicateCount = 0;

  for (const raw of names) {
    const cleaned = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      duplicateCount++;
      continue;
    }
    seen.add(key);
    uniqueNames.push(cleaned);
  }

  return { uniqueNames, duplicateCount };
}

/**
 * Parses bulk name lists pasted from ChatGPT / Excel / Notepad (supports 1000+ names).
 * Strips leading numbering ("1.", "1)", "001 -"), bullets ("-", "*", "•"), quotes, and deduplicates cleanly.
 * Also reports how many duplicate lines were auto-removed from the pasted input.
 */
export function parseBulkNameListWithStats(rawText: string): {
  items: { id: string; name: string; normalizedKey: string }[];
  rawValidCount: number;
  inputDuplicatesRemoved: number;
} {
  const hasNewlines = /\r?\n/.test(rawText.trim());
  const rawItems = hasNewlines ? rawText.split(/\r?\n/) : rawText.split(/,|;/);
  const seen = new Set<string>();
  const items: { id: string; name: string; normalizedKey: string }[] = [];
  let rawValidCount = 0;
  let inputDuplicatesRemoved = 0;

  for (const raw of rawItems) {
    const cleaned = cleanRawPoolLine(raw);
    if (cleaned.length < 2) continue;
    rawValidCount++;

    const normalizedKey = cleaned.toLowerCase();
    if (seen.has(normalizedKey)) {
      inputDuplicatesRemoved++;
      continue;
    }
    seen.add(normalizedKey);

    const slug = normalizedKey
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 48);

    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < normalizedKey.length; i++) {
      const c = normalizedKey.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
    }
    const hashHex = `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
    const id = `nm_${slug || 'item'}_${hashHex}`;

    items.push({ id, name: cleaned, normalizedKey });
  }

  return { items, rawValidCount, inputDuplicatesRemoved };
}

export function parseBulkNameList(rawText: string): { id: string; name: string; normalizedKey: string }[] {
  return parseBulkNameListWithStats(rawText).items;
}

/**
 * Produces a deterministic, user-specific random permutation of unique Facebook ID names.
 * - Different users (`uid`) receive completely different random box orders.
 * - Zero duplicates can ever appear for a person (strictly deduplicated before permutation).
 * - Stable across page refreshes / re-logins for the same user.
 */
export function getShuffledIdNamesForUser(uid: string, names: string[]): string[] {
  const { uniqueNames } = deduplicateNameStrings(names);
  if (uniqueNames.length <= 1) return uniqueNames;

  const seed = String(uid || 'default_user').trim() || 'default_user';

  const scored = uniqueNames.map((name) => {
    const key = name.toLowerCase();
    const token = `${seed}::id_pool::${key}`;
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < token.length; i++) {
      const c = token.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + ((i + 1) * 31)), 0x85ebca6b);
    }
    // Avalanche mixing for uniform distribution across users
    h1 ^= h1 >>> 16;
    h1 = Math.imul(h1, 0x85ebca6b);
    h1 ^= h1 >>> 13;
    h2 ^= h2 >>> 16;
    h2 = Math.imul(h2, 0xc2b2ae35);
    h2 ^= h2 >>> 13;

    return {
      name,
      key,
      s1: h1 >>> 0,
      s2: h2 >>> 0,
    };
  });

  scored.sort((a, b) => {
    if (a.s1 !== b.s1) return a.s1 - b.s1;
    if (a.s2 !== b.s2) return a.s2 - b.s2;
    return a.key.localeCompare(b.key);
  });

  return scored.map((item) => item.name);
}
