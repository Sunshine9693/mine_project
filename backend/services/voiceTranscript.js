// Repair the observed wake-name confusion only after a complete question.
// Do not remove conjunctions from notes, commands, or unfinished questions.
const normalizeVoiceTranscript = (text, language) => {
  const value = String(text || '').trim();
  if (language !== 'hi') return value;
  return value.replace(/((?:क्या\s+(?:है|हैं|था|थी)|कौन\s+(?:है|हैं)|कहाँ\s+है|कितने\s+बजे\s+हैं|कैसे\s+हो)[?।.!]?)\s+(?:और|ऑरा|ओरा|aura)[?।.!]*$/iu, '$1').trim();
};
module.exports = { normalizeVoiceTranscript };
