import { api } from './client.js';

// POST auth/login/ -> { tokenType, accessToken, refreshToken, expiresIn, user }
export async function login({ email, password }) {
  const { data } = await api.post('auth/login/', { email, password }, { skipAuth: true });
  return data;
}
