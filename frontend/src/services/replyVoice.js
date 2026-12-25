// Web Speech exposes names/locales, but no standard gender field.
const FEMALE_NAMES = /\b(zira|heera|hazel|samantha|karen|moira|tessa|susan|victoria|aria|jenny|sonia|michelle|ana|emma|natasha|libby|clara|ava|allison|swara|kalpana|aditi|lekha|female)\b|Google US English|Google हिन्दी|Google Hindi/i;
export const replyLanguage = (text) => /\p{Script=Devanagari}/u.test(text) ? 'hi' : 'en';
export const isFemaleVoice = (voice) => FEMALE_NAMES.test(voice?.name || '');
export const getReplyVoice = (text, voices, preferredVoice = null) => {
  const language = replyLanguage(text);
  const matches = (voice) => voice?.lang?.toLowerCase().split(/[-_]/)[0] === language && isFemaleVoice(voice);
  const voice = matches(preferredVoice) ? preferredVoice
    : voices.find((item) => matches(item) && item.localService)
      || voices.find(matches) || null;
  return { lang: voice?.lang || (language === 'hi' ? 'hi-IN' : 'en-US'), voice };
};
