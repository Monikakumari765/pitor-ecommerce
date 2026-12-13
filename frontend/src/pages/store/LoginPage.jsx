import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { firebaseAuth, hasFirebaseApiKey } from '../../auth/firebase';
import { AuthLoading } from '../../components/RequireSignIn';
import { loginUser, registerUser } from '../../services/api';
import styles from './LoginPage.module.css';

const accountModes = [
  { id: 'login', label: 'Login' },
  { id: 'signup', label: 'Sign Up' },
];

const googleSetupNote = hasFirebaseApiKey
  ? 'Google sign-in setup is incomplete. You can still use email and password.'
  : 'Google sign-in is not configured. You can still use email and password.';

function googleSignInMessage(error) {
  const code = error.code || 'auth/unknown';
  const messages = {
    'auth/popup-closed-by-user': 'The Google sign-in window was closed. Try again when ready.',
    'auth/unauthorized-domain': `This domain (${window.location.hostname}) is not authorized in Firebase Console.`,
    'auth/operation-not-allowed': 'Google sign-in has not been enabled for Pitor.',
    'auth/invalid-api-key': 'Google sign-in is unavailable because its Firebase setup is invalid. You can still use email and password.',
    'auth/network-request-failed': 'Could not reach Google. Check your connection and try again.',
    'auth/web-storage-unsupported': 'Google sign-in needs browser storage. Allow it for this site or sign in with email.',
    'auth/redirect-result-missing': 'Google sign-in could not finish after returning to Pitor. Allow popups for this site and try again, or sign in with email.',
  };
  const detail = messages[code] || 'Try again or sign in with email.';
  return `Google sign-in failed (${code}). ${detail}`;
}

function destinationOrHome(destination, fallback = '/') {
  if (typeof destination !== 'string' || !destination.startsWith('/') || destination.includes('\\')) return fallback;
  try {
    const url = new URL(destination, window.location.origin);
    const path = decodeURIComponent(url.pathname).replace(/\/+$/, '').toLowerCase();
    if (url.origin === window.location.origin && path !== '/login') {
      return url.pathname + url.search + url.hash;
    }
  } catch {
    // A malformed destination falls back to the store.
  }
  return fallback;
}

