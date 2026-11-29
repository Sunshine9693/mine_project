const bcrypt = require('bcrypt');
const User = require('../models/User');
const { getFirebaseAuth, authError } = require('../services/firebaseAuthService');

// A legacy password proves ownership. Never reset another Firebase account.
const createMigrate = ({ getAuth = getFirebaseAuth, Users = User, comparePassword = bcrypt.compare } = {}) => async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password;
    if (!email || typeof password !== 'string' || password.length < 6 || password.length > 128) throw authError(401, 'Invalid email or password.');
    const auth = getAuth();
    const user = await Users.findOne({ email });
    if (!user?.password || user.firebaseUid || !await comparePassword(password, user.password)) throw authError(401, 'Invalid email or password.');
    const uid = `aura-legacy-${user._id}`;
    let identity;
    try {
      identity = await auth.getUserByEmail(email);
      if (identity.uid !== uid) throw authError(409, 'This email already has a Firebase account. Contact support to link your existing data.');
    } catch (error) {
      if (error.code !== 'auth/user-not-found') throw error;
      try {
        identity = await auth.createUser({ uid, email, password, displayName: user.name });
      } catch (creationError) {
        if (!['auth/uid-already-exists', 'auth/email-already-exists'].includes(creationError.code)) throw creationError;
        identity = await auth.getUserByEmail(email);
        if (identity.uid !== uid) throw authError(409, 'This email already has another Firebase account. Contact support.');
      }
    }
    await Users.updateOne({ _id: user._id, firebaseUid: { $exists: false } }, { $set: { firebaseUid: identity.uid }, $unset: { password: '' } });
    return res.json({ success: true });
  } catch (error) {
    if (!error.status) error = authError(503, 'Account migration is temporarily unavailable. Please try again.');
    return next(error);
  }
};
exports.createMigrate = createMigrate;
exports.migrate = createMigrate();
