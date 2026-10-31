// Single console entry point. It only ever prints a fixed set of safe fields, so tokens,
// passwords and response bodies cannot leak through it by accident.
const SAFE_FIELDS = ['status', 'message', 'requestId', 'method', 'url'];

function pick(details = {}) {
  return Object.fromEntries(SAFE_FIELDS.filter((key) => details[key] !== undefined).map((key) => [key, details[key]]));
}

export const logger = {
  info: (scope, message) => console.info(`[${scope}] ${message}`),
  warn: (scope, message, details) => console.warn(`[${scope}] ${message}`, pick(details)),
  apiError: (error) => console.error(`[api] ${error.method || ''} ${error.url || ''} failed`, pick(error)),
};
