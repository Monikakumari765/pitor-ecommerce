import { Link, Navigate, useLocation } from 'react-router-dom';

export default function RequireSignIn({ user, ready, googleProfile, googleSyncError, retryGoogleSync, children }) {
  const location = useLocation();
  const from = location.pathname + location.search;
  if (!ready) return <p role="status" className="p-8 text-center text-sm text-stone-600">Restoring your session…</p>;
  if (!user && googleProfile) {
    return (
      <section className="mx-auto max-w-lg space-y-3 p-8 text-center text-sm text-stone-600">
        <p role="status">Signed in with Google. {googleSyncError || 'Connecting to your Pitor account…'}</p>
        {googleSyncError && (
          <div className="flex flex-wrap justify-center gap-4">
            <button type="button" onClick={retryGoogleSync} className="font-semibold text-forest underline">Retry connection</button>
            <Link to="/login" state={{ from }} className="font-semibold text-forest underline">Use email instead</Link>
          </div>
        )}
      </section>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from }} />;
  return children;
}
