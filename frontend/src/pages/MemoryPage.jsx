import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

const blank = { key: '', value: '', category: 'preference' };
export default function MemoryPage() {
  const { user, refreshUser } = useAuth();
  const [items, setItems] = useState([]), [files, setFiles] = useState([]);
  const [form, setForm] = useState(blank), [editing, setEditing] = useState(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const load = async () => {
    try { const [memories, attachments] = await Promise.all([api.get('/memory'), api.get('/ai/attachments')]); setItems(memories.data.memories); setFiles(attachments.data.attachments); }
    catch { setError('Could not load saved memory and files.'); }
  };
  useEffect(() => { load(); }, []);
  const save = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await (editing ? api.put(`/memory/${editing}`, form) : api.post('/memory', form)); setForm(blank); setEditing(null); await load(); }
    catch (e) { setError(e.response?.data?.message || 'Could not save this memory.'); }
    finally { setBusy(false); }
  };
  const remove = async (path) => {
    if (!window.confirm('Delete this saved item? This cannot be undone.')) return;
    try { await api.delete(path); await load(); } catch { setError('Could not delete this item.'); }
  };
  return <div className="mx-auto w-full max-w-3xl space-y-5 pb-20">
    <div className="flex justify-between items-center"><h1 className="text-2xl font-semibold">Memory & files</h1><Link className="underline" to="/assistant">Back to assistant</Link></div>
    <p className="text-sm text-aura-text-secondary">Save preferences and project details you want AURA to remember. You control what is saved and used. Deleting a memory does not delete past conversations.</p>
    <label className="flex gap-3 items-center"><input type="checkbox" checked={user?.memoryEnabled !== false} onChange={async (event) => { try { await api.put('/users/me', { memoryEnabled: event.target.checked }); await refreshUser(); } catch { setError('Could not update the memory setting.'); } }} />Use saved memory in answers</label>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <form onSubmit={save} className="glass-card p-4 rounded-2xl space-y-3">
      <h2 className="font-semibold">{editing ? 'Edit memory' : 'Add memory'}</h2>
      <input aria-label="Memory key" required maxLength={80} className="glass-input w-full p-3 rounded-xl" placeholder="e.g. response style" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
      <textarea aria-label="Memory value" required maxLength={2000} className="glass-input w-full p-3 rounded-xl" placeholder="e.g. Explain concepts with short examples" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
      <select aria-label="Memory category" className="glass-input p-3 rounded-xl" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{['preference','personal','education','work','project','communication','other'].map((value) => <option key={value}>{value}</option>)}</select>
      <button disabled={busy} className="btn-gradient-purple rounded-xl px-4 py-3 ml-2">Save memory</button>
      {editing && <button type="button" className="ml-3 underline" onClick={() => { setEditing(null); setForm(blank); }}>Cancel</button>}
    </form>
    <section className="space-y-3"><h2 className="font-semibold">Saved memories ({items.length})</h2>{!items.length && <p className="text-sm">No saved memories yet.</p>}{items.map((item) => <article key={item._id} className="glass-card rounded-2xl p-4"><h3 className="font-semibold">{item.key}</h3><p className="text-sm whitespace-pre-wrap">{typeof item.value === 'string' ? item.value : JSON.stringify(item.value)}</p><p className="text-xs mt-2">{item.category}</p><div className="mt-3 flex gap-4 text-sm"><button className="underline" onClick={() => { setEditing(item._id); setForm({ key: item.key, value: typeof item.value === 'string' ? item.value : JSON.stringify(item.value), category: item.category }); }}>Edit</button><button className="text-red-700 underline" onClick={() => remove(`/memory/${item._id}`)}>Delete memory</button></div></article>)}</section>
    <section className="space-y-3"><h2 className="font-semibold">Uploaded files ({files.length}/50)</h2><p className="text-sm">Deleting a file removes the stored upload. Past chat messages remain and can still be used as conversation context.</p>{files.map((file) => <div key={file.id} className="glass-card rounded-xl p-3 flex justify-between gap-3"><span className="break-all text-sm">{file.name}</span><button className="text-red-700 text-sm underline shrink-0" onClick={() => remove(`/ai/attachments/${file.id}`)}>Delete file</button></div>)}</section>
  </div>;
}
