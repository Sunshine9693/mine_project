const { getApps, initializeApp, cert, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const User = require('../models/User');

const authError = (status, message) => Object.assign(new Error(message), { status });
const getFirebaseAuth = () => {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw authError(503, 'Authentication is not configured. Please contact support.');
  if (process.env.NODE_ENV === 'production' && process.env.FIREBASE_AUTH_EMULATOR_HOST) throw authError(503, 'Authentication emulator must not be enabled in production.');
  let app = getApps().find((entry) => entry.name === 'aura-auth');
  if (!app) {
    const options = { projectId };
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      options.credential = process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY
        ? cert({ projectId, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') })
        : applicationDefault();
    }
    app = initializeApp(options, 'aura-auth');
  }
  return getAuth(app);
};

// Never attach an existing account by email alone: prove its original password.
const resolveFirebaseUser = async (claims, Users = User) => {
  if (!claims.uid || !claims.email) throw authError(401, 'A valid email account is required.');
  let user = await Users.findOne({ firebaseUid: claims.uid });
  if (user) return user;
  const email = claims.email.trim().toLowerCase();
  if (await Users.findOne({ email })) throw authError(409, 'This email has an existing AURA account. Sign in with its original password to migrate it.');
  const candidate = String(claims.name || email.split('@')[0]).trim().slice(0, 80);
  const name = candidate.length >= 2 ? candidate : 'AURA User';
  try {
    user = await Users.create({ firebaseUid: claims.uid, email, name, displayName: name, avatar: claims.picture || '' });
  } catch (error) {
    if (error.code !== 11000) throw error;
    user = await Users.findOne({ firebaseUid: claims.uid });
    if (!user) throw authError(409, 'This email is already associated with another account.');
  }
  return user;
};
module.exports = { getFirebaseAuth, resolveFirebaseUser, authError };
