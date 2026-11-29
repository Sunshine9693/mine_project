const MAX_CONTEXT_MESSAGES = 40;
const MAX_CONTEXT_CHARACTERS = 40000;
const words = (text) => String(text || '').toLowerCase().match(/[\p{L}\p{N}-]+/gu) || [];
const selectConversationContext = (history, message) => {
  const entries = history.filter((item) => ['user', 'assistant'].includes(item.role) && item.type !== 'error');
  const terms = new Set(words(message).filter((word) => word.length > 3));
  const recentStart = Math.max(0, entries.length - 20);
  const relevant = entries.slice(0, recentStart).map((entry, index) => ({ index, score: words(entry.content).filter((word) => terms.has(word)).length })).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 12).map((entry) => entry.index);
  const selected = [...new Set([...Array.from({ length: Math.min(4, entries.length) }, (_, i) => i), ...relevant, ...Array.from({ length: entries.length - recentStart }, (_, i) => i + recentStart)])].sort((a, b) => a - b);
  const result = [];
  const perMessageBudget = Math.min(4000, Math.floor(MAX_CONTEXT_CHARACTERS / Math.max(1, selected.length)));
  for (const index of selected.slice(-MAX_CONTEXT_MESSAGES)) {
    const entry = entries[index];
    // Bound individual messages while preserving the beginnings of older facts.
    const content = String(entry.content || '').slice(0, perMessageBudget);
    if (content) result.push({ role: entry.role, content });
  }
  return result;
};
module.exports = { MAX_CONTEXT_MESSAGES, selectConversationContext };
