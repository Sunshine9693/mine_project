import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Plus, Trash2, Users, Timer, PencilLine } from 'lucide-react';
import api from '../services/api';
import { useSocial } from '../context/SocialContext';
import SocialUserSearch from './SocialUserSearch';
import { createRequestOrder } from '../services/requestOrder';

const emptyNote = { title: '', text: '' };
const button = 'rounded-xl px-4 py-2.5 text-sm bg-aura-lavender/40 text-aura-deep-purple disabled:opacity-50';
export default function StudyPanel({ thread, userId, tab, onRemoved }) {
  const { socket } = useSocial();
  const [data, setData] = useState({ notes: [], tasks: [], session: null });
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const [note, setNote] = useState(emptyNote), [editing, setEditing] = useState(null), [task, setTask] = useState('');
  const [minutes, setMinutes] = useState(25), [now, setNow] = useState(Date.now());
  const requests = useRef(createRequestOrder()), mutating = useRef(false), alive = useRef(true);
  const panel = useRef(null), noteTitle = useRef(null);
  const base = `/social/threads/${thread.id}`;
  const refresh = useCallback(async signal => {
    if (!alive.current || mutating.current) return;
    const request = requests.current.begin();
    try {
      const response = await api.get(`/social/threads/${thread.id}/study`, { signal });
      if (!signal?.aborted && request.current()) { setData(response.data); setLoading(false); }
    } catch (e) { if (request.current() && !signal?.aborted) throw e; }
    finally { request.finish(); }
  }, [thread.id]);
  useEffect(() => {
    alive.current = true;
    const order = requests.current;
    const controller = new AbortController();
    const update = event => { if (!event || event.threadId === thread.id) refresh(controller.signal).catch(() => { if (!controller.signal.aborted) { setError('Could not refresh study tools.'); setLoading(false); } }); };
    update(); socket?.on('social:changed', update); socket?.on('connect', update);
    return () => { alive.current = false; controller.abort(); order.invalidate(); socket?.off('social:changed', update); socket?.off('connect', update); };
  }, [socket, thread.id, refresh]);
  useEffect(() => { const tick = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(tick); }, []);
  useEffect(() => {
    if (!editing) return;
    panel.current?.scrollTo({ top: 0 });
    noteTitle.current?.focus({ preventScroll: true });
  }, [editing]);
  const run = async action => {
    if (mutating.current) return;
    mutating.current = true; requests.current.invalidate();
    setBusy(true); setError('');
    try { await action(); }
    catch (e) { if (alive.current) setError(e.response?.data?.message || 'Could not save this change.'); }
    finally {
      mutating.current = false;
      await refresh().catch(() => { if (alive.current) setError(value => value || 'Saved state could not be refreshed. Reopen this panel to try again.'); });
      if (alive.current) setBusy(false);
    }
  };
  const activeSession = data.session?.endsAt && new Date(data.session.endsAt).getTime() > now && !data.session.endedAt;
  const remaining = activeSession ? Math.ceil((new Date(data.session.endsAt).getTime() - now) / 1000) : 0;
  const isOwner = thread.owner === userId;
  return <div ref={panel} className="social-study space-y-5">
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-violet-50 p-3 text-sm text-violet-800">{notice}</p>}
    {loading && <p role="status" className="text-sm">Loading study tools…</p>}
    {tab === 'Notes' && <>
      <div className="flex items-center gap-2"><FileText className="h-5 w-5 text-aura-primary-purple" /><h2 className="font-semibold">Shared notes</h2></div>
      <form className="space-y-3 rounded-2xl bg-white/60 p-4" onSubmit={event => { event.preventDefault(); run(async () => { if (editing) await api.put(`${base}/notes/${editing._id}`, { ...note, version: editing.version }); else await api.post(`${base}/notes`, note); setEditing(null); setNote(emptyNote); }); }}>
        <input ref={noteTitle} disabled={busy} aria-label="Shared note title" value={note.title} onChange={e => setNote({ ...note, title: e.target.value })} required maxLength={120} placeholder="Note title" className="glass-input w-full rounded-xl p-3 text-sm" />
        <textarea disabled={busy} aria-label="Shared note content" value={note.text} onChange={e => setNote({ ...note, text: e.target.value })} maxLength={20000} rows={5} placeholder="Write something for the group…" className="glass-input w-full rounded-xl p-3 text-sm" />
        <div className="flex flex-wrap gap-2"><button disabled={busy} className={`${button} btn-gradient-purple text-white`}>{editing ? 'Save changes' : 'Add shared note'}</button>{editing && <button type="button" disabled={busy} className={button} onClick={() => { setEditing(null); setNote(emptyNote); }}>Cancel edit</button>}</div>
        <p className="text-xs text-aura-text-secondary">Everyone in this room can edit. Conflicting changes are kept for review.</p>
      </form>
      {!data.notes.length && !loading && <p className="text-sm text-aura-text-secondary">No shared notes yet.</p>}
      {data.notes.map(item => <article key={item._id} className="rounded-2xl bg-white/50 p-4 space-y-3"><h3 className="font-semibold break-words">{item.title}</h3><p className="text-sm whitespace-pre-wrap break-words">{item.text}</p><div className="flex gap-2"><button disabled={busy} className={button} onClick={() => { setEditing(item); setNote({ title: item.title, text: item.text }); }}><PencilLine className="h-4 w-4 inline mr-2" />Edit</button><button aria-label={`Delete shared note ${item.title}`} disabled={busy} className="p-3 text-red-600" onClick={() => { if (window.confirm('Delete this shared note for everyone?')) run(() => api.delete(`${base}/notes/${item._id}`, { data: { version: item.version } })); }}><Trash2 className="h-4 w-4" /></button></div></article>)}
    </>}
    {tab === 'Tasks' && <>
      <h2 className="font-semibold">Shared task list</h2>
      <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); run(async () => { await api.post(`${base}/tasks`, { title: task }); setTask(''); }); }}><input disabled={busy} aria-label="Shared task title" value={task} onChange={e => setTask(e.target.value)} required maxLength={300} placeholder="What should the group work on?" className="glass-input min-w-0 flex-1 rounded-xl p-3 text-sm" /><button aria-label="Add shared task" disabled={busy} className={button}><Plus className="h-5 w-5" /></button></form>
      {!data.tasks.length && !loading && <p className="text-sm text-aura-text-secondary">Add your first study task.</p>}
      {data.tasks.map(item => <div className="flex items-start gap-3 rounded-2xl bg-white/60 p-4" key={item._id}><input type="checkbox" aria-label={`Complete ${item.title}`} checked={item.done} disabled={busy} onChange={e => { const done = e.target.checked; setData(value => ({ ...value, tasks: value.tasks.map(task => task._id === item._id ? { ...task, done } : task) })); run(() => api.patch(`${base}/tasks/${item._id}`, { done })); }} className="mt-1 h-4 w-4 shrink-0" /><span className={`min-w-0 flex-1 text-sm break-words ${item.done ? 'line-through text-aura-text-muted' : ''}`}>{item.title}</span><button aria-label={`Delete shared task ${item.title}`} disabled={busy} onClick={() => run(() => api.delete(`${base}/tasks/${item._id}`))} className="text-red-600 p-2"><Trash2 className="h-4 w-4" /></button></div>)}
    </>}
    {tab === 'Session' && <>
      <h2 className="flex gap-2 items-center font-semibold"><Timer className="h-5 w-5 text-aura-primary-purple" />Study together</h2>
      <div className="rounded-3xl bg-white/60 p-6 text-center space-y-4">
        <p className="text-xs uppercase tracking-widest text-aura-text-secondary">{activeSession ? 'Focus session in progress' : 'Ready for a focus session?'}</p>
        <div aria-label="Session time remaining" className="text-5xl font-light tabular-nums text-aura-deep-purple">{activeSession ? `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}` : `${String(minutes || 0).padStart(2, '0')}:00`}</div>
        {activeSession ? <>
          <p className="text-sm">{data.session.participants?.length || 0} participant(s)</p>
          <div className="flex justify-center flex-wrap gap-2">
            {!data.session.participants?.includes(userId) && <button disabled={busy} className={button} onClick={() => run(() => api.post(`${base}/session`, { action: 'join' }))}>Join session</button>}
            {(isOwner || data.session.startedBy === userId) && <button disabled={busy} className={button} onClick={() => run(() => api.post(`${base}/session`, { action: 'end' }))}>End session</button>}
          </div>
        </> : <form onSubmit={event => { event.preventDefault(); run(() => api.post(`${base}/session`, { action: 'start', minutes: Number(minutes) })); }} className="flex justify-center flex-wrap gap-3"><label className="flex items-center gap-2 text-sm"><input disabled={busy} aria-label="Session minutes" type="number" min={5} max={180} required value={minutes} onChange={e => setMinutes(e.target.value)} className="glass-input rounded-xl p-3 w-20" />minutes</label><button disabled={busy} className={`${button} btn-gradient-purple text-white`}>Start session</button></form>}
        <p className="text-xs text-aura-text-secondary">A shared focus timer for this room. It continues if you leave the page.</p>
      </div>
    </>}
    {tab === 'People' && <>
      <h2 className="flex items-center gap-2 font-semibold"><Users className="h-5 w-5 text-aura-primary-purple" />Room members · {thread.members.length}/50</h2>
      {isOwner && <div className="rounded-2xl bg-white/50 p-4 space-y-3"><h3 className="text-sm font-medium">Invite a study partner</h3><SocialUserSearch action="Invite" onPick={async person => { await api.post(`${base}/invites`, { userId: person.id }); setError(''); setNotice(`Invitation sent to ${person.name}.`); }} /><p className="text-xs text-aura-text-secondary">They will receive an invitation and choose whether to join.</p></div>}
      {thread.members.map(person => <div key={person.id} className="flex gap-3 items-center rounded-2xl bg-white/50 p-3"><span className={`h-2 w-2 rounded-full shrink-0 ${person.online ? 'bg-emerald-500' : 'bg-slate-300'}`} /><span className="flex-1 min-w-0 break-words text-sm">{person.name}{thread.owner === person.id ? ' · Owner' : ''}</span>{isOwner && person.id !== userId && <button disabled={busy} className="text-xs text-red-700 p-2" onClick={() => { if (window.confirm(`Remove ${person.name} from this room?`)) run(() => api.delete(`${base}/members/${person.id}`)); }}>Remove</button>}</div>)}
      <button disabled={busy} className="text-red-700 text-sm rounded-xl px-4 py-3 bg-red-50" onClick={async () => {
        if (!window.confirm(isOwner ? 'Delete this room, its messages and shared study content for everyone?' : 'Leave this study room?')) return;
        setBusy(true); setError('');
        try { await api.delete(isOwner ? base : `${base}/members/${userId}`); onRemoved(); }
        catch (e) { setError(e.response?.data?.message || 'Could not leave this room.'); setBusy(false); }
      }}>{isOwner ? 'Delete room' : 'Leave room'}</button>
    </>}
  </div>;
}
