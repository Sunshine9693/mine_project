import { replyVoiceLanguage } from './voiceLanguage.js';

const engines = new Map();
let requestId = 0;

const runVoiceWorker = (payload, signal, transfer = []) => new Promise((resolve, reject) => {
  if (signal.aborted) {
    reject(signal.reason);
    return;
  }

  const key = payload.mode.includes('transcribe') ? 'transcribe' : `speak-${payload.language}`;
  let engine = engines.get(key);
  if (!engine) {
    const worker = new Worker(new URL('./voiceWorker.js', import.meta.url), { type: 'module' });
    engine = { worker, pending: new Map() };
    engines.set(key, engine);
    worker.onmessage = ({ data }) => {
      const request = engine.pending.get(data.id);
      if (!request) return;
      request.finish(data.failed ? new Error('The voice model could not process this request.') : null, data.result);
    };
    worker.onerror = () => {
      if (engines.get(key) === engine) discardEngine(key, new Error('The voice model could not load.'));
    };
    worker.onmessageerror = worker.onerror;
  }

  const id = ++requestId;
  const finish = (error, result) => {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
    engine.pending.delete(id);
    if (error) reject(error);
    else resolve(result);
  };
  const abort = () => discardEngine(key, signal.reason);
  const timeout = setTimeout(() => discardEngine(key, new Error('Voice processing timed out.')), 240000);
  signal.addEventListener('abort', abort, { once: true });
  engine.pending.set(id, { finish });
  try {
    engine.worker.postMessage({ ...payload, id }, transfer);
  } catch (error) {
    finish(error);
  }
});

const discardEngine = (key, error) => {
  const engine = engines.get(key);
  if (!engine) return;
  engines.delete(key);
  engine.worker.terminate();
  for (const request of [...engine.pending.values()]) request.finish(error);
};

export const releaseVoiceEngines = () => {
  for (const key of [...engines.keys()]) discardEngine(key, new DOMException('Voice session closed.', 'AbortError'));
};

export const warmTranscription = (signal) => runVoiceWorker({ mode: 'warm-transcribe' }, signal);
export const warmReplyVoice = (language, signal) => runVoiceWorker({ mode: 'warm-speak', language }, signal);

export const transcribeRecording = async (audio, language, signal) => {
  // Whisper expects mono PCM at 16 kHz. OfflineAudioContext decodes and resamples the clip.
  const context = new OfflineAudioContext(1, 1, 16000);
  const decoded = await context.decodeAudioData(await audio.arrayBuffer());
  const samples = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const channelData = decoded.getChannelData(channel);
    for (let index = 0; index < samples.length; index++) samples[index] += channelData[index] / decoded.numberOfChannels;
  }
  if (!samples.some((value) => Math.abs(value) >= 0.002)) return { text: '', language: null };
  const hint = language === 'en-US' ? '' : language?.split('-')[0].toLowerCase();
  return runVoiceWorker({ mode: 'transcribe', samples, language: /^[a-z]{2}$/.test(hint || '') ? hint : '' }, signal, [samples.buffer]);
};

export const synthesizeReply = (text, signal) => runVoiceWorker({
  mode: 'speak',
  text,
  language: replyVoiceLanguage(text),
}, signal);
