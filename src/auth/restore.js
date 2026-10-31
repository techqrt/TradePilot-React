import { isTokenRejection, refreshAccessToken } from '../api/client.js';
import { logger } from '../api/logger.js';
import { clearSession, suspendSession } from './session.js';

let pending = null;

// After a reload the access token is gone but the refresh token survives in sessionStorage.
// Exchange it once. React StrictMode runs effects twice in development, so this must be single
// flight: the refresh token is single-use.
export function restoreSession() {
  if (!pending) {
    pending = refreshAccessToken()
      .catch((error) => {
        if (isTokenRejection(error)) {
          clearSession(); // the server no longer accepts it
        } else {
          // Server unreachable or failing: go to sign-in but keep the refresh token, so a reload retries.
          logger.warn('session', 'Could not restore the session; reload to try again', error);
          suspendSession();
        }
      })
      .finally(() => { pending = null; });
  }
  return pending;
}
