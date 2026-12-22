import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';

const MAX_RECORDING_MS = 30000;
const FORMATS = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

const release = (session) => {
  clearTimeout(session.timer);
  session.stream?.getTracks().forEach((track) => track.stop());
};

const micError = (name) => {
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone access is blocked. Allow it in your browser or open AURA in a browser that can access your mic.';
  }
  if (name === 'NotFoundError') return 'No microphone found. Connect a microphone and try again.';
  if (name === 'NotReadableError') return 'The microphone could not be opened. Close other apps using it and try again.';
  return 'Could not start recording. Please try again.';
};

export const useVoiceRecording = ({ onTranscript, language }) => {
  const active = useRef(null);
  const callback = useRef(onTranscript);
  callback.current = onTranscript;
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const supported = Boolean(globalThis.isSecureContext && globalThis.navigator?.mediaDevices?.getUserMedia && globalThis.MediaRecorder);

  const cancelSession = useCallback(() => {
    const session = active.current;
    if (!session) return;
    active.current = null;
    session.request.abort();
    if (session.recorder?.state === 'recording') session.recorder.stop();
    release(session);
  }, []);

  useEffect(() => cancelSession, [cancelSession]);

  const cancel = useCallback(() => {
    cancelSession();
    setPhase('idle');
    setError('');
  }, [cancelSession]);

  const finish = () => {
    const session = active.current;
    if (session?.recorder?.state !== 'recording') return;
    clearTimeout(session.timer);
    setPhase('transcribing');
    session.recorder.stop();
    release(session);
  };

  const start = async () => {
    if (active.current || !supported) return;
    const session = { request: new AbortController() };
    active.current = session;
    setError('');
    setPhase('requesting');
    try {
      session.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (active.current !== session) {
        release(session);
        return;
      }
      const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
      const recorder = new MediaRecorder(session.stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64000 });
      session.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (active.current !== session) return;
        cancel();
        setError('The recording was interrupted. Please try again.');
      };
      recorder.onstop = async () => {
        release(session);
        if (active.current !== session) return;
        setPhase('transcribing');
        try {
          const type = (recorder.mimeType || chunks[0]?.type || '').split(';')[0];
          const audio = new Blob(chunks, { type });
          if (!audio.size) {
            setError('No audio was recorded. Please try again.');
            return;
          }
          const { data } = await api.post('/ai/transcribe', audio, {
            headers: { 'Content-Type': type },
            params: language && language !== 'en-US' ? { language: language.split('-')[0].toLowerCase() } : undefined,
            signal: session.request.signal,
            timeout: 35000,
          });
          if (active.current === session) callback.current(data.text);
        } catch (err) {
          if (active.current === session) setError(err.response?.data?.message || 'Voice transcription failed. Please try again.');
        } finally {
          if (active.current === session) {
            active.current = null;
            setPhase('idle');
          }
        }
      };
      recorder.start();
      session.timer = setTimeout(finish, MAX_RECORDING_MS);
      setPhase('recording');
    } catch (err) {
      release(session);
      if (active.current !== session) return;
      active.current = null;
      setPhase('idle');
      setError(micError(err.name));
    }
  };

  return { supported, phase, error, start, finish, cancel };
};
