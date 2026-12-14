import { getAccessToken } from '../auth/session.js';
import { api } from './client.js';

// GET auth/me/ -> { userId, email, name, role, isActive, lastLogin, createdAt, updatedAt }
export async function fetchMe() {
  const { data } = await api.get('auth/me/');
  return data;
}

// POST auth/login/ -> { tokenType, accessToken, refreshToken, expiresIn, user }
export async function login({ email, password }) {
  const { data } = await api.post('auth/login/', { email, password }, { skipAuth: true });
  return data;
}

// POST auth/logout/ -> { status, message } (no data). Needs a bearer token, and revokes `refresh`.
// skipAuth: no automatic refresh-and-retry here. A retry would revoke a refresh token that the
// refresh itself just retired, leaving the new one alive. signOut() handles a 401 explicitly.
export async function logout({ refresh }) {
  const token = getAccessToken();
  await api.post('auth/logout/', { refresh }, {
    skipAuth: true,
    timeout: 4000,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

// PUT auth/user/update_password/ -> TokenPair { tokenType, accessToken, refreshToken, expiresIn }
// Signs every OTHER session out and returns a fresh pair for this one: the caller must store it.
// Goes through the normal interceptor: a 401 for an expired access token refreshes and retries, which
// is safe here because nothing changes until the password is actually accepted.
export async function changePassword({ currentPassword, newPassword }) {
  const { data } = await api.put('auth/user/update_password/', {
    current_password: currentPassword,
    new_password: newPassword,
  });
  return data;
}

// POST auth/user/create/ (ADMIN only) -> the created user { userId, email, name, role, isActive, ... }
// Role defaults to SALES on the server when omitted; the form always sends it explicitly.
export async function createUser({ email, name, role, password }) {
  const { data } = await api.post('auth/user/create/', { email, name, role, password });
  return data;
}

// POST auth/register/ (public) -> 202 { status, message } with no data. The reply is identical whether or not
// the email is already registered, so the screen must never claim an account exists or can sign in.
// The account stays inactive until an ADMIN activates it. `role` is omitted: the server defaults to SALES
// and an administrator decides the real role. Limited to 5 registrations an hour per address (429).
export async function register({ email, name, password }) {
  await api.post('auth/register/', { email, name, password }, { skipAuth: true });
}

// POST auth/password/forgot/ (public) -> 202 with a fixed message, the same for every email (an unknown or
// deactivated one included), so the screen shows that message as it is and never says an email was not found.
// 400 for a missing or invalid email; 429 after 5 requests an hour from one address (3 an hour for one email).
export async function forgotPassword({ email }) {
  const { message } = await api.post('auth/password/forgot/', { email }, { skipAuth: true });
  return message;
}

// POST auth/password/reset/ (public) -> 200. The link works once, for 60 minutes. A wrong, used or expired link (or a
// deactivated account) is a 400 with the message "This reset link is invalid or has expired" (also under `token`);
// a weak password is a 400 under `new_password` and the link still works. Every session of the account ends on
// success, so the caller must clear the stored tokens. 429 after 10 tries an hour from one address.
export async function resetPassword({ uid, token, newPassword }) {
  const { message } = await api.post('auth/password/reset/', { uid, token, new_password: newPassword }, { skipAuth: true });
  return message;
}
