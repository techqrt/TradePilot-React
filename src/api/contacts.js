import { api } from './client.js';

// GET companies/contact/get_all/ -> ContactPage { presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Contact[] }
// Contact: { contactId, companyId, companyName, fullName, jobTitle, seniority, department, buyingRole, influenceLevel,
//   email, phone, linkedinUrl, preferredChannel, dataOrigin, externalRef, doNotContact, verificationStatus,
//   confidence, lastVerifiedAt, createdById, createdAt, updatedAt }
//
// Same paging contract as the company list: `page_num` (NOT `page`, which is silently ignored), `limit` 1 to 100.
// The generic filter is ONE pair, filter_key + filter_value (filter_key: companyId, seniority, department,
// buyingRole, influenceLevel, preferredChannel, dataOrigin, doNotContact). Only send a pair when both halves are set;
// a lone half is silently ignored by the server, and filter_value for doNotContact must be true|false (anything else
// is a server 500). `company_id` limits the list to one company (404 if that company is missing or deactivated).
export async function fetchContacts(
  { page = 1, limit = 10, search = '', filterKey = '', filterValue = '', companyId = '', sortBy = '', sortOrder = '' } = {},
  { signal } = {},
) {
  const params = { page_num: page, limit };
  if (search) params.search_key = search;
  if (filterKey && filterValue) { params.filter_key = filterKey; params.filter_value = filterValue; }
  if (companyId) params.company_id = companyId;
  if (sortBy) {
    params.sort_by = sortBy;
    if (sortOrder) params.sort_order = sortOrder;
  }
  const { data } = await api.get('companies/contact/get_all/', { params, signal });
  return data;
}

// GET companies/contact/get/?contact_id=<n> -> Contact (see fetchContacts for the fields).
// 404 "Contact not found" covers an id that never existed, a deactivated contact and a contact of a
// deactivated company. contact_id must be a positive integer (400 otherwise).
export async function fetchContact(contactId, { signal } = {}) {
  const { data } = await api.get('companies/contact/get/', { params: { contact_id: contactId }, signal });
  return data;
}
