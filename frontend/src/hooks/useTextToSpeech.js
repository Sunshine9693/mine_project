import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { synthesizeReply, warmReplyVoice } from '../services/localVoice.js';
import { getReplyVoice, isFemaleVoice } from '../services/replyVoice.js';
export { getReplyVoice } from '../services/replyVoice.js';

const STORAGE_KEY = 'aura-voice-settings';

const defaultSettings = {
  voiceName: '',
  rate: 1,
  pitch: 1,
  volume: 1,
  autoSpeak: false,
};

const getStoredSettings = (storageKey, defaults) => {
  if (typeof window === 'undefined') {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(storageKey);
    return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
  } catch {
    return defaults;
  }
};

export const toSpeechText = (text) => String(text || '')
  .replace(/```[\s\S]*?```/g, 'Code block omitted.')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/https?:\/\/\S+/g, 'link')
  .replace(/^\s{0,3}#{1,6}\s*/gm, '')
  .replace(/[*_~]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

export const useTextToSpeech = ({ userId = 'guest', settings = {} } = {}) => {
  const storageKey = `${STORAGE_KEY}:${userId}`;
  const [initializedKey, setInitializedKey] = useState(null);
  const [voices, setVoices] = useState([]);
  const [selectedVoiceName, setSelectedVoiceName] = useState(defaultSettings.voiceName);
  const [rate, setRate] = useState(defaultSettings.rate);
  const [pitch, setPitch] = useState(defaultSettings.pitch);
  const [volume, setVolume] = useState(defaultSettings.volume);
  const [autoSpeak, setAutoSpeak] = useState(defaultSettings.autoSpeak);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPreparingAudio, setIsPreparingAudio] = useState(false);
  const [playbackError, setPlaybackError] = useState('');
  const utteranceRef = useRef(null);
  const startTimer = useRef(null);
  const audioContext = useRef(null);
  const audioRequest = useRef(null);
  const audioSource = useRef(null);
  const speechQueue = useRef([]);
  const playing = useRef(false);

  const selectedVoice = useMemo(
    () => getReplyVoice('', voices, voices.find((voice) => voice.name === selectedVoiceName)).voice,
    [selectedVoiceName, voices],
  );

  useEffect(() => {
    const saved = getStoredSettings(storageKey, {});
    setSelectedVoiceName(saved.voiceName || '');
    setRate(settings.speed ?? saved.rate ?? 1);
    setPitch(saved.pitch ?? 1);
    setVolume(saved.volume ?? 1);
    const currentPreference = settings.autoSpeak ?? false;
    setAutoSpeak(saved.profileAutoSpeak === currentPreference ? saved.autoSpeak ?? currentPreference : currentPreference);
    setInitializedKey(storageKey);
  }, [storageKey, settings.speed, settings.autoSpeak]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const syncVoices = () => {
      const nextVoices = window.speechSynthesis?.getVoices?.() || [];
      setVoices(nextVoices);

    };

    syncVoices();
    window.speechSynthesis?.addEventListener?.('voiceschanged', syncVoices);

    return () => {
      window.speechSynthesis?.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || initializedKey !== storageKey) {
      return;
    }

    try { window.localStorage.setItem(
      storageKey,
      JSON.stringify({
        voiceName: selectedVoiceName,
        rate,
        pitch,
        volume,
        autoSpeak,
        profileAutoSpeak: settings.autoSpeak ?? false,
      }),
    ); } catch { /* Playback still works when storage is unavailable. */ }
  }, [selectedVoiceName, rate, pitch, volume, autoSpeak, settings.autoSpeak, storageKey, initializedKey]);

  const interrupt = useCallback(() => {
    clearTimeout(startTimer.current);
    const utterance = utteranceRef.current;
    utteranceRef.current = null;
    if (utterance) globalThis.speechSynthesis?.cancel();
    audioRequest.current?.abort();
    audioRequest.current = null;
    if (audioSource.current) {
      const source = audioSource.current;
      audioSource.current = null;
      source.stop();
    }
  }, []);

  useEffect(() => () => {
    interrupt();
    const context = audioContext.current;
    audioContext.current = null;
    if (context && context.state !== 'closed') context.close().catch(() => {});
  }, [interrupt]);

  const preparePlayback = () => {
    if (!globalThis.AudioContext) return;
    try {
      const context = audioContext.current ??= new AudioContext();
      // Resume during the mic gesture so the later reply can play automatically.
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch {
      // Browser speech synthesis can still be available.
    }
  };

  const stop = () => {
    speechQueue.current = []; playing.current = false;
    interrupt();
    setIsSpeaking(false);
    setIsPreparingAudio(false);
    setPlaybackError('');
  };

  const finishSpeech = () => {
    clearTimeout(startTimer.current); utteranceRef.current = null;
    playing.current = false;
    setIsSpeaking(false); setIsPreparingAudio(false);
    const next = speechQueue.current.shift();
    if (next) { playing.current = true; playText(next); }
  };

  const prepareReplyVoice = (language = 'en') => {
    const target = language === 'hi' || language === 'hi-IN' ? 'hi' : 'en';
    const installed = globalThis.speechSynthesis?.getVoices() || [];
    if (globalThis.SpeechSynthesisUtterance && installed.some((voice) => voice.lang?.toLowerCase().startsWith(target) && isFemaleVoice(voice))) return;
    warmReplyVoice(target, new AbortController().signal).catch(() => {});
  };

  const speakLocally = async (text) => {
    const context = audioContext.current;
    if (!context || context.state !== 'running') {
      speechQueue.current = []; playing.current = false;
      setPlaybackError('Audio playback is blocked. Tap Play reply to try again.');
      return;
    }

    const request = new AbortController();
    audioRequest.current = request;
    setIsPreparingAudio(true);
    try {
      const audio = await synthesizeReply(text, request.signal);
      const buffer = await context.decodeAudioData(await audio.arrayBuffer());
      if (request.signal.aborted) return;
      if (context.state !== 'running') throw new Error('Audio output is suspended.');

      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      gain.gain.value = volume;
      source.connect(gain);
      gain.connect(context.destination);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (audioSource.current !== source) return;
        audioSource.current = null;
        finishSpeech();
      };
      source.start();
      audioSource.current = source;
      setIsSpeaking(true);
    } catch {
      if (!request.signal.aborted) { speechQueue.current = []; playing.current = false; setPlaybackError('Could not play the reply. Tap Play reply to try again.'); }
    } finally {
      if (audioRequest.current === request) {
        audioRequest.current = null;
        setIsPreparingAudio(false);
      }
    }
  };

  const playText = (text) => {
    const cleanText = toSpeechText(text);
    if (!cleanText) return;
    const synthesis = globalThis.speechSynthesis;
    const { voice, lang } = getReplyVoice(cleanText, synthesis?.getVoices() || [], selectedVoice);
    if (!voice || !globalThis.SpeechSynthesisUtterance) {
      speakLocally(cleanText);
      return;
    }

    let utterance;
    try {
      utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.voice = voice;
      utterance.lang = voice.lang || lang;
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.volume = volume;
    } catch {
      speakLocally(cleanText);
      return;
    }
    utteranceRef.current = utterance;
    setIsPreparingAudio(true);

    const playFallback = () => {
      if (utteranceRef.current !== utterance) return;
      interrupt();
      speakLocally(cleanText);
    };
    utterance.onstart = () => {
      if (utteranceRef.current !== utterance) return;
      clearTimeout(startTimer.current);
      setIsPreparingAudio(false);
      setIsSpeaking(true);
    };
    utterance.onend = () => {
      if (utteranceRef.current !== utterance) return;
      finishSpeech();
    };
    utterance.onerror = playFallback;
    startTimer.current = setTimeout(playFallback, 1800);
    try {
      if (synthesis.paused) synthesis.resume();
      synthesis.speak(utterance);
    } catch {
      playFallback();
    }
  };

  const enqueueSpeech = (text) => {
    const clean = toSpeechText(text);
    if (!clean) return;
    speechQueue.current.push(clean);
    if (!playing.current) { playing.current = true; playText(speechQueue.current.shift()); }
  };
  const speak = (text) => { stop(); enqueueSpeech(text); };

  return {
    voices,
    selectedVoice,
    setVoice: setSelectedVoiceName,
    rate,
    setRate,
    pitch,
    setPitch,
    volume,
    setVolume,
    autoSpeak,
    setAutoSpeak,
    isSpeaking,
    isPreparingAudio,
    playbackError,
    speak,
    enqueueSpeech,
    preparePlayback,
    prepareReplyVoice,
    stop,
  };
};
