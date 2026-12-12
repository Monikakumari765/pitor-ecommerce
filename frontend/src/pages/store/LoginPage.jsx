import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { firebaseAuth } from '../../auth/firebase';
import { loginUser, registerUser } from '../../services/api';

export default function LoginPage({ onAuthenticated, onGoogleSignIn, notify }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const isSubmitting = pending !== null;
  const navigate = useNavigate();
  const destination = useLocation().state?.from;

  function finish(user) {
    notify(`Signed in as ${user.displayName || user.name}.`);
    const next = typeof destination === 'string' && destination.startsWith('/') && !destination.startsWith('//')
      ? destination
      : user.role === 'ADMIN' ? '/admin' : '/';
    navigate(next, { replace: true });
  }

  async function continueWithGoogle() {
    setError('');
    setPending('google');
    try {
      finish(await onGoogleSignIn());
    } catch (requestError) {
      const messages = {
        'auth/popup-closed-by-user': 'The Google sign-in window was closed. Try again when ready.',
        'auth/popup-blocked': 'Allow popups for this site, then try Google sign-in again.',
        'auth/unauthorized-domain': 'Google sign-in has not been enabled for this domain.',
        'auth/network-request-failed': 'Could not reach Google. Check your connection and try again.',
      };
      setError(requestError.response?.data?.error || messages[requestError.code] || 'Unable to sign in with Google. Try again.');
    } finally {
      setPending(null);
    }
  }

  const fillDemoAdmin = () => {
    setMode('login');
    setEmail('admin@pitor.com');
    setPassword('admin123');
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setPending('email');
    try {
      const result = mode === 'login'
        ? await loginUser({ email, password })
        : await registerUser({ name, email, password });
      finish(await onAuthenticated(result));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to complete sign in. Try again.');
    } finally {
      setPending(null);
    }
  };

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-cream px-4 py-12">
      <section className="mx-auto max-w-md rounded-2xl border border-warm bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Pitor Account</p>
          <h1 className="mt-2 font-serif text-2xl font-bold text-gray-900">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="mt-2 text-sm text-gray-500">Sign in to manage your account and orders.</p>
        </div>

        <button type="button" disabled={!firebaseAuth || isSubmitting} onClick={continueWithGoogle} className="mb-3 w-full rounded-lg bg-forest px-4 py-3 font-semibold text-white hover:bg-forest-hover disabled:opacity-60">
          {pending === 'google' ? 'Connecting to Google…' : 'Continue with Google'}
        </button>
        {!firebaseAuth && <p className="mb-3 text-center text-sm text-stone-600">Google sign-in is not configured. You can still use email and password.</p>}
        <p className="mb-3 text-center text-sm text-stone-600">Or continue with email</p>

        <div className="mb-6 grid grid-cols-2 rounded-lg bg-gray-100 p-1" role="tablist" aria-label="Account access">
          <button
            type="button"
            disabled={isSubmitting}
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => { setMode('login'); setError(''); }}
            className={`rounded-md px-3 py-2 text-sm font-semibold ${mode === 'login' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600'}`}
          >
            Login
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => { setMode('signup'); setError(''); }}
            className={`rounded-md px-3 py-2 text-sm font-semibold ${mode === 'signup' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600'}`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === 'signup' && (
            <label className="block text-sm font-medium text-gray-700">
              Name
              <input
                required
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
          )}
          <label className="block text-sm font-medium text-gray-700">
            Email
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="block text-sm font-medium text-gray-700">
            Password
            <input
              required
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </label>

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending === 'email' ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        {mode === 'login' && import.meta.env.DEV && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={fillDemoAdmin}
            className="mt-4 w-full rounded-lg border border-blue-200 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-50"
          >
            Fill Demo Admin Credentials
          </button>
        )}

        <p className="mt-6 text-center text-sm text-gray-500">
          <Link to="/" className="font-medium text-blue-700 hover:underline">Continue shopping</Link>
        </p>
      </section>
    </main>
  );
}
