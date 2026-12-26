const express = require('express');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { protect: defaultProtect } = require('../middleware/authMiddleware');
const User = require('../models/User');
const { Thread, Message, Image, Invite, SharedNote, SharedTask, Block } = require('../models/Social');
const { fail, id, text, memberThread, isBlocked, profile, threadView, sendMessage } = require('../services/socialService');

function createSocialRouter({ protect = defaultProtect } = {}) {
  const router = express.Router();
  router.use(protect);
  router.use(rateLimit({ windowMs: 60000, limit: 120, keyGenerator: req => req.user.id, standardHeaders: true, legacyHeaders: false, message: { message: 'Please wait a moment before trying again.' } }));
  router.use(express.json({ limit: '2mb' }));
  const wrap = action => async (req, res) => {
    try { await action(req, res); }
    catch (error) { res.status(error.status || (['ValidationError', 'CastError'].includes(error.name) ? 400 : 500)).json({ message: error.status ? error.message : 'Unable to complete this action. Please try again.' }); }
  };
  const live = req => req.app.get('socialRealtime');
  const change = (req, thread) => live(req)?.notify(String(thread._id || thread), 'social:changed');
  const ownerOnly = (thread, userId) => { if (String(thread.owner) !== userId) fail(403, 'Only the room owner can do this.'); };
  const registeredUser = async (userId, self) => {
    if (!id(userId) || userId === self || !await User.exists({ _id: userId, firebaseUid: { $exists: true } })) fail(400, 'Choose another registered AURA user.');
  };
  router.get('/users', wrap(async (req, res) => {
    const q = text(req.query.q || '', 80, true);
    if (q.length < 2) fail(400, 'Enter at least two characters.');
    const expression = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const users = await User.find({ _id: { $ne: req.user.id }, firebaseUid: { $exists: true }, $or: [{ name: expression }, { displayName: expression }] }).select('name displayName').limit(12).lean();
    res.json({ users: users.map(profile) });
  }));
  router.get('/threads', wrap(async (req, res) => {
    const threads = await Thread.find({ members: req.user.id }).sort({ updatedAt: -1 }).limit(100);
    res.json({ threads: await Promise.all(threads.map(thread => threadView(thread, req.user.id, live(req)))) });
  }));
  router.post('/direct', wrap(async (req, res) => {
    await registeredUser(req.body.userId, req.user.id);
    if (await isBlocked(req.user.id, req.body.userId)) fail(403, 'Messaging is unavailable for this user.');
    const members = [req.user.id, req.body.userId].sort();
    const dmKey = members.join(':');
    let thread = await Thread.findOne({ dmKey });
    if (!thread) {
      if (await Thread.countDocuments({ members: req.user.id }) >= 100) fail(400, 'You have reached the conversation limit.');
      try { thread = await Thread.create({ kind: 'dm', owner: req.user.id, members, dmKey }); }
      catch (error) { if (error.code !== 11000) throw error; thread = await Thread.findOne({ dmKey }); }
      await change(req, thread);
    }
    res.json({ thread: await threadView(thread, req.user.id, live(req)) });
  }));
  router.post('/rooms', wrap(async (req, res) => {
    const title = text(req.body.title, 80, true);
    if (req.body.clientId !== undefined && (typeof req.body.clientId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(req.body.clientId))) fail(400, 'A valid room identifier is required.');
    const roomKey = req.body.clientId ? `${req.user.id}:${req.body.clientId}` : undefined;
    await Thread.init();
    const existing = roomKey && await Thread.findOne({ roomKey, owner: req.user.id, kind: 'room' });
    if (existing) return res.json({ thread: await threadView(existing, req.user.id, live(req)) });
    if (await Thread.countDocuments({ members: req.user.id }) >= 100) fail(400, 'You have reached the room limit.');
    let thread;
    try { thread = await Thread.create({ kind: 'room', title, owner: req.user.id, members: [req.user.id], ...(roomKey ? { roomKey } : {}) }); }
    catch (error) { if (error.code !== 11000 || !roomKey) throw error; thread = await Thread.findOne({ roomKey, owner: req.user.id }); if (!thread) throw error; }
    await change(req, thread);
    res.status(201).json({ thread: await threadView(thread, req.user.id, live(req)) });
  }));
  router.get('/threads/:threadId/messages', wrap(async (req, res) => {
    await memberThread(req.params.threadId, req.user.id);
    if (req.query.before && !id(req.query.before)) fail(400, 'Invalid history cursor.');
    const messages = await Message.find({ thread: req.params.threadId, ...(req.query.before ? { _id: { $lt: req.query.before } } : {}) }).sort({ _id: -1 }).limit(40).lean();
    res.json({ messages: messages.reverse(), hasMore: messages.length === 40 });
  }));
  const messageLimit = rateLimit({ windowMs: 60000, limit: 30, keyGenerator: req => req.user.id, standardHeaders: true, legacyHeaders: false, message: { message: 'You are sending messages quickly. Please pause for a moment.' } });
  router.post('/threads/:threadId/messages', messageLimit, wrap(async (req, res) => {
    res.status(201).json({ message: await sendMessage({ threadId: req.params.threadId, userId: req.user.id, body: req.body, realtime: live(req) }) });
  }));
  router.post('/threads/:threadId/read', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id);
    if (!id(req.body.messageId) || !await Message.exists({ _id: req.body.messageId, thread: thread._id })) fail(400, 'Invalid message cursor.');
    await Thread.updateOne({ _id: thread._id }, { $max: { [`readBy.${req.user.id}`]: new mongoose.Types.ObjectId(req.body.messageId) } }, { timestamps: false });
    await live(req)?.notify(String(thread._id), 'social:read', { userId: req.user.id, messageId: req.body.messageId });
    res.json({ success: true });
  }));
  router.get('/images/:imageId', wrap(async (req, res) => {
    if (!id(req.params.imageId)) fail(400, 'Invalid image.');
    const image = await Image.findById(req.params.imageId).select('+data');
    if (!image) fail(404, 'Image unavailable.');
    await memberThread(String(image.thread), req.user.id);
    if (!await Message.exists({ _id: image.message, thread: image.thread })) fail(404, 'Image unavailable.');
    res.set({ 'Content-Type': image.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' }).send(image.data);
  }));
  router.post('/blocks', wrap(async (req, res) => {
    await registeredUser(req.body.userId, req.user.id);
    if (typeof req.body.blocked !== 'boolean') fail(400, 'Choose block or unblock.');
    if (req.body.blocked) await Block.updateOne({ by: req.user.id, target: req.body.userId }, { $setOnInsert: { by: req.user.id, target: req.body.userId } }, { upsert: true });
    else await Block.deleteOne({ by: req.user.id, target: req.body.userId });
    res.json({ success: true });
  }));
  router.get('/invites', wrap(async (req, res) => {
    const invites = await Invite.find({ invitee: req.user.id, status: 'pending' }).sort({ createdAt: -1 }).limit(50).lean();
    const result = [];
    for (const invitation of invites) {
      const thread = await Thread.findById(invitation.thread).select('title').lean();
      const inviter = await User.findById(invitation.inviter).select('name displayName').lean();
      if (thread && inviter) result.push({ id: String(invitation._id), title: thread.title, from: profile(inviter) });
    }
    res.json({ invites: result });
  }));
  const inviteLimit = rateLimit({ windowMs: 3600000, limit: 20, keyGenerator: req => req.user.id, standardHeaders: true, legacyHeaders: false, message: { message: 'Invitation limit reached. Try again later.' } });
  router.post('/threads/:threadId/invites', inviteLimit, wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true); ownerOnly(thread, req.user.id);
    await registeredUser(req.body.userId, req.user.id);
    if (thread.members.some(member => String(member) === req.body.userId)) fail(400, 'This person is already a member.');
    if (thread.members.length >= 50) fail(400, 'This room is full (50 members).');
    if (await isBlocked(req.user.id, req.body.userId)) fail(403, 'Invitations are unavailable for this user.');
    await Invite.updateOne({ thread: thread._id, invitee: req.body.userId }, { $set: { inviter: req.user.id, status: 'pending' } }, { upsert: true });
    live(req)?.emitUsers([req.body.userId], 'social:invite', {});
    res.status(201).json({ success: true });
  }));
  router.post('/invites/:inviteId/respond', wrap(async (req, res) => {
    if (!id(req.params.inviteId) || typeof req.body.accept !== 'boolean') fail(400, 'Invalid invitation response.');
    const invitation = await Invite.findOne({ _id: req.params.inviteId, invitee: req.user.id, status: 'pending' });
    if (!invitation) fail(404, 'Invitation unavailable.');
    if (req.body.accept) {
      if (await Thread.countDocuments({ members: req.user.id }) >= 100) fail(400, 'You have reached the room limit.');
      if (await isBlocked(req.user.id, invitation.inviter)) fail(403, 'Invitation unavailable.');
      const thread = await Thread.findOneAndUpdate({ _id: invitation.thread, kind: 'room', $expr: { $lt: [{ $size: '$members' }, 50] } }, { $addToSet: { members: req.user.id } }, { returnDocument: 'after' });
      if (!thread) fail(400, 'The room is full or no longer available.');
      await change(req, thread);
    }
    invitation.status = req.body.accept ? 'accepted' : 'declined'; await invitation.save();
    res.json({ success: true, threadId: req.body.accept ? String(invitation.thread) : null });
  }));
  router.delete('/threads/:threadId/members/:userId', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    if (!id(req.params.userId)) fail(400, 'Invalid member.');
    if (req.params.userId !== req.user.id) ownerOnly(thread, req.user.id);
    if (String(thread.owner) === req.params.userId) fail(400, 'The owner must delete the room instead of leaving.');
    await Thread.updateOne({ _id: thread._id }, { $pull: { members: req.params.userId, 'session.participants': req.params.userId } });
    await Invite.deleteMany({ thread: thread._id, invitee: req.params.userId });
    live(req)?.emitUsers([req.params.userId], 'social:removed', { threadId: String(thread._id) });
    await change(req, thread); res.json({ success: true });
  }));
  router.delete('/threads/:threadId', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true); ownerOnly(thread, req.user.id);
    await Thread.deleteOne({ _id: thread._id });
    await Promise.all([Message, Image, Invite, SharedNote, SharedTask].map(Model => Model.deleteMany({ thread: thread._id })));
    live(req)?.emitUsers(thread.members, 'social:removed', { threadId: String(thread._id) });
    res.json({ success: true });
  }));
  router.get('/threads/:threadId/study', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    const [notes, tasks] = await Promise.all([SharedNote.find({ thread: thread._id }).sort({ updatedAt: -1 }).limit(100).lean(), SharedTask.find({ thread: thread._id }).sort({ createdAt: -1 }).limit(100).lean()]);
    res.json({ notes, tasks, session: thread.session });
  }));
  router.post('/threads/:threadId/notes', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    if (await SharedNote.countDocuments({ thread: thread._id }) >= 100) fail(400, 'This room has reached its note limit.');
    const note = await SharedNote.create({ thread: thread._id, author: req.user.id, title: text(req.body.title, 120, true), text: text(req.body.text || '', 20000) });
    await change(req, thread); res.status(201).json({ note });
  }));
  router.put('/threads/:threadId/notes/:noteId', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    if (!id(req.params.noteId) || !Number.isInteger(req.body.version) || req.body.version < 0) fail(400, 'Invalid note version.');
    const note = await SharedNote.findOneAndUpdate({ _id: req.params.noteId, thread: thread._id, version: req.body.version }, { $set: { title: text(req.body.title, 120, true), text: text(req.body.text ?? '', 20000) }, $inc: { version: 1 } }, { returnDocument: 'after', runValidators: true });
    if (!note) fail(409, 'This note changed or was deleted. Reopen it before saving.');
    await change(req, thread); res.json({ note });
  }));
  router.delete('/threads/:threadId/notes/:noteId', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    if (!id(req.params.noteId) || !Number.isInteger(req.body.version)) fail(400, 'Invalid note version.');
    if (!(await SharedNote.deleteOne({ _id: req.params.noteId, thread: thread._id, version: req.body.version })).deletedCount) fail(409, 'This note changed. Reopen it before deleting.');
    await change(req, thread); res.json({ success: true });
  }));
  router.post('/threads/:threadId/tasks', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    if (await SharedTask.countDocuments({ thread: thread._id }) >= 100) fail(400, 'This room has reached its task limit.');
    const task = await SharedTask.create({ thread: thread._id, author: req.user.id, title: text(req.body.title, 300, true) });
    await change(req, thread); res.status(201).json({ task });
  }));
  router.patch('/threads/:threadId/tasks/:taskId', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    if (!id(req.params.taskId) || typeof req.body.done !== 'boolean') fail(400, 'Invalid task update.');
    const task = await SharedTask.findOneAndUpdate({ _id: req.params.taskId, thread: thread._id }, { $set: { done: req.body.done } }, { returnDocument: 'after' });
    if (!task) fail(404, 'Task unavailable.'); await change(req, thread); res.json({ task });
  }));
  router.delete('/threads/:threadId/tasks/:taskId', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    if (!id(req.params.taskId)) fail(400, 'Invalid task.');
    await SharedTask.deleteOne({ _id: req.params.taskId, thread: thread._id }); await change(req, thread); res.json({ success: true });
  }));
  router.post('/threads/:threadId/session', wrap(async (req, res) => {
    const thread = await memberThread(req.params.threadId, req.user.id, true);
    const now = new Date(), active = thread.session?.endsAt > now && !thread.session?.endedAt;
    if (req.body.action === 'start') {
      if (!Number.isInteger(req.body.minutes) || req.body.minutes < 5 || req.body.minutes > 180) fail(400, 'Choose a session between 5 and 180 minutes.');
      const session = { startedAt: now, endsAt: new Date(now.getTime() + req.body.minutes * 60000), startedBy: req.user.id, participants: [req.user.id] };
      const started = await Thread.findOneAndUpdate({ _id: thread._id, $or: [{ 'session.endsAt': { $exists: false } }, { 'session.endsAt': { $lte: now } }, { 'session.endedAt': { $ne: null } }] }, { $set: { session } });
      if (!started) fail(409, 'A study session is already running.');
    } else if (req.body.action === 'join') {
      if (!active) fail(400, 'No active session to join.');
      await Thread.updateOne({ _id: thread._id }, { $addToSet: { 'session.participants': req.user.id } });
    } else if (req.body.action === 'end') {
      if (!active || (String(thread.session.startedBy) !== req.user.id && String(thread.owner) !== req.user.id)) fail(403, 'Only the host or room owner can end this session.');
      await Thread.updateOne({ _id: thread._id }, { $set: { 'session.endedAt': now } });
    } else fail(400, 'Choose start, join or end.');
    await change(req, thread); res.json({ success: true });
  }));
  return router;
}
module.exports = { createSocialRouter };
