import React, { useRef } from 'react';
import api from '../services/api';
import { Paperclip } from 'lucide-react';

const readFile = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Could not read this file.')); reader.readAsDataURL(file);
});
export default function AttachmentPicker({ pending, onPending, contextFiles, disabled, onBusy, onError, compact = false }) {
  const input = useRef(null);
  const choose = async (event) => {
    const files = [...event.target.files]; event.target.value = '';
    if (files.length + pending.length > 3 || files.length + pending.length + contextFiles.length > 8) { onError('Choose at most 3 new files per message and 8 per conversation.'); return; }
    onBusy(true);
    let uploaded = [...pending];
    try {
      for (const file of files) {
        if (!file.size || file.size > 3 * 1024 * 1024) throw new Error('Each file must be between 1 byte and 3 MB.');
        const dataUrl = await readFile(file);
        const { data } = await api.post('/ai/attachments', { name: file.name, dataUrl }, { timeout: 60000 });
        uploaded = [...uploaded, data.attachment]; onPending(uploaded);
      }
    } catch (error) { onError(error.response?.data?.message || error.message || 'File upload failed.'); }
    finally { onBusy(false); }
  };
  return <div className="space-y-2 text-xs">
    <input ref={input} type="file" multiple className="hidden" aria-label="Upload images or documents" accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.log,.java,.c,.cpp,.sql" onChange={choose} />
    <button type="button" disabled={disabled} onClick={() => input.current?.click()} title="Images and documents · 3 MB/file · PDF up to 60 text pages" className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-aura-text-secondary hover:bg-aura-lavender/30 disabled:opacity-50"><Paperclip className="h-4 w-4" />{compact ? 'Attach' : 'Attach images / documents'}</button>
    {!compact && <span className="ml-2 text-aura-text-secondary">3 MB/file · PDF up to 60 text pages</span>}
    {!!contextFiles.length && <p className="text-aura-text-secondary">Conversation files: {contextFiles.map((file) => file.name).join(', ')}</p>}
    {!!pending.length && <div className="flex gap-2 flex-wrap">{pending.map((file) => <span key={file.id} className="rounded-xl bg-aura-lavender/40 px-3 py-2 break-all">{file.name}{file.pages ? ` · ${file.pages} page(s)` : ''}<button disabled={disabled} type="button" aria-label={`Remove ${file.name}`} className="ml-2 font-semibold" onClick={async () => { try { await api.delete(`/ai/attachments/${file.id}`); onPending(pending.filter((item) => item.id !== file.id)); } catch { onError('Could not remove this file.'); } }}>×</button></span>)}</div>}
  </div>;
}
