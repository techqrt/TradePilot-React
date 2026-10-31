import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import LoadingState from '../components/LoadingState.jsx';
import { restoreSession } from './restore.js';
import { useSession } from './session.js';

// Route guard. It reads the real session; there is no client-side "logged in" flag.
export default function RequireAuth({ children }) {
  const { status } = useSession();
  const location = useLocation();

  useEffect(() => {
    if (status === 'restoring') restoreSession();
  }, [status]);

  if (status === 'restoring') return <LoadingState label="Restoring your session…" />;
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}
