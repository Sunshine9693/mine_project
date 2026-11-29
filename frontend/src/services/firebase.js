import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
export const firebaseAuth = config.apiKey && config.projectId && config.authDomain && config.appId
  ? getAuth(initializeApp(config)) : null;
if (firebaseAuth && import.meta.env.DEV && import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL) {
  connectAuthEmulator(firebaseAuth, import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL, { disableWarnings: true });
}
export const requireFirebaseAuth = () => {
  if (!firebaseAuth) throw new Error('Sign-in is not configured yet. Please contact support.');
  return firebaseAuth;
};
export const authMessage = (error) => error.response?.data?.message || ({
  'auth/invalid-credential': 'Invalid email or password.',
  'auth/wrong-password': 'Invalid email or password.',
  'auth/user-not-found': 'Invalid email or password.',
  'auth/email-already-in-use': 'An account with this email already exists. Please sign in.',
  'auth/weak-password': 'Use a stronger password with at least 6 characters.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
  'auth/network-request-failed': 'Unable to connect. Check your connection and try again.',
  'auth/operation-not-allowed': 'Email sign-in is currently unavailable. Please contact support.',
  'auth/user-disabled': 'This account is disabled. Please contact support.',
}[error.code] || (error.code ? 'Unable to sign in. Please try again.' : error.message));
