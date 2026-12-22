import { env, pipeline, RawAudio, Tensor } from '@huggingface/transformers';
import { pickSpeechLanguage } from './voiceLanguage.js';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

self.onmessage = async ({ data }) => {
  try {
    if (data.mode === 'transcribe') {
      const transcribe = await pipeline('automatic-speech-recognition', 'Xenova/whisper-base', {
        revision: '64da57285918e20ea79ea5c88eed7197933abaa8',
        dtype: 'q4',
        device: 'wasm',
      });
      let language = data.language;
      if (!language) {
        const { input_features } = await transcribe.processor(data.samples);
        const config = transcribe.model.generation_config;
        const decoderStart = new Tensor('int64', BigInt64Array.of(BigInt(config.decoder_start_token_id)), [1, 1]);
        const { logits } = await transcribe.model({ input_features, decoder_input_ids: decoderStart });
        language = pickSpeechLanguage(logits.data, config.lang_to_id);
      }
      const { text } = await transcribe(data.samples, {
        task: 'transcribe',
        language,
      });
      self.postMessage({ result: { text: text.trim(), language } });
      return;
    }
    // Meta MMS voice weights are CC BY-NC 4.0 and are used by this personal project.
    const [model, revision] = data.language === 'hi'
      ? ['Xenova/mms-tts-hin', '3fc18cc9d5ce10023fb0d22e8339e318fdcae9d9']
      : ['Xenova/mms-tts-eng', '3f8955a2adbd6487ce57420620d4916de22b9dac'];
    const synthesize = await pipeline('text-to-speech', model, {
      revision, dtype: 'q8', device: 'wasm',
    });
    const audio = await synthesize(data.text);
    self.postMessage({ result: new RawAudio(audio.audio, audio.sampling_rate).toBlob() });
  } catch (error) {
    console.warn('[AURA voice model]', error.message);
    self.postMessage({ failed: true });
  }
};
