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
