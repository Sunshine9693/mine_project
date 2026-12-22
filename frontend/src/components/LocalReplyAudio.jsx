import { useEffect, useRef, useState } from 'react';
import { synthesizeReply } from '../services/localVoice';
import { toSpeechText } from '../hooks/useTextToSpeech';

const LocalReplyAudio = ({ reply, rate, volume }) => {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(null);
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
    setProgress(null);
    try {
      const data = await synthesizeReply(toSpeechText(reply).slice(0, 1200), controller.signal, setProgress);
      if (controller.signal.aborted) return;
      audioUrl.current = URL.createObjectURL(data);
      setUrl(audioUrl.current);
    } catch {
      if (controller.signal.aborted) return;
      setError('Could not prepare audio. Check your connection for the first voice model download and try again.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return <div className="mb-2 flex flex-col items-center gap-1 text-sm">
    {url ? <audio ref={audio} src={url} controls aria-label="Assistant reply audio" onError={() => setError('The reply audio could not be played.')} /> : (
      <button type="button" className="underline" disabled={loading} onClick={prepareAudio}>
        {loading ? 'Preparing audio…' : 'Prepare playback'}
      </button>
    )}
    <span className="text-xs text-aura-text-secondary">{url ? 'Press play to hear the reply.' : loading && progress !== null && progress < 100 ? `Downloading voice model… ${progress}%` : 'The first use downloads a playback model.'}</span>
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </div>;
};

export default LocalReplyAudio;
