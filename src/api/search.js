import { api } from './client.js';

// GET companies/search/get/?search_key=&limit= (the header search box; docs/frontend-changes-search.md in the backend folder).
// Any signed-in person. search_key must be 2 to 100 characters after trimming (less is a 400, so the box does not ask before then);
// limit 1 to 10 rows PER GROUP (default 5). Answer: { companies: { totalCount, items: [{ companyId, displayName, primaryDomain,
// countryCode }] }, contacts: { totalCount, items: [{ contactId, fullName, jobTitle, email, companyId, companyName }] } }.
// Companies match on name, domain and aliases; contacts on name, email and job title; any letter case; each group alphabetical;
// totalCount is the number matched in all, so "see all N" opens the Companies or Contacts list with the same term (`?search=`).
// Not searched: HS codes, phone numbers, notes, follow-ups. A found contact may be Do not contact (the list shows it too).
export const MIN_SEARCH = 2;
export const MAX_SEARCH = 100;

// A term the server will take, or '' when it is too short. Counts characters, not UTF-16 units, and cuts at 100.
export function usableTerm(text) {
  const letters = [...String(text || '').trim()];
  return letters.length < MIN_SEARCH ? '' : letters.slice(0, MAX_SEARCH).join('');
}

export async function searchAll(term, { limit = 5, signal } = {}) {
  const { data } = await api.get('companies/search/get/', { params: { search_key: term, limit }, signal });
  return data;
}

// The list screens open with the box already filled when they are reached from "see all" (`/companies?search=...`).
export function searchFromUrl(locationSearch) {
  return [...(new URLSearchParams(locationSearch).get('search') || '').trim()].slice(0, MAX_SEARCH).join('');
}
