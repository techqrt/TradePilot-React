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

// POST evidence/claim/create/ { company_id, field_key, value, note? } -> 201 with the new claim (USER_PROVIDED, source USER_ENTRY, entered by the
// person; status and confidence in the body are ignored, so they are never sent). On a single-value field a value that disagrees with research
// OPENS A CONFLICT (the profile then shows no value until a manager decides), on a list field the items are added (removing one is not possible),
// and the field's research gaps are NOT closed. Company creator, sales owner, MANAGER, ADMIN (403 otherwise). 409: a sales field (use
// profile/field/update/), a computed or system field, or a value naming an erased person; 404 unknown field or company; 400 wrong type for the field,
// empty text, text over 255, note over 5,000 characters. A blank note is accepted. Parameters in the address with no body are a 400.
export async function addEvidence({ companyId, fieldKey, value, note }) {
  const body = { company_id: Number(companyId), field_key: fieldKey, value }; // the page holds the id as text
  if (note) body.note = note;
  const { data } = await api.post('evidence/claim/create/', body);
  return data;
}

// PUT evidence/conflict/reopen/ { conflict_id, note } -> the conflict, status OPEN, with earlierDecisions (outcome, selectedClaimId, resolutionNote,
// resolvedById, resolvedAt, reopenedById, reopenNote, reopenedAt; left out when values= is used). MANAGER or ADMIN (Sales 403). 409: still open, a
// newer conflict exists for the field, or the evidence no longer disagrees. note is required (1 to 5,000). The address with no body is a 400.
export async function reopenConflict({ conflictId, note }) {
  const { data } = await api.put('evidence/conflict/reopen/', { conflict_id: conflictId, note });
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

// A gap that is closed or reopened changes the profile's open gaps and the brief's counts as well.
export const announceGapDecided = announceConflictDecided;
