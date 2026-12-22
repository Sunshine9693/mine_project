import { env, pipeline, RawAudio } from '@huggingface/transformers';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

const reportDownload = ({ status, file, progress }) => {
  if (status === 'progress' && file?.endsWith('.onnx')) {
    self.postMessage({ progress: Math.round(progress) });
  }
};

self.onmessage = async ({ data }) => {
  try {
    if (data.mode === 'transcribe') {
      const transcribe = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        revision: '5332fcc35e32a33b86612b9a57a89be7906102b1',
        dtype: 'q8',
        device: 'wasm',
        progress_callback: reportDownload,
      });
      const { text } = await transcribe(data.samples, {
        task: 'transcribe',
        ...(data.language ? { language: data.language } : {}),
      });
      self.postMessage({ result: text.trim() });
      return;
    }
    // Meta MMS voice weights are CC BY-NC 4.0 and are used by this personal project.
    const [model, revision] = data.language === 'hi'
      ? ['Xenova/mms-tts-hin', '3fc18cc9d5ce10023fb0d22e8339e318fdcae9d9']
      : ['Xenova/mms-tts-eng', '3f8955a2adbd6487ce57420620d4916de22b9dac'];
    const synthesize = await pipeline('text-to-speech', model, {
      revision, dtype: 'q8', device: 'wasm', progress_callback: reportDownload,
    });
    const audio = await synthesize(data.text);
    self.postMessage({ result: new RawAudio(audio.audio, audio.sampling_rate).toBlob() });
  } catch (error) {
    console.warn('[AURA voice model]', error.message);
    self.postMessage({ failed: true });
  }
};
