// A picker value is 'keep', 'none', 'me' (the fallback when the user list could not be read) or a user id as text.
// Returns the id to send, or null when the value names nobody.
export function personId(value, myId) {
  if (value === 'me') return myId || null;
  return /^[1-9]\d{0,14}$/.test(value || '') ? Number(value) : null;
}
export const roleWord = (role) => ({ ADMIN: 'Admin', MANAGER: 'Manager', SALES: 'Sales' }[role] || '');
export const personLabel = (person) => `${person.name}${roleWord(person.role) ? ` (${roleWord(person.role)})` : ''}`;
