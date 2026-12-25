import { env, pipeline, StyleTextToSpeech2Model, AutoTokenizer } from '@huggingface/transformers';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = globalThis.crossOriginIsolated
  ? Math.min(4, globalThis.navigator?.hardwareConcurrency || 1)
  : 1;

let transcription;
let femaleSpeech;
let hindiPhonemizer;
let queue = Promise.resolve();

const phonemizeHindi = async (text) => {
  hindiPhonemizer ??= (async () => {
    const [api, { default: wasm }, { default: hindi }, { default: english }] = await Promise.all([
      import('uccharan'), import('uccharan/uccharan.wasm?url'),
      import('uccharan/data/hi.ucd?url'), import('uccharan/data/en-us.ucd?url'),
    ]);
    await api.init({ wasm });
    const load = async (lang, url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Voice language data could not load.');
      await api.loadLanguage(lang, new Uint8Array(await response.arrayBuffer()));
    };
    await Promise.all([load('hi', hindi), load('en-us', english)]);
    return api;
  })().catch((error) => { hindiPhonemizer = null; throw error; });
  return (await hindiPhonemizer).phonemizeSync(text, { lang: 'hi', profile: 'kokoro' });
};

const loadTranscription = () => {
  transcription ??= pipeline('automatic-speech-recognition', 'Xenova/whisper-base', {
    revision: '64da57285918e20ea79ea5c88eed7197933abaa8',
    dtype: 'q4',
    device: 'wasm',
  }).catch((error) => { transcription = null; throw error; });
  return transcription;
};

const loadSpeech = () => {
  femaleSpeech ??= (async () => {
    const { KokoroTTS } = await import('kokoro-js');
    const modelId = 'onnx-community/Kokoro-82M-v1.0-ONNX';
    const revision = '1939ad2a8e416c0acfeecc08a694d14ef25f2231';
    const [model, tokenizer] = await Promise.all([
      StyleTextToSpeech2Model.from_pretrained(modelId, { revision, dtype: 'q8', device: 'wasm' }),
      AutoTokenizer.from_pretrained(modelId, { revision }),
    ]);
    return new KokoroTTS(model, tokenizer);
  })().catch((error) => { femaleSpeech = null; throw error; });
  return femaleSpeech;
};

const processRequest = async (data) => {
  try {
    if (data.mode === 'warm-transcribe') {
      await loadTranscription();
      self.postMessage({ id: data.id, result: true });
      return;
    }
    if (data.mode === 'warm-speak') {
      await loadSpeech();
      self.postMessage({ id: data.id, result: true });
      return;
    }
    if (data.mode === 'transcribe') {
      const transcribe = await loadTranscription();
      const language = data.language === 'hi' ? 'hi' : 'en';
      // An explicit language avoids accidental Urdu auto-detection.
      const { text } = await transcribe(data.samples, { task: 'transcribe', language });
      self.postMessage({ id: data.id, result: { text: text.trim(), language } });
      return;
    }
    const synthesize = await loadSpeech();
    let audio;
    if (data.language === 'hi') {
      const phonemes = await phonemizeHindi(data.text);
      const { input_ids } = synthesize.tokenizer(phonemes, { truncation: true });
      audio = await synthesize.generate_from_ids(input_ids, { voice: 'hf_alpha' });
    } else audio = await synthesize.generate(data.text, { voice: 'af_heart' });
    self.postMessage({ id: data.id, result: audio.toBlob() });
  } catch (error) {
    console.warn('[AURA voice model]', error.message);
    self.postMessage({ id: data.id, failed: true });
  }
};

// Model sessions are retained for subsequent turns. Process requests sequentially per worker.
self.onmessage = ({ data }) => { queue = queue.then(() => processRequest(data)); };
