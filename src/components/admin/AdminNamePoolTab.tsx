import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  RefreshCw,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  adminAssignRandomNamesToAllUnassigned,
  adminBulkUploadNamePool,
  adminDeletePoolName,
  assignRandomNameFromPool,
  fetchAssignedNamePool,
} from '../../lib/firestoreService';
import { parseBulkNameList } from '../../lib/utils';
import type { AssignedNamePoolItem, UserProfile } from '../../types';
import { VioletSubTabBar } from './AdminOperationsTabs';
import type { AdminDataset } from './useAdminData';

export function AdminNamePoolTab({ data }: { data: AdminDataset }) {
  const { userProfile, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'users' | 'upload' | 'pool'>('users');
  const [poolItems, setPoolItems] = useState<AssignedNamePoolItem[]>([]);
  const [loadingPool, setLoadingPool] = useState(true);

  // Bulk upload state
  const [rawPaste, setRawPaste] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [lastUploadResult, setLastUploadResult] = useState<{
    totalParsed: number;
    addedCount: number;
    skippedDuplicates: number;
  } | null>(null);

  // User assignments filter
  const [userFilter, setUserFilter] = useState<'ALL' | 'ASSIGNED' | 'UNASSIGNED'>('ALL');
  const [userSearch, setUserSearch] = useState('');
  const [assigningUid, setAssigningUid] = useState<string | null>(null);
  const [bulkAssigning, setBulkAssigning] = useState(false);

  // Pool list filter
  const [poolFilter, setPoolFilter] = useState<'ALL' | 'AVAILABLE' | 'ASSIGNED'>('ALL');
  const [poolSearch, setPoolSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  useEffect(() => {
    loadPool();
  }, []);

  const parsedPreview = useMemo(() => parseBulkNameList(rawPaste), [rawPaste]);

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

  if (!userProfile) return null;

  const handleBulkUpload = async () => {
    if (!rawPaste.trim() || parsedPreview.length === 0) return;
    setUploading(true);
    setUploadProgress({ done: 0, total: parsedPreview.length });
    setLastUploadResult(null);
    try {
      const res = await adminBulkUploadNamePool(userProfile, rawPaste, (done, total) => {
        setUploadProgress({ done, total });
      });
      setLastUploadResult(res);
      if (res.addedCount > 0) {
        setRawPaste('');
        pushToast(
          'success',
          `${res.addedCount} Names Added to Pool!`,
          res.skippedDuplicates > 0
            ? `${res.skippedDuplicates} duplicate(s) skipped automatically.`
            : 'Users will get a random name automatically on purchase.',
        );
      } else {
        pushToast('info', 'No New Names Added', 'All pasted names already exist in the pool.');
      }
      await loadPool();
    } catch (err) {
      pushToast('error', 'Upload Failed', err instanceof Error ? err.message : 'Could not upload.');
    } finally {
      setUploading(false);
      setUploadProgress(null);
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

  return (
    <div className="space-y-6">
      {/* Vibrant Violet-Pink Hero Summary */}
      <div className="bg-gradient-to-r from-violet-700 via-fuchsia-600 to-pink-600 rounded-2xl p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-white/90">
              <Sparkles className="w-3.5 h-3.5" />
              ChatGPT 1000+ Names Auto-Assign System
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5">
              Page Name Pool &amp; Random Assignment
            </h1>
            <p className="text-xs sm:text-sm text-white/90 mt-1">
              Ek baar me 1000+ names upload karein. Jab bhi user purchase karega usko list me se
              randomly ek unique name assign ho jayega aur uske link boxes ke side me dikhega.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Total Pool</div>
              <div className="text-lg font-extrabold font-mono tabular-nums">
                {loadingPool ? '…' : poolItems.length}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Available</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-200">
                {loadingPool ? '…' : availableCount}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Assigned</div>
              <div className="text-lg font-extrabold font-mono tabular-nums text-amber-200">
                {assignedUsersCount}
              </div>
            </div>
            <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-white/85">Unassigned Users</div>
              <div className="text-lg font-extrabold font-mono tabular-nums">
                {unassignedUsersCount}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Tabs + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <VioletSubTabBar
          tabs={[
            { id: 'users', label: 'User Assigned Names', count: assignedUsersCount },
            { id: 'upload', label: 'Bulk Upload Names (1000+)' },
            { id: 'pool', label: 'Full Name Pool', count: poolItems.length },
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

      {/* SUB-TAB 1: USER ASSIGNED NAMES (Admin sees which name is assigned to every user) */}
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
                  <th className="py-3 px-4">Assigned Name</th>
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
                          <div className="text-[10px] font-mono text-slate-400">{u.userCode}</div>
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
                                  navigator.clipboard.writeText(u.assignedPageName || '');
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

      {/* SUB-TAB 2: BULK UPLOAD 1000+ NAMES FROM CHATGPT */}
      {subTab === 'upload' ? (
        <div className="bg-white border-2 border-violet-100 rounded-2xl p-6 space-y-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Paste ChatGPT Names List (1000+ Supported at Once)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                ChatGPT se generated list seedha paste karein — numbering (1., 2., 3.), bullets (-,
                *), aur duplicates automatically clean ho jayenge.
              </p>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-violet-50 border border-violet-200 text-xs font-bold text-violet-900 font-mono tabular-nums whitespace-nowrap">
              Ready to Upload: {parsedPreview.length} names
            </div>
          </div>

          <textarea
            rows={12}
            value={rawPaste}
            onChange={(e) => setRawPaste(e.target.value)}
            placeholder={`Paste 1000+ names directly from ChatGPT (one per line or comma-separated):\n1. Desi Viral Hub\n2. Daily Tech Spark\n3. Bharat Cricket Clips\n4. Hindi Motivation Pro\n...`}
            className="w-full p-4 text-xs font-mono bg-violet-50/30 border-2 border-violet-200 rounded-2xl focus:outline-none focus:border-pink-500"
          />

          {parsedPreview.length > 0 ? (
            <div className="rounded-xl bg-violet-50/50 border border-violet-100 p-3.5 space-y-2">
              <div className="text-[11px] font-bold text-violet-900">
                Preview (First {Math.min(12, parsedPreview.length)} of {parsedPreview.length} cleaned
                names):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {parsedPreview.slice(0, 12).map((item) => (
                  <span
                    key={item.id}
                    className="px-2.5 py-1 text-[11px] font-bold text-violet-900 bg-white border border-violet-200 rounded-lg"
                  >
                    {item.name}
                  </span>
                ))}
                {parsedPreview.length > 12 ? (
                  <span className="px-2.5 py-1 text-[11px] font-bold text-pink-700">
                    +{parsedPreview.length - 12} more
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {uploadProgress ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-violet-900">
                <span>Uploading names to database...</span>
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
                Uploaded <span className="font-mono font-extrabold">{lastUploadResult.addedCount}</span>{' '}
                new unique name(s) out of {lastUploadResult.totalParsed} parsed.
                {lastUploadResult.skippedDuplicates > 0
                  ? ` (${lastUploadResult.skippedDuplicates} already in pool were skipped.)`
                  : ''}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={uploading || parsedPreview.length === 0}
              onClick={handleBulkUpload}
              className="inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm font-extrabold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:opacity-95 disabled:opacity-50 rounded-xl shadow-sm"
            >
              <Upload className="w-4 h-4" />
              {uploading
                ? 'Uploading Batch...'
                : `Upload ${parsedPreview.length} Unique Names to Pool`}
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

      {/* SUB-TAB 3: FULL NAME POOL LIST */}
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

            <div className="relative md:w-72">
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
                      No names in pool yet. Open &ldquo;Bulk Upload Names (1000+)&rdquo; to paste
                      your ChatGPT list.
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
                              {item.assignedToName} {item.assignedToCode ? `(${item.assignedToCode})` : ''}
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
                          <span className="text-[11px] font-semibold text-slate-400">In Use</span>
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
    </div>
  );
}
