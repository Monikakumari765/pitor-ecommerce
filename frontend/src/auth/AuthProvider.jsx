import { AuthContext } from './AuthContext';
import { useAuthSession } from './useAuthSession';

export default function AuthProvider({ children }) {
  const session = useAuthSession();
  return <AuthContext.Provider value={session}>{children}</AuthContext.Provider>;
}
