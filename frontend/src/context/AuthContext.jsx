import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile, onIdTokenChanged, sendPasswordResetEmail } from 'firebase/auth';
import api from '../services/api';
import { firebaseAuth, requireFirebaseAuth, authMessage } from '../services/firebase';

const AuthContext = createContext(null);
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const operationRef = useRef(false);

  const refreshUser = async () => {
    const { data } = await api.get('/auth/me');
    const profile = data.user || data.data;
    setUser(profile);
    return profile;
  };

  useEffect(() => {
    if (!firebaseAuth) { setLoading(false); return; }
    let generation = 0;
    let disposed = false;
    const unsubscribe = onIdTokenChanged(firebaseAuth, async (identity) => {
      const current = ++generation;
      if (operationRef.current) return;
      if (!identity) { setUser(null); setLoading(false); return; }
      try {
        const { data } = await api.get('/auth/me');
        if (!disposed && current === generation) setUser(data.user || data.data);
      } catch (err) {
        if (!disposed && current === generation) { setUser(null); setError(authMessage(err)); }
      } finally {
        if (!disposed && current === generation) setLoading(false);
      }
    });
    return () => { disposed = true; unsubscribe(); };
  }, []);

  const login = async (email, password) => {
    operationRef.current = true;
    setError(null);
    try {
      const auth = requireFirebaseAuth();
      const normalized = email.trim().toLowerCase();
      try {
        await signInWithEmailAndPassword(auth, normalized, password);
      } catch (err) {
        if (!['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password'].includes(err.code)) throw err;
        await api.post('/auth/migrate', { email: normalized, password });
        await signInWithEmailAndPassword(auth, normalized, password);
      }
      await refreshUser();
      return { success: true };
    } catch (err) {
      if (firebaseAuth?.currentUser) await signOut(firebaseAuth).catch(() => {});
      const message = authMessage(err);
      setError(message);
      setUser(null);
      return { success: false, error: message };
    } finally { operationRef.current = false; }
  };

  const register = async (name, email, password) => {
    operationRef.current = true;
    setError(null);
    try {
      const trimmedName = name.trim();
      if (trimmedName.length < 2 || trimmedName.length > 80) throw new Error('Name must be between 2 and 80 characters.');
      const auth = requireFirebaseAuth();
      await api.post('/auth/registration-check', { email: email.trim().toLowerCase() });
      const { user: identity } = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      await updateProfile(identity, { displayName: trimmedName });
      await identity.getIdToken(true);
      await api.get('/auth/me');
      // Provisioning may precede the Firebase profile update.
      await api.put('/users/me', { name: trimmedName, displayName: trimmedName });
      await refreshUser();
      return { success: true };
    } catch (err) {
      if (firebaseAuth?.currentUser) await signOut(firebaseAuth).catch(() => {});
      const message = authMessage(err);
      setError(message);
      setUser(null);
      return { success: false, error: message };
    } finally { operationRef.current = false; }
  };

  const logout = async () => {
    if (firebaseAuth) await signOut(firebaseAuth);
    setUser(null);
    await api.post('/auth/logout').catch(() => {});
  };

  const resetPassword = async (email) => {
    try {
      await sendPasswordResetEmail(requireFirebaseAuth(), email.trim());
      return { success: true };
    } catch (err) { return { success: false, error: authMessage(err) }; }
  };

  return <AuthContext.Provider value={{ user, setUser, isAuthenticated: Boolean(user), loading, error, setError, login, register, logout, refreshUser, resetPassword }}>{children}</AuthContext.Provider>;
};
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
