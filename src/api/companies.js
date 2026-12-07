import { api } from './client.js';
import { forgetShared, shared } from './shared.js';

// GET companies/company/get_all/ -> CompanyPage
//   { presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Company[] }
// Company: { companyId, displayName, entityKind, primaryDomain, countryCode, identityConfidence,
//   identityResolvedAt, ownerId, ownerName, externalRef, mergedIntoId, createdById, createdByName, createdAt, updatedAt }
//
// The page parameter is `page_num`. The prompt called it `page`, and the server silently ignores
// `page` (always returns page 1), so using the wrong name looks like it works. `limit` is 1 to 100.
// Filters: country_code (two letters), entity_kind (COMPANY|BRAND|BOTH|UNRESOLVED), search_key (name,
// domain, aliases), created_by_id (integer of 1 or more). Sort: sort_by (a Company field name, incl. createdById) + sort_order (asc|desc).
// The LIST only (not company/get) also returns contactCount (active contacts) and currentScore (the score the queue and dashboard
// show; null when there is none). Neither can be sorted or filtered on (400).
export async function fetchCompanies(
  { page = 1, limit = 10, search = '', countryCode = '', entityKind = '', createdById = '', sortBy = '', sortOrder = '' } = {},
  { signal } = {},
) {
  const params = { page_num: page, limit };
  if (search) params.search_key = search;
  if (countryCode) params.country_code = countryCode;
  if (entityKind) params.entity_kind = entityKind;
  if (createdById) params.created_by_id = createdById;
  if (sortBy) {
    params.sort_by = sortBy;
    if (sortOrder) params.sort_order = sortOrder;
  }
  const { data } = await api.get('companies/company/get_all/', { params, signal });
  return data;
}

// GET companies/company/get/?company_id=<n> -> Company (see fetchCompanies for the fields).
// 404 "Company not found" is returned both for an id that never existed and for a deactivated
// company, so the two cannot be told apart. company_id must be a positive integer (400 otherwise).
export async function fetchCompany(companyId, { signal } = {}) {
  const { data } = await api.get('companies/company/get/', { params: { company_id: companyId }, signal });
  return data;
}

// The same read for a section loaded with useCompanySection: callers asking at the same moment share one request.
export const loadCompany = (companyId) => shared(`company:${companyId}`, () => fetchCompany(companyId));

// POST companies/company/create/ -> Company (201). Body is snake_case. Only display_name is required.
// The server trims the name, upper-cases country_code, defaults entity_kind to UNRESOLVED, ignores any
// system field (identity confidence, merge target, creator) and ALLOWS a duplicate name. owner_id must be
// an active user (400 on owner_id otherwise). It also coerces a number name to text, so send strings only.
export async function createCompany(body) {
  const { data } = await api.post('companies/company/create/', body);
  return data;
}

// PUT companies/company/update/ -> Company (200). Send ONLY the fields that changed: a field set to null is cleared,
// a field left out is untouched. An update with nothing to change is a 400 ("Provide at least one field to change"),
// the name and entity_kind can never be null, and system fields in the body are ignored. 403 unless the caller
// created the company, owns it, or is a MANAGER/ADMIN; a missing or deactivated company is a 404.
export async function updateCompany(body) {
  const { data } = await api.put('companies/company/update/', body);
  return data;
}

// DELETE companies/company/delete/?company_id=<n> -> envelope only (200 "Company deleted", no data). MANAGER or ADMIN only (a SALES user gets a
// 403 even for a company they created and own). A SOFT delete on the server, but from here it is final: the company, its profile, its contacts
// AND its follow-ups disappear from every read, list and count (reads, writes and a second delete then answer 404).
// Quirk: the server also accepts company_id in a JSON body; always use the documented query parameter.
// Since 2026-12-07 the answer carries `data` {hiddenContacts, hiddenDoNotContact, hiddenFollowUps}: what the delete hid. Missing = null.
export async function deleteCompany(companyId) {
  const { data } = await api.delete('companies/company/delete/', { params: { company_id: companyId } });
  return data ?? null;
}

// PUT companies/company/restore/ { company_id } -> the company again, with its contacts and follow-ups. MANAGER or ADMIN (403); 404 unknown;
// 409 "This company is not deleted" or when it was merged into another one (a merge cannot be undone).
export async function restoreCompany(companyId) {
  const { data } = await api.put('companies/company/restore/', { company_id: Number(companyId) });
  return data;
}

// Sections that show something derived from the company (the profile's Sales Owner) listen for this and read again.
export const COMPANY_CHANGED = 'tp:company-changed';
export const announceCompanyChanged = () => { forgetShared(); window.dispatchEvent(new Event(COMPANY_CHANGED)); };

// A research run that ends can change the company itself (its identity confidence), so the header reads it again.
export const RESEARCH_FINISHED = 'tp:research-finished';
export const announceResearchFinished = () => { announceCompanyChanged(); window.dispatchEvent(new Event(RESEARCH_FINISHED)); };
