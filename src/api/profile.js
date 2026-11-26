import { api } from './client.js';

// GET profile/get/?company_id=<n> -> Profile { companyId, companyName, companyGaps: Gap[], modules: [{ module, fields: Field[] }] }
// Field: { fieldDefinitionId, fieldKey, label, uiGroup, dataType, cardinality, ownerType, enumValues, allowUserEntry,
//   dictionaryStatus, value, verificationStatus, confidence, lastVerifiedAt, hasConflict, conflictSetId, claimCount,
//   hasRestrictedEvidence, openGaps: Gap[] }   Gap: { gapId, reason, description }
//
// One response holds every live dictionary field (146 on 2026-11-26), so there is no paging. A field nobody has researched
// has value null and verificationStatus null (unknown). "Sales Owner" is the company owner's name. A value resting only
// on RESTRICTED sources is withheld (hasRestrictedEvidence true, value null), for every role. company_id must be a positive
// integer (400); a missing or deactivated company is a 404; every role can read.
export async function fetchProfile(companyId, { signal } = {}) {
  const { data } = await api.get('profile/get/', { params: { company_id: companyId }, signal });
  return data;
}
