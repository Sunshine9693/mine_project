// Web Speech exposes names/locales, but no standard gender field.
const FEMALE_NAMES = /\b(zira|heera|hazel|samantha|karen|moira|tessa|susan|victoria|aria|jenny|sonia|michelle|ana|emma|natasha|libby|clara|ava|allison|swara|female)\b|Google US English/i;
export const isFemaleVoice = (voice) => FEMALE_NAMES.test(voice?.name || '');
export const getReplyVoice = (_text, voices, preferredVoice = null) => {
  const matches = (voice) => /^en[-_]/i.test(voice?.lang || '') && isFemaleVoice(voice);
  const voice = matches(preferredVoice) ? preferredVoice
    : voices.find((item) => matches(item) && item.localService)
      || voices.find(matches) || null;
  return { lang: voice?.lang || 'en-US', voice };
};
