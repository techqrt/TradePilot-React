import { api } from './client.js';
import { forgetShared } from './shared.js';

// GET companies/resolution/get_all/ (any signed-in role): one row per ACTIVE company.
//   { companyId, displayName, primaryDomain, countryCode, ownerId, ownerName, identityConfidence, state (RESOLVED | NEEDS_REVIEW |
//     NO_CANDIDATES), candidateCount, confirmedLegalEntityId, confirmedLegalName, confirmedLei, importFileName (null unless you uploaded the
//     file or are a MANAGER/ADMIN), importRowNumber, createdAt }
// Parameters: state, country_code (2 letters), owner_id, search_key (name, domain, aliases), sort_by (displayName, createdAt, candidateCount,
// identityConfidence; an unknown name is a 400), sort_order, page_num (not page), limit 1 to 100. filter_key is refused.
export async function fetchResolution({ page = 1, limit = 10, state = '', ownerId = '', countryCode = '', search = '', sortBy = '', sortOrder = '' } = {}, { signal } = {}) {
  const params = { page_num: page, limit };
  if (state) params.state = state;
  if (ownerId) params.owner_id = ownerId;
  if (countryCode) params.country_code = countryCode;
  if (search) params.search_key = search;
  if (sortBy) { params.sort_by = sortBy; if (sortOrder) params.sort_order = sortOrder; }
  const { data } = await api.get('companies/resolution/get_all/', { params, signal });
  return data;
}

// GET companies/legal_entity/get/?company_id= -> { companyId, legalEntities: [{ legalEntityId, linkType (PRIMARY = confirmed | CANDIDATE |
//   REJECTED), lei, legalName, jurisdiction, registrationNumber, registryName, legalForm, entityStatus, registeredAddress, otherNames,
//   matchReasons { nameMatches, countryMatches, entityActive, registrationIssued } (each true, false or null = nothing to compare; there is
//   NO match percentage), evidenceClaimIds, decidedById, decidedByName, decidedAt, decisionNote, verificationStatus, parents: [{
//   relationshipType, legalEntityId, lei, legalName }], datasets: [...] }] }. Rejected entities stay in the list.
export async function fetchLegalEntities(companyId, { signal } = {}) {
  const { data } = await api.get('companies/legal_entity/get/', { params: { company_id: companyId }, signal });
  return data;
}

// PUT confirm / reject { company_id, legal_entity_id, note? (500) } -> the same shape as above. Allowed: the company's creator, its sales
// owner, a MANAGER or an ADMIN (403). 409 when it already is confirmed / rejected, 409 when the entity is not linked to the company.
// Confirming makes it the only confirmed one (a previous one returns to CANDIDATE) and raises identity confidence to 95; rejecting the
// confirmed one clears the confidence. Nothing is copied into the profile.
const decide = async (path, companyId, legalEntityId, note) => {
  const body = { company_id: Number(companyId), legal_entity_id: Number(legalEntityId) };
  if (note && note.trim()) body.note = note.trim();
  const { data } = await api.put(path, body);
  forgetShared();
  return data;
};
export const confirmEntity = (companyId, legalEntityId, note) => decide('companies/legal_entity/confirm/', companyId, legalEntityId, note);
export const rejectEntity = (companyId, legalEntityId, note) => decide('companies/legal_entity/reject/', companyId, legalEntityId, note);

// PUT companies/legal_entity/lookup/ { company_id } asks GLEIF now (free, no AI, a few seconds): 409 when GLEIF is switched off or the
// name is too short, 503 when GLEIF cannot be asked right now. An empty list after a 200 = no entity has exactly that name.
export async function lookupEntities(companyId) {
  const { data } = await api.put('companies/legal_entity/lookup/', { company_id: Number(companyId) }, { timeout: 60000 });
  forgetShared();
  return data;
}

// GET companies/alias/get_all/?company_id= -> page of { aliasId, aliasType, value, verificationStatus, confidence, evidenceClaimCount, createdAt }.
export async function fetchAliases(companyId, { page = 1, limit = 10 } = {}, { signal } = {}) {
  const { data } = await api.get('companies/alias/get_all/', { params: { company_id: companyId, page_num: page, limit }, signal });
  return data;
}

// GET companies/relationship/get_all/?company_id= -> page of { relationshipId, direction (OUTGOING | INCOMING), relationshipType (read it
//   from the side of companyId), companyId, companyName, relatedCompanyId, relatedCompanyName, relatedName (a counterparty not in the
//   master), channelScope, geography, verificationStatus, confidence, evidenceClaimCount, createdAt }.
export async function fetchRelationships(companyId, { page = 1, limit = 10 } = {}, { signal } = {}) {
  const { data } = await api.get('companies/relationship/get_all/', { params: { company_id: companyId, page_num: page, limit }, signal });
  return data;
}

// GET companies/company/merge_preview/?survivor_id=&duplicate_id= (MANAGER or ADMIN; 403 otherwise) changes nothing ->
//   { survivorId, survivorName, duplicateId, duplicateName, contactsMoving, contactsStayingBehind, doNotContactCarried, notesMoving,
//     notesStayingBehind, followUpsMoving, nameBecomesAlias, blockers: [text] } (a research run in progress is a blocker).
export async function previewMerge(survivorId, duplicateId, { signal } = {}) {
  const { data } = await api.get('companies/company/merge_preview/', { params: { survivor_id: survivorId, duplicate_id: duplicateId }, signal });
  return data;
}

// PUT companies/company/merge/ { survivor_id, duplicate_id } (MANAGER or ADMIN) -> the same shape, now describing what moved.
// THERE IS NO UNDO: the duplicate is hidden for good (404 everywhere, cannot be restored). 409: the same company twice, a company
// already merged, a research run in progress. The survivor's own values are never changed. It reads nothing from the address.
export async function mergeCompanies(survivorId, duplicateId) {
  const { data } = await api.put('companies/company/merge/', { survivor_id: Number(survivorId), duplicate_id: Number(duplicateId) });
  forgetShared();
  return data;
}
