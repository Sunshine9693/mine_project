import { useEffect, useMemo, useRef, useState } from 'react';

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

export const getReplyVoice = (text, voices, preferredVoice = null) => {
  const language = /[\u0900-\u097f]/u.test(text) ? 'hi' : 'en';
  const matches = (voice) => voice?.lang?.toLowerCase().split('-')[0] === language;
  return {
    lang: language === 'hi' ? 'hi-IN' : 'en-US',
    voice: matches(preferredVoice) ? preferredVoice : voices.find((voice) => voice.default && matches(voice))
      || voices.find(matches) || null,
  };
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
  const [isPaused, setIsPaused] = useState(false);
  const [playbackError, setPlaybackError] = useState('');
  const utteranceRef = useRef(null);
  const startTimer = useRef(null);

  const selectedVoice = useMemo(
    () => voices.find((voice) => voice.name === selectedVoiceName) || null,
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

  useEffect(() => () => {
    clearTimeout(startTimer.current);
    if (!utteranceRef.current) return;
    utteranceRef.current = null;
    window.speechSynthesis?.cancel?.();
  }, []);

  const speak = (text) => {
    if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) {
      setPlaybackError('Read aloud is unavailable in this browser.');
      return false;
    }

    stop();

    const cleanText = toSpeechText(text);
    if (!cleanText) return false;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    const { voice, lang } = getReplyVoice(cleanText, window.speechSynthesis.getVoices(), selectedVoice);
    utterance.voice = voice;
    utterance.lang = voice?.lang || lang;
    utterance.rate = rate;
    utterance.pitch = pitch;
    utterance.volume = volume;
    utteranceRef.current = utterance;

    utterance.onstart = () => {
      if (utteranceRef.current !== utterance) return;
      clearTimeout(startTimer.current);
      setIsSpeaking(true);
      setIsPaused(false);
    };

    utterance.onend = () => {
      if (utteranceRef.current !== utterance) return;
      clearTimeout(startTimer.current);
      utteranceRef.current = null;
      setIsSpeaking(false);
      setIsPaused(false);
    };

    utterance.onpause = () => {
      setIsPaused(true);
    };

    utterance.onresume = () => {
      setIsPaused(false);
    };

    const playbackFailed = (message) => {
      if (utteranceRef.current !== utterance) return;
      stop();
      setPlaybackError(message);
    };
    utterance.onerror = ({ error }) => {
      playbackFailed(error === 'not-allowed'
        ? 'Tap “Read latest reply aloud” to allow playback.'
        : 'The browser could not play this reply. Check your speech voice and audio output, then try again.');
    };
    startTimer.current = setTimeout(() => playbackFailed('Playback did not start. Tap “Read latest reply aloud” to try again.'), 5000);
    try {
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
    } catch {
      playbackFailed('The browser could not start playback. Please try again.');
      return false;
    }
    return true;
  };

  const pause = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      setIsPaused(true);
    }
  };

  const resume = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
    }
  };

  const stop = () => {
    clearTimeout(startTimer.current);
    const hadUtterance = Boolean(utteranceRef.current);
    utteranceRef.current = null;
    if (hadUtterance) globalThis.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setIsPaused(false);
    setPlaybackError('');
  };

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
    isPaused,
    playbackError,
    speak,
    pause,
    resume,
    stop,
  };
};
