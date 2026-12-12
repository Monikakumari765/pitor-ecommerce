import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

function trimmedEnv(value) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

const projectId = trimmedEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const authHostname = trimmedEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN)
  ?.replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim().toLowerCase();
const authDomain = projectId && (!authHostname || authHostname === 'firebaseapp.com')
  ? `${projectId}.firebaseapp.com`
  : authHostname;

const config = {
  apiKey: trimmedEnv(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain,
  projectId,
  appId: trimmedEnv(import.meta.env.VITE_FIREBASE_APP_ID),
  storageBucket: trimmedEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: trimmedEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  databaseURL: trimmedEnv(import.meta.env.VITE_FIREBASE_DATABASE_URL),
  measurementId: trimmedEnv(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID),
};

export const hasFirebaseApiKey = Boolean(config.apiKey);
export const firebaseAuth = config.apiKey && config.projectId && config.appId && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(authDomain || '')
  ? getAuth(initializeApp(config))
  : null;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
