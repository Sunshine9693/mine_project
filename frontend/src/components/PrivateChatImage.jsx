import React, { useEffect, useState } from 'react';
import api from '../services/api';

export default function PrivateChatImage({ id }) {
  const [url, setUrl] = useState(''), [error, setError] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); let blobUrl;
    setUrl(''); setError(false);
    api.get(`/social/images/${id}`, { responseType: 'blob', signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      blobUrl = URL.createObjectURL(data); setUrl(blobUrl);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [id, retry]);
  if (error) return <button type="button" onClick={() => setRetry(value => value + 1)} className="text-xs underline p-3">Image unavailable · Retry</button>;
  if (!url) return <p className="p-4 text-xs" role="status">Loading image…</p>;
  return <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open shared image"><img src={url} alt="Shared in this conversation" loading="lazy" className="max-h-72 max-w-full rounded-xl object-contain" /></a>;
}
