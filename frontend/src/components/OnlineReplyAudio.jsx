import { useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { toSpeechText } from '../hooks/useTextToSpeech';

const OnlineReplyAudio = ({ reply, rate, volume }) => {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  const audioUrl = useRef('');
  const audio = useRef(null);
  useEffect(() => () => {
    request.current?.abort();
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
  }, []);

  useEffect(() => {
    if (!audio.current) return;
    audio.current.playbackRate = rate;
    audio.current.volume = volume;
  }, [rate, url, volume]);

  const prepareAudio = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/ai/speech', { text: toSpeechText(reply).slice(0, 4000) }, {
        responseType: 'blob',
        signal: controller.signal,
        timeout: 45000,
      });
      if (controller.signal.aborted) return;
      audioUrl.current = URL.createObjectURL(data);
      setUrl(audioUrl.current);
    } catch (err) {
      if (controller.signal.aborted) return;
      const result = await err.response?.data?.text?.().then(JSON.parse).catch(() => null);
      if (!controller.signal.aborted) setError(result?.message || 'Online playback is unavailable. Please try again.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return <div className="mb-2 flex flex-col items-center gap-1 text-sm">
    {url ? <audio ref={audio} src={url} controls aria-label="Assistant reply audio" onError={() => setError('The reply audio could not be played.')} /> : (
      <button type="button" className="underline" disabled={loading} onClick={prepareAudio}>
        {loading ? 'Preparing audio…' : 'Prepare online playback'}
      </button>
    )}
    <span className="text-xs text-aura-text-secondary">{url ? 'Press play to hear the reply.' : 'Sends this reply to OpenRouter for playback.'}</span>
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </div>;
};

export default OnlineReplyAudio;
