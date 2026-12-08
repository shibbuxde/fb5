import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  Headphones,
  HelpCircle,
  Save,
  Send,
  Upload,
  User,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { submitSupportTicket, updateUserProfile } from '../../lib/firestoreService';
import {
  compressImageToDataUrl,
  formatTelegramHandle,
  formatTimestamp,
  getTelegramUrl,
  isPlanPaymentRequired,
  sanitizeTelegramCardsConfig,
} from '../../lib/utils';
import { EmptyState, StatusText } from '../CommonUI';

export function ProfileSettingsView() {
  const { userProfile, settings, pushToast } = useApp();
  const paymentRequired = isPlanPaymentRequired(settings);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setFullName(userProfile.fullName || '');
      setPhone(userProfile.phone || '');
      setPhotoUrl(userProfile.photoUrl || '');
    }
  }, [userProfile]);

  if (!userProfile) return null;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 360, 0.78);
      setPhotoUrl(compressed);
    } catch (err) {
      pushToast('error', 'Upload Error', err instanceof Error ? err.message : 'Invalid image.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSaving(true);
    try {
      await updateUserProfile(userProfile.uid, { fullName, phone, photoUrl });
      pushToast('success', 'Profile Updated', 'Your account details have been saved.');
    } catch (err) {
      pushToast('error', 'Update Failed', err instanceof Error ? err.message : 'Unable to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Profile Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          View and update your profile picture, full name, phone number, and account information.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl border border-slate-200 bg-violet-50 overflow-hidden flex items-center justify-center shrink-0">
              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt={fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-7 h-7 text-violet-700" />
              )}
            </div>
            <div>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                Change Profile Picture
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
              <p className="text-[11px] text-slate-500 mt-1">JPG or PNG, automatically resized.</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Address (Verified Account)
            </label>
            <input
              type="email"
              readOnly
              value={userProfile.email}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Phone Number</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded-lg transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving Changes...' : 'Save Profile'}
          </button>
        </form>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Account Information</h2>
          <dl className="divide-y divide-slate-100 text-xs">
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-500">Unique User ID</dt>
              <dd className="font-mono font-bold text-slate-900">{userProfile.userCode}</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-500">Referral Code</dt>
              <dd className="font-mono font-bold text-violet-700">{userProfile.referralCode}</dd>
            </div>
            {paymentRequired ? (
              <>
                <div className="py-3 flex items-center justify-between">
                  <dt className="text-slate-500">Training Status</dt>
                  <dd>
                    <StatusText status={userProfile.trainingVerified ? 'Verified' : userProfile.trainingStatus} />
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between">
                  <dt className="text-slate-500">Active Work Plan</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {userProfile.activePlanPages ? `${userProfile.activePlanPages} Pages` : 'None'}
                  </dd>
                </div>
              </>
            ) : null}
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-500">Account Role</dt>
              <dd className="font-semibold text-slate-900 capitalize">{userProfile.role}</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-500">Registered On</dt>
              <dd className="text-slate-700">{formatTimestamp(userProfile.createdAt)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}

export function TelegramSupportCards({ compact = false }: { compact?: boolean }) {
  const { settings, pushToast } = useApp();
  const [copiedKey, setCopiedKey] = useState<'work' | 'support' | null>(null);

  const cards = sanitizeTelegramCardsConfig(settings.telegramCardsConfig);
  const workHandle = formatTelegramHandle(settings.workMaterialTelegram);
  const workUrl = getTelegramUrl(settings.workMaterialTelegram);
  const supportHandle = formatTelegramHandle(settings.customerSupportTelegram);
  const supportUrl = getTelegramUrl(settings.customerSupportTelegram);

  const handleCopyHandle = async (key: 'work' | 'support', handle: string, label: string) => {
    try {
      await navigator.clipboard.writeText(handle);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = handle;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedKey(key);
    pushToast('success', 'Username Copied', `${label}: ${handle} copied to clipboard.`);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  return (
    <div className="grid md:grid-cols-2 gap-4">
      {/* Work Material Telegram Card */}
      <div
        className={`bg-white border-2 border-indigo-200/90 rounded-2xl shadow-xs flex flex-col justify-between gap-4 ${
          compact ? 'p-4' : 'p-5'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <FolderOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
              {cards.workMaterialLabel}
            </div>
            <h2 className="text-base font-extrabold text-slate-900 mt-0.5">
              {cards.workMaterialTitle}
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed whitespace-pre-line">
              {cards.workMaterialDescription}
            </p>
          </div>
        </div>

        {workUrl ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-indigo-100">
            <button
              type="button"
              onClick={() => handleCopyHandle('work', workHandle, cards.workMaterialTitle)}
              title="Click to copy Telegram username"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-bold rounded-xl border transition-all ${
                copiedKey === 'work'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                  : 'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100'
              }`}
            >
              <span>{workHandle}</span>
              {copiedKey === 'work' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 opacity-75" />
              )}
            </button>
            <a
              href={workUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-110 rounded-xl shadow-xs transition-all"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{cards.workMaterialButtonText}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        ) : (
          <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 whitespace-pre-line">
            {cards.workMaterialEmptyText}
          </div>
        )}
      </div>

      {/* Customer Support Telegram Card */}
      <div
        className={`bg-white border-2 border-sky-200/90 rounded-2xl shadow-xs flex flex-col justify-between gap-4 ${
          compact ? 'p-4' : 'p-5'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Headphones className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-600">
              {cards.customerSupportLabel}
            </div>
            <h2 className="text-base font-extrabold text-slate-900 mt-0.5">
              {cards.customerSupportTitle}
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed whitespace-pre-line">
              {cards.customerSupportDescription}
            </p>
          </div>
        </div>

        {supportUrl ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-sky-100">
            <button
              type="button"
              onClick={() => handleCopyHandle('support', supportHandle, cards.customerSupportTitle)}
              title="Click to copy Telegram username"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-bold rounded-xl border transition-all ${
                copiedKey === 'support'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                  : 'bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100'
              }`}
            >
              <span>{supportHandle}</span>
              {copiedKey === 'support' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 opacity-75" />
              )}
            </button>
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold text-white bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 rounded-xl shadow-xs transition-all"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{cards.customerSupportButtonText}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        ) : (
          <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 whitespace-pre-line">
            {cards.customerSupportEmptyText}
          </div>
        )}
      </div>
    </div>
  );
}

