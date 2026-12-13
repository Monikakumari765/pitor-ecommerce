import { useCallback, useEffect, useRef, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import { fetchGoogleAccount } from '../services/api';
import { firebaseAuth, firebasePersistenceReady, googleProvider } from './firebase';
import { clearAuthSession, passwordSession, readAuthSession, saveAuthSession, saveFirebaseSessionToken } from './sessionStorage';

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

function googleProfile(user) {
  return {
    uid: user.uid,
    displayName: user.displayName || user.email || 'Google user',
    email: user.email,
    photoURL: user.photoURL ?? null,
    phoneNumber: user.phoneNumber,
    provider: 'google',
    role: 'CUSTOMER',
  };
}

export function useAuthSession() {
  const [user, setUser] = useState(readAuthSession);
  const [waitingForFirebase, setWaitingForFirebase] = useState(true);
  const [redirectDestination] = useState(readGoogleRedirect);
  const [checkingGoogleRedirect, setCheckingGoogleRedirect] = useState(Boolean(firebaseAuth));
  const [googleRedirect, setGoogleRedirect] = useState(null);
  const clearGoogleRedirect = useCallback(() => setGoogleRedirect(null), []);
  const redirectResult = useRef(null);
  const interactive = useRef(false);

  const authLoading = waitingForFirebase || checkingGoogleRedirect;
  const isAuthenticated = Boolean(user) && !authLoading;

  const acceptGoogleUser = useCallback((firebaseUser) => {
    const cached = readAuthSession();
    const matchingProfile = cached?.provider === 'google' && cached.uid === firebaseUser.uid ? cached : null;
    const profile = {
      ...googleProfile(firebaseUser),
      id: matchingProfile?.id,
      role: matchingProfile?.role ?? 'CUSTOMER',
      token: matchingProfile?.token ?? null,
    };
    saveAuthSession(profile);
    setUser((current) => current?.provider === 'google' && current.uid === profile.uid && current.id
      ? { ...profile, id: current.id, role: current.role }
      : profile);
    return profile;
  }, []);

  useEffect(() => {
    if (!firebaseAuth) return;
    const controller = new AbortController();

    async function completeRedirect() {
      try {
        // Reuse the result if React restarts the effect during development.
        redirectResult.current ??= firebasePersistenceReady.then(() => getRedirectResult(firebaseAuth));
        const result = await redirectResult.current;
        const firebaseUser = result?.user ?? (redirectDestination !== null ? firebaseAuth.currentUser : null);
        if (controller.signal.aborted || interactive.current) return;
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
    function restorePassword() {
      const saved = readAuthSession();
      if (saved?.provider === 'password') {
        saveAuthSession(saved);
        setUser(saved);
      } else {
        setUser(null);
      }
    }

    if (!firebaseAuth) {
      let active = true;
      queueMicrotask(() => {
        if (!active) return;
        restorePassword();
        setWaitingForFirebase(false);
      });
      return () => { active = false; };
    }

    if (checkingGoogleRedirect) return undefined;
    return onAuthStateChanged(firebaseAuth, (firebaseUser) => {
      if (!interactive.current) {
        if (firebaseUser) {
          acceptGoogleUser(firebaseUser);
        } else {
          if (readAuthSession()?.provider === 'google') clearAuthSession();
          restorePassword();
        }
      }
      setWaitingForFirebase(false);
    });
  }, [acceptGoogleUser, checkingGoogleRedirect]);

  const googleUID = user?.provider === 'google' ? user.uid : null;
  useEffect(() => {
    const firebaseUser = firebaseAuth?.currentUser;
    if (authLoading || !googleUID || firebaseUser?.uid !== googleUID) return undefined;

    // Existing features such as review editing can use the numeric account ID when available.
    const controller = new AbortController();
    firebaseUser.getIdToken()
      .then((token) => {
        if (controller.signal.aborted || firebaseAuth.currentUser?.uid !== googleUID) return null;
        saveFirebaseSessionToken(googleUID, token);
        return fetchGoogleAccount(token, controller.signal);
      })
      .then((account) => {
        if (controller.signal.aborted || !(account?.id > 0) || firebaseAuth.currentUser?.uid !== googleUID) return;
        const current = readAuthSession();
        if (current?.provider !== 'google' || current.uid !== googleUID) return;
        const profile = { ...current, id: account.id, role: account.role };
        saveAuthSession(profile);
        setUser(profile);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [authLoading, googleUID]);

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
    }
  }

  async function signInWithPitor(session) {
    if (firebaseAuth?.currentUser) await signOut(firebaseAuth);
    const account = passwordSession(session.user, session.token);
    saveAuthSession(account);
    setUser(account);
    return account;
  }

  async function logout() {
    interactive.current = true;
    try {
      if (firebaseAuth) {
        await firebasePersistenceReady;
        if (firebaseAuth.currentUser || readAuthSession()?.provider === 'google') {
          await signOut(firebaseAuth);
        }
      }
      clearAuthSession();
      setGoogleRedirect(null);
      setUser(null);
    } finally {
      interactive.current = false;
    }
  }

  return {
    user, authLoading, isAuthenticated,
    googleRedirect, checkingGoogleRedirect, clearGoogleRedirect, signInWithGoogle, signInWithPitor, logout,
  };
}
