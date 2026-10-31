import { logout } from '../api/auth.js';
import { refreshAccessToken } from '../api/client.js';
import { logger } from '../api/logger.js';
import { clearSession, getRefreshToken } from './session.js';

// Do not keep the user waiting on a slow server: after this long the session is cleared anyway.
const DEADLINE_MS = 4000;

let pending = null;

async function revokeOnServer() {
  const refresh = getRefreshToken();
  if (!refresh) return;
  try {
    await logout({ refresh });
  } catch (error) {
    if (error.status !== 401) {
      logger.warn('session', 'Sign out: could not revoke the refresh token on the server', error);
      return;
    }
    // 401 means the access token expired (or the refresh token is already dead; the refresh below
    // then fails too and there is nothing left to revoke). Refresh once and revoke the NEW token.
    try {
      await refreshAccessToken();
      await logout({ refresh: getRefreshToken() });
    } catch (retryError) {
      logger.warn('session', 'Sign out: refresh token was not revoked on the server', retryError);
    }
  }
}

// Revoke the refresh token on the server, then end the session locally. The local sign-out
// always happens, whatever the server answers, so a failing backend can never trap the user.
export function signOut() {
  if (!pending) {
    const deadline = new Promise((resolve) => { setTimeout(resolve, DEADLINE_MS); });
    pending = Promise.race([revokeOnServer(), deadline])
      .finally(() => {
        clearSession();
        pending = null;
      });
  }
  return pending;
}
