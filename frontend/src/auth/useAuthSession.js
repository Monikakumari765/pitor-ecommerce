import { useCallback, useEffect, useRef, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import { exchangeFirebaseToken } from '../services/api';
import { firebaseAuth, googleProvider } from './firebase';

const googleRedirectKey = 'pitor_google_redirect';

function readGoogleRedirect() {
  try {
    return firebaseAuth ? sessionStorage.getItem(googleRedirectKey) : null;
  } catch {
    return null;
  }
}

function writeGoogleRedirect(destination) {
  try {
    if (destination === null) sessionStorage.removeItem(googleRedirectKey);
    else sessionStorage.setItem(googleRedirectKey, destination);
  } catch {
    // Firebase handles redirect persistence. This marker only preserves the destination.
  }
}

function readSession() {
  try {
    const token = localStorage.getItem('pitor_token');
    const user = JSON.parse(localStorage.getItem('pitor_user') || 'null');
    if (!token || !user) return null;

    // The backend still verifies the signature and expiry for every protected request.
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(payload));
    if (claims.user_id === user.id && claims.exp > Date.now() / 1000) return user;
  } catch {
    return null;
  }
  return null;
}

function forgetSession() {
  try {
    localStorage.removeItem('pitor_token');
    localStorage.removeItem('pitor_user');
  } catch {
    // Clearing a cached Pitor session is best effort when browser storage is blocked.
  }
}

function saveSession({ token, user }) {
  localStorage.setItem('pitor_token', token);
  localStorage.setItem('pitor_user', JSON.stringify(user));
  return user;
}

async function firebaseSession(user, signal) {
  const session = await exchangeFirebaseToken(await user.getIdToken(), signal);
  return {
    ...session,
    user: {
      ...session.user,
      uid: user.uid,
      displayName: user.displayName || session.user.name,
      photoURL: user.photoURL || session.user.photoURL,
    },
  };
}

function googleProfile(user) {
  if (!user) return null;
  return {
    uid: user.uid,
    displayName: user.displayName || user.email || 'Google user',
    email: user.email,
    photoURL: user.photoURL,
  };
}

