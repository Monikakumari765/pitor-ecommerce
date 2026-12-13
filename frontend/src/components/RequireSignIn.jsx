import { Link, Navigate, useLocation } from 'react-router-dom';

export default function RequireSignIn({ user, ready, googleProfile, googleSyncError, retryGoogleSync, allowGoogleProfile, children }) {
  const location = useLocation();
  const from = location.pathname + location.search;
  if (!ready) return <p role="status" className="p-8 text-center text-sm text-stone-600">Restoring your session…</p>;
  if (!user && !googleProfile) return <Navigate to="/login" replace state={{ from }} />;
  return (
    <>
      {!user && (
        <section className={allowGoogleProfile
          ? 'mx-auto mt-4 max-w-7xl space-y-2 border-y border-warm bg-paper px-4 py-3 text-sm text-stone-700 sm:px-6 lg:px-8'
          : 'mx-auto max-w-lg space-y-3 p-8 text-center text-sm text-stone-600'}>
          <p role="status">Signed in with Google. {googleSyncError || 'Connecting to your Pitor account…'}</p>
          {googleSyncError && (
            <div className={`flex flex-wrap gap-4 ${allowGoogleProfile ? '' : 'justify-center'}`}>
              <button type="button" onClick={retryGoogleSync} className="font-semibold text-forest underline">Retry connection</button>
              <Link to="/login" state={{ from }} className="font-semibold text-forest underline">Use email instead</Link>
            </div>
          )}
        </section>
      )}
      {(user || allowGoogleProfile) && children}
    </>
  );
}
