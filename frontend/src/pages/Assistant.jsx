import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Volume2, VolumeX, SlidersHorizontal } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import VoiceOrb from '../components/VoiceOrb';
import VoiceControls from '../components/VoiceControls';
import Toast from '../components/Toast';
import api from '../services/api';
import { useVoiceRecording } from '../hooks/useVoiceRecording';
import { useTextToSpeech } from '../hooks/useTextToSpeech';
import ChatInput from '../components/ChatInput';
import InformationResult from '../components/InformationResult';
import LocalReplyAudio from '../components/LocalReplyAudio';
import { useAuth } from '../context/AuthContext';
import { sendAssistantRequest } from '../services/assistantClient';

const Assistant = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const chatInputRef = useRef(null);
  const messageLogRef = useRef(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get('conversation');
  const loadedIdRef = useRef(null);
  const [isLoadingConversation, setIsLoadingConversation] = useState(Boolean(requestedId));
  const [orbState, setOrbState] = useState('idle');
  const [speechText, setSpeechText] = useState("I'm AURA, here to help you think clearly and move fast.");
  const [toastMessage, setToastMessage] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState([]);
  const [activeAction, setActiveAction] = useState(null);
  useEffect(() => {
    const log = messageLogRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages.length]);
  const sendingRef = useRef(false);
  const [voiceDraft, setVoiceDraft] = useState('');
  const { supported, phase, error: recordingError, progress, hasSignal, start, finish, cancel } = useVoiceRecording({
    onTranscript: setVoiceDraft,
    language: user?.assistantSettings?.recognitionLanguage,
  });
  const isListening = phase === 'recording';
  const voiceBusy = phase !== 'idle';

  const {
    voices,
    selectedVoice,
    setVoice,
    rate,
    setRate,
    pitch,
    setPitch,
    volume,
    setVolume,
    autoSpeak,
    isSpeaking,
    playbackError,
    setAutoSpeak,
    speak,
    stop,
  } = useTextToSpeech({ userId: user?._id, settings: user?.assistantSettings });

  const currentStateLabel = useMemo(() => {
    if (isListening) return 'listening';
    if (isSpeaking) return 'speaking';
    if (voiceBusy || isSending) return 'thinking';
    return orbState;
  }, [isListening, isSpeaking, voiceBusy, isSending, orbState]);

  useEffect(() => {
    const requestedConversationId = requestedId;
    if (!requestedConversationId || loadedIdRef.current === requestedConversationId) return;
    let cancelled = false;
    cancel();
    setVoiceDraft('');
    setIsLoadingConversation(true);
    setConversationId(null);
    setActiveAction(null);

    const loadConversation = async () => {
      try {
        const { data } = await api.get(`/conversations/${requestedConversationId}`);
        if (cancelled) return;
        const loadedMessages = data.conversation?.messages || [];
        setConversationId(requestedConversationId);
        loadedIdRef.current = requestedConversationId;
        setMessages(loadedMessages);
        const lastAssistantMessage = [...loadedMessages].reverse().find((item) => item.role === 'assistant');
        if (lastAssistantMessage) setSpeechText(lastAssistantMessage.content);
      } catch (err) {
        if (cancelled) return;
        setOrbState('error');
        setSpeechText(err.response?.data?.message || 'Unable to reopen this conversation.');
      } finally {
        if (!cancelled) setIsLoadingConversation(false);
      }
    };

    loadConversation();
    return () => { cancelled = true; };
  }, [requestedId, cancel]);

  const conversationReady = !isLoadingConversation && (!requestedId || conversationId === requestedId);
  const acceptConversation = (id) => {
    if (!id) return;
    loadedIdRef.current = id;
    setConversationId(id);
    setSearchParams({ conversation: id }, { replace: true });
  };

  const sendMessageToAI = async (nextText, inputType = 'TEXT') => {
    const trimmed = String(nextText || '').trim();
    if (!trimmed || sendingRef.current || !conversationReady || voiceBusy) {
      return;
    }

    sendingRef.current = true;
    setIsSending(true);
    setOrbState('thinking');
    stop();
    setActiveAction(null);
    setSpeechText(trimmed);
    setMessages((previous) => [...previous, { role: 'user', content: trimmed }]);

    try {
      const data = await sendAssistantRequest(api, {
        message: trimmed,
        conversationId,
        inputType,
      }, { onConversation: acceptConversation });

      const nextConversationId = data.conversationId || conversationId;
      if (nextConversationId) {
        acceptConversation(nextConversationId);
      }

      setOrbState('idle');
      setSpeechText(data.response || 'I am here to help.');
      setActiveAction(data.action || null);
      setMessages((previous) => [...previous, { role: 'assistant', content: data.response || 'I am here to help.' }]);

      if (soundEnabled && autoSpeak && data.response) {
        speak(data.response);
      }

      setToastMessage(data.action ? 'Request completed' : 'Response received');
      return true;
    } catch (err) {
      console.error('[AURA Assistant Chat Error]:', err);
      setOrbState('error');
      setSpeechText(err.response?.data?.message || 'AURA could not process that request. Please try again.');
      setToastMessage('AI request failed');
      setMessages((previous) => previous.slice(0, -1));
      return false;
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const handleToggleMic = () => {
    if (isSending || !conversationReady) return;
    if (isListening) {
      finish();
      return;
    }
    if (phase !== 'idle') return;
    stop();
    setVoiceDraft('');
    start();
  };

  const latestReply = messages.findLast((message) => message.role === 'assistant')?.content;
  const playLatestReply = () => {
    if (isSpeaking) stop();
    else speak(latestReply);
  };

  const handleToggleChat = () => {
    chatInputRef.current?.focus();
    chatInputRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  const handleClear = () => {
    if (isSending || isLoadingConversation) return;
    const clearConversation = async () => {
      stop();
      cancel();
      setVoiceDraft('');
      loadedIdRef.current = null;
      setSearchParams({}, { replace: true });
      setConversationId(null);
      setMessages([]);
      setActiveAction(null);
      setOrbState('idle');
      setSpeechText('New conversation. Ask me anything.');
      setToastMessage('Previous conversation saved in history');
    };

    clearConversation();
  };

  return (
    <div className="assistant-page flex-1 flex flex-col items-center gap-4 min-h-0 py-2 max-w-2xl mx-auto w-full">
      <div className="w-full flex items-center justify-between px-2">
        <motion.button
          whileHover={{ scale: 1.05, x: -2 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => navigate('/dashboard')}
          aria-label="Back to dashboard"
          className="p-3 rounded-full glass-card text-aura-text-secondary hover:text-aura-primary-purple border border-white/70 shadow-sm focus:outline-none"
        >
          <ArrowLeft className="w-5 h-5" />
        </motion.button>

        <h2 className="text-base font-semibold tracking-wide text-aura-text-primary">
          AURA
        </h2>

        <div className="flex items-center gap-2">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => { if (soundEnabled) stop(); setSoundEnabled(!soundEnabled); }}
              aria-label={soundEnabled ? 'Mute AURA' : 'Unmute AURA'}
            className="p-3 rounded-full glass-card text-aura-text-secondary hover:text-aura-primary-purple border border-white/70 shadow-sm focus:outline-none"
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setSettingsOpen((prev) => !prev)}
              aria-label="Open voice settings"
            className="p-3 rounded-full glass-card text-aura-text-secondary hover:text-aura-primary-purple border border-white/70 shadow-sm focus:outline-none"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </motion.button>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center w-full px-1 min-h-0">
          <div className="assistant-orb"><VoiceOrb state={currentStateLabel} size="md" /></div>

        {messages.length > 0 && (
          <div ref={messageLogRef} role="log" aria-label="Conversation messages" aria-live="polite" className="mt-4 w-full max-w-lg max-h-56 overflow-y-auto space-y-2 px-1">
            {messages.map((message, index) => (
              <div
                key={`${message.createdAt || 'message'}-${index}`}
                className={`rounded-2xl px-4 py-2 text-sm whitespace-pre-wrap break-words leading-relaxed ${message.role === 'user' ? 'ml-4 bg-aura-lavender/40 text-aura-text-primary' : 'mr-4 glass-card text-aura-text-secondary border border-white/50'}`}
              >
                {message.content}
              </div>
            ))}
          </div>
        )}

        {(!messages.length || isSending || orbState === 'error') && <div role="status" className="mt-4 w-full max-w-lg flex items-center justify-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={speechText}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.4 }}
              className="glass-card rounded-[26px] p-6 text-center text-sm md:text-base text-aura-text-secondary leading-relaxed border border-white/60 shadow-[0_10px_35px_rgba(120,80,160,0.04)] w-full"
            >
              {speechText}
            </motion.div>
          </AnimatePresence>
        </div>}
        {activeAction && <div className="mt-4 w-full max-w-lg"><InformationResult action={activeAction} /></div>}
      </div>

      {settingsOpen && (
        <div className="w-full max-w-lg mb-4 p-4 glass-card rounded-[24px] border border-white/60">
          <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-aura-text-muted">
            Voice Settings
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-aura-text-secondary mb-2">
                Voice
              </label>
              <select
                aria-label="Speech voice"
                value={selectedVoice?.name || ''}
                onChange={(event) => setVoice(event.target.value)}
                className="w-full rounded-2xl border border-white/60 bg-white/45 px-3 py-2.5 text-sm text-aura-text-primary outline-none"
              >
                <option value="">Automatic (match reply language)</option>
                {voices.map((voice) => (
                  <option key={voice.name} value={voice.name}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <label className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-aura-text-secondary">
                Speed
                <input type="range" min="0.5" max="1.8" step="0.1" value={rate} onChange={(event) => setRate(Number(event.target.value))} className="mt-2 w-full" />
              </label>

              <label className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-aura-text-secondary">
                Pitch
                <input type="range" min="0.5" max="2" step="0.1" value={pitch} onChange={(event) => setPitch(Number(event.target.value))} className="mt-2 w-full" />
              </label>

              <label className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-aura-text-secondary">
                Volume
                <input type="range" min="0" max="1" step="0.1" value={volume} onChange={(event) => setVolume(Number(event.target.value))} className="mt-2 w-full" />
              </label>
            </div>

            <label className="flex items-center justify-between rounded-2xl border border-white/60 bg-white/30 px-3 py-2 text-xs text-aura-text-primary">
              <span>Auto-speak</span>
              <input type="checkbox" checked={autoSpeak} onChange={(event) => setAutoSpeak(event.target.checked)} className="h-4 w-4 accent-aura-primary-purple" />
            </label>
          </div>
        </div>
      )}

      {!supported && (
        <div className="mb-4 w-full max-w-lg rounded-[24px] border border-red-200 bg-red-50/80 px-4 py-3 text-center text-xs text-red-600">
          Voice recognition is not supported in this browser. You can still type your message.
        </div>
      )}

      {recordingError && <p role="alert" className="text-sm text-red-700">{recordingError}</p>}
      {playbackError && <p role="alert" className="text-sm text-red-700">{playbackError}</p>}

      <div className="w-full shrink-0 pb-1">
        {isLoadingConversation && <p role="status" className="text-center text-sm">Loading conversation…</p>}
        {voiceBusy && <div className="mb-3 flex flex-wrap items-center justify-center gap-3 rounded-2xl glass-card px-3 py-3 text-sm">
          <p role="status">{phase === 'requesting' ? 'Waiting for microphone access…' : isListening ? (hasSignal ? 'Recording. Mic signal detected.' : 'Recording. Speak now.') : 'Transcribing recording… The first use may take longer.'}</p>
          {isListening && <button type="button" onClick={finish} className="btn-gradient-purple rounded-xl px-3 py-2 font-medium text-white">Finish recording</button>}
          {phase === 'transcribing' && progress !== null && progress < 100 && <span className="text-xs">Downloading model… {progress}%</span>}
          <button type="button" onClick={cancel} className="underline">Cancel recording</button>
        </div>}
        {voiceDraft && !voiceBusy && <form className="mb-3 space-y-2 rounded-2xl glass-card p-3" onSubmit={async (event) => {
          event.preventDefault();
          if (await sendMessageToAI(voiceDraft, 'VOICE')) setVoiceDraft('');
        }}>
          <label className="block text-sm">Review voice message
            <textarea className="mt-1 w-full rounded-xl bg-white/70 p-2" value={voiceDraft} onChange={(event) => setVoiceDraft(event.target.value)} disabled={isSending} maxLength={8000} />
          </label>
          <button type="submit" className="btn-gradient-purple rounded-xl px-3 py-2 text-sm text-white" disabled={isSending || !voiceDraft.trim() || !conversationReady}>Send voice message</button>
          <button type="button" className="ml-3 text-sm underline" disabled={isSending} onClick={() => setVoiceDraft('')}>Discard</button>
        </form>}
        {latestReply && <div className="mb-2 text-center"><button type="button" className="text-sm underline" disabled={!soundEnabled || voiceBusy || isSending} onClick={playLatestReply}>{isSpeaking ? 'Stop reading' : 'Read latest reply aloud'}</button></div>}
        {playbackError && latestReply && soundEnabled && !voiceBusy && !isSending && <LocalReplyAudio key={latestReply} reply={latestReply} rate={rate} volume={volume} />}
        {supported && !voiceBusy && !voiceDraft && !messages.length && <p className="mb-2 text-center text-xs text-aura-text-secondary">Tap the mic and speak. Pause when you’re done or tap Finish recording. The first use downloads a transcription model.</p>}
        <ChatInput ref={chatInputRef} disabled={isSending || voiceBusy || !conversationReady} micDisabled={!supported} onSend={sendMessageToAI} onMicClick={handleToggleMic} />
        <VoiceControls
          disabled={isSending || !conversationReady || !supported || (voiceBusy && !isListening)}
          resetDisabled={isSending || isLoadingConversation || voiceBusy}
          isListening={isListening}
          onToggleMic={handleToggleMic}
          onToggleChat={handleToggleChat}
          onClear={handleClear}
        />
      </div>

      {toastMessage && (
        <Toast
          message={toastMessage}
          type="info"
          onClose={() => setToastMessage('')}
        />
      )}
    </div>
  );
};

export default Assistant;
