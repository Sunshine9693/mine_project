import React, { useEffect, useMemo, useState, useRef } from 'react';
import { Plus, BellRing, Trash2, PencilLine, CheckCircle2 } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import api from '../services/api';
import GlassCard from '../components/GlassCard';
import PrimaryButton from '../components/PrimaryButton';
import Toast from '../components/Toast';
import { useAuth } from '../context/AuthContext';

import { normalizeReminderTime } from '../services/reminderTime';
const emptyForm = { title: '', description: '', date: '', time: '', priority: 'MEDIUM', enabled: true };

const RemindersPage = () => {
  const { user } = useAuth();
  const [filter, setFilter] = useState('upcoming');
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyForm);
  const editorRef = useRef(null);
  const focusEditor = () => requestAnimationFrame(() => {
    editorRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    editorRef.current?.querySelector('input')?.focus({ preventScroll: true });
  });
  const [editingId, setEditingId] = useState(null);
  const [toastMessage, setToastMessage] = useState('');

  const loadReminders = async () => {
    try {
      setLoading(true);
      const { data } = await api.get('/reminders');
      setReminders(data.reminders || []);
    } catch (error) {
      setToastMessage(error.response?.data?.message || 'Unable to load reminders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReminders();
  }, []);

  const visibleReminders = useMemo(() => reminders.filter((reminder) => filter === 'all' || (filter === 'completed' ? reminder.completed : filter === 'paused' ? !reminder.completed && !reminder.enabled : !reminder.completed && reminder.enabled)), [reminders, filter]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      date: form.date,
      time: form.time,
      priority: form.priority,
      enabled: form.enabled,
    };

    if (!payload.title) {
      setToastMessage('Reminder title is required');
      return;
    }
    if (payload.enabled && (!payload.date || !payload.time)) {
      setToastMessage('An enabled reminder requires a date and time.');
      return;
    }

    try {
      if (editingId) {
        await api.put(`/reminders/${editingId}`, payload);
      } else {
        await api.post('/reminders', payload);
      }
      setForm(emptyForm);
      setEditingId(null);
      await loadReminders();
    } catch (error) {
      setToastMessage(error.response?.data?.message || 'Unable to save reminder');
    }
  };

  const handleEdit = (reminder) => {
    setEditingId(reminder._id);
    setForm({
      title: reminder.title,
      description: reminder.description || '',
      date: reminder.date || '',
      time: normalizeReminderTime(reminder.time),
      priority: reminder.priority,
      enabled: reminder.enabled,
    });
    focusEditor();
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/reminders/${id}`);
      await loadReminders();
    } catch (error) {
      setToastMessage(error.response?.data?.message || 'Unable to delete reminder');
    }
  };

  const toggleComplete = async (id) => {
    try {
      await api.patch(`/reminders/${id}/complete`);
      await loadReminders();
    } catch (error) {
      setToastMessage(error.response?.data?.message || 'Unable to update reminder');
    }
  };

  return (
    <div className="aura-page">
      <PageHeader title="Reminders" description="Stay on top of dates, follow-ups and everyday plans."><PrimaryButton onClick={() => { setEditingId(null); setForm(emptyForm); focusEditor(); }} className="text-sm px-4 py-3" icon={<Plus className="h-4 w-4" />}>Add reminder</PrimaryButton></PageHeader>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <GlassCard className="p-5">
          <label htmlFor="reminder-filter" className="sr-only">Filter reminders</label>
          <select id="reminder-filter" value={filter} onChange={(event) => setFilter(event.target.value)} className="glass-input rounded-xl p-3 mb-4 w-full">
            <option value="upcoming">Active</option><option value="paused">Paused</option><option value="completed">Completed</option><option value="all">All reminders</option>
          </select>
          {loading ? (
            <div className="py-8 text-center text-sm text-aura-text-muted">Loading reminders...</div>
          ) : visibleReminders.length ? (
            <div className="space-y-3">
              {visibleReminders.map((reminder) => (
                <div key={reminder._id} className={`rounded-2xl border p-4 ${reminder.completed ? 'border-emerald-200 bg-emerald-50/30' : 'border-white/60 bg-white/30'}`}>
                  <div className="record-row flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <BellRing className="w-4 h-4 text-aura-primary-purple" />
                        <h3 className="text-sm font-semibold text-aura-text-primary">{reminder.title}</h3>
                      </div>
                      {reminder.description && <p className="text-xs text-aura-text-secondary mt-2 whitespace-pre-wrap">{reminder.description}</p>}
                      <div className="flex flex-wrap gap-2 mt-3 text-[10px]">
                        <span className="px-2 py-1 rounded-full bg-aura-lavender/40 text-aura-soft-purple">{reminder.priority}</span>
                        <span>{reminder.completed ? 'Completed' : reminder.enabled ? 'Active' : 'Paused'}</span>
                        {reminder.date && <span className="px-2 py-1 rounded-full bg-white/60 text-aura-text-secondary">{reminder.date}</span>}
                        {reminder.time && <span className="px-2 py-1 rounded-full bg-white/60 text-aura-text-secondary">{reminder.time}</span>}
                      </div>
                    </div>
                    <div className="record-actions flex gap-1 shrink-0">
                      <button onClick={() => toggleComplete(reminder._id)} className="p-2 rounded-full hover:bg-white/50 text-aura-text-secondary" title="Complete reminder"><CheckCircle2 className="w-4 h-4" /></button>
                      <button onClick={() => handleEdit(reminder)} className="p-2 rounded-full hover:bg-white/50 text-aura-text-secondary" title="Edit reminder"><PencilLine className="w-4 h-4" /></button>
                      <button onClick={() => handleDelete(reminder._id)} className="p-2 rounded-full hover:bg-red-100 text-red-500" title="Delete reminder"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-aura-text-muted">No reminders match this filter.</div>
          )}
        </GlassCard>

        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-aura-text-primary">{editingId ? 'Edit reminder' : 'Create reminder'}</h3>
            {editingId && (
              <button onClick={() => { setEditingId(null); setForm(emptyForm); }} className="p-2 rounded-full hover:bg-white/50 text-aura-text-secondary" title="Cancel edit">x</button>
            )}
          </div>

          <form ref={editorRef} onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-aura-text-secondary">Schedule timezone: {user?.timezone || 'Asia/Kolkata'}. A date and time are required for active reminders.</p>
            <input value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} aria-label="Reminder title" placeholder="Reminder title" className="w-full rounded-2xl border border-white/60 bg-white/50 px-4 py-3 text-sm outline-none" />
            <textarea value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} aria-label="Description" placeholder="Description" rows={4} className="w-full rounded-2xl border border-white/60 bg-white/50 px-4 py-3 text-sm outline-none resize-none" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input aria-label="Reminder date" required={form.enabled} type="date" value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))} className="rounded-2xl border border-white/60 bg-white/50 px-4 py-3 text-sm outline-none" />
              <input aria-label="Reminder time" required={form.enabled} type="time" value={form.time} onChange={(event) => setForm((current) => ({ ...current, time: event.target.value }))} className="rounded-2xl border border-white/60 bg-white/50 px-4 py-3 text-sm outline-none" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select aria-label="Priority" value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value }))} className="rounded-2xl border border-white/60 bg-white/50 px-4 py-3 text-sm outline-none">
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
              <label className="flex items-center gap-2 rounded-2xl border border-white/60 bg-white/50 px-4 py-3 text-sm text-aura-text-secondary">
                <input type="checkbox" checked={form.enabled} onChange={(event) => setForm((current) => ({ ...current, enabled: event.target.checked }))} />
                Enabled
              </label>
            </div>
            <PrimaryButton type="submit" className="w-full justify-center py-3 text-sm">
              <Plus className="w-4 h-4" />
              {editingId ? 'Update reminder' : 'Save reminder'}
            </PrimaryButton>
          </form>
        </GlassCard>
      </div>

      {toastMessage && <Toast message={toastMessage} type="error" onClose={() => setToastMessage('')} />}
    </div>
  );
};

export default RemindersPage;
