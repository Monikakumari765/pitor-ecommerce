import { Navigate, useLocation } from 'react-router-dom';

export default function RequireSignIn({ user, ready, children }) {
  const location = useLocation();
  const from = location.pathname + location.search;
  if (!ready) return <p role="status" className="p-8 text-center text-stone-600">Restoring your session…</p>;
  return user ? children : <Navigate to="/login" replace state={{ from }} />;
}
