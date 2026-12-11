import { useSyncExternalStore } from 'react';

// Token storage decision: the access token lives in memory only; the refresh token lives in
// sessionStorage (tab-scoped, cleared when the tab closes). Nothing goes to localStorage,
// because screens are injected with dangerouslySetInnerHTML and an XSS bug could read it.
const REFRESH_KEY = 'tp_refresh';

// status: 'restoring' (refresh token found, not yet exchanged) | 'authenticated' | 'anonymous'
// userLoaded: true once auth/me/ has confirmed the user for this session. The user returned by
// login is shown straight away, but auth/me/ stays the source of truth.
let accessToken = null;
let user = null;
let userLoaded = false;
let snapshot = { status: 'anonymous', user: null, userLoaded: false };
const listeners = new Set();

function readRefreshToken() {
  try { return window.sessionStorage.getItem(REFRESH_KEY); } catch { return null; }
}

function writeRefreshToken(token) {
  try {
    if (token) window.sessionStorage.setItem(REFRESH_KEY, token);
    else window.sessionStorage.removeItem(REFRESH_KEY);
  } catch { /* storage blocked: the session then lasts until reload */ }
}

function publish(status) {
  snapshot = { status, user, userLoaded };
  listeners.forEach((listener) => listener());
}

snapshot = { status: readRefreshToken() ? 'restoring' : 'anonymous', user: null, userLoaded: false };

export const getAccessToken = () => accessToken;
export const getRefreshToken = readRefreshToken;

// Accepts the TokenPair fields the API returns (camelCase). Rotating refresh tokens means the
// stored one must be replaced every time.
export function setTokens({ accessToken: access, refreshToken: refresh }) {
  accessToken = access;
  writeRefreshToken(refresh);
  publish('authenticated');
}

// User from the login response: shown immediately, not yet confirmed by auth/me/.
export function setUser(nextUser) {
  user = nextUser || null;
  publish(snapshot.status);
}

// User from auth/me/: confirmed for this session.
export function setCurrentUser(nextUser) {
  user = nextUser || null;
  userLoaded = true;
  publish(snapshot.status);
}

// A change to the signed-in person's own account (their name, saved through auth/user/update/): applied at once so the header chip, the
// greeting and every "me" label follow without asking auth/me/ again. Ignored when nobody is signed in or the account is someone else's.
export function patchCurrentUser(userId, fields) {
  if (!user || user.userId !== userId) return;
  user = { ...user, ...fields };
  publish(snapshot.status);
}

// Drop the in-memory session but keep the refresh token, for when the server could not be reached.
export function suspendSession() {
  accessToken = null;
  user = null;
  userLoaded = false;
  publish('anonymous');
}

export function clearSession() {
  accessToken = null;
  user = null;
  userLoaded = false;
  writeRefreshToken(null);
  publish('anonymous');
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => snapshot;

export function useSession() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
