import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribeRecording } from '../services/localVoice';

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
  const [progress, setProgress] = useState(null);
  const supported = Boolean(globalThis.isSecureContext && globalThis.navigator?.mediaDevices?.getUserMedia
    && globalThis.MediaRecorder && globalThis.OfflineAudioContext && globalThis.Worker);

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
    setProgress(null);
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
    setProgress(null);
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
          const text = await transcribeRecording(audio, language, session.request.signal, setProgress);
          if (active.current !== session) return;
          if (text) callback.current(text);
          else setError('No speech was detected. Speak clearly and try again.');
        } catch {
          if (active.current === session) setError('Voice transcription failed. Check your connection for the first voice model download and try again.');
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

  return { supported, phase, error, progress, start, finish, cancel };
};
