import React, { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { onIdTokenChanged } from 'firebase/auth';
import { useAuth } from './AuthContext';
import { firebaseAuth } from '../services/firebase';
import api from '../services/api';

const SocialContext = createContext({ socket: null, status: 'offline' });
export function SocialProvider({ children }) {
  const { user } = useAuth();
  const [connection, setConnection] = useState({ socket: null, status: 'offline' });
  useEffect(() => {
    if (!user?._id || !firebaseAuth) { setConnection({ socket: null, status: 'offline' }); return; }
    const endpoint = new URL(api.defaults.baseURL, window.location.origin);
    endpoint.pathname = endpoint.pathname.replace(/\/api\/?$/, '') || '/';
    const socket = io(endpoint.origin, {
      path: `${endpoint.pathname.replace(/\/$/, '')}/socket.io`,
      autoConnect: false,
      reconnectionDelay: 1500, reconnectionDelayMax: 10000,
      auth: async done => {
        try { done({ token: await firebaseAuth.currentUser?.getIdToken() }); }
        catch { done({ token: '' }); }
      },
    });
    const state = status => setConnection({ socket, status });
    socket.on('connect', () => state('live'));
    socket.on('disconnect', reason => {
      state('reconnecting');
      if (reason === 'io server disconnect' && firebaseAuth.currentUser) firebaseAuth.currentUser.getIdToken(true).then(() => socket.connect()).catch(() => state('offline'));
    });
    socket.on('connect_error', () => state('offline'));
    const unsubscribe = onIdTokenChanged(firebaseAuth, identity => {
      if (identity) { if (socket.connected) socket.disconnect(); state('connecting'); socket.connect(); }
      else socket.disconnect();
    });
    state('connecting');
    return () => { unsubscribe(); socket.removeAllListeners(); socket.disconnect(); };
  }, [user?._id]);
  return <SocialContext.Provider value={connection}>{children}</SocialContext.Provider>;
}
export const useSocial = () => useContext(SocialContext);
