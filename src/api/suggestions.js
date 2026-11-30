import { api } from './client.js';
import { readAllOfCompany, shared } from './shared.js';

// GET notes-actions/suggestion/get_all/?company_id=<n> -> recommendations, newest first. Suggestion: { suggestionId, companyId,
//   companyName, contactId, contactName, label ("Recommendation"), suggestionType (NEXT_ACTION | OPENING_MESSAGE | APPROACH |
//   CONTACT_TO_APPROACH | TIMING | RESEARCH_GAP), title, body, rationale, missingInformation, suggestedWindow, priorityHint
//   (LOW | MEDIUM | HIGH), verificationStatus, confidence, generatedBy, researchRunId, generatedAt, state (SUGGESTED | ACCEPTED |
//   DISMISSED), decidedById, decidedByName, decidedAt, decisionReason, overrideReason, acceptedActionId, evidenceClaimCount,
//   evidenceSourceCategoryCount, createdAt, updatedAt }. A recommendation, never confirmed buyer intent.
// A missing or deactivated company is a 404; every role reads. Never send an empty company_id (every company's suggestions come
// back) or the generic filter pair (a bad value is a server 500). accept/ and dismiss/ are not used.
export const loadSuggestions = (companyId) => shared(`suggestions:${companyId}`, () => readAllOfCompany('notes-actions/suggestion/get_all/', companyId));

// GET notes-actions/suggestion/get/?suggestion_id=<n> -> the Suggestion plus evidenceClaimIds (the evidence entries it cites).
export async function fetchSuggestion(suggestionId) {
  const { data } = await api.get('notes-actions/suggestion/get/', { params: { suggestion_id: suggestionId } });
  return data;
}
