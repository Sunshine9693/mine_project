import axios from 'axios';
import { firebaseAuth } from './firebase';
import { readAssistantStream } from './assistantStream.js';

const configuredApiUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || 'http://localhost:5002/api';
const apiBaseUrl = typeof window !== 'undefined' && window.location.hostname === '127.0.0.1'
  ? configuredApiUrl.replace('localhost', '127.0.0.1')
  : configuredApiUrl;

const api = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: false,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  }
});

api.interceptors.request.use(async (config) => {
  if (firebaseAuth) await firebaseAuth.authStateReady();
  const identity = firebaseAuth?.currentUser;
  if (identity) config.headers.Authorization = `Bearer ${await identity.getIdToken()}`;
  return config;
});

export default api;

export const streamVoiceChat = async (payload, onDelta) => {
  if (firebaseAuth) await firebaseAuth.authStateReady();
  const token = await firebaseAuth?.currentUser?.getIdToken();
  const response = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/ai/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...payload, stream: true }), signal: AbortSignal.timeout(105000),
  });
  return readAssistantStream(response, onDelta);
};
