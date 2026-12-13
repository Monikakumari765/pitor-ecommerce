const sessionKey = 'pitor_auth_user';
const legacyUserKey = 'pitor_user';
const legacyTokenKey = 'pitor_token';
let memorySession;

export function passwordSession(user, token) {
  return {
    ...user,
    uid: `pitor:${user.id}`,
    email: user.email,
    displayName: user.displayName || user.name || user.email,
    photoURL: user.photoURL ?? null,
    provider: 'password',
    token,
  };
}

function validPasswordSession(session) {
  if (!session?.id || typeof session.token !== 'string') return null;
  try {
    // The claims only determine UI restoration. The API verifies the JWT signature.
    const payload = session.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(payload));
    return claims.user_id === session.id && claims.exp > Date.now() / 1000 ? session : null;
  } catch {
    return null;
  }
}

function validSession(session) {
  if (session?.provider === 'firebase' && session.uid && session.email) return { ...session, provider: 'google' };
  if (session?.provider === 'google') return session.uid && session.email ? session : null;
  if (session?.provider === 'password') return validPasswordSession(session);
  return null;
}

export function readAuthSession() {
  if (memorySession !== undefined) return validSession(memorySession);
  try {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(sessionKey)); } catch { /* Fall back to the legacy format. */ }
    if (saved) return validSession(saved);
    const user = JSON.parse(localStorage.getItem(legacyUserKey));
    const token = localStorage.getItem(legacyTokenKey);
    return user && !user.uid ? validPasswordSession(passwordSession(user, token)) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(session) {
  try {
    localStorage.setItem(sessionKey, JSON.stringify(session));
    localStorage.removeItem(legacyUserKey);
    localStorage.removeItem(legacyTokenKey);
    memorySession = undefined;
  } catch {
    memorySession = session;
  }
}

export function clearAuthSession() {
  try {
    localStorage.removeItem(legacyUserKey);
    localStorage.removeItem(legacyTokenKey);
    localStorage.removeItem(sessionKey);
    memorySession = undefined;
  } catch {
    memorySession = null;
  }
}

export function saveFirebaseSessionToken(uid, token) {
  const session = readAuthSession();
  if (session?.provider === 'google' && session.uid === uid && session.token !== token) {
    saveAuthSession({ ...session, token });
  }
}
