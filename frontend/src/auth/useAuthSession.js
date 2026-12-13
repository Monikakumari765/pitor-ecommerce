import { useCallback, useEffect, useRef, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import { fetchGoogleAccount, loginUser } from '../services/api';
import { firebaseAuth, firebasePersistenceReady, googleProvider } from './firebase';
import { clearAuthSession, passwordSession, readAuthSession, saveAuthSession, saveFirebaseSessionToken } from './sessionStorage';

const googleRedirectKey = 'pitor_google_redirect';

function readGoogleRedirect() {
  try {
    const saved = firebaseAuth ? sessionStorage.getItem(googleRedirectKey) : null;
    if (saved === null) return null;
    if (!saved.startsWith('{')) return { destination: saved };
    return JSON.parse(saved);
  } catch {
    return null;
  }
}

function writeGoogleRedirect(attempt) {
  try {
    if (attempt === null) sessionStorage.removeItem(googleRedirectKey);
    else sessionStorage.setItem(googleRedirectKey, JSON.stringify(attempt));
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

function mergeGoogleSession(profile, { token, user }) {
  return {
    ...profile,
    id: user.id,
    role: user.role,
    email: user.email?.trim() || profile.email,
    displayName: user.name || profile.displayName,
    photoURL: user.photoURL || profile.photoURL,
    pitorToken: token,
  };
}

export function useAuthSession() {
  const [user, setUser] = useState(readAuthSession);
  const [waitingForFirebase, setWaitingForFirebase] = useState(true);
  const [redirectAttempt] = useState(readGoogleRedirect);
  const [checkingGoogleRedirect, setCheckingGoogleRedirect] = useState(Boolean(firebaseAuth));
  const [googleRedirect, setGoogleRedirect] = useState(null);
  const [googleSyncError, setGoogleSyncError] = useState(null);
  const [syncAttempt, setSyncAttempt] = useState(0);
  const clearGoogleRedirect = useCallback(() => setGoogleRedirect(null), []);
  const redirectResult = useRef(null);
  const interactive = useRef(false);
  const justLinked = useRef(null);

  const authLoading = waitingForFirebase || checkingGoogleRedirect;
  const isAuthenticated = Boolean(user) && !authLoading;

  const acceptGoogleUser = useCallback((firebaseUser, linkedSession, idToken) => {
    const cached = readAuthSession();
    const matchingProfile = cached?.provider === 'google' && cached.uid === firebaseUser.uid ? cached : null;
    const google = {
      ...googleProfile(firebaseUser),
      id: matchingProfile?.id,
      role: matchingProfile?.role ?? 'CUSTOMER',
      token: idToken ?? matchingProfile?.token ?? null,
      pitorToken: matchingProfile?.pitorToken,
      displayName: matchingProfile?.displayName || firebaseUser.displayName || firebaseUser.email,
      photoURL: matchingProfile?.photoURL || firebaseUser.photoURL || null,
    };
    const profile = linkedSession ? mergeGoogleSession(google, linkedSession) : google;
    if (linkedSession) justLinked.current = firebaseUser.uid;
    saveAuthSession(profile);
    setUser(profile);
    setGoogleSyncError(null);
    return profile;
  }, []);

  const linkGoogleSession = useCallback(async (firebaseUser, pitorToken, signal) => {
    const idToken = await firebaseUser.getIdToken();
    if (signal?.aborted || firebaseAuth.currentUser?.uid !== firebaseUser.uid) return null;
    const session = await fetchGoogleAccount(idToken, { signal, pitorToken });
    if (signal?.aborted || firebaseAuth.currentUser?.uid !== firebaseUser.uid) return null;
    return acceptGoogleUser(firebaseUser, session, idToken);
  }, [acceptGoogleUser]);

  const finishGoogleSignIn = useCallback(async (firebaseUser, linkGoogle, signal) => {
    const saved = readAuthSession();
    const matchingSession = saved?.provider === 'password' &&
      saved.email?.trim().toLowerCase() === firebaseUser.email?.trim().toLowerCase();
    if (!linkGoogle && !matchingSession) return acceptGoogleUser(firebaseUser);

    try {
      if (!matchingSession) throw new Error('Choose the Google account with the same email as your Pitor account.');
      return await linkGoogleSession(firebaseUser, saved.token, signal);
    } catch (error) {
      if (!signal?.aborted && firebaseAuth.currentUser?.uid === firebaseUser.uid) await signOut(firebaseAuth);
      throw error;
    }
  }, [acceptGoogleUser, linkGoogleSession]);

  useEffect(() => {
    if (!firebaseAuth) return;
    const controller = new AbortController();

    async function completeRedirect() {
      try {
        // Reuse the result if React restarts the effect during development.
        redirectResult.current ??= firebasePersistenceReady.then(() => getRedirectResult(firebaseAuth));
        const result = await redirectResult.current;
        const firebaseUser = result?.user ?? (redirectAttempt !== null ? firebaseAuth.currentUser : null);
        if (controller.signal.aborted || interactive.current) return;
        if (firebaseUser) {
          const profile = await finishGoogleSignIn(firebaseUser, redirectAttempt?.linkGoogle, controller.signal);
          if (profile) setGoogleRedirect({ user: profile, destination: redirectAttempt?.destination, linkGoogle: redirectAttempt?.linkGoogle });
        } else if (redirectAttempt !== null) {
          const error = { code: 'auth/redirect-result-missing', message: 'Firebase returned no Google redirect result.' };
          console.error('Google Sign-In Error:', error.code, error.message);
          setGoogleRedirect({ error });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Google Sign-In Error:', error.code, error.message);
        setGoogleRedirect({ error, linkGoogle: redirectAttempt?.linkGoogle });
      } finally {
        if (!controller.signal.aborted) {
          if (redirectAttempt !== null) writeGoogleRedirect(null);
          setCheckingGoogleRedirect(false);
        }
      }
    }

    void completeRedirect();
    return () => controller.abort();
  }, [finishGoogleSignIn, redirectAttempt]);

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
          justLinked.current = null;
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
    if (authLoading || !googleUID || firebaseUser?.uid !== googleUID || justLinked.current === googleUID) return undefined;

    // Existing features such as review editing can use the numeric account ID when available.
    const controller = new AbortController();
    firebaseUser.getIdToken()
      .then((token) => {
        if (controller.signal.aborted || firebaseAuth.currentUser?.uid !== googleUID) return null;
        saveFirebaseSessionToken(googleUID, token);
        return fetchGoogleAccount(token, { signal: controller.signal });
      })
      .then((session) => {
        if (controller.signal.aborted || !session || firebaseAuth.currentUser?.uid !== googleUID) return;
        const current = readAuthSession();
        if (current?.provider !== 'google' || current.uid !== googleUID) return;
        const profile = mergeGoogleSession(current, session);
        saveAuthSession(profile);
        setUser(profile);
        setGoogleSyncError(null);
      })
      .catch((error) => {
        if (controller.signal.aborted || firebaseAuth.currentUser?.uid !== googleUID) return;
        setGoogleSyncError({
          linkRequired: error.response?.data?.code === 'GOOGLE_LINK_REQUIRED',
          message: error.response?.data?.error || 'Could not sync your Pitor account.',
        });
      });
    return () => controller.abort();
  }, [authLoading, googleUID, syncAttempt]);

  async function signInWithGoogle(destination, linkGoogle = false) {
    if (!firebaseAuth) throw new Error('Google sign-in is not configured.');
    if (interactive.current) throw new Error('Google sign-in is already in progress.');
    interactive.current = true;
    try {
      let firebaseUser;
      try {
        ({ user: firebaseUser } = await signInWithPopup(firebaseAuth, googleProvider));
      } catch (error) {
        if (error.code !== 'auth/popup-blocked') throw error;
        console.error('Google Sign-In Error:', error.code, error.message);
        writeGoogleRedirect({ destination: destination || '/', linkGoogle });
        try {
          await signInWithRedirect(firebaseAuth, googleProvider);
        } catch (redirectError) {
          writeGoogleRedirect(null);
          throw redirectError;
        }
        return null;
      }
      return await finishGoogleSignIn(firebaseUser, linkGoogle);
    } finally {
      interactive.current = false;
    }
  }

  async function signInWithPitor(session) {
    if (firebaseAuth?.currentUser) await signOut(firebaseAuth);
    const account = passwordSession(session.user, session.token);
    saveAuthSession(account);
    justLinked.current = null;
    setUser(account);
    setGoogleSyncError(null);
    return account;
  }

  async function confirmGoogleLink(password) {
    const firebaseUser = firebaseAuth?.currentUser;
    if (!googleSyncError?.linkRequired || !firebaseUser?.email || firebaseUser.uid !== googleUID) {
      throw new Error('Your Google session changed. Continue with Google again.');
    }
    const { token } = await loginUser({ email: firebaseUser.email, password });
    const profile = await linkGoogleSession(firebaseUser, token);
    if (!profile) throw new Error('Your Google session changed. Continue with Google again.');
    return profile;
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
      justLinked.current = null;
      setGoogleRedirect(null);
      setGoogleSyncError(null);
      setUser(null);
    } finally {
      interactive.current = false;
    }
  }

  return {
    user, authLoading, isAuthenticated,
    googleRedirect, checkingGoogleRedirect, clearGoogleRedirect, signInWithGoogle, signInWithPitor, logout,
    googleSyncError, confirmGoogleLink,
    retryGoogleSync: () => { setGoogleSyncError(null); setSyncAttempt((attempt) => attempt + 1); },
  };
}
