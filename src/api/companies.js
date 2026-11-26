import { api } from './client.js';

// GET companies/company/get_all/ -> CompanyPage
//   { presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Company[] }
// Company: { companyId, displayName, entityKind, primaryDomain, countryCode, identityConfidence,
//   identityResolvedAt, ownerId, ownerName, externalRef, mergedIntoId, createdById, createdAt, updatedAt }
//
// The page parameter is `page_num`. The prompt called it `page`, and the server silently ignores
// `page` (always returns page 1), so using the wrong name looks like it works. `limit` is 1 to 100.
// Filters: country_code (two letters), entity_kind (COMPANY|BRAND|BOTH|UNRESOLVED), search_key (name,
// domain, aliases). Sort: sort_by (a Company field name) + sort_order (asc|desc).
export async function fetchCompanies(
  { page = 1, limit = 10, search = '', countryCode = '', entityKind = '', sortBy = '', sortOrder = '' } = {},
  { signal } = {},
) {
  const params = { page_num: page, limit };
  if (search) params.search_key = search;
  if (countryCode) params.country_code = countryCode;
  if (entityKind) params.entity_kind = entityKind;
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

// Sections that show something derived from the company (the profile's Sales Owner) listen for this and read again.
export const COMPANY_CHANGED = 'tp:company-changed';
export const announceCompanyChanged = () => window.dispatchEvent(new Event(COMPANY_CHANGED));
