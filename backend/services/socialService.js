const sharp = require('sharp');
const User = require('../models/User');
const { Thread, Message, Image, Block } = require('../models/Social');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const id = value => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const text = (value, max, required = false) => {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400, `Please enter valid text (up to ${max} characters).`);
  return value.trim();
};
const memberThread = async (threadId, userId, room = false) => {
  if (!id(threadId)) fail(400, 'Invalid conversation.');
  const thread = await Thread.findOne({ _id: threadId, members: userId, ...(room ? { kind: 'room' } : {}) });
  if (!thread) fail(404, 'Conversation unavailable or you are no longer a member.');
  return thread;
};
const isBlocked = (a, b) => Block.exists({ $or: [{ by: a, target: b }, { by: b, target: a }] });
const checkDM = async (thread, userId) => {
  if (thread.kind === 'dm' && await isBlocked(userId, thread.members.find(member => String(member) !== String(userId)))) fail(403, 'Messaging is unavailable for this conversation.');
};
const profile = user => ({ id: String(user._id), name: user.displayName || user.name });
const threadView = async (thread, viewer, realtime) => {
  const users = await User.find({ _id: { $in: thread.members } }).select('name displayName').lean();
  const value = thread.toObject ? thread.toObject() : thread;
  return {
    id: String(thread._id), kind: thread.kind, title: thread.title, owner: String(thread.owner),
    members: users.map(user => ({ ...profile(user), online: realtime?.online(String(user._id)) || false })),
    readBy: value.readBy instanceof Map ? Object.fromEntries(value.readBy) : value.readBy || {},
    session: value.session, updatedAt: thread.updatedAt,
    unread: await Message.countDocuments({ thread: thread._id, sender: { $ne: viewer }, ...(value.readBy?.get?.(String(viewer)) || value.readBy?.[String(viewer)] ? { _id: { $gt: value.readBy.get?.(String(viewer)) || value.readBy[String(viewer)] } } : {}) }),
    blockedByMe: thread.kind === 'dm' ? Boolean(await Block.exists({ by: viewer, target: thread.members.find(member => String(member) !== String(viewer)) })) : false,
  };
};
async function parseImage(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > 1100000) fail(400, 'Choose an image smaller than 750 KB.');
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) fail(400, 'Only PNG, JPEG and WebP images are supported.');
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > 750 * 1024 || data.toString('base64') !== match[2]) fail(400, 'Invalid image data or file too large.');
  const valid = match[1] === 'png' ? data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : match[1] === 'jpeg' ? data[0] === 255 && data[1] === 216 && data[2] === 255
      : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  if (!valid) fail(400, 'This file does not match its image format.');
  try {
    const clean = await sharp(data, { limitInputPixels: 16000000, failOn: 'warning' }).rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    if (clean.length > 750 * 1024) fail(400, 'Image is too detailed. Try a smaller file.');
    return { data: clean, mime: 'image/jpeg', size: clean.length };
  } catch { fail(400, 'This image cannot be read safely. Choose another PNG, JPG or WebP.'); }
}
async function sendMessage({ threadId, userId, body, realtime }) {
  const thread = await memberThread(threadId, userId);
  await checkDM(thread, userId);
  const messageText = text(body.text ?? '', 4000);
  if (typeof body.clientId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(body.clientId)) fail(400, 'A valid message identifier is required.');
  const existing = await Message.findOne({ thread: threadId, sender: userId, clientId: body.clientId }).lean();
  if (existing) return existing;
  const image = await parseImage(body.image);
  if (!messageText && !image) fail(400, 'Write a message or attach an image.');
  const message = new Message({ thread: threadId, sender: userId, text: messageText, clientId: body.clientId });
  let storedImage;
  try {
    if (image) {
      storedImage = await Image.create({ thread: threadId, message: message._id, data: image.data, mime: image.mime });
      message.image = { id: storedImage._id, mime: image.mime, size: image.size };
    }
    await message.save();
  } catch (error) {
    if (storedImage) await Image.deleteOne({ _id: storedImage._id });
    if (error.code === 11000) return Message.findOne({ thread: threadId, sender: userId, clientId: body.clientId }).lean();
    throw error;
  }
  await Thread.updateOne({ _id: threadId }, { $set: { updatedAt: new Date() } });
  const value = message.toObject();
  await realtime?.notify(threadId, 'social:message', { threadId, message: value });
  return value;
}
module.exports = { fail, id, text, memberThread, isBlocked, checkDM, profile, threadView, parseImage, sendMessage };
