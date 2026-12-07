import { api } from './client.js';

const PAGE_LIMIT = 100;
const FRESH_MS = 60 * 1000;

// GET auth/user/get_all/ for every signed-in role: the ACTIVE people as {userId, name, role}, sorted by name (an ADMIN also gets email and
// inactive accounts; this reader never uses those). Meant for owner and assignee pickers. `page_num`, `limit` 1 to 100.
async function readAll() {
  const page = async (number) => (await api.get('auth/user/get_all/', { params: { page_num: number, limit: PAGE_LIMIT } })).data;
  const first = await page(1);
  const rest = await Promise.all(Array.from({ length: Math.max((first?.totalPage || 1) - 1, 0) }, (_, index) => page(index + 2)));
  const users = [first, ...rest].flatMap((result) => result.data);
  if (!users.every((user) => Number.isInteger(user?.userId) && typeof user?.name === 'string')) throw new Error('unexpected answer');
  return users.map(({ userId, name, role }) => ({ userId, name, role }));
}

// One read shared by every form on the page, kept for a minute so opening a second form does not ask again; a failure is never kept.
let cached = null;
export function loadUsers() {
  if (!cached || Date.now() - cached.at > FRESH_MS) {
    const request = readAll();
    cached = { at: Date.now(), request };
    request.catch(() => { if (cached?.request === request) cached = null; });
  }
  return cached.request;
}
export const forgetUsers = () => { cached = null; };

// ---- ADMIN user management (the Settings > Users card) ----

// GET auth/user/get_all/ as an ADMIN: every account with email, isActive, lastLogin, dates. `search_key` (name), `role`, and the
// generic pair filter_key=isActive + filter_value=true|false (a non-admin gets 400 for it). page_num (not page), limit 1 to 100.
export async function fetchAccounts({ page = 1, limit = 10, search = '', role = '', active = '' } = {}, { signal } = {}) {
  const params = { page_num: page, limit };
  if (search) params.search_key = search;
  if (role) params.role = role;
  if (active === 'true' || active === 'false') { params.filter_key = 'isActive'; params.filter_value = active; }
  const { data } = await api.get('auth/user/get_all/', { params, signal });
  return data;
}

// PUT auth/user/update/ { target_user_id, name?, role?, is_active? } -> the account plus ownedCompanies and openFollowUps (what a
// deactivated person still holds). ADMIN for anyone; anyone may change their OWN name; nobody may change their own role or deactivate
// themselves (409). Nothing in the address is read (the parameter is target_user_id, not user_id). The email cannot be changed.
// A role change or deactivation ends that person's refresh tokens.
export async function updateAccount(body) {
  const { data } = await api.put('auth/user/update/', body);
  forgetUsers();
  return data;
}

// PUT auth/user/reset_password/ { target_user_id, new_password } (ADMIN) -> envelope only. Signs that person out everywhere; nothing forces
// them to change it. Not for your own account (409: use update_password). The same strength rules as a new account (400 on new_password).
export async function resetPassword({ targetUserId, newPassword }) {
  await api.put('auth/user/reset_password/', { target_user_id: targetUserId, new_password: newPassword });
}