export default function LoginPage({ notify }) {
  const {
    authLoading, isAuthenticated, signInWithPitor, signInWithGoogle,
    googleRedirect, checkingGoogleRedirect, clearGoogleRedirect,
  } = useAuth();
  const id = useId();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(null);
  const connectingToGoogle = pending === 'google' || checkingGoogleRedirect;
  const isSubmitting = pending !== null || checkingGoogleRedirect;
  const navigate = useNavigate();
  const destination = useLocation().state?.from;
  const redirected = useRef(false);
  const visibleError = error ?? (googleRedirect?.error ? googleSignInMessage(googleRedirect.error) : '');

  function chooseMode(nextMode) {
    setMode(nextMode);
    setShowPassword(false);
    setError('');
    clearGoogleRedirect();
  }

  function handleTabKey(event) {
    const lastIndex = accountModes.length - 1;
    const currentIndex = accountModes.findIndex(({ id }) => id === mode);
    const nextIndex = {
      ArrowLeft: (currentIndex + lastIndex) % accountModes.length,
      ArrowRight: (currentIndex + 1) % accountModes.length,
      Home: 0,
      End: lastIndex,
    }[event.key];
    if (typeof nextIndex !== 'number' || isSubmitting) return;
    event.preventDefault();
    event.currentTarget.querySelectorAll('[role="tab"]')[nextIndex]?.focus();
    chooseMode(accountModes[nextIndex].id);
  }

  const finish = useCallback((user, requestedDestination = destination) => {
    redirected.current = true;
    notify(`Signed in as ${user.displayName || user.name}.`);
    const next = destinationOrHome(requestedDestination, user.role === 'ADMIN' ? '/admin' : '/');
    navigate(next, { replace: true });
  }, [destination, navigate, notify]);

  useEffect(() => {
    if (authLoading || !isAuthenticated || pending !== null || redirected.current) return;
    redirected.current = true;
    if (googleRedirect?.user) {
      clearGoogleRedirect();
      notify(`Signed in as ${googleRedirect.user.displayName}.`);
    }
    navigate(destinationOrHome(googleRedirect?.destination ?? destination), { replace: true });
  }, [authLoading, clearGoogleRedirect, destination, googleRedirect, isAuthenticated, navigate, notify, pending]);

  async function continueWithGoogle() {
    setError('');
    clearGoogleRedirect();
    setPending('google');
    try {
      const user = await signInWithGoogle(destination);
      if (user) finish(user);
    } catch (error) {
      console.error('Google Sign-In Error:', error.code, error.message);
      setError(googleSignInMessage(error));
    } finally {
      setPending(null);
    }
  }

  const fillDemoAdmin = () => {
    chooseMode('login');
    setEmail('admin@pitor.com');
    setPassword('admin123');
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    clearGoogleRedirect();
    setPending('email');
    try {
      const result = mode === 'login'
        ? await loginUser({ email, password })
        : await registerUser({ name, email, password });
      finish(await signInWithPitor(result));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to complete sign in. Try again.');
    } finally {
      setPending(null);
    }
  };

  if (authLoading) return <AuthLoading />;
  if (isAuthenticated) return null;

  return (
    <main className="bg-cream sm:px-4 md:min-h-[calc(100dvh-4rem)] md:py-12">
      <section className={styles.card} aria-labelledby={`${id}-title`}>
        <header className={styles.heading}>
          <p className={styles.eyebrow}>PITOR ACCOUNT</p>
          <h1 id={`${id}-title`} className={styles.title}>
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className={styles.subtitle}>{mode === 'login' ? 'Sign in to view and manage your orders.' : 'Save your details and track your orders.'}</p>
        </header>

        <button type="button" disabled={!firebaseAuth || isSubmitting} aria-busy={connectingToGoogle} aria-describedby={!firebaseAuth ? `${id}-google-note` : undefined} onClick={continueWithGoogle} className={styles.googleButton}>
          <svg aria-hidden="true" viewBox="0 0 48 48" width="18" height="18" focusable="false">
            <path fill="#4285F4" d="M43.61 24.46c0-1.36-.12-2.67-.34-3.92H24v7.42h11a9.4 9.4 0 0 1-4.08 6.17v5.13h6.61c3.87-3.57 6.08-8.83 6.08-14.8Z" />
            <path fill="#34A853" d="M24 44c5.51 0 10.13-1.83 13.51-4.74l-6.61-5.13c-1.83 1.23-4.17 1.96-6.9 1.96-5.33 0-9.85-3.6-11.47-8.45H5.72v5.28A20 20 0 0 0 24 44Z" />
            <path fill="#FBBC05" d="M12.53 27.64A12 12 0 0 1 12 24c0-1.27.21-2.49.53-3.64v-5.28H5.72A20 20 0 0 0 4 24c0 3.22.77 6.27 1.72 8.92l6.81-5.28Z" />
            <path fill="#EA4335" d="M24 11.91c3 0 5.68 1.03 7.8 3.06l5.85-5.85C34.12 5.83 29.5 4 24 4A20 20 0 0 0 5.72 15.08l6.81 5.28C14.15 15.51 18.67 11.91 24 11.91Z" />
          </svg>
          {connectingToGoogle ? 'Connecting to Google…' : 'Continue with Google'}
        </button>
        {!firebaseAuth && <p id={`${id}-google-note`} className={styles.googleNote}>{googleSetupNote}</p>}
        <p className={styles.divider}>OR CONTINUE WITH EMAIL</p>

        <div className={styles.tabs} role="tablist" aria-label="Account access" onKeyDown={handleTabKey}>
          {accountModes.map(({ id: tab, label }) => (
            <button
              key={tab}
              id={`${id}-${tab}`}
              type="button"
              disabled={isSubmitting}
              role="tab"
              aria-selected={mode === tab}
              aria-controls={`${id}-form`}
              tabIndex={mode === tab ? 0 : -1}
              onClick={() => chooseMode(tab)}
              className={styles.tab}
            >
              {label}
            </button>
          ))}
        </div>

        <div id={`${id}-form`} role="tabpanel" aria-labelledby={`${id}-${mode}`}>
          <form onSubmit={submit} className={styles.form} aria-busy={pending === 'email'}>
            {mode === 'signup' && (
              <label className={styles.label}>
                Name
                <input
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className={styles.input}
                />
              </label>
            )}
            <label className={styles.label}>
              Email
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={styles.input}
              />
            </label>
            <div className={styles.label}>
              <label htmlFor={`${id}-password`}>Password</label>
              <div className={styles.passwordField}>
                <input
                  id={`${id}-password`}
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className={styles.input}
                />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-controls={`${id}-password`} aria-label={showPassword ? 'Hide password' : 'Show password'} className={styles.passwordToggle}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {visibleError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{visibleError}</p>}

            <button
              type="submit"
              disabled={isSubmitting}
              className={styles.submit}
            >
              {pending === 'email' ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </div>

        {mode === 'login' && import.meta.env.DEV && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={fillDemoAdmin}
            className={styles.demoButton}
          >
            Fill Demo Admin Credentials
          </button>
        )}

        <p className={styles.footer}>
          <Link to="/" className={styles.shoppingLink}>Continue shopping</Link>
        </p>
      </section>
    </main>
  );
}