export function SupportView() {
  const { userProfile, mySupportTickets, pushToast } = useApp();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Work & Page Approval');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!userProfile) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    setSubmitting(true);
    try {
      await submitSupportTicket(userProfile, subject, category, message);
      setSubject('');
      setMessage('');
      pushToast('success', 'Support Ticket Submitted', 'Admin will reply to your request shortly.');
    } catch (err) {
      pushToast('error', 'Failed', err instanceof Error ? err.message : 'Unable to send ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 p-5 sm:p-6 text-white shadow-md">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-white/90">
          <Send className="w-4 h-4" />
          <span>Direct Telegram Channels</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
          Work Material &amp; Customer Support
        </h1>
        <p className="text-xs sm:text-sm text-white/90 mt-1 max-w-2xl">
          Connect directly on Telegram for daily work material and instant customer support, or
          submit a ticket below.
        </p>
      </div>

      <TelegramSupportCards />

      <div className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <HelpCircle className="w-4 h-4 text-violet-700" />
            <span>Create Support Ticket</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            >
              <option>Work &amp; Page Approval</option>
              <option>Training &amp; Payment Verification</option>
              <option>Weekly Salary &amp; Affiliate Commission</option>
              <option>Wallet &amp; Withdrawal</option>
              <option>Account &amp; Profile</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of your question"
              className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Message</label>
            <textarea
              rows={5}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Include your Page slot number, UTR, or Week Key if relevant..."
              className="w-full p-3.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded-lg transition-colors"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Submitting...' : 'Submit Ticket'}
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Your Support Tickets ({mySupportTickets.length})
          </h2>
          {mySupportTickets.length === 0 ? (
            <EmptyState
              title="No Support Tickets"
              description="Submit a ticket using the form on the left whenever you need assistance."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {mySupportTickets.map((t) => (
                <div key={t.id} className="py-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{t.subject}</div>
                      <div className="text-[11px] text-slate-500">
                        {t.category} · {formatTimestamp(t.createdAt)}
                      </div>
                    </div>
                    <StatusText status={t.status} />
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{t.message}</p>
                  {t.adminReply ? (
                    <div className="bg-violet-50 border border-violet-200 rounded-lg p-3 text-xs text-violet-900">
                      <span className="font-bold">Admin Reply:</span> {t.adminReply}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
