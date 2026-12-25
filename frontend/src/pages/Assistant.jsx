import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Volume2, VolumeX, SlidersHorizontal, X, Headphones, Globe2, History, Sparkles, ScanEye } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import VoiceOrb from '../components/VoiceOrb';
import VoiceControls from '../components/VoiceControls';
import Toast from '../components/Toast';
import api, { streamVoiceChat } from '../services/api';
import { createSpeechChunks } from '../services/assistantStream.js';
import { useVoiceRecording } from '../hooks/useVoiceRecording';
import { useTextToSpeech } from '../hooks/useTextToSpeech';
import ChatInput from '../components/ChatInput';
import InformationResult from '../components/InformationResult';
import { useAuth } from '../context/AuthContext';
import { sendAssistantRequest } from '../services/assistantClient';
import { warmTranscription, releaseVoiceEngines } from '../services/localVoice';
import { hasBrowserRecognition, englishLocale } from '../services/englishRecognition.js';
import { isFemaleVoice } from '../services/replyVoice.js';
import AttachmentPicker from '../components/AttachmentPicker';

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
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState([]);
  const [activeAction, setActiveAction] = useState(null);
  const [pendingFiles, setPendingFiles] = useState([]), [contextFiles, setContextFiles] = useState([]);
  const [uploading, setUploading] = useState(false), [webSearch, setWebSearch] = useState(false), [usePastChats, setUsePastChats] = useState(false);
  const [recognitionLanguage, setRecognitionLanguage] = useState(() => englishLocale(user?.assistantSettings?.recognitionLanguage));
  const [handsFree, setHandsFree] = useState(false), [resumeAfterReply, setResumeAfterReply] = useState(false);
  const voiceEpoch = useRef(0);
  const mounted = useRef(false);
  const handsFreeRef = useRef(false); handsFreeRef.current = handsFree;
  useEffect(() => {
    const log = messageLogRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages.length]);
  const sendingRef = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const request = new AbortController();
    if (!hasBrowserRecognition()) warmTranscription(request.signal).catch(() => {});
    return () => { mounted.current = false; voiceEpoch.current++; handsFreeRef.current = false; request.abort(); releaseVoiceEngines(); };
  }, []);
  const { supported, phase, error: recordingError, liveTranscript, start, cancel } = useVoiceRecording({
    onTranscript: ({ text, language }) => {
      prepareReplyVoice(language);
      sendMessageToAI(text, 'VOICE', language);
    },
    language: recognitionLanguage,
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
    isPreparingAudio,
    preparePlayback,
    prepareReplyVoice,
    setAutoSpeak,
    speak,
    enqueueSpeech,
    stop,
  } = useTextToSpeech({ userId: user?._id, settings: user?.assistantSettings });

  const stopHandsFree = () => {
    voiceEpoch.current++; setHandsFree(false); setResumeAfterReply(false); cancel(); stop();
  };
  useEffect(() => {
    if (!handsFree || !resumeAfterReply || isSending || voiceBusy || isSpeaking || isPreparingAudio) return;
    if (playbackError || recordingError) { setHandsFree(false); setResumeAfterReply(false); return; }
    const timer = setTimeout(() => { setResumeAfterReply(false); start(); }, 350);
    return () => clearTimeout(timer);
  }, [handsFree, resumeAfterReply, isSending, voiceBusy, isSpeaking, isPreparingAudio, playbackError, recordingError, start]);
  useEffect(() => {
    if (handsFree && (playbackError || recordingError)) { setHandsFree(false); setResumeAfterReply(false); cancel(); }
  }, [handsFree, playbackError, recordingError, cancel]);

  const currentStateLabel = useMemo(() => {
    if (isListening) return 'listening';
    if (isSpeaking) return 'speaking';
    if (voiceBusy || isSending || isPreparingAudio) return 'thinking';
    return orbState;
  }, [isListening, isSpeaking, voiceBusy, isSending, isPreparingAudio, orbState]);

  useEffect(() => {
    const requestedConversationId = requestedId;
    if (!requestedConversationId || loadedIdRef.current === requestedConversationId) return;
    setHandsFree(false); setResumeAfterReply(false); voiceEpoch.current++;
    let cancelled = false;
    cancel();
    setIsLoadingConversation(true);
    setConversationId(null);
    setActiveAction(null);

    const loadConversation = async () => {
      try {
        const { data } = await api.get(`/conversations/${requestedConversationId}`);
        if (cancelled) return;
        const loadedMessages = data.conversation?.messages || [];
        const available = new Set((data.conversation?.attachmentIds || []).map(String));
        setContextFiles([...new Map(loadedMessages.flatMap((item) => item.attachments || []).filter((item) => available.has(item.id)).map((item) => [item.id, item])).values()]);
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

  const sendMessageToAI = async (nextText, inputType = 'TEXT', voiceLanguage = recognitionLanguage === 'hi-IN' ? 'hi' : 'en') => {
    const trimmed = String(nextText || '').trim() || (pendingFiles.length ? 'Please explain the attached files.' : '');
    if (!trimmed || uploading || sendingRef.current || !conversationReady || (voiceBusy && inputType !== 'VOICE')) {
      return;
    }

    sendingRef.current = true;
    const epoch = voiceEpoch.current;
    setResumeAfterReply(false);
    setIsSending(true);
    setOrbState('thinking');
    stop();
    setActiveAction(null);
    setSpeechText(trimmed);
    const sentFiles = [...pendingFiles];
    let streamed = '', spoken = false;
    const chunks = createSpeechChunks((sentence) => {
      if (soundEnabledRef.current && epoch === voiceEpoch.current && !/\p{Script=Arabic}/u.test(sentence)) { enqueueSpeech(sentence); spoken = true; }
    });
    setMessages((previous) => [...previous, { role: 'user', content: trimmed, attachments: sentFiles }]);

    try {
      const data = await sendAssistantRequest(api, {
        message: trimmed,
        conversationId,
        inputType,
        attachmentIds: sentFiles.map((file) => file.id), webSearch, usePastChats,
        ...(inputType === 'VOICE' ? { voiceLanguage } : {}),
      }, { onConversation: acceptConversation, streamRequest: streamVoiceChat, onDelta: (text) => {
        if (!mounted.current || epoch !== voiceEpoch.current) return;
        streamed += text; setSpeechText(streamed);
        chunks.push(text);
      } });
      if (!mounted.current) return false;
      if (streamed) chunks.finish();

      const nextConversationId = data.conversationId || conversationId;
      if (nextConversationId) {
        acceptConversation(nextConversationId);
      }

      setOrbState('idle');
      setSpeechText(data.response || 'I am here to help.');
      setActiveAction(data.action || null);
      setPendingFiles([]); setContextFiles(data.attachments || []);
      setMessages((previous) => [
        ...previous.slice(0, -1),
        { role: 'user', content: data.transcript || trimmed, attachments: sentFiles },
        { role: 'assistant', content: data.response || 'I am here to help.', sources: data.sources || [], contextUsed: data.contextUsed || [], contextWarning: data.contextWarning },
      ]);

      if (soundEnabledRef.current && (inputType === 'VOICE' || autoSpeak) && data.response && epoch === voiceEpoch.current) {
        if (!spoken) speak(data.response);
      }
      if (inputType === 'VOICE' && handsFreeRef.current && epoch === voiceEpoch.current) setResumeAfterReply(true);

      setToastMessage(data.action ? 'Request completed' : 'Response received');
      return true;
    } catch (err) {
      if (!mounted.current) return false;
      stop();
      console.error('[AURA Assistant Chat Error]:', err);
      setOrbState('error');
      setSpeechText(err.response?.data?.message || 'AURA could not process that request. Please try again.');
      setToastMessage('AI request failed');
      setMessages((previous) => previous.slice(0, -1));
      setHandsFree(false); setResumeAfterReply(false);
      return false;
    } finally {
      sendingRef.current = false;
      if (mounted.current) setIsSending(false);
    }
  };

  const handleToggleMic = () => {
    if (handsFree) { stopHandsFree(); return; }
    if (isSending || !conversationReady) return;
    if (isListening) {
      cancel();
      return;
    }
    if (phase !== 'idle') return;
    stop();
    preparePlayback();
    prepareReplyVoice(recognitionLanguage);
    start();
  };

  const latestReply = messages.findLast((message) => message.role === 'assistant')?.content;
  const playLatestReply = () => {
    preparePlayback();
    speak(latestReply);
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
      setHandsFree(false); setResumeAfterReply(false); voiceEpoch.current++;
      loadedIdRef.current = null;
      setSearchParams({}, { replace: true });
      setConversationId(null);
      setMessages([]);
      setPendingFiles([]); setContextFiles([]);
      setActiveAction(null);
      setOrbState('idle');
      setSpeechText('New conversation. Ask me anything.');
      setToastMessage('Previous conversation saved in history');
    };

    clearConversation();
  };

  return (
    <div className="assistant-page flex-1 flex flex-col items-center gap-4 min-h-fit py-2 max-w-2xl mx-auto w-full" onPointerDownCapture={preparePlayback}>
      <div className="w-full shrink-0 flex items-center justify-between px-2">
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
            onClick={() => { if (soundEnabled) { if (handsFree) stopHandsFree(); else stop(); } setSoundEnabled(!soundEnabled); }}
              aria-label={soundEnabled ? 'Mute AURA' : 'Unmute AURA'}
            className="p-3 rounded-full glass-card text-aura-text-secondary hover:text-aura-primary-purple border border-white/70 shadow-sm focus:outline-none"
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setSettingsOpen((prev) => !prev)}
            aria-label="Assistant settings"
            aria-expanded={settingsOpen}
            aria-controls="assistant-settings"
            className="p-3 rounded-full glass-card text-aura-text-secondary hover:text-aura-primary-purple border border-white/70 shadow-sm focus:outline-none"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </motion.button>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center w-full px-1 min-h-fit">
          <div className={`assistant-orb ${messages.length ? 'hidden lg:block' : ''}`}><VoiceOrb state={currentStateLabel} size="md" /></div>

        {messages.length > 0 && (
          <div ref={messageLogRef} role="log" aria-label="Conversation messages" aria-live="polite" className="mt-4 w-full max-w-lg min-h-40 shrink-0 max-h-56 overflow-y-auto space-y-2 px-1">
            {messages.map((message, index) => (
              <div
                key={`${message.createdAt || 'message'}-${index}`}
                className={`rounded-2xl px-4 py-2 text-sm whitespace-pre-wrap break-words leading-relaxed ${message.role === 'user' ? 'ml-4 bg-aura-lavender/40 text-aura-text-primary' : 'mr-4 glass-card text-aura-text-secondary border border-white/50'}`}
              >
                {message.content}
                {!!message.attachments?.length && <p className="mt-2 text-xs opacity-70">Files: {message.attachments.map((file) => file.name).join(', ')}</p>}
                {!!message.sources?.length && <div className="mt-3 flex gap-2 flex-wrap">{message.sources.map((source, i) => <a className="text-xs underline" href={source.url} key={source.url} target="_blank" rel="noopener noreferrer">[{i+1}] {source.title}</a>)}</div>}
                {!!message.contextUsed?.length && <div className="mt-2 text-xs">Past context: {message.contextUsed.map((item) => <Link className="underline mr-2" key={item.id} to={`/assistant?conversation=${item.id}`}>{item.title}</Link>)}</div>}
                {message.contextWarning && <p className="mt-2 text-xs">{message.contextWarning}</p>}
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
        <section id="assistant-settings" aria-label="Assistant settings" className="w-full p-5 glass-card rounded-[24px] border border-white/60">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Assistant settings</h3>
            <button type="button" aria-label="Close settings" onClick={() => setSettingsOpen(false)} className="rounded-full p-2 hover:bg-aura-lavender/30"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 mb-5">
            <label className="flex items-center gap-3 rounded-2xl bg-white/50 p-3 text-sm"><Globe2 className="h-4 w-4 shrink-0 text-aura-primary-purple" /><span className="flex-1">Search the web<span className="block text-xs text-aura-text-secondary">Answers with online sources</span></span><input type="checkbox" checked={webSearch} disabled={isSending} onChange={(e) => setWebSearch(e.target.checked)} className="h-4 w-4 accent-aura-primary-purple" /></label>
            <label className="flex items-center gap-3 rounded-2xl bg-white/50 p-3 text-sm"><History className="h-4 w-4 shrink-0 text-aura-primary-purple" /><span className="flex-1">Use past chats<span className="block text-xs text-aura-text-secondary">{user?.memoryEnabled === false ? 'Enable memory to use this' : 'Context from your latest 50 chats'}</span></span><input type="checkbox" checked={usePastChats} disabled={isSending || user?.memoryEnabled === false} onChange={(e) => setUsePastChats(e.target.checked)} className="h-4 w-4 accent-aura-primary-purple" /></label>
          </div>
          <h4 className="mb-3 text-xs font-semibold text-aura-text-secondary">VOICE & PLAYBACK</h4>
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
                <option value="">Automatic female voice (match reply)</option>
                {voices.filter((voice) => /^(en|hi)[-_]/i.test(voice.lang) && isFemaleVoice(voice)).map((voice) => (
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
              <span>Read typed replies aloud</span>
              <input type="checkbox" checked={autoSpeak} onChange={(event) => setAutoSpeak(event.target.checked)} className="h-4 w-4 accent-aura-primary-purple" />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 border-t border-aura-lavender/30 pt-4 text-xs text-aura-text-secondary">
            <Link to="/memory" className="inline-flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-aura-lavender/30"><Sparkles className="h-4 w-4" />Memory & files</Link>
            <Link to="/vision" className="inline-flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-aura-lavender/30"><ScanEye className="h-4 w-4" />AURA Vision</Link>
          </div>
        </section>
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
        {(voiceBusy || isPreparingAudio) && <p role="status" className="mb-2 text-center text-sm">
          {phase === 'requesting' ? 'Waiting for microphone access…'
            : isListening ? (liveTranscript || (recognitionLanguage === 'hi-IN' ? 'हिंदी में सुन रही हूँ…' : 'Listening in English…'))
              : isPreparingAudio ? 'Getting the voice reply ready…' : 'Understanding…'}
        </p>}
        {playbackError && latestReply && soundEnabled && !voiceBusy && !isSending && (
          <button type="button" className="mb-2 w-full text-center text-sm underline" onClick={playLatestReply}>Play reply</button>
        )}
        {supported && !voiceBusy && !messages.length && <p className="mb-4 text-center text-xs text-aura-text-secondary">Type a message or tap the mic. AURA replies aloud.</p>}
        <div className="rounded-[26px] border border-white/80 bg-white/40 p-2 sm:p-3 shadow-[0_8px_32px_rgba(120,80,160,0.04)]">
          <div className="flex gap-1 items-start justify-between mb-2 text-xs">
            <div className="min-w-0 flex-1"><AttachmentPicker compact pending={pendingFiles} onPending={setPendingFiles} contextFiles={contextFiles} disabled={uploading || isSending || voiceBusy || !conversationReady} onBusy={setUploading} onError={setToastMessage} /></div>
            <button type="button" onClick={() => setSettingsOpen((prev) => !prev)} aria-expanded={settingsOpen} aria-controls="assistant-settings" className="inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-aura-text-secondary hover:bg-aura-lavender/30"><SlidersHorizontal className="h-4 w-4" />Options{(webSearch || usePastChats) && <span aria-label="Custom context enabled" className="h-1.5 w-1.5 rounded-full bg-aura-primary-purple" />}</button>
          </div>
          {uploading && <p role="status" className="mb-2 px-3 text-xs">Reading and uploading files…</p>}
          <ChatInput showMic={false} ref={chatInputRef} canSendEmpty={pendingFiles.length > 0} disabled={uploading || isSending || voiceBusy || !conversationReady} micDisabled={!supported} onSend={sendMessageToAI} onMicClick={handleToggleMic} />
          <div className="mt-3 flex gap-2 items-center justify-between flex-wrap text-xs px-1">
            <select aria-label="Voice conversation language" value={recognitionLanguage} disabled={handsFree || voiceBusy || isSending} className="min-w-0 max-w-full bg-transparent rounded-xl px-2 py-2 text-aura-text-secondary" onChange={(e) => setRecognitionLanguage(e.target.value)}><option value="en-IN">English (India)</option><option value="en-US">English (US)</option><option value="hi-IN">हिंदी</option></select>
            <button type="button" aria-pressed={handsFree} className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 disabled:opacity-50 ${handsFree ? 'bg-aura-lavender/60 text-aura-primary-purple' : 'text-aura-text-secondary hover:bg-aura-lavender/30'}`} disabled={!handsFree && (uploading || isSending || voiceBusy || !supported || !conversationReady)} onClick={() => {
              if (handsFree) stopHandsFree();
              else { setHandsFree(true); setSoundEnabled(true); stop(); preparePlayback(); prepareReplyVoice(recognitionLanguage); start(); }
            }}><Headphones className="h-4 w-4" />{handsFree ? 'Stop hands-free' : 'Hands-free'}</button>
          </div>
          {handsFree && <p role="status" className="mt-2 px-3 text-xs text-aura-text-secondary">Hands-free is on. The mic restarts after each reply.</p>}
        </div>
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
