const { getProfile } = require('./userController');
exports.me = getProfile;
exports.logout = (req, res) => {
  // Clear cookies left by versions before the Firebase migration.
  res.clearCookie('token', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', path: '/' });
  return res.json({ success: true, message: 'Signed out.' });
};
