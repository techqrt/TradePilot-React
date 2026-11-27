import { api } from './client.js';

const PAGE_LIMIT = 100;

// Every row of one company's list, read page by page; fails as a whole, never a partial list. A company is required: these
// endpoints answer with EVERY company's rows when company_id is empty.
export async function readAllOfCompany(path, companyId) {
  if (!companyId) throw new Error('a company is required');
  const page = async (number) => (await api.get(path, { params: { company_id: companyId, page_num: number, limit: PAGE_LIMIT } })).data;
  const first = await page(1);
  const rest = await Promise.all(Array.from({ length: Math.max((first?.totalPage || 1) - 1, 0) }, (_, index) => page(index + 2)));
  return [first, ...rest].flatMap((result) => result.data);
}

// Several sections of one page need the same data at the same moment. They share one request while it is on its way; nothing is
// kept after it answers, so the next read is always fresh.
const inFlight = new Map();

export function shared(key, load) {
  if (!inFlight.has(key)) {
    const request = load().finally(() => { if (inFlight.get(key) === request) inFlight.delete(key); });
    inFlight.set(key, request);
  }
  return inFlight.get(key);
}

// After a change, a request that was already on its way may carry the old data: do not hand it out again.
export const forgetShared = () => inFlight.clear();
