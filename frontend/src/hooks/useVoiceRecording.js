import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribeRecording } from '../services/localVoice';

const MAX_RECORDING_MS = 30000;
const PAUSE_AFTER_SPEECH_MS = 1900;
const SPEECH_LEVEL = 0.012;
const FORMATS = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

const release = (session) => {
  clearTimeout(session.timer);
  clearInterval(session.levelTimer);
  if (session.audioContext && session.audioContext.state !== 'closed') {
    session.audioContext.close().catch(() => {});
  }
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
  const [hasSignal, setHasSignal] = useState(false);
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
    setHasSignal(false);
  }, [cancelSession]);

  const finish = () => {
    const session = active.current;
    if (session?.recorder?.state !== 'recording') return;
    clearTimeout(session.timer);
    setPhase('transcribing');
    clearInterval(session.levelTimer);
    session.recorder.stop();
  };

  const monitorSpeech = (session) => {
    const context = session.audioContext;
    if (!context || context.state === 'closed') return;
    try {
      const source = context.createMediaStreamSource(session.stream);
      const analyser = context.createAnalyser();
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let audibleFrames = 0;
      let lastSound = 0;
      session.levelTimer = setInterval(() => {
        if (context.state !== 'running' || session.recorder.state !== 'recording') return;
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
        if (rms >= SPEECH_LEVEL) {
          lastSound = performance.now();
          if (++audibleFrames === 3) setHasSignal(true);
        } else if (audibleFrames >= 3 && performance.now() - lastSound >= PAUSE_AFTER_SPEECH_MS) {
          finish();
        }
      }, 100);
    } catch {
      // Manual finish and the recording limit still work without a level meter.
    }
  };

  const start = async () => {
    if (active.current || !supported) return;
    const session = { request: new AbortController() };
    active.current = session;
    setError('');
    setProgress(null);
    setHasSignal(false);
    setPhase('requesting');
    try {
      try {
        if (globalThis.AudioContext) {
          session.audioContext = new AudioContext();
          session.audioContext.resume().catch(() => {});
        }
      } catch {
        // Some browsers can record even when Web Audio is unavailable.
      }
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
      monitorSpeech(session);
      setPhase('recording');
    } catch (err) {
      release(session);
      if (active.current !== session) return;
      active.current = null;
      setPhase('idle');
      setError(micError(err.name));
    }
  };

  return { supported, phase, error, progress, hasSignal, start, finish, cancel };
};
