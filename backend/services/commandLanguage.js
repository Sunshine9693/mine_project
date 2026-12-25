// Normalize command scaffolding only; never translate or rewrite note contents.
const normalizeCommand = (input = '') => {
  const text = String(input).trim().replace(/^please\s+/i, '').replace(/^कृपया\s+/u, '');
  const remember = text.match(/^(?:यह\s+)?याद\s+(?:रखो|रखना|रखिए)(?:\s+कि)?\s+(.+)$/u);
  if (remember) return `Remember that ${remember[1]}`;
  const separator = text.search(/[:：]/u);
  const prefix = separator >= 0 ? text.slice(0, separator) : text;
  const suffix = separator >= 0 ? text.slice(separator + 1).trim() : '';
  const create = /(?:बना|बनाओ|बनाना|लिख|सेव|जोड़|bana|banao|likh|save|add|create|make|write|take)/iu;
  const remove = /(?:मिटा|हटा|डिलीट|delete|remove|hata|mita)/iu;
  const list = /(?:दिखा|बताओ|सूची|dikha|dikhao|show|list)/iu;
  const noun = /(?:नोट(?:्स)?|notes?)/iu.test(prefix) ? 'note' : /(?:टास्क|कार्य|tasks?)/iu.test(prefix) ? 'task' : /(?:रिमाइंडर|reminders?)/iu.test(prefix) ? 'reminder' : null;
  if (noun && suffix && create.test(prefix) && prefix.length < 100) return `Create a ${noun}: ${suffix}`;
  const englishNote = text.match(/^(?:save|write|make)\s+(?:a\s+|new\s+)*note\s+(.+)$/i);
  if (englishNote) return `Create a note: ${englishNote[1]}`;
  const hindiCreate = text.match(/^(?:(?:एक|नया|नई|ek|naya|nayi)\s+)*(नोट|note|टास्क|task|कार्य)\s+(?:सेव|save|बनाओ|बना|लिखो|लिख|जोड़ो|banao|bana|likho|likh)(?:\s+(?:करो|कर|दो|karo|kar|do))?\s*[:：\-]?\s*(.+)$/iu);
  if (hindiCreate) return `Create a ${/नोट|note/iu.test(hindiCreate[1]) ? 'note' : 'task'}: ${hindiCreate[2]}`;
  if (noun && list.test(prefix) && /^(?:मेरे|मेरी|सभी|mere|meri|show|list|दिखा)/iu.test(text)) return `Show my ${noun}s`;
  if (noun && suffix && remove.test(prefix)) return `Delete my ${suffix} ${noun}`;
  if (/(?:याद\s+दिला|yaad\s+dila|reminder\s+(?:laga|set|bana))/iu.test(text)) {
    return 'Remind me ' + text.replace(/^(?:मुझे|mujhe)\s+/iu, '').replace(/(?:याद\s+दिलाना|याद\s+दिलाओ|याद\s+दिला\s+दो|yaad\s+dilana|yaad\s+dilao|reminder\s+(?:laga|set|bana)(?:\s+(?:do|karo))?)\s*[:：]?/giu, '').trim();
  }
  return text;
};

const isUnsupportedActionRequest = (text) => {
  const objects = /(?:\b(?:notes?|tasks?|reminders?|email|message|appointment|alarm)\b|नोट|टास्क|कार्य|रिमाइंडर|अलार्म|ईमेल)/iu;
  const verbs = /(?:\b(?:save|create|add|delete|remove|update|edit|send|schedule|set|bana\w*|likh\w*|hata\w*|karo|karna)\b|सेव|बना|लिख|हटा|मिटा|भेज|जोड़|शेड्यूल)/iu;
  return objects.test(text) && verbs.test(text) && !/^(?:explain|why|how does|what is|समझाओ|क्यों)/iu.test(String(text).trim());
};
module.exports = { normalizeCommand, isUnsupportedActionRequest };
