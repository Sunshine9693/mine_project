import { env, pipeline, RawAudio, Tensor } from '@huggingface/transformers';
import { pickSpeechLanguage } from './voiceLanguage.js';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = globalThis.crossOriginIsolated
  ? Math.min(4, globalThis.navigator?.hardwareConcurrency || 1)
  : 1;

let transcription;
const speechModels = new Map();
let queue = Promise.resolve();

const loadTranscription = () => {
  transcription ??= pipeline('automatic-speech-recognition', 'Xenova/whisper-base', {
    revision: '64da57285918e20ea79ea5c88eed7197933abaa8',
    dtype: 'q4',
    device: 'wasm',
  }).catch((error) => { transcription = null; throw error; });
  return transcription;
};

const loadSpeech = (language) => {
  if (!speechModels.has(language)) {
    // Meta MMS voice weights are CC BY-NC 4.0 and are used by this personal project.
    const [model, revision] = language === 'hi'
      ? ['Xenova/mms-tts-hin', '3fc18cc9d5ce10023fb0d22e8339e318fdcae9d9']
      : ['Xenova/mms-tts-eng', '3f8955a2adbd6487ce57420620d4916de22b9dac'];
    speechModels.set(language, pipeline('text-to-speech', model, {
      revision, dtype: 'q8', device: 'wasm',
    }).catch((error) => { speechModels.delete(language); throw error; }));
  }
  return speechModels.get(language);
};

const processRequest = async (data) => {
  try {
    if (data.mode === 'warm-transcribe') {
      await loadTranscription();
      self.postMessage({ id: data.id, result: true });
      return;
    }
    if (data.mode === 'warm-speak') {
      await loadSpeech(data.language);
      self.postMessage({ id: data.id, result: true });
      return;
    }
    if (data.mode === 'transcribe') {
      const transcribe = await loadTranscription();
      const { input_features } = await transcribe.processor(data.samples);
      const config = transcribe.model.generation_config;
      // The pinned runtime accepts cached encoder outputs during generation.
      // Reuse them for language detection and transcription instead of encoding twice.
      const { encoder_outputs } = await transcribe.model._prepare_encoder_decoder_kwargs_for_generation({
        model_inputs: { input_features }, generation_config: config,
      });
      let language = data.language;
      if (!language) {
        const decoderStart = new Tensor('int64', BigInt64Array.of(BigInt(config.decoder_start_token_id)), [1, 1]);
        const { logits } = await transcribe.model({ encoder_outputs, decoder_input_ids: decoderStart });
        language = pickSpeechLanguage(logits.data, config.lang_to_id);
      }
      const tokens = await transcribe.model.generate({
        inputs: input_features, encoder_outputs, task: 'transcribe', language,
      });
      const [text] = transcribe.tokenizer.batch_decode(tokens, { skip_special_tokens: true });
      self.postMessage({ id: data.id, result: { text: text.trim(), language } });
      return;
    }
    const synthesize = await loadSpeech(data.language);
    const audio = await synthesize(data.text);
    self.postMessage({ id: data.id, result: new RawAudio(audio.audio, audio.sampling_rate).toBlob() });
  } catch (error) {
    console.warn('[AURA voice model]', error.message);
    self.postMessage({ id: data.id, failed: true });
  }
};

// Model sessions are retained for subsequent turns. Process requests sequentially per worker.
self.onmessage = ({ data }) => { queue = queue.then(() => processRequest(data)); };
