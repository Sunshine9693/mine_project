const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const parseRecordTarget = (message, noun) => {
  const text = String(message).trim().replace(/[.!?]+$/, '');
  const command = text.match(new RegExp(`^(?:delete|remove|cancel|pin|mark|complete|finish|update|edit)\\s+(?:my\\s+)?(.+?)\\s+${noun}(?:\\s+(.*))?$`, 'i'));
  if (!command) return { title: '', instruction: '' };
  return { title: command[1].trim().replace(/^["“]|["”]$/g, ''), instruction: (command[2] || '').trim() };
};
const findRecordTarget = async (Model, userId, title) => {
  if (!title) return null;
  const exact = await Model.find({ userId, title: { $regex: `^${escapeRegex(title)}$`, $options: 'i' } }).limit(2);
  if (exact.length === 1) return exact[0];
  const matches = exact.length ? exact : await Model.find({ userId, title: { $regex: escapeRegex(title), $options: 'i' } }).limit(2);
  if (matches.length > 1) throw Object.assign(new Error('More than one record matches. Please use its full, unique title.'), { status: 400 });
  return matches[0] || null;
};
module.exports = { escapeRegex, parseRecordTarget, findRecordTarget };
