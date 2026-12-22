const axios = require('axios');

const formats = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
};

exports.transcribe = async (req, res) => {
  const format = formats[req.get('content-type')?.split(';')[0].trim().toLowerCase()];
  if (!format) return res.status(415).json({ message: 'This recording format is not supported.' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) {
    return res.status(400).json({ message: 'No audio was recorded. Please try again.' });
  }
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) return res.status(503).json({ message: 'Voice transcription is not configured.' });

  try {
    const language = typeof req.query.language === 'string' && /^[a-z]{2}$/.test(req.query.language)
      ? req.query.language
      : undefined;
    const { data } = await axios.post('https://openrouter.ai/api/v1/audio/transcriptions', {
      model: process.env.OPENROUTER_TRANSCRIPTION_MODEL?.trim() || 'openai/whisper-large-v3',
      input_audio: { format, data: req.body.toString('base64') },
      ...(language ? { language } : {}),
    }, { headers: { Authorization: `Bearer ${key}` }, timeout: 25000 });
    const text = typeof data?.text === 'string' ? data.text.trim() : '';
    if (!text) return res.status(422).json({ message: 'No speech was detected. Speak clearly and try again.' });
    return res.json({ text: text.slice(0, 8000) });
  } catch (error) {
    const status = error.response?.status;
    console.warn('[AURA Transcription]', status || error.code || 'request failed');
    if (status === 400 || status === 415 || status === 422) {
      return res.status(422).json({ message: 'This recording could not be read. Please record again.' });
    }
    if (status === 429) return res.status(429).json({ message: 'Voice transcription is busy. Please try again shortly.' });
    return res.status(503).json({ message: 'Voice transcription is temporarily unavailable. You can still type your message.' });
  }
};

exports.readAloud = async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 4000) {
    return res.status(400).json({ message: 'Read aloud requires 1 to 4,000 characters.' });
  }
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) return res.status(503).json({ message: 'Online playback is not configured.' });

  try {
    const response = await axios.post('https://openrouter.ai/api/v1/audio/speech', {
      model: 'google/gemini-2.5-flash-tts',
      voice: 'Kore',
      input: text,
      response_format: 'wav',
    }, {
      headers: { Authorization: `Bearer ${key}` },
      responseType: 'arraybuffer',
      maxContentLength: 12 * 1024 * 1024,
      timeout: 40000,
    });
    const audio = Buffer.from(response.data);
    if (audio.length < 44 || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') {
      return res.status(502).json({ message: 'The voice service returned invalid audio.' });
    }
    return res.set('Cache-Control', 'no-store').type('audio/wav').send(audio);
  } catch (error) {
    const status = error.response?.status;
    console.warn('[AURA Read Aloud]', status || error.code || 'request failed');
    if (status === 429) return res.status(429).json({ message: 'Online playback is busy. Please try again shortly.' });
    return res.status(503).json({ message: 'Online playback is temporarily unavailable.' });
  }
};
