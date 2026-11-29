const { getFirebaseAuth, resolveFirebaseUser } = require('../services/firebaseAuthService');

const createProtect = ({ getAuth = getFirebaseAuth, resolveUser = resolveFirebaseUser } = {}) => async (req, res, next) => {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  if (!match) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
  try {
    const claims = await getAuth().verifyIdToken(match[1], true);
    const user = await resolveUser(claims);
    req.user = { id: String(user._id), firebaseUid: claims.uid };
    return next();
  } catch (error) {
    const status = error.status || (String(error.code || '').startsWith('auth/') ? 401 : 503);
    return res.status(status).json({ success: false, message: error.status ? error.message : status === 401 ? 'Your session has expired. Please sign in again.' : 'Authentication service is temporarily unavailable.' });
  }
};
module.exports = { protect: createProtect(), createProtect };
