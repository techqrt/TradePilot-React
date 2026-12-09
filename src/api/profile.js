import { api } from './client.js';
import { shared } from './shared.js';

// GET profile/get/?company_id=<n> -> Profile { companyId, companyName, companyGaps: Gap[], modules: [{ module, fields: Field[] }] }
// Field: { fieldDefinitionId, fieldKey, label, uiGroup, dataType, cardinality, ownerType, enumValues, allowUserEntry,
//   dictionaryStatus, value, verificationStatus, confidence, lastVerifiedAt, hasConflict, conflictSetId, claimCount,
//   hasRestrictedEvidence, openGaps: Gap[] }   Gap: { gapId, reason, description }
//
// One response holds every live dictionary field (146 on 2026-11-26, 157 on 2026-12-09 after the 20 engagement facts left it; the count is never hard-coded), so there is no paging. A field nobody has researched
// has value null and verificationStatus null (unknown). "Sales Owner" is the company owner's name. A value resting only
// on RESTRICTED sources is withheld (hasRestrictedEvidence true, value null), for every role. company_id must be a positive
// integer (400); a missing or deactivated company is a 404; every role can read.
export async function fetchProfile(companyId, { signal } = {}) {
  const { data } = await api.get('profile/get/', { params: { company_id: companyId }, signal });
  return data;
}

// PUT profile/field/update/ { company_id, field_key, value } -> Field (as profile/get shows it). Sales-owned fields only (403 for any other;
// 409 for internal.sales_owner, which is the company's owner). Allowed: the company's creator, its owner, a MANAGER or an ADMIN (403).
// The value is checked against the field's type: TEXT is trimmed, 1 to 255 characters; NUMBER must be a JSON number (no range is enforced);
// DECIMAL may be a number or numeric text and comes back as TEXT; DATE is YYYY-MM-DD. null is refused (use clear).
// EVERY accepted call adds a claim to the history, even when the value is the same, so send only real changes. A missing field key is a 404.
export async function updateProfileField({ companyId, fieldKey, value }) {
  const { data } = await api.put('profile/field/update/', { company_id: Number(companyId), field_key: fieldKey, value });
  return data;
}

// PUT profile/field/clear/ { company_id, field_key } -> Field, now with value null. Same fields and people as update (403; 409 for
// internal.sales_owner). A field with no value is a 409. The history stays: the old value is superseded by an empty claim, so the field
// answers verificationStatus USER_PROVIDED and claimCount 1 with no value. The server also accepts both ids in the query string; never send that.
export async function clearProfileField({ companyId, fieldKey }) {
  const { data } = await api.put('profile/field/clear/', { company_id: Number(companyId), field_key: fieldKey });
  return data;
}

// Several sections of the company page read the same profile at once; they share the request.
export const loadProfile = (companyId) => shared(`profile:${companyId}`, () => fetchProfile(companyId));
