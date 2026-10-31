import { fetchMe } from '../api/auth.js';
import { setCurrentUser } from './session.js';

let pending = null;

// Single flight: React StrictMode runs effects twice in development, and several components
// may ask at once. Everyone shares one auth/me/ call.
export function loadCurrentUser() {
  if (!pending) {
    pending = fetchMe()
      .then(setCurrentUser)
      .finally(() => { pending = null; });
  }
  return pending;
}
