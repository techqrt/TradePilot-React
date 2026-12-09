import { api } from './client.js';
import { shared } from './shared.js';

// GET companies/company/identity/get/?company_id=<n> (docs/frontend-changes-l2.md in the backend folder). Any signed-in person; read-only.
// Identity { companyId, companyName, entityKind, primaryDomain, countryCode, identityConfidence, identityResolvedAt (null = unknown, never 0),
//   mergedInto: { companyId, companyName } | null (only when this company was merged away: every list below is then empty),
//   legalEntity: { legalEntityId, lei, legalName, jurisdiction } | null (the registry entity a person CONFIRMED),
//   candidateCount (unconfirmed candidates: counted, never listed), parents / subsidiaries: [{ legalEntityId, lei, legalName, jurisdiction,
//   relationshipType }] (registry entities above and below the confirmed one; empty without a confirmed entity, which does not mean none exist),
//   names: [{ aliasId, aliasType, value, verificationStatus }],
//   links: [{ relationshipId, relationshipType (parent, subsidiary, brand, duplicate only), direction (OUTGOING = recorded on this company,
//   INCOMING = recorded on the other), otherCompanyId (null when only a name is known), otherName, verificationStatus }],
//   mergedFrom: [{ companyId, companyName }],
//   possibleDuplicates: [{ companyId, companyName, primaryDomain, countryCode, reason (SAME_WEBSITE | SAME_NAME_AND_COUNTRY) }] (at most 10),
//   possibleDuplicateCount (the whole number; a hint only) }
// A missing or deleted (not merged) company is a 404; POST is 405.
export async function fetchIdentity(companyId) {
  if (!companyId) throw new Error('a company is required');
  const { data } = await api.get('companies/company/identity/get/', { params: { company_id: companyId } });
  return data;
}

export const loadIdentity = (companyId) => shared(`identity:${companyId}`, () => fetchIdentity(companyId));
