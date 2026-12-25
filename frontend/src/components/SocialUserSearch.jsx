import React, { useState } from 'react';
import { Search } from 'lucide-react';
import api from '../services/api';

export default function SocialUserSearch({ onPick, action = 'Chat', disabled = false }) {
  const [query, setQuery] = useState(''), [users, setUsers] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const search = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try { const { data } = await api.get('/social/users', { params: { q: query.trim() } }); setUsers(data.users); }
    catch (e) { setError(e.response?.data?.message || 'Could not find users.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-3">
    <form onSubmit={search} className="flex items-center gap-2"><input aria-label="Find AURA users" value={query} onChange={e => { setQuery(e.target.value); setUsers(null); }} minLength={2} maxLength={80} required placeholder="Search by name" className="glass-input min-w-0 flex-1 rounded-xl px-3 py-3 text-sm" /><button aria-label="Search users" type="submit" disabled={busy || disabled} className="p-3 rounded-xl bg-aura-lavender/40 disabled:opacity-50"><Search className="h-4 w-4" /></button></form>
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    {users?.length === 0 && <p className="text-xs text-aura-text-secondary">No users found. Try their AURA name.</p>}
    <div className="space-y-2">{users?.map(person => <div key={person.id} className="flex items-center gap-2 rounded-xl bg-white/60 p-3"><span className="min-w-0 flex-1 text-sm break-words">{person.name}</span><button type="button" disabled={busy || disabled} className="text-xs text-aura-deep-purple font-semibold px-2 py-2 disabled:opacity-50" onClick={async () => { setBusy(true); setError(''); try { await onPick(person); setUsers(null); setQuery(''); } catch (e) { setError(e.response?.data?.message || 'Could not complete this action.'); } finally { setBusy(false); } }}>{action}</button></div>)}</div>
  </div>;
}
