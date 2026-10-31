import axios from 'axios';
import { clearSession, getAccessToken, getRefreshToken, setTokens } from '../auth/session.js';
import { logger } from './logger.js';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const GENERIC_MESSAGES = {
  0: 'Cannot reach the server. Check your connection and try again.',
  429: 'Too many attempts. Try again in a moment.',
  500: 'Something went wrong on the server. Please try again.',
};

// Every failed call rejects with this shape, whatever the cause (envelope error, network, bad body).
export class ApiError extends Error {
  constructor({ status, message, errors = [], fieldErrors = {}, requestId = null, method, url }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    this.fieldErrors = fieldErrors;
    this.requestId = requestId;
    this.method = method;
    this.url = url;
  }
}

// The backend sends `error` as a list with three shapes:
//   plain messages     ["Invalid credentials"]
//   field maps (400)   [{"password": ["This field is required."]}]
//   token failures     [{"detail": "Given token not valid…", "code": "token_not_valid", "messages": [{…}]}]
// Only strings are kept, so nested objects never turn into "[object Object]".
function splitErrorDetail(detail) {
  const errors = [];
  const fieldErrors = {};
  const items = Array.isArray(detail) ? detail : detail ? [detail] : [];
  items.forEach((item) => {
    if (item && typeof item === 'object') {
      if (typeof item.detail === 'string') {
        errors.push(item.detail);
        return;
      }
      Object.entries(item).forEach(([field, messages]) => {
        const texts = [].concat(messages).filter((text) => typeof text === 'string');
        if (texts.length) fieldErrors[field] = [...(fieldErrors[field] || []), ...texts];
      });
    } else if (item !== undefined && item !== null) {
      errors.push(String(item));
    }
  });
  return { errors, fieldErrors };
}

function toApiError(error) {
  if (error instanceof ApiError) return error;
  const response = error.response;
  const base = { method: error.config?.method?.toUpperCase(), url: error.config?.url };
  if (!response) return new ApiError({ ...base, status: 0, message: GENERIC_MESSAGES[0] });

  const { status, data: body } = response;
  const requestId = response.headers?.['x-request-id'] || null;
  // 5xx never shows server text; 429 gets a fixed friendly message.
  if (status >= 500 || status === 429) {
    return new ApiError({ ...base, status, requestId, message: GENERIC_MESSAGES[status] || GENERIC_MESSAGES[500] });
  }
  const { errors, fieldErrors } = splitErrorDetail(body?.error);
  return new ApiError({ ...base, status, requestId, errors, fieldErrors, message: body?.message || 'The request could not be completed.' });
}

export const api = axios.create({ baseURL, timeout: 30000, headers: { Accept: 'application/json' } });

// Pass `{ skipAuth: true }` on login, refresh and register: no bearer, no refresh-and-retry.
api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token && !config.skipAuth) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshing = null;

// The server rejected the token itself (as opposed to being unreachable or failing). Only then is
// the session really over; a timeout or a 500 must not log the user out.
export const isTokenRejection = (error) => [400, 401, 403].includes(error?.status);

// Single flight: concurrent 401s wait on the same refresh. This matters because the refresh
// token is single-use; a second parallel refresh would be rejected and log the user out.
export function refreshAccessToken() {
  if (!refreshing) {
    const refresh = getRefreshToken();
    if (!refresh) return Promise.reject(new ApiError({ status: 401, message: 'Your session has ended. Please sign in again.' }));
    refreshing = api
      .post('auth/refresh/', { refresh }, { skipAuth: true })
      .then(({ data }) => {
        // Signed out (or signed in as someone else) while this was in flight: drop the result.
        // Status 0 is not a token rejection, so callers do not clear whatever session exists now.
        if (getRefreshToken() !== refresh) throw new ApiError({ status: 0, message: 'Your session changed. Please try again.' });
        setTokens(data);
        return data.accessToken;
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

api.interceptors.response.use(
  (response) => {
    const body = response.data;
    if (!body || typeof body !== 'object' || body.status !== true) {
      throw new ApiError({
        status: response.status,
        message: GENERIC_MESSAGES[500],
        requestId: response.headers?.['x-request-id'] || null,
        method: response.config?.method?.toUpperCase(),
        url: response.config?.url,
      });
    }
    const { status: _status, message, data, ...rest } = body;
    return { data, message, ...rest };
  },
  async (error) => {
    if (axios.isCancel(error)) throw error; // superseded request: nothing to report or log
    const apiError = toApiError(error);
    const original = error.config;
    if (apiError.status === 401 && original && !original.skipAuth) {
      if (!original.retried) {
        original.retried = true;
        const current = getAccessToken();
        try {
          // If another call already refreshed while this one was in flight, its token is stale but
          // the session holds a fresh one: retry with it instead of burning another refresh token.
          if (!current || original.headers?.Authorization === `Bearer ${current}`) await refreshAccessToken();
        } catch (refreshError) {
          if (!isTokenRejection(refreshError)) throw refreshError; // server down or failing: keep the session
          clearSession();
          throw apiError;
        }
        return api(original);
      }
      // A fresh token was still refused: the session is not usable.
      clearSession();
    }
    logger.apiError(apiError);
    throw apiError;
  },
);
