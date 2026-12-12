import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
const authHostname = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim()
  .replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
const authDomain = authHostname === 'firebaseapp.com' && projectId ? `${projectId}.firebaseapp.com` : authHostname;

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
  authDomain,
  projectId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
};

export const hasFirebaseApiKey = Boolean(config.apiKey);
export const firebaseAuth = config.apiKey && config.projectId && config.appId && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(authDomain || '')
  ? getAuth(initializeApp(config))
  : null;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
