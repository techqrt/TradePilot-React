// Presentation only. The backend decides what a role may do and answers 403 otherwise; hiding a
// menu entry here is a courtesy, never a security control.
const ROLE_LABELS = {
  ADMIN: 'Administrator',
  MANAGER: 'Manager',
  SALES: 'Sales',
};

export const isKnownRole = (role) => Object.hasOwn(ROLE_LABELS, role);

export const roleLabel = (role) => (isKnownRole(role) ? ROLE_LABELS[role] : 'Unknown role');

// Pages (route names) a signed-in user whose role is missing or unrecognised may still see.
// This is the "least access" set. Known roles see every page until the backend defines
// per-role restrictions; add them here when it does.
const LEAST_ACCESS_PAGES = new Set(['dashboard']);

export const canSeePage = (role, page) => isKnownRole(role) || LEAST_ACCESS_PAGES.has(page);
