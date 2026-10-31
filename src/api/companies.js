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
