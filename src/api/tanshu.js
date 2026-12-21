import { api } from './client.js';

// Tanshu's own knowledge: what it sells and to whom. Everyone signed in reads; only a MANAGER or an ADMIN writes (403 otherwise). JSON bodies;
// a list holds at most 50 texts of at most 255 characters; names and text up to 255, long text up to 5,000.

// GET tanshu/profile/get/ -> { companyName, website, overview, targetCustomerTypes[], targetMarkets[], salesStrengths, sourcingStrengths,
// updatedByName, updatedAt }; an unsaved profile is all empty (null name and website, "" text, [] lists, null updatedAt).
export async function fetchTanshuProfile({ signal } = {}) {
  const { data } = await api.get('tanshu/profile/get/', { signal });
  return data;
}

// PUT tanshu/profile/update/ with ONLY the changed fields (none = 400). "" clears the name and the website; overview and strengths cannot be
// null (send ""); a list is replaced as a whole ([] clears it; the server trims, drops blanks and repeats). Answers the saved profile.
export async function updateTanshuProfile(body) {
  const { data } = await api.put('tanshu/profile/update/', body);
  return data;
}

// GET tanshu/capability/get_all/ -> page of { capabilityId, category, productName, description, materials[], moqMin, moqMax, priceMin, priceMax,
// priceCurrency, targetMarkets[], certifications[], differentiators (TEXT, not a list), leadTimeDays, createdByName,
// specifications { colors[], sizes[], shapes[], features[], construction[], filling[], finishes[] } (empty keys are left out; brochure products have no price or order size: null) ... }.
// search_key (product, category, description), category (exact), page_num (not page), limit 1 to 100. Prices come back as numbers.
export async function fetchCapabilities({ page = 1, limit = 10, search = '' } = {}, { signal } = {}) {
  const params = { page_num: page, limit };
  if (search) params.search_key = search;
  const { data } = await api.get('tanshu/capability/get_all/', { params, signal });
  return data;
}

// POST tanshu/capability/create/ (category and product_name required; a price needs a currency; a low value cannot be above the high one)
export async function createCapability(body) {
  const { data } = await api.post('tanshu/capability/create/', body);
  return data;
}

// PUT tanshu/capability/update/ { capability_id, ...changes }: null clears a number or the currency, [] clears a list, "" clears text.
// `specifications` replaces the whole object: leave it out to keep what is stored, send {} to clear it (a text instead of a list is a 400).
export async function updateCapability(body) {
  const { data } = await api.put('tanshu/capability/update/', body);
  return data;
}

// DELETE tanshu/capability/delete/?capability_id=<n> -> 200 "Capability deleted" with no data; a second delete is 404. Always send the id in
// the address (a body alone is refused).
export async function deleteCapability(capabilityId) {
  await api.delete('tanshu/capability/delete/', { params: { capability_id: capabilityId } });
}
