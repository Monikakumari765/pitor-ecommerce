import { useCallback, useEffect, useRef, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import { fetchGoogleAccount } from '../services/api';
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
    if (claims.user_id === user.id && claims.exp > Date.now() / 1000) return user.uid ? null : passwordUser(user);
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

function passwordUser(user) {
  return { ...user, displayName: user.displayName || user.name, provider: 'password' };
}

function saveSession({ token, user }) {
  const account = passwordUser(user);
  localStorage.setItem('pitor_token', token);
  localStorage.setItem('pitor_user', JSON.stringify(account));
  return account;
}

function googleProfile(user) {
  return {
    uid: user.uid,
    displayName: user.displayName || user.email || 'Google user',
    email: user.email,
    photoURL: user.photoURL,
    phoneNumber: user.phoneNumber,
    provider: 'google',
    role: 'CUSTOMER',
  };
}

export function useAuthSession() {
  const [user, setUser] = useState(readSession);
  const [ready, setReady] = useState(!firebaseAuth);
  const [redirectDestination] = useState(readGoogleRedirect);
  const [checkingGoogleRedirect, setCheckingGoogleRedirect] = useState(redirectDestination !== null);
  const [googleRedirect, setGoogleRedirect] = useState(null);
  const clearGoogleRedirect = useCallback(() => setGoogleRedirect(null), []);
  const redirectResult = useRef(null);
  const initialUser = useRef(user);
  const interactive = useRef(false);

  const acceptGoogleUser = useCallback((firebaseUser) => {
    forgetSession();
    const profile = googleProfile(firebaseUser);
    setUser((current) => current?.uid === profile.uid && current.id
      ? { ...profile, id: current.id, role: current.role }
      : profile);
    setReady(true);
    return profile;
  }, []);

  useEffect(() => {
    if (!firebaseAuth) return;
    const controller = new AbortController();

    async function completeRedirect() {
      try {
        // Reuse the result if React restarts the effect during development.
        redirectResult.current ??= getRedirectResult(firebaseAuth);
        const result = await redirectResult.current;
        const firebaseUser = result?.user ?? (redirectDestination !== null ? firebaseAuth.currentUser : null);
        if (controller.signal.aborted) return;
        if (firebaseUser) {
          const profile = acceptGoogleUser(firebaseUser);
          setGoogleRedirect({ user: profile, destination: redirectDestination ?? undefined });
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
        if (!cached) forgetSession();
        setUser(cached);
      }
      setReady(true);
    });
  }, [acceptGoogleUser, checkingGoogleRedirect]);

  const googleUID = user?.uid;
  useEffect(() => {
    const firebaseUser = firebaseAuth?.currentUser;
    if (!googleUID || firebaseUser?.uid !== googleUID) return undefined;

    // Existing features such as review editing can use the numeric account ID when available.
    const controller = new AbortController();
    firebaseUser.getIdToken()
      .then((token) => fetchGoogleAccount(token, controller.signal))
      .then((account) => {
        if (!controller.signal.aborted && account?.id > 0) {
          setUser((current) => current?.uid === googleUID ? { ...current, id: account.id, role: account.role } : current);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [googleUID]);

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
      return acceptGoogleUser(firebaseUser);
    } finally {
      interactive.current = false;
      setReady(true);
    }
  }

  async function signInWithPitor(session) {
    if (firebaseAuth?.currentUser) await signOut(firebaseAuth);
    const account = saveSession(session);
    setUser(account);
    return account;
  }

  async function logout() {
    if (firebaseAuth?.currentUser) await signOut(firebaseAuth);
    forgetSession();
    setUser(null);
  }

  return {
    user, ready,
    googleRedirect, checkingGoogleRedirect, clearGoogleRedirect, signInWithGoogle, signInWithPitor, logout,
  };
}
