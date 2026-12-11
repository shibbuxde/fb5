import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Fingerprint,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  adminAssignRandomNamesToAllUnassigned,
  adminBulkUploadIdNamePool,
  adminBulkUploadNamePool,
  adminClearIdNamePool,
  adminDeduplicatePageNamePool,
  adminDeletePoolName,
  adminRemoveIdNameFromPool,
  assignRandomNameFromPool,
  fetchAssignedNamePool,
  fetchIdNamePool,
} from '../../lib/firestoreService';
import {
  copyTextToClipboard,
  getShuffledIdNamesForUser,
  MAX_LINKS_PER_SECTION,
  normalizePoolNameKey,
  parseBulkNameListWithStats,
} from '../../lib/utils';
import type { AssignedNamePoolItem, UserProfile } from '../../types';
import { VioletSubTabBar } from './AdminOperationsTabs';
import type { AdminDataset } from './useAdminData';

export function AdminNamePoolTab({ data }: { data: AdminDataset }) {
  const { userProfile, idNamePool: liveIdNamePool, pushToast } = useApp();
  const [poolMode, setPoolMode] = useState<'page' | 'id'>('page');

  // ==================== PAGE NAME POOL STATE ====================
  const [subTab, setSubTab] = useState<'users' | 'upload' | 'pool'>('users');
  const [poolItems, setPoolItems] = useState<AssignedNamePoolItem[]>([]);
  const [loadingPool, setLoadingPool] = useState(true);
  const [cleaningPageDups, setCleaningPageDups] = useState(false);

  // Page Bulk upload state
  const [rawPaste, setRawPaste] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [lastUploadResult, setLastUploadResult] = useState<{
    totalParsed: number;
    rawValidCount: number;
    inputDuplicatesRemoved: number;
    addedCount: number;
    skippedDuplicates: number;
    cleanedExistingDuplicates: number;
  } | null>(null);

  // User assignments filter
  const [userFilter, setUserFilter] = useState<'ALL' | 'ASSIGNED' | 'UNASSIGNED'>('ALL');
  const [userSearch, setUserSearch] = useState('');
  const [assigningUid, setAssigningUid] = useState<string | null>(null);
  const [bulkAssigning, setBulkAssigning] = useState(false);

  // Page Pool list filter
  const [poolFilter, setPoolFilter] = useState<'ALL' | 'AVAILABLE' | 'ASSIGNED'>('ALL');
  const [poolSearch, setPoolSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // ==================== FACEBOOK ID NAME POOL STATE ====================
  const [idNames, setIdNames] = useState<string[]>(liveIdNamePool);
  const [loadingIdPool, setLoadingIdPool] = useState(false);
  const [idRawPaste, setIdRawPaste] = useState('');
  const [uploadingIdPool, setUploadingIdPool] = useState(false);
  const [confirmReplaceIdPool, setConfirmReplaceIdPool] = useState(false);
  const [confirmClearIdPool, setConfirmClearIdPool] = useState(false);
  const [removingIdName, setRemovingIdName] = useState<string | null>(null);
  const [idPoolSearch, setIdPoolSearch] = useState('');
  const [lastIdUploadResult, setLastIdUploadResult] = useState<{
    mode: 'append' | 'replace';
    addedCount: number;
    inputDuplicatesRemoved: number;
    skippedExistingDuplicates: number;
    totalPoolCount: number;
  } | null>(null);

  // Sync live snapshot from AppContext
  useEffect(() => {
    setIdNames(liveIdNamePool);
  }, [liveIdNamePool]);

  const loadPool = async () => {
    setLoadingPool(true);
    try {
      const items = await fetchAssignedNamePool();
      setPoolItems(items);
    } catch (err) {
      pushToast(
        'error',
        'Load Failed',
        err instanceof Error ? err.message : 'Unable to load Name Pool.',
      );
    } finally {
      setLoadingPool(false);
    }
  };

  const loadIdPool = async () => {
    setLoadingIdPool(true);
    try {
      const names = await fetchIdNamePool();
      setIdNames(names);
    } catch (err) {
      pushToast(
        'error',
        'Load Failed',
        err instanceof Error ? err.message : 'Unable to load Facebook ID Name Pool.',
      );
    } finally {
      setLoadingIdPool(false);
    }
  };

  useEffect(() => {
    void loadPool();
  }, []);

  // ==================== PAGE POOL DERIVED STATS ====================
  const existingPageKeys = useMemo(() => {
    const s = new Set<string>();
    for (const item of poolItems) {
      const key = normalizePoolNameKey(item.normalizedKey || item.name);
      if (key) s.add(key);
    }
    return s;
  }, [poolItems]);

  const pagePoolDuplicateCount = useMemo(() => {
    const counts = new Map<string, number>();
    let extraDups = 0;
    for (const item of poolItems) {
      const key = normalizePoolNameKey(item.normalizedKey || item.name);
      if (!key) continue;
      const prev = counts.get(key) || 0;
      if (prev >= 1 && item.status !== 'assigned') {
        extraDups++;
      }
      counts.set(key, prev + 1);
    }
    return extraDups;
  }, [poolItems]);

  const pagePasteStats = useMemo(() => {
    const parsed = parseBulkNameListWithStats(rawPaste);
    let alreadyInPoolCount = 0;
    const trulyNewItems = parsed.items.filter((item) => {
      if (existingPageKeys.has(item.normalizedKey)) {
        alreadyInPoolCount++;
        return false;
      }
      return true;
    });
    return {
      ...parsed,
      alreadyInPoolCount,
      trulyNewItems,
    };
  }, [rawPaste, existingPageKeys]);

  const availableCount = useMemo(
    () => poolItems.filter((i) => i.status === 'available').length,
    [poolItems],
  );
  const assignedPoolCount = useMemo(
    () => poolItems.filter((i) => i.status === 'assigned').length,
    [poolItems],
  );
  const unassignedUsersCount = useMemo(
    () => data.users.filter((u) => !u.assignedPageName?.trim()).length,
    [data.users],
  );
  const assignedUsersCount = data.users.length - unassignedUsersCount;

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return data.users.filter((u) => {
      const hasName = Boolean(u.assignedPageName?.trim());
      if (userFilter === 'ASSIGNED' && !hasName) return false;
      if (userFilter === 'UNASSIGNED' && hasName) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.userCode.toLowerCase().includes(q) ||
        (u.assignedPageName || '').toLowerCase().includes(q)
      );
    });
  }, [data.users, userFilter, userSearch]);

  const filteredPool = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return poolItems.filter((item) => {
      if (poolFilter === 'AVAILABLE' && item.status !== 'available') return false;
      if (poolFilter === 'ASSIGNED' && item.status !== 'assigned') return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.assignedToEmail || '').toLowerCase().includes(q) ||
        (item.assignedToName || '').toLowerCase().includes(q)
      );
    });
  }, [poolItems, poolFilter, poolSearch]);

  // ==================== ID POOL DERIVED STATS ====================
  const existingIdKeys = useMemo(
    () => new Set(idNames.map((n) => normalizePoolNameKey(n))),
    [idNames],
  );

  const idPasteStats = useMemo(() => {
    const parsed = parseBulkNameListWithStats(idRawPaste);
    let alreadyInPoolCount = 0;
    const trulyNewItems = parsed.items.filter((item) => {
      if (existingIdKeys.has(item.normalizedKey)) {
        alreadyInPoolCount++;
        return false;
      }
      return true;
    });
    return {
      ...parsed,
      alreadyInPoolCount,
      trulyNewItems,
    };
  }, [idRawPaste, existingIdKeys]);

  const filteredIdNames = useMemo(() => {
    const q = idPoolSearch.trim().toLowerCase();
    if (!q) return idNames;
    return idNames.filter((n) => n.toLowerCase().includes(q));
  }, [idNames, idPoolSearch]);

  // Sample per-user random order preview using real registered users (or fallback sample UIDs)
  const samplePreviewUsers = useMemo(() => {
    if (idNames.length < 2) return [];
    const firstTwo = data.users.slice(0, 2);
    const subjects =
      firstTwo.length >= 2
        ? firstTwo.map((u, idx) => ({
            uid: u.uid,
            label: u.fullName || u.email || `User ${idx + 1}`,
            sub: u.email,
          }))
        : [
            { uid: 'preview_user_alpha', label: 'Sample User A', sub: 'Random Order #1' },
            { uid: 'preview_user_beta', label: 'Sample User B', sub: 'Random Order #2' },
          ];
    return subjects.map((subj) => ({
      ...subj,
      topNames: getShuffledIdNamesForUser(subj.uid, idNames).slice(0, 5),
    }));
  }, [idNames, data.users]);

  if (!userProfile) return null;

  // ==================== PAGE POOL HANDLERS ====================
  const handleBulkUpload = async () => {
    if (!rawPaste.trim() || pagePasteStats.items.length === 0) return;
    setUploading(true);
    setUploadProgress({ done: 0, total: pagePasteStats.trulyNewItems.length });
    setLastUploadResult(null);
    try {
      const res = await adminBulkUploadNamePool(userProfile, rawPaste, (done, total) => {
        setUploadProgress({ done, total });
      });
      setLastUploadResult(res);
      const totalBlocked = res.skippedDuplicates + res.inputDuplicatesRemoved;
      if (res.addedCount > 0) {
        setRawPaste('');
        pushToast(
          'success',
          `${res.addedCount} Unique Page Names Added!`,
          totalBlocked > 0 || res.cleanedExistingDuplicates > 0
            ? `${totalBlocked} duplicate(s) blocked${res.cleanedExistingDuplicates > 0 ? ` & ${res.cleanedExistingDuplicates} existing duplicate(s) cleaned` : ''}.`
            : 'Users will get a random unique page name automatically.',
        );
      } else if (res.cleanedExistingDuplicates > 0) {
        pushToast(
          'success',
          `Cleaned ${res.cleanedExistingDuplicates} Duplicate(s)`,
          'All pasted names already existed in the pool; existing duplicates were removed.',
        );
      } else {
        pushToast('info', 'Duplicates Blocked', 'All pasted names already exist in the Page Name Pool.');
      }
      await loadPool();
    } catch (err) {
      pushToast('error', 'Upload Failed', err instanceof Error ? err.message : 'Could not upload.');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleCleanPagePoolDuplicates = async () => {
    setCleaningPageDups(true);
    try {
      const res = await adminDeduplicatePageNamePool(userProfile);
      if (res.removedCount > 0) {
        pushToast(
          'success',
          `${res.removedCount} Duplicate(s) Removed`,
          `Page Name Pool now has ${res.remainingCount} 100% unique names.`,
        );
      } else {
        pushToast('info', 'Already Clean', 'No duplicate names found in Page Name Pool.');
      }
      await loadPool();
    } catch (err) {
      pushToast(
        'error',
        'Cleanup Failed',
        err instanceof Error ? err.message : 'Could not remove duplicates.',
      );
    } finally {
      setCleaningPageDups(false);
    }
  };

  const handleAssignOne = async (target: UserProfile, forceReassign: boolean) => {
    setAssigningUid(target.uid);
    try {
      const res = await assignRandomNameFromPool(target, forceReassign, userProfile);
      if (res.assigned) {
        pushToast(
          'success',
          forceReassign ? 'New Random Name Assigned' : 'Random Name Assigned',
          `${target.email} → "${res.name}"`,
        );
        await loadPool();
      } else {
        pushToast('error', 'No Names Available', res.reason || 'Upload names into the pool first.');
      }
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Unable to assign name.');
    } finally {
      setAssigningUid(null);
    }
  };

  const handleAssignAllUnassigned = async () => {
    if (unassignedUsersCount === 0) return;
    setBulkAssigning(true);
    try {
      const res = await adminAssignRandomNamesToAllUnassigned(userProfile, data.users);
      if (res.assignedCount > 0) {
        pushToast(
          'success',
          `Assigned ${res.assignedCount} User(s)!`,
          res.remainingUnassigned > 0
            ? `${res.remainingUnassigned} user(s) still need names (add more to pool).`
            : 'Every user now has a random assigned name.',
        );
        await loadPool();
      } else {
        pushToast(
          'error',
          'Pool Empty',
          'Upload names in the Bulk Upload tab first so random names can be assigned.',
        );
      }
    } catch (err) {
      pushToast('error', 'Error', err instanceof Error ? err.message : 'Bulk assignment failed.');
    } finally {
      setBulkAssigning(false);
    }
  };

  const handleDeletePoolItem = async (item: AssignedNamePoolItem) => {
    setDeletingId(item.id);
    try {
      await adminDeletePoolName(userProfile, item);
      setPoolItems((prev) => prev.filter((x) => x.id !== item.id));
      pushToast('info', 'Removed Name', `"${item.name}" removed from available pool.`);
    } catch (err) {
      pushToast('error', 'Delete Failed', err instanceof Error ? err.message : 'Could not delete.');
    } finally {
      setDeletingId(null);
    }
  };

  // ==================== ID POOL HANDLERS ====================
  const handleUploadIdPool = async (mode: 'append' | 'replace') => {
    if (!idRawPaste.trim() || idPasteStats.items.length === 0) return;
    setUploadingIdPool(true);
    setConfirmReplaceIdPool(false);
    setLastIdUploadResult(null);
    try {
      const res = await adminBulkUploadIdNamePool(userProfile, idRawPaste, mode);
      setIdNames(res.names);
      setLastIdUploadResult({
        mode,
        addedCount: res.addedCount,
        inputDuplicatesRemoved: res.inputDuplicatesRemoved,
        skippedExistingDuplicates: res.skippedExistingDuplicates,
        totalPoolCount: res.totalPoolCount,
      });
      const totalBlocked = res.inputDuplicatesRemoved + res.skippedExistingDuplicates;
      if (res.addedCount > 0) {
        setIdRawPaste('');
        pushToast(
          'success',
          mode === 'replace'
            ? `Replaced Pool With ${res.totalPoolCount} Unique ID Names!`
            : `${res.addedCount} Unique ID Names Added!`,
          totalBlocked > 0
            ? `${totalBlocked} duplicate(s) automatically blocked. Total ID Pool: ${res.totalPoolCount} names.`
            : `Every user now sees ${Math.min(res.totalPoolCount, MAX_LINKS_PER_SECTION)} unique ID names in their own random order.`,
        );
      } else {
        pushToast(
          'info',
          'All Duplicates Blocked',
          'All pasted ID names already exist in the Facebook ID Name Pool.',
        );
      }
    } catch (err) {
      pushToast(
        'error',
        'ID Pool Upload Failed',
        err instanceof Error ? err.message : 'Could not save Facebook ID Name Pool.',
      );
    } finally {
      setUploadingIdPool(false);
    }
  };

  const handleRemoveSingleIdName = async (name: string) => {
    setRemovingIdName(name);
    try {
      const next = await adminRemoveIdNameFromPool(userProfile, name);
      setIdNames(next);
      pushToast('info', 'Removed ID Name', `"${name}" removed from Facebook ID Name Pool.`);
    } catch (err) {
      pushToast('error', 'Remove Failed', err instanceof Error ? err.message : 'Could not remove.');
    } finally {
      setRemovingIdName(null);
    }
  };

  const handleClearAllIdNames = async () => {
    setUploadingIdPool(true);
    setConfirmClearIdPool(false);
    try {
      await adminClearIdNamePool(userProfile);
      setIdNames([]);
      setLastIdUploadResult(null);
      pushToast('info', 'ID Name Pool Cleared', 'All Facebook ID names have been cleared.');
    } catch (err) {
      pushToast('error', 'Clear Failed', err instanceof Error ? err.message : 'Could not clear.');
    } finally {
      setUploadingIdPool(false);
    }
  };

  const idCoveragePct = Math.min(100, Math.round((idNames.length / MAX_LINKS_PER_SECTION) * 100));

  return (
    <div className="space-y-6">
      {/* Vibrant Hero Summary */}
      <div
        className={`rounded-2xl p-5 sm:p-6 text-white shadow-md ${
          poolMode === 'id'
            ? 'bg-gradient-to-r from-cyan-600 via-blue-600 to-indigo-700'
            : 'bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-white/90">
              {poolMode === 'id' ? (
                <>
                  <Fingerprint className="w-3.5 h-3.5" />
                  500 Facebook ID Names · Per-User Random Order · Zero Duplicates
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  ChatGPT 1000+ Names Auto-Assign System · Strict Zero Duplicates
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5">
              {poolMode === 'id'
                ? 'Facebook ID Name Pool (500 Boxes)'
                : 'Page Name Pool & Random Assignment'}
            </h1>
            <p className="text-xs sm:text-sm text-white/90 mt-1 max-w-2xl">
              {poolMode === 'id'
                ? `Yahan 500 unique Facebook ID names upload karein. Har user ke 500 ID boxes me ye saare names randomly alag-alag order me assign honge — kisi ek user ko koi bhi duplicate name kabhi nahi milega.`
                : 'Ek baar me 1000+ page names upload karein. Duplicate names automatically block & remove ho jate hain, aur har user ko ek unique page keyword milta hai.'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Page Pool</div>
              <div className="text-lg font-extrabold font-mono tabular-nums">
                {loadingPool ? '…' : poolItems.length}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Page Available</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-200">
                {loadingPool ? '…' : availableCount}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">ID Names Pool</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-cyan-200">
                {idNames.length}
                <span className="text-xs font-semibold text-white/75">/{MAX_LINKS_PER_SECTION}</span>
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Unassigned Users</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-amber-200">
                {unassignedUsersCount}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top 2-Mode Pool Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setPoolMode('page')}
          className={`flex items-center justify-between gap-3 p-4 rounded-2xl border-2 text-left transition-all ${
            poolMode === 'page'
              ? 'border-violet-600 bg-gradient-to-r from-violet-50 to-pink-50 shadow-sm'
              : 'border-slate-200 bg-white hover:border-violet-300'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                poolMode === 'page'
                  ? 'bg-gradient-to-br from-violet-600 to-pink-600 text-white'
                  : 'bg-violet-100 text-violet-700'
              }`}
            >
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900">
                Facebook Page Names Pool
              </div>
              <div className="text-[11px] text-slate-600 truncate">
                1 unique keyword per user · Zero duplicates auto-cleaned
              </div>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-extrabold font-mono tabular-nums shrink-0 ${
              poolMode === 'page'
                ? 'bg-violet-600 text-white'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {poolItems.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPoolMode('id')}
          className={`flex items-center justify-between gap-3 p-4 rounded-2xl border-2 text-left transition-all ${
            poolMode === 'id'
              ? 'border-blue-600 bg-gradient-to-r from-cyan-50 to-blue-50 shadow-sm'
              : 'border-slate-200 bg-white hover:border-blue-300'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                poolMode === 'id'
                  ? 'bg-gradient-to-br from-cyan-600 to-blue-600 text-white'
                  : 'bg-cyan-100 text-cyan-700'
              }`}
            >
              <Fingerprint className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900">
                Facebook ID Names Pool (500 Boxes)
              </div>
              <div className="text-[11px] text-slate-600 truncate">
                500 unique names · Random order per user · 0 duplicates
              </div>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-extrabold font-mono tabular-nums shrink-0 ${
              poolMode === 'id' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {idNames.length}/{MAX_LINKS_PER_SECTION}
          </span>
        </button>
      </div>

      {/* ==================== MODE A: FACEBOOK ID NAMES POOL (500 BOXES) ==================== */}
      {poolMode === 'id' ? (
        <div className="space-y-5">
          {/* Coverage + Rules Info Strip */}
          <div className="bg-white border-2 border-cyan-100 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-cyan-700">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Per-User Random Shuffle · Guaranteed Zero Duplicates
                </div>
                <h2 className="text-base font-extrabold text-slate-900 mt-0.5">
                  Facebook ID Boxes Coverage: {idNames.length} / {MAX_LINKS_PER_SECTION} Unique Names
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Har user ko uske unique UID ke hisaab se inhi names ka alag random order milta hai
                  (Box #1 se Box #{MAX_LINKS_PER_SECTION} tak). Duplicate names upload hote hi
                  automatically hata diye jate hain.
                </p>
              </div>
              <button
                type="button"
                onClick={loadIdPool}
                disabled={loadingIdPool}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl shrink-0 self-start sm:self-center"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingIdPool ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700">
                  {idNames.length >= MAX_LINKS_PER_SECTION
                    ? `All ${MAX_LINKS_PER_SECTION} Facebook ID boxes have unique names assigned!`
                    : `${MAX_LINKS_PER_SECTION - idNames.length} more unique names needed to fill all ${MAX_LINKS_PER_SECTION} ID boxes`}
                </span>
                <span className="font-mono tabular-nums text-blue-700">{idCoveragePct}%</span>
              </div>
              <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all rounded-full ${
                    idNames.length >= MAX_LINKS_PER_SECTION
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                      : 'bg-gradient-to-r from-cyan-500 to-blue-600'
                  }`}
                  style={{ width: `${idCoveragePct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Bulk Paste Box for 500 Facebook ID Names */}
          <div className="bg-white border-2 border-blue-100 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Bulk Upload Facebook ID Names (500+ Names Paste Karein)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  ChatGPT / Excel / Notepad se 500 names paste karein (one per line ya
                  comma-separated). Numbering (1., 2.), bullets aur duplicate names automatically
                  hata diye jayenge.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-bold text-blue-900 font-mono tabular-nums">
                  New Unique: {idPasteStats.trulyNewItems.length}
                </span>
                {idPasteStats.inputDuplicatesRemoved + idPasteStats.alreadyInPoolCount > 0 ? (
                  <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800 font-mono tabular-nums">
                    Duplicates Auto-Blocked:{' '}
                    {idPasteStats.inputDuplicatesRemoved + idPasteStats.alreadyInPoolCount}
                  </span>
                ) : null}
              </div>
            </div>

            <textarea
              rows={10}
              value={idRawPaste}
              onChange={(e) => {
                setIdRawPaste(e.target.value);
                setConfirmReplaceIdPool(false);
              }}
              placeholder={`Paste 500 unique Facebook ID names here (one per line or comma-separated):\n1. Aarav Sharma\n2. Priya Verma\n3. Rohan Gupta\n4. Ananya Singh\n5. Vikram Patel\n...`}
              className="w-full p-4 text-xs font-mono bg-blue-50/30 border-2 border-blue-200 rounded-2xl focus:outline-none focus:border-blue-500"
            />

            {idPasteStats.items.length > 0 ? (
              <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-blue-900">
                  <span>
                    Preview (First {Math.min(12, idPasteStats.items.length)} of{' '}
                    {idPasteStats.items.length} unique cleaned names):
                  </span>
                  {idPasteStats.inputDuplicatesRemoved > 0 ? (
                    <span className="text-amber-700">
                      {idPasteStats.inputDuplicatesRemoved} duplicate line(s) removed from your paste
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {idPasteStats.items.slice(0, 12).map((item) => {
                    const existsAlready = existingIdKeys.has(item.normalizedKey);
                    return (
                      <span
                        key={item.id}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border ${
                          existsAlready
                            ? 'bg-amber-50 text-amber-700 border-amber-200 line-through'
                            : 'bg-white text-blue-900 border-blue-200'
                        }`}
                        title={existsAlready ? 'Already in ID pool — will be skipped on Append' : ''}
                      >
                        {item.name}
                      </span>
                    );
                  })}
                  {idPasteStats.items.length > 12 ? (
                    <span className="px-2.5 py-1 text-[11px] font-bold text-blue-700">
                      +{idPasteStats.items.length - 12} more
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {lastIdUploadResult ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-xs text-emerald-900 font-semibold">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  {lastIdUploadResult.mode === 'replace' ? 'Replaced' : 'Added'}{' '}
                  <span className="font-mono font-extrabold">{lastIdUploadResult.addedCount}</span>{' '}
                  unique ID name(s). Total ID Pool:{' '}
                  <span className="font-mono font-extrabold">
                    {lastIdUploadResult.totalPoolCount}
                  </span>
                  {lastIdUploadResult.inputDuplicatesRemoved +
                    lastIdUploadResult.skippedExistingDuplicates >
                  0
                    ? ` · ${
                        lastIdUploadResult.inputDuplicatesRemoved +
                        lastIdUploadResult.skippedExistingDuplicates
                      } duplicate(s) automatically removed/blocked.`
                    : '.'}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={uploadingIdPool || idPasteStats.trulyNewItems.length === 0}
                  onClick={() => handleUploadIdPool('append')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-gradient-to-r from-cyan-600 to-blue-600 hover:opacity-95 disabled:opacity-50 rounded-xl shadow-sm"
                >
                  <Upload className="w-4 h-4" />
                  {uploadingIdPool
                    ? 'Saving ID Names...'
                    : `Add ${idPasteStats.trulyNewItems.length} Unique ID Names`}
                </button>

                {idNames.length > 0 && idPasteStats.items.length > 0 ? (
                  confirmReplaceIdPool ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300">
                      <span className="text-[11px] font-bold text-amber-900">
                        Replace all {idNames.length} with {idPasteStats.items.length}?
                      </span>
                      <button
                        type="button"
                        disabled={uploadingIdPool}
                        onClick={() => handleUploadIdPool('replace')}
                        className="px-2.5 py-1 text-[11px] font-extrabold text-white bg-amber-600 hover:bg-amber-700 rounded-lg"
                      >
                        Yes, Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReplaceIdPool(false)}
                        className="px-2 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingIdPool}
                      onClick={() => setConfirmReplaceIdPool(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Replace Entire List ({idPasteStats.items.length})
                    </button>
                  )
                ) : null}
              </div>

              {idRawPaste ? (
                <button
                  type="button"
                  onClick={() => {
                    setIdRawPaste('');
                    setConfirmReplaceIdPool(false);
                  }}
                  className="text-xs font-bold text-slate-500 hover:text-rose-700"
                >
                  Clear Textbox
                </button>
              ) : null}
            </div>
          </div>

          {/* Live Per-User Random Order Verification Preview */}
          {samplePreviewUsers.length >= 2 ? (
            <div className="bg-gradient-to-r from-cyan-50/70 via-blue-50/70 to-indigo-50/70 border-2 border-blue-100 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-blue-950">
                <Shuffle className="w-4 h-4 text-blue-600" />
                Live Per-User Random Order Check (Har User Ko Alag Random Order, Zero Duplicate)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {samplePreviewUsers.map((subj) => (
                  <div
                    key={subj.uid}
                    className="bg-white border border-blue-200/80 rounded-xl p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {subj.label}
                      </span>
                      <span className="text-[10px] font-semibold text-blue-700 truncate">
                        {subj.sub}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {subj.topNames.map((nm, idx) => (
                        <span
                          key={`${subj.uid}_${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-900"
                        >
                          <span className="font-mono text-[10px] text-blue-500">Box #{idx + 1}</span>
                          {nm}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Full Uploaded Facebook ID Names List */}
          <div className="bg-white border-2 border-blue-100 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-blue-100 bg-gradient-to-r from-cyan-50 to-blue-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Uploaded Facebook ID Names ({idNames.length} Unique)
                </h3>
                <p className="text-[11px] text-slate-600">
                  100% deduplicated — koi bhi duplicate name is list me nahi aa sakta.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative sm:w-64">
                  <Search className="w-3.5 h-3.5 text-blue-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={idPoolSearch}
                    onChange={(e) => setIdPoolSearch(e.target.value)}
                    placeholder="Search ID name..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-blue-200 rounded-xl"
                  />
                </div>

                {idNames.length > 0 ? (
                  confirmClearIdPool ? (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-50 border border-rose-300">
                      <span className="text-[11px] font-bold text-rose-800">Clear all?</span>
                      <button
                        type="button"
                        disabled={uploadingIdPool}
                        onClick={handleClearAllIdNames}
                        className="px-2 py-0.5 text-[11px] font-extrabold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearIdPool(false)}
                        className="px-1.5 py-0.5 text-[11px] font-bold text-slate-600"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearIdPool(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear All
                    </button>
                  )
                ) : null}
              </div>
            </div>

            {filteredIdNames.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-slate-500">
                <Fingerprint className="w-7 h-7 text-blue-300 mx-auto mb-1.5" />
                {idNames.length === 0
                  ? 'Abhi koi Facebook ID name upload nahi hua hai. Upar box me 500 names paste karke upload karein.'
                  : 'Is search me koi ID name match nahi hua.'}
              </div>
            ) : (
              <div className="p-4 max-h-[520px] overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {filteredIdNames.slice(0, 500).map((name, idx) => (
                    <div
                      key={`${name}_${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-blue-50/70 border border-slate-200/80 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-mono font-bold text-blue-600 bg-blue-100/80 px-1.5 py-0.5 rounded shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="font-bold text-slate-900 truncate" title={name}>
                          {name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            void copyTextToClipboard(name);
                            pushToast('info', 'Copied', name);
                          }}
                          className="p-1 text-slate-400 hover:text-blue-600 rounded"
                          title="Copy name"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={removingIdName === name}
                          onClick={() => handleRemoveSingleIdName(name)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded disabled:opacity-40"
                          title="Remove from ID pool"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {filteredIdNames.length > 500 ? (
                  <div className="mt-3 text-center text-[11px] font-semibold text-blue-700">
                    Showing first 500 of {filteredIdNames.length} ID names — use search above to
                    filter any name.
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* ==================== MODE B: EXISTING FACEBOOK PAGE NAMES POOL ==================== */}
      {poolMode === 'page' ? (
        <>
          {/* Auto-detected Duplicate Alert Banner for Page Name Pool */}
          {pagePoolDuplicateCount > 0 ? (
            <div className="rounded-2xl bg-amber-50 border-2 border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">
                    {pagePoolDuplicateCount} Duplicate Name(s) Found in Page Name Pool!
                  </div>
                  <div className="text-amber-800 mt-0.5">
                    Click &ldquo;Remove Duplicates&rdquo; to immediately clean duplicate entries so
                    every name in the pool stays 100% unique.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={cleaningPageDups}
                onClick={handleCleanPagePoolDuplicates}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-xl shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {cleaningPageDups
                  ? 'Cleaning...'
                  : `Remove ${pagePoolDuplicateCount} Duplicate(s)`}
              </button>
            </div>
          ) : null}

          {/* Sub-Tabs + Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <VioletSubTabBar
              tabs={[
                { id: 'users', label: 'User Assigned Names', count: assignedUsersCount },
                { id: 'upload', label: 'Bulk Upload Page Names (1000+)' },
                { id: 'pool', label: 'Full Page Name Pool', count: poolItems.length },
              ]}
              active={subTab}
              onChange={setSubTab}
            />

            <div className="flex flex-wrap items-center gap-2">
              {unassignedUsersCount > 0 && availableCount > 0 ? (
                <button
                  type="button"
                  disabled={bulkAssigning}
                  onClick={handleAssignAllUnassigned}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-xl shadow-xs whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  {bulkAssigning
                    ? 'Assigning...'
                    : `Assign Random to All Unassigned (${unassignedUsersCount})`}
                </button>
              ) : null}
              <button
                type="button"
                onClick={loadPool}
                disabled={loadingPool}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-violet-800 bg-white hover:bg-violet-50 border border-violet-200 rounded-xl"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingPool ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* SUB-TAB 1: USER ASSIGNED NAMES */}
          {subTab === 'users' ? (
            <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-pink-50 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All Users (${data.users.length})` },
                      { id: 'ASSIGNED', label: `Assigned (${assignedUsersCount})` },
                      { id: 'UNASSIGNED', label: `Not Assigned (${unassignedUsersCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setUserFilter(f.id)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${
                        userFilter === f.id
                          ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                          : 'bg-white text-violet-900 border border-violet-200 hover:bg-violet-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative md:w-72">
                  <Search className="w-3.5 h-3.5 text-violet-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search Gmail, name, or assigned name..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-violet-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-violet-50/40 border-b border-violet-100 font-bold text-violet-950">
                      <th className="py-3 px-4">User &amp; Gmail</th>
                      <th className="py-3 px-4">Payment / Plan</th>
                      <th className="py-3 px-4">Assigned Page Name</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-violet-50">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-slate-500">
                          No users match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => {
                        const hasName = Boolean(u.assignedPageName?.trim());
                        return (
                          <tr key={u.uid} className="hover:bg-pink-50/30">
                            <td className="py-3 px-4">
                              <div className="font-bold text-slate-900">{u.fullName}</div>
                              <div className="text-[11px] font-semibold text-violet-700 break-all">
                                {u.email}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {u.userCode}
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-semibold text-slate-800">
                                {u.trainingVerified ? (
                                  <span className="text-emerald-700">Payment Verified</span>
                                ) : u.trainingStatus === 'pending' ? (
                                  <span className="text-amber-700">Payment Pending</span>
                                ) : (
                                  <span className="text-slate-500">Not Paid Yet</span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {u.activePlanPages ? `${u.activePlanPages} Pages Plan` : 'No Plan'}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              {hasName ? (
                                <div className="inline-flex items-center gap-2 bg-gradient-to-r from-violet-50 to-pink-50 border border-pink-200 rounded-xl px-3 py-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-pink-600 shrink-0" />
                                  <span className="font-extrabold text-violet-950">
                                    {u.assignedPageName}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void copyTextToClipboard(u.assignedPageName || '');
                                      pushToast('info', 'Copied', u.assignedPageName || '');
                                    }}
                                    className="text-violet-600 hover:text-pink-600"
                                    title="Copy assigned name"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-xs font-semibold text-slate-400">
                                  Not Assigned Yet
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={assigningUid === u.uid || availableCount === 0}
                                onClick={() => handleAssignOne(u, hasName)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl disabled:opacity-50 transition-all ${
                                  hasName
                                    ? 'text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200'
                                    : 'text-white bg-gradient-to-r from-violet-600 to-pink-600 hover:opacity-95'
                                }`}
                              >
                                <Shuffle className="w-3 h-3" />
                                {assigningUid === u.uid
                                  ? 'Assigning...'
                                  : hasName
                                    ? 'Re-Assign Random'
                                    : 'Assign Random'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* SUB-TAB 2: BULK UPLOAD 1000+ PAGE NAMES FROM CHATGPT */}
          {subTab === 'upload' ? (
            <div className="bg-white border-2 border-violet-100 rounded-2xl p-6 space-y-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Paste ChatGPT Page Names List (1000+ Supported · Zero Duplicates)
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    ChatGPT se generated list seedha paste karein — numbering (1., 2., 3.), bullets
                    (-, *), aur duplicate names automatically block &amp; remove ho jayenge.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="px-3.5 py-2 rounded-xl bg-violet-50 border border-violet-200 text-xs font-bold text-violet-900 font-mono tabular-nums whitespace-nowrap">
                    New Unique: {pagePasteStats.trulyNewItems.length}
                  </div>
                  {pagePasteStats.inputDuplicatesRemoved + pagePasteStats.alreadyInPoolCount > 0 ? (
                    <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800 font-mono tabular-nums whitespace-nowrap">
                      Duplicates Blocked:{' '}
                      {pagePasteStats.inputDuplicatesRemoved + pagePasteStats.alreadyInPoolCount}
                    </div>
                  ) : null}
                </div>
              </div>

              <textarea
                rows={12}
                value={rawPaste}
                onChange={(e) => setRawPaste(e.target.value)}
                placeholder={`Paste 1000+ page names directly from ChatGPT (one per line or comma-separated):\n1. Desi Viral Hub\n2. Daily Tech Spark\n3. Bharat Cricket Clips\n4. Hindi Motivation Pro\n...`}
                className="w-full p-4 text-xs font-mono bg-violet-50/30 border-2 border-violet-200 rounded-2xl focus:outline-none focus:border-pink-500"
              />

              {pagePasteStats.items.length > 0 ? (
                <div className="rounded-xl bg-violet-50/50 border border-violet-100 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-violet-900">
                    <span>
                      Preview (First {Math.min(12, pagePasteStats.items.length)} of{' '}
                      {pagePasteStats.items.length} cleaned unique names):
                    </span>
                    {pagePasteStats.inputDuplicatesRemoved > 0 ? (
                      <span className="text-amber-700">
                        {pagePasteStats.inputDuplicatesRemoved} duplicate line(s) removed from paste
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {pagePasteStats.items.slice(0, 12).map((item) => {
                      const alreadyExists = existingPageKeys.has(item.normalizedKey);
                      return (
                        <span
                          key={item.id}
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border ${
                            alreadyExists
                              ? 'bg-amber-50 text-amber-700 border-amber-200 line-through'
                              : 'text-violet-900 bg-white border-violet-200'
                          }`}
                          title={alreadyExists ? 'Already exists in pool — will be blocked' : ''}
                        >
                          {item.name}
                        </span>
                      );
                    })}
                    {pagePasteStats.items.length > 12 ? (
                      <span className="px-2.5 py-1 text-[11px] font-bold text-pink-700">
                        +{pagePasteStats.items.length - 12} more
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {uploadProgress ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-violet-900">
                    <span>Uploading unique page names to database...</span>
                    <span className="font-mono tabular-nums">
                      {uploadProgress.done} / {uploadProgress.total}
                    </span>
                  </div>
                  <div className="h-2.5 bg-violet-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-violet-600 to-pink-600 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          uploadProgress.total > 0
                            ? (uploadProgress.done / uploadProgress.total) * 100
                            : 0,
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ) : null}

              {lastUploadResult ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-xs text-emerald-900 font-semibold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    Uploaded{' '}
                    <span className="font-mono font-extrabold">{lastUploadResult.addedCount}</span>{' '}
                    new unique page name(s).
                    {lastUploadResult.skippedDuplicates + lastUploadResult.inputDuplicatesRemoved >
                    0
                      ? ` (${lastUploadResult.skippedDuplicates + lastUploadResult.inputDuplicatesRemoved} duplicate(s) automatically blocked.)`
                      : ''}
                    {lastUploadResult.cleanedExistingDuplicates > 0
                      ? ` (${lastUploadResult.cleanedExistingDuplicates} existing pool duplicate(s) auto-removed.)`
                      : ''}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={uploading || pagePasteStats.trulyNewItems.length === 0}
                  onClick={handleBulkUpload}
                  className="inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm font-extrabold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-xl shadow-sm"
                >
                  <Upload className="w-4 h-4" />
                  {uploading
                    ? 'Uploading Batch...'
                    : `Upload ${pagePasteStats.trulyNewItems.length} Unique Page Names`}
                </button>
                {rawPaste ? (
                  <button
                    type="button"
                    onClick={() => setRawPaste('')}
                    className="text-xs font-bold text-slate-500 hover:text-rose-700"
                  >
                    Clear Textbox
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* SUB-TAB 3: FULL PAGE NAME POOL LIST */}
          {subTab === 'pool' ? (
            <div className="bg-white border-2 border-violet-100 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 border-b border-violet-100 bg-gradient-to-r from-violet-50 to-pink-50 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All (${poolItems.length})` },
                      { id: 'AVAILABLE', label: `Available (${availableCount})` },
                      { id: 'ASSIGNED', label: `Assigned (${assignedPoolCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setPoolFilter(f.id)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${
                        poolFilter === f.id
                          ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white'
                          : 'bg-white text-violet-900 border border-violet-200 hover:bg-violet-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={cleaningPageDups}
                    onClick={handleCleanPagePoolDuplicates}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-violet-800 bg-white hover:bg-violet-50 border border-violet-200 rounded-xl whitespace-nowrap"
                    title="Scan and remove any duplicate entries from Page Name Pool"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    {cleaningPageDups ? 'Checking...' : 'Check & Clean Duplicates'}
                  </button>
                  <div className="relative md:w-64">
                    <Search className="w-3.5 h-3.5 text-violet-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={poolSearch}
                      onChange={(e) => setPoolSearch(e.target.value)}
                      placeholder="Search name or assigned Gmail..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-violet-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-violet-50/40 border-b border-violet-100 font-bold text-violet-950">
                      <th className="py-3 px-4">Pool Name</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Assigned To (Gmail &amp; User)</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-violet-50">
                    {loadingPool ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-violet-700 font-semibold">
                          Loading Name Pool...
                        </td>
                      </tr>
                    ) : filteredPool.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-slate-500">
                          <Users className="w-6 h-6 text-violet-300 mx-auto mb-1" />
                          No names in pool yet. Open &ldquo;Bulk Upload Page Names (1000+)&rdquo; to
                          paste your ChatGPT list.
                        </td>
                      </tr>
                    ) : (
                      filteredPool.slice(0, 300).map((item) => (
                        <tr key={item.id} className="hover:bg-pink-50/30">
                          <td className="py-2.5 px-4 font-bold text-slate-900">{item.name}</td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            {item.status === 'assigned' ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold bg-pink-100 text-pink-800">
                                Assigned
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold bg-emerald-100 text-emerald-800">
                                Available
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {item.status === 'assigned' ? (
                              <div>
                                <div className="font-bold text-violet-800 break-all">
                                  {item.assignedToEmail || item.assignedToUid}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {item.assignedToName}{' '}
                                  {item.assignedToCode ? `(${item.assignedToCode})` : ''}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {item.status === 'available' ? (
                              <button
                                type="button"
                                disabled={deletingId === item.id}
                                onClick={() => handleDeletePoolItem(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete
                              </button>
                            ) : (
                              <span className="text-[11px] font-semibold text-slate-400">
                                In Use
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                {filteredPool.length > 300 ? (
                  <div className="px-4 py-2.5 bg-violet-50/50 border-t border-violet-100 text-[11px] font-semibold text-violet-800 text-center">
                    Showing first 300 of {filteredPool.length} names — use search above to find any
                    specific name or Gmail instantly.
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
