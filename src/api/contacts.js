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

// POST companies/contact/create/ -> Contact (201). Body is snake_case; required: company_id, full_name.
// The server trims the name and email, LOWER-CASES the email, treats an email as a duplicate case-insensitively within the
// company (409 "A contact with this email already exists for this company"; the same email in another company is fine), allows
// duplicate names and several contacts without an email, and ignores any system field (data origin, verification status,
// confidence, creator). It also coerces a number name to text and the text "yes" to do_not_contact=true, so send real
// strings and a real boolean. A missing or deactivated company is a 404.
export async function createContact(body) {
  const { data } = await api.post('companies/contact/create/', body);
  return data;
}

// PUT companies/contact/update/ -> Contact (200). Send ONLY the fields that changed: null clears a nullable field (an enum can
// ONLY be cleared with null; "" is a 400), "" also clears text fields and the email, a field left out is untouched. An update with
// nothing to change is a 400 ("Provide at least one field to change"), the name can never be blank or null, do_not_contact is a
// real boolean (null is a 400), and system fields or a company_id in the body are IGNORED (a contact cannot move). The email is
// lower-cased and a duplicate within the company is a 409 (re-sending its own email is fine). 403 unless the caller added the
// contact, owns its company, or is a MANAGER/ADMIN; a missing or deactivated contact is a 404. The server also coerces a number
// name to text and the text "yes" to true, so send real strings and a real boolean.
export async function updateContact(body) {
  const { data } = await api.put('companies/contact/update/', body);
  return data;
}

// DELETE companies/contact/delete/?contact_id=<n> -> envelope only (200 "Contact deleted", no data). A SOFT delete: the contact disappears
// from every contact read and list (get, update and a second delete then answer 404) and its email can be used again in that company.
// Only the person who added it, a MANAGER or an ADMIN (403 otherwise; owning the company is NOT enough). Not reversible through the API.
// Follow-ups linked to it are NOT touched: they keep contactId and contactName, can still be moved, and only reject re-choosing it.
// Quirk: the server also accepts contact_id in a JSON body; always use the documented query parameter.
export async function deleteContact(contactId) {
  await api.delete('companies/contact/delete/', { params: { contact_id: contactId } });
}
