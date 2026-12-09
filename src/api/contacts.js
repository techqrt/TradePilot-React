import { api } from './client.js';

// GET companies/contact/get_all/ -> ContactPage { presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Contact[] }
// Contact: { contactId, companyId, companyName, fullName, jobTitle, seniority, department, buyingRole, influenceLevel,
//   email, phone, linkedinUrl, preferredChannel, dataOrigin, externalRef, doNotContact, verificationStatus,
//   confidence, lastVerifiedAt, createdById, createdByName, createdAt, updatedAt, companyCountryCode, companyOwnerName }
//
// Same paging contract as the company list: `page_num` (NOT `page`, which is silently ignored), `limit` 1 to 100.
// FILTERS (since backend K2): seniority, department, buying_role, influence_level, preferred_channel, data_origin,
// do_not_contact (true|false) and created_by_id are separate optional parameters that combine with each other, with
// `company_id` and with `search_key`. A blank value is simply not sent; a value that is not allowed is a 400 (the screen
// only offers allowed values). `companyCountryCode` and `companyOwnerName` are read-only fields (null when the company has none)
// and cannot be sorted or filtered on. The old single filter_key + filter_value pair still works and is kept only for callers
// that used it (the company delete count); `company_id` for a missing or deactivated company is a 404.
export const CONTACT_FILTER_PARAMS = {
  seniority: 'seniority', department: 'department', buyingRole: 'buying_role', influenceLevel: 'influence_level',
  preferredChannel: 'preferred_channel', dataOrigin: 'data_origin', doNotContact: 'do_not_contact', createdById: 'created_by_id',
};

export async function fetchContacts(
  { page = 1, limit = 10, search = '', filterKey = '', filterValue = '', companyId = '', sortBy = '', sortOrder = '', filters = {} } = {},
  { signal } = {},
) {
  const params = { page_num: page, limit };
  if (search) params.search_key = search;
  if (filterKey && filterValue) { params.filter_key = filterKey; params.filter_value = filterValue; }
  for (const [name, param] of Object.entries(CONTACT_FILTER_PARAMS)) {
    const value = filters[name];
    if (value !== undefined && value !== null && value !== '') params[param] = value;
  }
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

// PUT companies/contact/verify/ { contact_id } -> the Contact (verificationStatus VERIFIED, lastVerifiedAt now). MANAGER or ADMIN only (SALES 403).
// Evidence decides, never the person's word: it works only when the company's profile already holds a VERIFIED value equal to the contact's email
// (case ignored) or phone (digits only, so a different dialling prefix is a different number); otherwise 409 with a message that says to confirm the
// claim first (show it as it is). A contact with no email or phone is a 409 too. Asking again renews lastVerifiedAt. 404 unknown or deleted;
// a missing, 0 or non-integer id is 400. The id is sent in the body only (the address with no body is a 400).
// Editing a verified contact's email or phone (companies/contact/update/) sets it back to USER_PROVIDED and clears lastVerifiedAt; other edits keep it.
export async function verifyContact(contactId) {
  const { data } = await api.put('companies/contact/verify/', { contact_id: contactId });
  return data;
}
