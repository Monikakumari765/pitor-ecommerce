import { Navigate, useLocation } from 'react-router-dom';

export default function RequireSignIn({ user, ready, children }) {
  const location = useLocation();
  if (!ready) return <p role="status" className="p-8 text-center text-sm text-stone-600">Restoring your session…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}
