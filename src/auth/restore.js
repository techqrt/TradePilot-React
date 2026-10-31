import { refreshAccessToken } from '../api/client.js';
import { clearSession } from './session.js';

let pending = null;

// After a reload the access token is gone but the refresh token survives in sessionStorage.
// Exchange it once. React StrictMode runs effects twice in development, so this must be single
// flight: the refresh token is single-use.
export function restoreSession() {
  if (!pending) {
    pending = refreshAccessToken()
      .catch(() => clearSession())
      .finally(() => { pending = null; });
  }
  return pending;
}
