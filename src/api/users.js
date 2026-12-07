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
