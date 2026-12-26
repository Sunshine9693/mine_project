const { Server } = require('socket.io');
const { getFirebaseAuth, resolveFirebaseUser } = require('./firebaseAuthService');
const { Thread } = require('../models/Social');
const { memberThread, checkDM, id } = require('./socialService');

async function authenticate(token) {
  if (typeof token !== 'string' || token.length > 10000) throw new Error('Sign in to connect.');
  const claims = await getFirebaseAuth().verifyIdToken(token, true);
  const user = await resolveFirebaseUser(claims);
  return { id: String(user._id), expiresAt: claims.exp * 1000 };
}
function createSocialRealtime(server, { origins = new Set(), authenticateUser = authenticate } = {}) {
  const io = new Server(server, {
    cors: { origin: [...origins], methods: ['GET', 'POST'] },
    allowRequest: (req, callback) => callback(null, !req.headers.origin || origins.has(req.headers.origin)),
    maxHttpBufferSize: 16384, connectTimeout: 15000,
  });
  const sockets = new Map();
  const userRoom = userId => `user:${userId}`;
  const emitUsers = (users, event, data) => io.to(users.map(user => userRoom(String(user)))).emit(event, data);
  const online = userId => Boolean(sockets.get(String(userId))?.size);
  const notify = async (threadId, event, data = {}) => {
    const thread = await Thread.findById(threadId).select('members').lean();
    if (thread) emitUsers(thread.members, event, { threadId: String(threadId), ...data });
  };
  const presence = async userId => {
    const peers = await Thread.distinct('members', { members: userId });
    emitUsers(peers, 'social:presence', { userId, online: online(userId) });
  };
  io.use(async (socket, next) => {
    try {
      const identity = await authenticateUser(socket.handshake.auth?.token);
      if (!identity?.id || !Number.isFinite(identity.expiresAt) || identity.expiresAt <= Date.now() || (sockets.get(identity.id)?.size || 0) >= 5) throw new Error();
      socket.data.identity = identity;
      next();
    } catch { next(new Error('Sign in again to connect to live chat.')); }
  });
  io.on('connection', socket => {
    const { id: userId, expiresAt } = socket.data.identity;
    const wasOnline = online(userId);
    if (!sockets.has(userId)) sockets.set(userId, new Set());
    sockets.get(userId).add(socket.id);
    socket.join(userRoom(userId));
    if (!wasOnline) presence(userId).catch(() => {});
    const expiry = setTimeout(() => socket.disconnect(true), Math.min(expiresAt - Date.now(), 2147483647));
    let lastTyping = 0, typingVersion = 0, typingWindow = Date.now(), typingPackets = 0;
    socket.on('social:typing', async (data = {}) => {
      if (!data || typeof data !== 'object' || !id(data.threadId) || typeof data.active !== 'boolean') return;
      const now = Date.now();
      if (now - typingWindow >= 5000) { typingWindow = now; typingPackets = 0; }
      if (++typingPackets > 12 || (data.active === true && now - lastTyping < 800)) return;
      lastTyping = data.active ? now : 0;
      const version = ++typingVersion;
      try {
        const thread = await memberThread(data.threadId, userId);
        await checkDM(thread, userId);
        if (version !== typingVersion) return;
        emitUsers(thread.members.filter(member => String(member) !== userId), 'social:typing', { threadId: String(thread._id), userId, active: data.active === true });
      } catch { /* Membership is checked for every transient event. */ }
    });
    socket.on('disconnect', () => {
      clearTimeout(expiry);
      const current = sockets.get(userId); current?.delete(socket.id);
      if (!current?.size) { sockets.delete(userId); presence(userId).catch(() => {}); }
    });
  });
  return { io, online, notify, emitUsers, close: () => new Promise(resolve => io.close(resolve)) };
}
module.exports = { createSocialRealtime };
