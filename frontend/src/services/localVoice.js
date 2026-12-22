const runVoiceWorker = (payload, signal, onProgress, transfer = []) => new Promise((resolve, reject) => {
  if (signal.aborted) {
    reject(signal.reason);
    return;
  }
  const worker = new Worker(new URL('./voiceWorker.js', import.meta.url), { type: 'module' });
  const finish = (error, result) => {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
    worker.terminate();
    if (error) reject(error);
    else resolve(result);
  };
  const abort = () => finish(signal.reason);
  const failure = () => finish(new Error('The voice model could not load or process this request.'));
  const timeout = setTimeout(failure, 240000);
  signal.addEventListener('abort', abort, { once: true });
  worker.onmessage = ({ data }) => {
    if (Number.isFinite(data.progress)) onProgress?.(data.progress);
    else if (data.failed) failure();
    else finish(null, data.result);
  };
  worker.onerror = failure;
  worker.onmessageerror = failure;
  worker.postMessage(payload, transfer);
});

export const transcribeRecording = async (audio, language, signal, onProgress) => {
  // Whisper expects mono PCM at 16 kHz. OfflineAudioContext decodes and resamples the clip.
  const context = new OfflineAudioContext(1, 1, 16000);
  const decoded = await context.decodeAudioData(await audio.arrayBuffer());
  const samples = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const channelData = decoded.getChannelData(channel);
    for (let index = 0; index < samples.length; index++) samples[index] += channelData[index] / decoded.numberOfChannels;
  }
  if (!samples.some((value) => Math.abs(value) >= 0.002)) return '';
  const hint = language === 'en-US' ? '' : language?.split('-')[0].toLowerCase();
  return runVoiceWorker({ mode: 'transcribe', samples, language: /^[a-z]{2}$/.test(hint || '') ? hint : '' }, signal, onProgress, [samples.buffer]);
};

export const synthesizeReply = (text, signal, onProgress) => runVoiceWorker({
  mode: 'speak',
  text,
  language: /[\u0900-\u097f]/u.test(text) ? 'hi' : 'en',
}, signal, onProgress);