export function useAuthSession() {
  const [user, setUser] = useState(() => {
    const cached = readSession();
    return cached?.uid ? null : cached;
  });
  const [ready, setReady] = useState(!firebaseAuth);
  const [googleUser, setGoogleUser] = useState(null);
  const [googleSyncError, setGoogleSyncError] = useState('');
  const [syncAttempt, setSyncAttempt] = useState(0);
  const [redirectDestination] = useState(readGoogleRedirect);
  const [checkingGoogleRedirect, setCheckingGoogleRedirect] = useState(redirectDestination !== null);
  const [googleRedirect, setGoogleRedirect] = useState(null);
  const clearGoogleRedirect = useCallback(() => setGoogleRedirect(null), []);
  const redirectResult = useRef(null);
  const initialUser = useRef(user);
  const interactive = useRef(false);

  const acceptGoogleUser = useCallback((firebaseUser) => {
    const cached = readSession();
    const matching = cached?.uid === firebaseUser.uid ? cached : null;
    if (!matching) forgetSession();
    setUser(matching);
    setGoogleUser(firebaseUser);
    setReady(true);
    setGoogleSyncError('');
    setSyncAttempt((attempt) => attempt + 1);
  }, []);

  function retryGoogleSync() {
    setGoogleSyncError('');
    setSyncAttempt((attempt) => attempt + 1);
  }

  useEffect(() => {
    if (!firebaseAuth) return;
    const controller = new AbortController();

    async function completeRedirect() {
      try {
        // Reuse the result if React restarts the effect during development.
        redirectResult.current ??= getRedirectResult(firebaseAuth);
        const firebaseUser = (await redirectResult.current)?.user;
        if (controller.signal.aborted) return;
        if (firebaseUser) {
          acceptGoogleUser(firebaseUser);
          setGoogleRedirect({ user: googleProfile(firebaseUser), destination: redirectDestination ?? undefined });
        } else if (redirectDestination !== null) {
          const error = { code: 'auth/redirect-result-missing', message: 'Firebase returned no Google redirect result.' };
          console.error('Google Sign-In Error:', error.code, error.message);
          setGoogleRedirect({ error });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Google Sign-In Error:', error.code, error.message);
        setGoogleRedirect({ error });
      } finally {
        if (!controller.signal.aborted) {
          if (redirectDestination !== null) writeGoogleRedirect(null);
          setCheckingGoogleRedirect(false);
        }
      }
    }

    void completeRedirect();
    return () => controller.abort();
  }, [acceptGoogleUser, redirectDestination]);

  useEffect(() => {
    if (!firebaseAuth) {
      if (!initialUser.current) forgetSession();
      return undefined;
    }
    if (checkingGoogleRedirect) return undefined;
    return onAuthStateChanged(firebaseAuth, (firebaseUser) => {
      if (interactive.current) return;
      if (firebaseUser) {
        acceptGoogleUser(firebaseUser);
      } else {
        const cached = readSession();
        if (!cached || cached.uid) forgetSession();
        setUser(cached?.uid ? null : cached);
        setGoogleUser(null);
        setGoogleSyncError('');
      }
      setReady(true);
    });
  }, [acceptGoogleUser, checkingGoogleRedirect]);

  useEffect(() => {
    if (!googleUser || user) return;
    const controller = new AbortController();
    let retryTimer;

    async function connect(attempt = 0) {
      try {
        const session = await firebaseSession(googleUser, controller.signal);
        if (!controller.signal.aborted && firebaseAuth.currentUser?.uid === googleUser.uid) {
          setUser(saveSession(session));
        }
      } catch (error) {
        if (controller.signal.aborted || firebaseAuth.currentUser?.uid !== googleUser.uid) return;
        const status = error.response?.status;
        if (attempt === 0 && (!status || status >= 500)) {
          retryTimer = window.setTimeout(() => void connect(1), 1000);
          return;
        }
        console.error('Pitor session sync failed:', error.code, error.message);
        setGoogleSyncError(error.response?.data?.error || 'Pitor’s server is unavailable. Try reconnecting.');
      }
    }

    void connect();
    return () => {
      controller.abort();
      window.clearTimeout(retryTimer);
    };
  }, [googleUser, syncAttempt, user]);

  async function signInWithGoogle(destination) {
    if (!firebaseAuth) throw new Error('Google sign-in is not configured.');
    interactive.current = true;
    try {
      let firebaseUser;
      try {
        ({ user: firebaseUser } = await signInWithPopup(firebaseAuth, googleProvider));
      } catch (error) {
        if (error.code !== 'auth/popup-blocked') throw error;
        console.error('Google Sign-In Error:', error.code, error.message);
        writeGoogleRedirect(typeof destination === 'string' ? destination : '');
        try {
          await signInWithRedirect(firebaseAuth, googleProvider);
        } catch (redirectError) {
          writeGoogleRedirect(null);
          throw redirectError;
        }
        return null;
      }
      acceptGoogleUser(firebaseUser);
      return googleProfile(firebaseUser);
    } finally {
      interactive.current = false;
      setReady(true);
    }
  }

  async function signInWithPitor(session) {
    if (firebaseAuth?.currentUser) await signOut(firebaseAuth);
    const account = saveSession(session);
    setGoogleUser(null);
    setGoogleSyncError('');
    setUser(account);
    return account;
  }

  async function logout() {
    if (firebaseAuth?.currentUser) await signOut(firebaseAuth);
    forgetSession();
    setGoogleUser(null);
    setGoogleSyncError('');
    setUser(null);
  }

  return {
    user, ready, googleProfile: googleProfile(googleUser), googleSyncError, retryGoogleSync,
    googleRedirect, checkingGoogleRedirect, clearGoogleRedirect, signInWithGoogle, signInWithPitor, logout,
  };
}
