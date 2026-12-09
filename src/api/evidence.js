import { api } from './client.js';
import { forgetShared, readAllOfCompany, shared } from './shared.js';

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
// The screen filters and counts the claims itself.
export const loadClaims = (companyId) => shared(`claims:${companyId}`, () => readAllOfCompany('evidence/claim/get_all/', companyId));

// GET evidence/conflict/get_all/?company_id=<n> -> the competing values about one field, newest first. Conflict: { conflictId,
//   companyId, fieldDefinitionId, fieldKey, fieldLabel, status (OPEN | RESOLVED | ACCEPTED_AS_UNRESOLVED), selectedClaimId,
//   resolutionNote, resolvedById, resolvedAt, claimCount, createdAt, updatedAt }. Its claims are those with conflictSetId = conflictId.
// The same two traps as the claims: an empty company_id returns every company's conflicts, and the generic filter pair can be a 500.
export const loadConflicts = (companyId) => shared(`conflicts:${companyId}`, () => readAllOfCompany('evidence/conflict/get_all/', companyId));

// PUT evidence/conflict/resolve/ { conflict_id, note, and EITHER claim_id OR accept_as_unresolved: true } -> the decided Conflict.
// MANAGER or ADMIN only. It cannot be undone (an already decided conflict is a 409). The server also reads these from the address
// when there is no body: never send them there.
export async function resolveConflict({ conflictId, claimId, note }) {
  const choice = claimId ? { claim_id: claimId } : { accept_as_unresolved: true };
  const { data } = await api.put('evidence/conflict/resolve/', { conflict_id: conflictId, ...choice, note });
  return data;
}

// POST evidence/claim/verify/ { claim_id, note } -> 201 with the NEW claim (same value, source and quoted line plus "Checked by a person: <note>",
// verificationStatus VERIFIED, enteredById = the confirmer, lastVerifiedAt now); the old one stays, with supersededById pointing at the new one.
// MANAGER or ADMIN only (SALES 403). 409 (show the message as it is): not current, part of a conflict, already verified, no source / quoted line /
// value, the field takes no person's entry, or the value names an erased person; 404 unknown or restricted. note: required, 1 to 5,000 characters
// (a number is accepted and stored as text: never send one). It never adds a source category: a field that needs two categories shows VERIFIED
// only when two different categories were each confirmed. Never send the parameters in the address (untested on purpose: the probe with no body was a 400).
export async function verifyClaim({ claimId, note }) {
  const { data } = await api.post('evidence/claim/verify/', { claim_id: claimId, note });
  return data;
}

// A value typed or emptied in the profile adds a claim, so the evidence sections read again.
export const EVIDENCE_CHANGED = 'tp:evidence-changed';
export const announceEvidenceChanged = () => { forgetShared(); window.dispatchEvent(new Event(EVIDENCE_CHANGED)); };

// A decided conflict changes the profile too. The profile card does not follow EVIDENCE_CHANGED (it announces that one itself).
export const CONFLICT_DECIDED = 'tp:conflict-decided';
export const announceConflictDecided = () => { announceEvidenceChanged(); window.dispatchEvent(new Event(CONFLICT_DECIDED)); };

// A confirmed claim changes the profile's status for the field as well as the evidence list.
export const announceClaimVerified = announceConflictDecided;
