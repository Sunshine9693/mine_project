export const englishLocale = (locale) => /^(en-(US|GB|IN|AU|CA)|hi-IN)$/i.test(locale || '') ? locale : 'en-IN';
export const hasBrowserRecognition = () => Boolean(globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition);

// Keep the recorded clip as a fallback if the browser's recognition service fails.
// Only final results are sent: interim guesses must never execute an action.
export const startEnglishRecognition = ({ locale, onFinal, onUnavailable, onInterim = () => {} }) => {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!Recognition) return null;
  let recognition;
  try { recognition = new Recognition(); } catch { onUnavailable(); return null; }
  recognition.lang = englishLocale(locale);
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  let text = '';
  let settled = false;
  let timer;
  let resolve;
  const result = new Promise((done) => { resolve = done; });
  const settle = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolve(text);
  };
  recognition.onresult = (event) => {
    if (settled) return;
    text = Array.from(event.results).filter((item) => item.isFinal)
      .map((item) => item[0]?.transcript || '').join(' ').trim();
    onInterim(Array.from(event.results).map((item) => item[0]?.transcript || '').join(' ').trim());
    if (text) { settle(); onFinal(); }
  };
  recognition.onerror = () => { if (!settled) { settle(); onUnavailable(); } };
  recognition.onend = settle;
  try { recognition.start(); } catch { recognition.onerror(); }
  return {
    finish: () => {
      if (!settled) {
        timer = setTimeout(settle, 450);
        try { recognition.stop(); } catch { settle(); }
      }
      return result;
    },
    cancel: () => {
      recognition.onresult = recognition.onerror = recognition.onend = null;
      settle();
      try { recognition.abort(); } catch { /* Already stopped. */ }
    },
  };
};
