import React, { useState } from 'react';
import { Bell, BellRing, CheckCircle2, Circle, Plus, Trash2 } from 'lucide-react';
import type { Business, Reminder } from '../types/business';
import {
  createReminderRecord,
  deleteReminderRecord,
  toggleReminderStatus,
} from '../lib/firestoreService';
import { getTodayIsoDate } from '../lib/translations';
import { useToast } from '../components/ToastProvider';

interface RemindersPageProps {
  business: Business;
  reminders: Reminder[];
}

export const RemindersPage: React.FC<RemindersPageProps> = ({ business, reminders }) => {
  const { showToast } = useToast();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(getTodayIsoDate());
  const [dueTime, setDueTime] = useState('09:00');
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'pending' | 'completed'>('pending');
  const [notifStatus, setNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const visibleReminders = reminders.filter((r) => r.status === tab);

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Browser notifications are not supported on this device.', 'info');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifStatus(perm);
    if (perm === 'granted') {
      new Notification('VOICE AGENT Reminders Enabled', {
        body: 'You will receive alerts for upcoming business reminders while the app is open.',
      });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await createReminderRecord({
        businessId: business.id,
        title: title.trim(),
        dueDate,
        dueTime,
        source: 'manual',
      });
      showToast('Reminder scheduled.', 'success');
      setTitle('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save reminder.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (r: Reminder) => {
    const next = r.status === 'pending' ? 'completed' : 'pending';
    try {
      await toggleReminderStatus(r.id, next);
      showToast(next === 'completed' ? 'Reminder completed.' : 'Reminder reopened.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update reminder.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteReminderRecord(id);
      showToast('Reminder deleted.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete reminder.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Reminder Form */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#315C46]" />
            <h2 className="font-display text-base font-bold text-[#292B27]">Create Reminder</h2>
          </div>
          {notifStatus !== 'granted' && notifStatus !== 'unsupported' && (
            <button
              type="button"
              onClick={handleRequestNotifications}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-xs font-medium text-[#315C46] hover:bg-[#E6EFE6] cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5" />
              Enable Browser Alerts
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Task</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Order rice and groceries from supplier"
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Date</label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm font-mono-tabular focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-[#5C5F58] mb-1">Time</label>
            <input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#EAE5DA] bg-[#FAF8F2] text-sm font-mono-tabular focus:outline-none focus:border-[#315C46] focus:bg-white"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#315C46] text-white text-sm font-medium hover:bg-[#274A38] cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving...' : 'Schedule Reminder'}
          </button>
        </div>
      </form>

      {/* Reminders List */}
      <div className="bg-white border border-[#EAE5DA] rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-1 p-1 bg-[#FAF8F2] border border-[#EAE5DA] rounded-xl">
            <button
              type="button"
              onClick={() => setTab('pending')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === 'pending' ? 'bg-white text-[#315C46] shadow-xs' : 'text-[#5C5F58]'
              }`}
            >
              Upcoming ({reminders.filter((r) => r.status === 'pending').length})
            </button>
            <button
              type="button"
              onClick={() => setTab('completed')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === 'completed' ? 'bg-white text-[#315C46] shadow-xs' : 'text-[#5C5F58]'
              }`}
            >
              Completed ({reminders.filter((r) => r.status === 'completed').length})
            </button>
          </div>
        </div>

        {visibleReminders.length === 0 ? (
          <p className="text-sm text-[#6F726B] py-10 text-center">
            {tab === 'pending'
              ? 'No upcoming reminders. Create one above or say "Remind me to order groceries tomorrow".'
              : 'No completed reminders yet.'}
          </p>
        ) : (
          <div className="divide-y divide-[#EAE5DA]">
            {visibleReminders.map((r) => (
              <div
                key={r.id}
                className="py-3.5 flex items-center justify-between gap-4"
              >
                <button
                  type="button"
                  onClick={() => handleToggle(r)}
                  className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer"
                >
                  {r.status === 'completed' ? (
                    <CheckCircle2 className="w-5 h-5 text-[#315C46] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-[#E9A15B] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        r.status === 'completed'
                          ? 'line-through text-[#8C8F87]'
                          : 'text-[#292B27]'
                      }`}
                    >
                      {r.title}
                    </p>
                    <p className="text-xs text-[#6F726B] font-mono-tabular mt-0.5">
                      {r.dueDate}
                      {r.dueTime ? ` at ${r.dueTime}` : ''} · {r.source}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(r.id)}
                  aria-label="Delete reminder"
                  className="p-2 rounded-lg text-[#6F726B] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
