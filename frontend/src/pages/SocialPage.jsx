import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Users, Plus, Send, ImagePlus, X, CheckCheck, RefreshCw } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import SocialUserSearch from '../components/SocialUserSearch';
import PrivateChatImage from '../components/PrivateChatImage';
import StudyPanel from '../components/StudyPanel';
import { useAuth } from '../context/AuthContext';
import { useSocial } from '../context/SocialContext';
import { prepareChatImage } from '../services/socialImages';
import api from '../services/api';
import { createRequestOrder } from '../services/requestOrder';

const uniqueMessages = values => [...new Map(values.map(item => [item._id, item])).values()].sort((a, b) => a._id.localeCompare(b._id));
const titleFor = (thread, userId) => thread.kind === 'room' ? thread.title : thread.members.find(person => person.id !== userId)?.name || 'Private chat';
export default function SocialPage({ mode = 'dm' }) {
  const { user } = useAuth(), { socket, status } = useSocial();
  const userId = String(user?._id || '');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('thread');
  const [threads, setThreads] = useState([]), [invites, setInvites] = useState([]), [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState([]), [historyBusy, setHistoryBusy] = useState(false), [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(''), [newOpen, setNewOpen] = useState(false), [roomTitle, setRoomTitle] = useState('');
  const [text, setText] = useState(''), [image, setImage] = useState(''), [sending, setSending] = useState(false), [imageBusy, setImageBusy] = useState(false);
  const [tab, setTab] = useState('Chat'), [typing, setTyping] = useState({}), [atBottom, setAtBottom] = useState(true), [visibility, setVisibility] = useState(0);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const roomLock = useRef(false), roomDraft = useRef(null), threadRequests = useRef(createRequestOrder());
  const currentMode = useRef(mode); currentMode.current = mode;
  const activeId = useRef(selectedId); activeId.current = selectedId;
  const log = useRef(null), composer = useRef(null), typingSent = useRef(0), lastRead = useRef(''), pendingSend = useRef(null), imageEpoch = useRef(0);
  const active = threads.find(thread => thread.id === selectedId && thread.kind === mode);
  const peer = active?.kind === 'dm' ? active.members.find(person => person.id !== userId) : null;
  const refresh = useCallback(async signal => {
    const request = threadRequests.current.begin();
    try {
      const [list, inbox] = await Promise.all([api.get('/social/threads', { signal }), api.get('/social/invites', { signal })]);
      if (!signal?.aborted && request.current()) { setThreads(list.data.threads); setInvites(inbox.data.invites); setLoading(false); }
    } catch (e) { if (request.current() && !signal?.aborted) throw e; }
    finally { request.finish(); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const order = threadRequests.current;
    const update = () => refresh(controller.signal).catch(() => { if (!controller.signal.aborted) { setError('Could not load your conversations. Use Refresh to try again.'); setLoading(false); } });
    const presence = event => { const pending = threadRequests.current.invalidate(); setThreads(values => values.map(thread => ({ ...thread, members: thread.members.map(person => person.id === event.userId ? { ...person, online: event.online } : person) }))); if (pending) update(); };
    const incoming = event => { if (event.threadId === activeId.current) setMessages(values => uniqueMessages([...values, event.message])); update(); };
    const read = event => { const pending = threadRequests.current.invalidate(); setThreads(values => values.map(thread => thread.id === event.threadId ? { ...thread, readBy: { ...thread.readBy, [event.userId]: [thread.readBy?.[event.userId] || '', event.messageId].sort().at(-1) } } : thread)); if (pending) update(); };
    const onTyping = event => { if (event.threadId === activeId.current) setTyping(values => ({ ...values, [event.userId]: event.active ? Date.now() + 3500 : 0 })); };
    const removed = event => { threadRequests.current.invalidate(); setThreads(values => values.filter(thread => thread.id !== event.threadId)); if (event.threadId === activeId.current) setParams({}); update(); };
    const reconnect = () => { update(); lastRead.current = ''; setVisibility(value => value + 1); };
    update();
    const listeners = { 'social:changed': update, 'social:invite': update, 'social:message': incoming, 'social:read': read, 'social:typing': onTyping, 'social:presence': presence, 'social:removed': removed, connect: reconnect };
    Object.entries(listeners).forEach(([event, handler]) => socket?.on(event, handler));
    return () => { controller.abort(); order.invalidate(); Object.entries(listeners).forEach(([event, handler]) => socket?.off(event, handler)); };
  }, [socket, refresh, setParams]);
  useEffect(() => { const timer = setInterval(() => setTyping(values => { const entries = Object.entries(values); return entries.some(([, until]) => until <= Date.now()) ? Object.fromEntries(entries.filter(([, until]) => until > Date.now())) : values; }), 1500); return () => clearInterval(timer); }, []);
  useEffect(() => { const update = () => setVisibility(value => value + 1); document.addEventListener('visibilitychange', update); window.addEventListener('focus', update); return () => { document.removeEventListener('visibilitychange', update); window.removeEventListener('focus', update); }; }, []);
  useEffect(() => { typingSent.current = 0; return () => { if (selectedId && socket?.connected) socket.emit('social:typing', { threadId: selectedId, active: false }); }; }, [selectedId, socket]);
  useEffect(() => {
    setMessages([]); setText(''); setImage(''); setTyping({}); setTab('Chat'); setAtBottom(true); lastRead.current = ''; pendingSend.current = null; imageEpoch.current++;
    if (!selectedId) return;
    const controller = new AbortController(); setHistoryBusy(true); setError('');
    api.get(`/social/threads/${selectedId}/messages`, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) { setMessages(values => uniqueMessages([...values, ...data.messages])); setHasMore(data.hasMore); }
    }).catch(e => { if (!controller.signal.aborted) setError(e.response?.data?.message || 'Could not load messages.'); }).finally(() => { if (!controller.signal.aborted) setHistoryBusy(false); });
    return () => controller.abort();
  }, [selectedId]);
  useEffect(() => {
    if (!selectedId || status !== 'live') return;
    const controller = new AbortController();
    api.get(`/social/threads/${selectedId}/messages`, { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setMessages(values => uniqueMessages([...values, ...data.messages])); }).catch(() => {});
    return () => controller.abort();
  }, [selectedId, status]);
  const latestId = messages.at(-1)?._id;
  useEffect(() => {
    if (!selectedId || !latestId || !atBottom || tab !== 'Chat' || document.visibilityState !== 'visible') return;
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    const key = `${selectedId}:${latestId}`;
    if (lastRead.current === key) return;
    lastRead.current = key;
    api.post(`/social/threads/${selectedId}/read`, { messageId: latestId }).then(() => setThreads(values => values.map(thread => thread.id === selectedId ? { ...thread, unread: 0 } : thread))).catch(() => { if (lastRead.current === key) lastRead.current = ''; });
  }, [selectedId, latestId, atBottom, tab, visibility]);
  const choose = threadId => { setParams({ thread: threadId }); setNewOpen(false); };
  const refreshClick = () => { setError(''); refresh().catch(() => setError('Could not refresh conversations.')); if (!socket?.connected) socket?.connect(); };
  const sendTyping = value => {
    if (!selectedId || !socket?.connected || (value && Date.now() - typingSent.current < 1500)) return;
    typingSent.current = value ? Date.now() : 0; socket.emit('social:typing', { threadId: selectedId, active: value });
  };
  const send = async event => {
    event.preventDefault();
    if ((!text.trim() && !image) || sending || !active || imageBusy) return;
    const threadId = selectedId;
    if (!pendingSend.current || pendingSend.current.text !== text.trim() || pendingSend.current.image !== image || pendingSend.current.threadId !== threadId) pendingSend.current = { text: text.trim(), image, threadId, clientId: crypto.randomUUID() };
    const draft = pendingSend.current;
    setSending(true); setError(''); sendTyping(false);
    try {
      const { data } = await api.post(`/social/threads/${threadId}/messages`, { text: draft.text, ...(image ? { image } : {}), clientId: draft.clientId }, { timeout: 45000 });
      if (activeId.current === threadId) { setMessages(values => uniqueMessages([...values, data.message])); setText(''); setImage(''); setAtBottom(true); composer.current?.focus(); }
      pendingSend.current = null; await refresh();
    } catch (e) { setError(e.response?.data?.message || 'Message not confirmed. Your draft is kept; retry to send it once.'); }
    finally { setSending(false); }
  };
  const older = async () => {
    const threadId = selectedId, height = log.current?.scrollHeight || 0, position = log.current?.scrollTop || 0; setHistoryBusy(true);
    try { const { data } = await api.get(`/social/threads/${threadId}/messages`, { params: { before: messages[0]?._id } }); if (activeId.current === threadId) { setMessages(values => uniqueMessages([...data.messages, ...values])); setHasMore(data.hasMore); setAtBottom(false); requestAnimationFrame(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight - height + position; }); } }
    catch { setError('Could not load older messages.'); } finally { setHistoryBusy(false); }
  };
  const inviteResponse = async (invitation, accept) => {
    try { const { data } = await api.post(`/social/invites/${invitation.id}/respond`, { accept }); await refresh(); if (data.threadId) choose(data.threadId); }
    catch (e) { setError(e.response?.data?.message || 'Could not respond to invitation.'); }
  };
  const createRoom = async event => {
    event.preventDefault();
    if (roomLock.current) return;
    roomLock.current = true; setCreatingRoom(true); setError('');
    const title = roomTitle.trim();
    if (!roomDraft.current || roomDraft.current.title !== title) roomDraft.current = { title, clientId: crypto.randomUUID() };
    try {
      const { data } = await api.post('/social/rooms', roomDraft.current);
      await refresh(); setRoomTitle(''); roomDraft.current = null;
      if (currentMode.current === 'room') choose(data.thread.id);
    } catch (e) { setError(e.response?.data?.message || 'Could not confirm the room. Retry to open it without creating a duplicate.'); }
    finally { roomLock.current = false; setCreatingRoom(false); }
  };
  const typingNames = active?.members.filter(person => person.id !== userId && typing[person.id] > Date.now()).map(person => person.name) || [];
  return <div className={`aura-page social-page ${active ? 'has-conversation' : ''}`}>
    <PageHeader title={mode === 'room' ? 'Study Rooms' : 'AURA Live Chat'} description={mode === 'room' ? 'Study together with shared notes, tasks and focus sessions.' : 'Connect with people on AURA. Your conversations stay between participants.'}>
      <button aria-label="Refresh conversations" className="page-back" onClick={refreshClick}><RefreshCw className="h-4 w-4" /></button>
    </PageHeader>
    <div className="social-toolbar flex justify-between gap-3 items-center flex-wrap"><nav aria-label="Social features" className="flex rounded-2xl bg-white/50 p-1 gap-1"><Link className={`rounded-xl px-4 py-2.5 text-sm inline-flex items-center gap-2 ${mode === 'dm' ? 'bg-white text-aura-deep-purple shadow-sm' : 'text-aura-text-secondary'}`} to="/chat"><MessageCircle className="h-4 w-4" />Chats</Link><Link className={`rounded-xl px-4 py-2.5 text-sm inline-flex items-center gap-2 ${mode === 'room' ? 'bg-white text-aura-deep-purple shadow-sm' : 'text-aura-text-secondary'}`} to="/study-rooms"><Users className="h-4 w-4" />Study Rooms</Link></nav><p role="status" className="text-xs text-aura-text-secondary flex gap-2 items-center"><span className={`h-2 w-2 rounded-full ${status === 'live' ? 'bg-emerald-500' : 'bg-amber-400'}`} />{status === 'live' ? 'Live connection' : 'Connecting · Refresh to retry'}</p></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 text-red-700 p-3 text-sm">{error}</p>}
    <div className={`social-workspace ${active ? 'has-active' : ''}`}>
      <aside aria-label="Your conversations" className="social-list glass-card rounded-3xl p-4 space-y-4">
        <button className="w-full rounded-xl btn-gradient-purple text-white px-4 py-3 text-sm inline-flex items-center justify-center gap-2" aria-expanded={newOpen} onClick={() => setNewOpen(value => !value)}><Plus className="h-4 w-4" />{mode === 'room' ? 'New study room' : 'New message'}</button>
        {newOpen && (mode === 'dm' ? <SocialUserSearch onPick={async person => { const { data } = await api.post('/social/direct', { userId: person.id }); await refresh(); choose(data.thread.id); }} /> : <form onSubmit={createRoom} className="space-y-2"><input aria-label="Study room name" value={roomTitle} onChange={e => setRoomTitle(e.target.value)} disabled={creatingRoom} required maxLength={80} placeholder="Room name" className="glass-input rounded-xl p-3 text-sm w-full" /><button disabled={creatingRoom} className="rounded-xl bg-aura-lavender/40 px-4 py-2 text-sm w-full disabled:opacity-50">{creatingRoom ? 'Creating…' : 'Create room'}</button></form>)}
        {mode === 'room' && invites.length > 0 && <section aria-label="Room invitations" className="space-y-3"><h2 className="text-xs font-semibold text-aura-text-secondary">INVITATIONS</h2>{invites.map(invitation => <div key={invitation.id} className="rounded-xl bg-aura-lavender/25 p-3 space-y-2"><p className="font-semibold text-sm break-words">{invitation.title}</p><p className="text-xs">From {invitation.from.name}</p><div className="flex flex-wrap gap-2"><button className="text-xs rounded-lg bg-white px-3 py-2" onClick={() => inviteResponse(invitation, true)}>Accept</button><button className="text-xs px-3 py-2" onClick={() => inviteResponse(invitation, false)}>Decline</button></div></div>)}</section>}
        {loading && <p role="status" className="text-sm text-aura-text-secondary">Loading conversations…</p>}
        {!loading && !threads.some(thread => thread.kind === mode) && <p className="text-sm text-aura-text-secondary leading-relaxed">{mode === 'room' ? 'Create a room or accept an invitation to start studying together.' : 'Find someone by their AURA name to start a private conversation.'}</p>}
        <div className="space-y-2">{threads.filter(thread => thread.kind === mode).map(thread => <button key={thread.id} onClick={() => choose(thread.id)} aria-current={active?.id === thread.id ? 'true' : undefined} className={`w-full flex gap-3 items-center text-left rounded-2xl p-3 ${active?.id === thread.id ? 'bg-aura-lavender/45' : 'hover:bg-white/70'}`}><span className="h-10 w-10 rounded-2xl bg-white/80 flex shrink-0 items-center justify-center text-aura-primary-purple">{mode === 'room' ? <Users className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{titleFor(thread, userId)}</span><span className="block text-xs text-aura-text-secondary mt-1">{mode === 'room' ? `${thread.members.length} members` : thread.members.find(person => person.id !== userId)?.online ? 'Online' : 'Offline'}</span></span>{thread.unread > 0 && <span aria-label={`${thread.unread} unread messages`} className="rounded-full bg-aura-primary-purple text-white text-xs px-2 py-1">{thread.unread > 99 ? '99+' : thread.unread}</span>}</button>)}</div>
      </aside>
      <section aria-label="Active conversation" className="social-main glass-card rounded-3xl">
        {!active ? <div className="m-auto p-8 text-center space-y-3"><MessageCircle className="h-10 w-10 mx-auto text-aura-primary-purple" /><h2 className="text-lg font-semibold">{mode === 'room' ? 'Make space to learn together' : 'Your next conversation starts here'}</h2><p className="text-sm text-aura-text-secondary">{mode === 'room' ? 'Choose a room to chat, share notes and start a focus session.' : 'Select a chat or find a registered AURA user.'}</p></div> : <>
          <header className="social-chat-header"><button aria-label="Back to conversation list" className="p-2 lg:hidden" onClick={() => setParams({})}><ArrowLeft className="h-5 w-5" /></button><div className="min-w-0 flex-1"><h2 className="font-semibold truncate">{titleFor(active, userId)}</h2><p className="text-xs text-aura-text-secondary mt-1">{mode === 'room' ? `${active.members.length} study partners` : peer?.online ? 'Online' : 'Offline'}</p></div>{mode === 'dm' && <button className="text-xs px-3 py-2 rounded-xl bg-white/70" onClick={async () => { if (!active.blockedByMe && !window.confirm(`Block messages from ${peer?.name}?`)) return; try { await api.post('/social/blocks', { userId: peer.id, blocked: !active.blockedByMe }); await refresh(); } catch (e) { setError(e.response?.data?.message || 'Could not update block setting.'); } }}>{active.blockedByMe ? 'Unblock' : 'Block'}</button>}</header>
          {mode === 'room' && <nav aria-label="Study room tools" className="social-room-tools flex gap-1 px-3 pb-3 border-b border-white/70">{['Chat', 'Notes', 'Tasks', 'Session', 'People'].map(name => <button aria-pressed={tab === name} className={`rounded-xl px-3 py-2 text-xs sm:text-sm ${tab === name ? 'bg-aura-lavender/50 text-aura-deep-purple' : 'text-aura-text-secondary'}`} key={name} onClick={() => setTab(name)}>{name}</button>)}</nav>}
          {tab !== 'Chat' ? <StudyPanel key={active.id} thread={active} userId={userId} tab={tab} onRemoved={() => { setParams({}); refreshClick(); }} /> : <>
            <div ref={log} role="log" aria-label="Chat messages" aria-live="polite" className="social-message-log" onScroll={() => { const el = log.current; if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80); }}>
              {hasMore && <button disabled={historyBusy} className="mx-auto block rounded-xl bg-white/70 px-4 py-2 text-xs" onClick={older}>Load older messages</button>}
              {historyBusy && <p role="status" className="text-center text-xs text-aura-text-secondary">Loading history…</p>}
              {!messages.length && !historyBusy && <p className="text-sm text-center text-aura-text-secondary my-8">Say hello to start the conversation.</p>}
              {messages.map(message => {
                const own = String(message.sender) === userId;
                const read = own && mode === 'dm' && active.readBy?.[peer?.id] && message._id <= active.readBy[peer.id];
                return <article key={message._id} data-message-id={message._id} className={`social-message ${own ? 'own' : ''}`}>
                  {mode === 'room' && !own && <p className="text-xs font-semibold text-aura-deep-purple mb-2">{active.members.find(person => person.id === String(message.sender))?.name || 'Former member'}</p>}
                  {message.image?.id && <PrivateChatImage id={message.image.id} />}
                  {message.text && <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">{message.text}</p>}
                  <p className="mt-2 flex justify-end items-center gap-1 text-[10px] text-aura-text-secondary"><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>{own && <span aria-label={read ? 'Read' : 'Sent'} className={`inline-flex gap-1 items-center ${read ? 'text-violet-700' : ''}`}>{read && <CheckCheck className="h-3 w-3" />}{read ? 'Read' : 'Sent'}</span>}</p>
                </article>;
              })}
            </div>
            <div className="px-4 min-h-6 text-xs text-aura-text-secondary" role="status">{typingNames.length ? `${typingNames.join(', ')} typing…` : ''}</div>
            {!atBottom && latestId && <button type="button" className="mx-auto mb-2 rounded-full bg-aura-lavender/60 px-4 py-2 text-xs text-aura-deep-purple" onClick={() => setAtBottom(true)}>Jump to latest</button>}
            <form onSubmit={send} className="social-composer">
              {image && <div className="relative w-fit mb-3"><img src={image} alt="Image ready to send" className="h-20 max-w-full rounded-xl" /><button type="button" aria-label="Remove attached image" onClick={() => setImage('')} className="absolute -right-2 -top-2 p-1 rounded-full bg-white shadow"><X className="h-4 w-4" /></button></div>}
              <div className="flex items-end gap-2"><label className={`p-3 rounded-xl hover:bg-white/80 text-aura-primary-purple ${sending || imageBusy || active.blockedByMe ? 'opacity-40' : 'cursor-pointer'}`}><ImagePlus className="h-5 w-5" /><input aria-label="Share image" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={sending || imageBusy || active.blockedByMe} onChange={async event => { const file = event.target.files?.[0]; event.target.value = ''; if (!file) return; const epoch = ++imageEpoch.current; setImageBusy(true); setError(''); try { const output = await prepareChatImage(file); if (imageEpoch.current === epoch) setImage(output); } catch (e) { setError(e.message); } finally { setImageBusy(false); } }} /></label>
                <textarea ref={composer} aria-label="Message your study partners" placeholder={active.blockedByMe ? 'Unblock to send messages' : 'Write a message…'} value={text} onChange={event => { setText(event.target.value); sendTyping(Boolean(event.target.value)); }} onBlur={() => sendTyping(false)} maxLength={4000} rows={2} disabled={sending || active.blockedByMe} className="min-w-0 flex-1 resize-none rounded-2xl bg-white/80 p-3 text-sm outline-none" onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(event); } }} />
                <button aria-label="Send private message" type="submit" disabled={sending || imageBusy || active.blockedByMe || (!text.trim() && !image)} className="p-3 rounded-xl btn-gradient-purple text-white disabled:opacity-40"><Send className="h-5 w-5" /></button>
              </div>
              {imageBusy && <p role="status" className="text-xs mt-2">Preparing image…</p>}
              {sending && <p role="status" className="text-xs mt-2">Sending…</p>}
            </form>
          </>}
        </>}
      </section>
    </div>
  </div>;
}
