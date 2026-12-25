import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribeRecording, warmTranscription } from '../services/localVoice';
import { startEnglishRecognition } from '../services/englishRecognition.js';

const MAX_RECORDING_MS = 30000;
const PAUSE_AFTER_SPEECH_MS = 650;
const SPEECH_LEVEL = 0.006;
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
  const [liveTranscript, setLiveTranscript] = useState('');
  const supported = Boolean(globalThis.isSecureContext && globalThis.navigator?.mediaDevices?.getUserMedia
    && globalThis.MediaRecorder && globalThis.OfflineAudioContext && globalThis.Worker);

  const cancelSession = useCallback(() => {
    const session = active.current;
    if (!session) return;
    active.current = null;
    session.request.abort();
    session.recognition?.cancel();
    if (session.recorder?.state === 'recording') session.recorder.stop();
    release(session);
  }, []);

  useEffect(() => cancelSession, [cancelSession]);

  const cancel = useCallback(() => {
    cancelSession();
    setPhase('idle');
    setError('');
    setLiveTranscript('');
  }, [cancelSession]);

  const finish = () => {
    const session = active.current;
    if (session?.recorder?.state !== 'recording') return;
    clearTimeout(session.timer);
    setPhase('transcribing');
    clearInterval(session.levelTimer);
    session.nativeResult = session.recognition?.finish();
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
          audibleFrames++;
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
    setLiveTranscript('');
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
      session.stream = await navigator.mediaDevices.getUserMedia({ audio: {
        echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      } });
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
          const nativeText = await session.nativeResult;
          session.recognition?.cancel();
          if (!nativeText && !audio.size) {
            setError('No audio was recorded. Please try again.');
            return;
          }
          const speechLanguage = language === 'hi-IN' ? 'hi' : 'en';
          const transcript = nativeText ? { text: nativeText, language: speechLanguage }
            : await transcribeRecording(audio, speechLanguage, session.request.signal);
          if (active.current !== session) return;
          if (transcript.text) callback.current(transcript);
          else setError('No speech was detected. Speak clearly and try again.');
        } catch {
          if (active.current === session) setError('Voice transcription failed. Check your connection for the first voice model download and try again.');
        } finally {
          session.recognition?.cancel();
          if (active.current === session) {
            active.current = null;
            setPhase('idle');
          }
        }
      };
      recorder.start();
      session.recognition = startEnglishRecognition({
        locale: language,
        onFinal: finish,
        onUnavailable: () => warmTranscription(session.request.signal).catch(() => {}),
        onInterim: (text) => { if (active.current === session) setLiveTranscript(text); },
      });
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

  return { supported, phase, error, liveTranscript, start, cancel };
};
