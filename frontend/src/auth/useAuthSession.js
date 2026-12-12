import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { exchangeFirebaseToken } from '../services/api';
import { firebaseAuth, googleProvider } from './firebase';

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
  localStorage.removeItem('pitor_token');
  localStorage.removeItem('pitor_user');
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
      photoURL: user.photoURL,
    },
  };
}

export function useAuthSession() {
  const [user, setUser] = useState(() => {
    const cached = readSession();
    return cached?.uid ? null : cached;
  });
  const [ready, setReady] = useState(!firebaseAuth);
  const initialUser = useRef(user);
  const interactive = useRef(false);

  useEffect(() => {
    if (!firebaseAuth) {
      if (!initialUser.current) forgetSession();
      return undefined;
    }
    let restore;
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (firebaseUser) => {
      restore?.abort();
      if (interactive.current) return;
      const cached = readSession();
      if (!firebaseUser || cached?.uid === firebaseUser.uid) {
        if (!firebaseUser && (!cached || cached.uid)) forgetSession();
        setUser(firebaseUser ? {
          ...cached,
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName || cached.name,
          photoURL: firebaseUser.photoURL,
        } : cached?.uid ? null : cached);
        setReady(true);
        return;
      }

      const controller = new AbortController();
      restore = controller;
      try {
        const session = await firebaseSession(firebaseUser, controller.signal);
        if (!controller.signal.aborted && !interactive.current && firebaseAuth.currentUser?.uid === firebaseUser.uid) {
          setUser(saveSession(session));
        }
      } catch {
        if (!controller.signal.aborted && !interactive.current) {
          const fallback = readSession();
          if (!fallback || fallback.uid) forgetSession();
          setUser(fallback?.uid ? null : fallback);
        }
      } finally {
        if (!controller.signal.aborted && !interactive.current) setReady(true);
      }
    });
    return () => {
      restore?.abort();
      unsubscribe();
    };
  }, []);

  async function signInWithGoogle() {
    if (!firebaseAuth) throw new Error('Google sign-in is not configured.');
    interactive.current = true;
    try {
      const { user: firebaseUser } = await signInWithPopup(firebaseAuth, googleProvider);
      const session = saveSession(await firebaseSession(firebaseUser));
      setUser(session);
      return session;
    } catch (error) {
      if (firebaseAuth.currentUser) await signOut(firebaseAuth).catch(() => {});
      if (readSession()?.uid) {
        forgetSession();
        setUser(null);
      }
      throw error;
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

  return { user, ready, signInWithGoogle, signInWithPitor, logout };
}
