import { LoaderCircle } from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';

export function AuthLoading() {
  return (
    <main role="status" className="mx-auto flex min-h-60 items-center justify-center gap-2 px-4 text-sm text-stone-600">
      <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      Restoring your session…
    </main>
  );
}

export default function RequireSignIn({ isAuthenticated, authLoading, allowGuests = false, children }) {
  const location = useLocation();
  const from = location.pathname + location.search + location.hash;
  if (authLoading) return <AuthLoading />;
  return isAuthenticated || allowGuests ? children : <Navigate to="/login" replace state={{ from }} />;
}
