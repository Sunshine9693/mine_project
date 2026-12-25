const { StringDecoder } = require('node:string_decoder');

// Read complete SSE lines, including UTF-8 characters split across network chunks.
const readProviderStream = async (stream, onDelta) => {
  const decoder = new StringDecoder('utf8');
  let buffer = '', content = '', complete = false;
  const line = (input) => {
    if (!input.startsWith('data:')) return;
    const value = input.slice(5).trim();
    if (value === '[DONE]') { complete = true; return; }
    if (!value) return;
    const event = JSON.parse(value);
    if (event.error) throw new Error('The AI stream was interrupted.');
    const choice = event.choices?.[0];
    if (choice?.finish_reason === 'error') throw new Error('The AI stream failed.');
    if (choice?.finish_reason) complete = true;
    const delta = choice?.delta?.content;
    if (typeof delta === 'string' && delta) {
      content += delta;
      if (content.length > 32000) throw new Error('AI stream exceeded the response limit.');
      onDelta(delta);
    }
  };
  for await (const chunk of stream) {
    buffer += typeof chunk === 'string' ? chunk : decoder.write(chunk);
    if (buffer.length > 65536) throw new Error('Invalid AI stream.');
    let boundary;
    while ((boundary = buffer.indexOf('\n')) >= 0) {
      line(buffer.slice(0, boundary).trimEnd()); buffer = buffer.slice(boundary + 1);
    }
  }
  buffer += decoder.end();
  if (buffer.trim()) line(buffer.trimEnd());
  if (!complete || !content.trim()) throw new Error('The AI stream ended before completing the answer.');
  return content;
};
module.exports = { readProviderStream };
