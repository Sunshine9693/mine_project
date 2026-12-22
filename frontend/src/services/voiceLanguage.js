const DEVANAGARI = /[\u0900-\u097f]/u;

export const pickSpeechLanguage = (scores, tokenIds) => {
  let bestLanguage = 'en';
  let bestScore = -Infinity;
  for (const [token, id] of Object.entries(tokenIds)) {
    if (scores[id] > bestScore) {
      bestScore = scores[id];
      bestLanguage = token.slice(2, -2);
    }
  }
  // Short Hindi and Urdu phrases share sounds. Prefer Hindi on a near tie in auto mode.
  const hindiScore = scores[tokenIds['<|hi|>']];
  return bestLanguage === 'ur' && bestScore - hindiScore < 1 ? 'hi' : bestLanguage;
};

export const replyVoiceLanguage = (text) => DEVANAGARI.test(text) ? 'hi' : 'en';
