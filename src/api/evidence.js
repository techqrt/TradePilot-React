import { api } from './client.js';
import { forgetShared, shared } from './shared.js';

// GET evidence/claim/get_all/?company_id=<n> -> ClaimPage { presentPage, totalPage, totalCount, data: Claim[] }, oldest first.
// Claim: { claimId, companyId, fieldDefinitionId, fieldKey, fieldLabel, value (any JSON; null = emptied), sourceType, sourceId,
//   sourceTitle, sourceUrl, sourcePublisher, sourceProvider, sourceDate, retrievedAt, complianceStatus, supportingEvidence,
//   evidenceScope, confidence, lastVerifiedAt, verificationStatus, conflictSetId, supersededById, isAiGenerated, extractedBy,
//   enteredById, researchRunId, intakeId, createdAt }
//
// Replaced claims are included (supersededById) unless current_only=true. Claims from RESTRICTED sources are left out (only a manager
// or admin may ask for them with include_restricted; the screen never does). page_num (not `page`), limit 1 to 100. A missing or
// deactivated company is a 404; every role reads. NEVER send an empty company_id (the server then returns EVERY company's claims) or
// the generic filter pair (a bad value is a server 500).
const PAGE_LIMIT = 100;

async function fetchPage(companyId, page) {
  const { data } = await api.get('evidence/claim/get_all/', { params: { company_id: companyId, page_num: page, limit: PAGE_LIMIT } });
  return data;
}

// Every claim of one company (the screen filters and counts them); fails as a whole, never a partial list.
async function fetchAllClaims(companyId) {
  if (!companyId) throw new Error('a company is required');
  const first = await fetchPage(companyId, 1);
  const rest = await Promise.all(Array.from({ length: Math.max((first?.totalPage || 1) - 1, 0) }, (_, index) => fetchPage(companyId, index + 2)));
  return [first, ...rest].flatMap((page) => page.data);
}

export const loadClaims = (companyId) => shared(`claims:${companyId}`, () => fetchAllClaims(companyId));

// A value typed or emptied in the profile adds a claim, so the evidence sections read again.
export const EVIDENCE_CHANGED = 'tp:evidence-changed';
export const announceEvidenceChanged = () => { forgetShared(); window.dispatchEvent(new Event(EVIDENCE_CHANGED)); };
