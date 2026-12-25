export const readAssistantStream = async (response, onDelta = () => {}) => {
  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) {
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.message || 'Assistant request failed.'), { response: { status: response.status, data } });
    return data;
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = '', result;
  const frame = (input) => {
    let event = 'message', lines = [];
    for (const line of input.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      if (line.startsWith('data:')) lines.push(line.slice(5).trimStart());
    }
    if (!lines.length) return;
    const data = JSON.parse(lines.join('\n'));
    if (event === 'error') throw Object.assign(new Error(data.message || 'Assistant stream failed.'), { response: { data } });
    if (event === 'delta' && typeof data.text === 'string') onDelta(data.text);
    if (event === 'done') result = data;
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r/g, '');
      if (buffer.length > 65536) throw new Error('Invalid assistant stream.');
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) >= 0) {
        frame(buffer.slice(0, boundary)); buffer = buffer.slice(boundary + 2);
      }
      if (done) break;
    }
    if (buffer.trim()) frame(buffer);
    if (!result?.success) throw new Error('Assistant connection ended before the reply was saved.');
    return result;
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
};

// Speak complete sentences only; keep decimals and unfinished clauses buffered.
export const createSpeechChunks = (emit) => {
  let pending = '';
  return {
    push(text) {
      pending += text;
      const pattern = /[!?।]|\.(?=\s)/g;
      let match;
      while ((match = pattern.exec(pending))) {
        const end = match.index + 1, sentence = pending.slice(0, end).trim();
        pending = pending.slice(end); pattern.lastIndex = 0;
        if (sentence) emit(sentence);
      }
    },
    finish() { if (pending.trim()) emit(pending.trim()); pending = ''; },
  };
};
