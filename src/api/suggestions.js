import { api } from './client.js';
import { readAllOfCompany, shared } from './shared.js';

// GET notes-actions/suggestion/get_all/?company_id=<n> -> recommendations, newest first. Suggestion: { suggestionId, companyId,
//   companyName, contactId, contactName, label ("Recommendation"), suggestionType (NEXT_ACTION | OPENING_MESSAGE | APPROACH |
//   CONTACT_TO_APPROACH | TIMING | RESEARCH_GAP), title, body, rationale, missingInformation, suggestedWindow, priorityHint
//   (LOW | MEDIUM | HIGH), verificationStatus, confidence, generatedBy, researchRunId, generatedAt, state (SUGGESTED | ACCEPTED |
//   DISMISSED), decidedById, decidedByName, decidedAt, decisionReason, overrideReason, acceptedActionId, evidenceClaimCount,
//   evidenceSourceCategoryCount, createdAt, updatedAt }. A recommendation, never confirmed buyer intent.
// A missing or deactivated company is a 404; every role reads. Never send an empty company_id (every company's suggestions come
// back) or the generic filter pair (a bad value is a server 500).
export const loadSuggestions = (companyId) => shared(`suggestions:${companyId}`, () => readAllOfCompany('notes-actions/suggestion/get_all/', companyId));

// How many suggestions wait for a decision across every company (the Dashboard). company_id is left out, not sent empty; the server
// leaves out suggestions of deactivated companies.
export async function countWaitingSuggestions({ signal } = {}) {
  const { data } = await api.get('notes-actions/suggestion/get_all/', { params: { state: 'SUGGESTED', limit: 1 }, signal });
  return data.totalCount;
}

// GET notes-actions/suggestion/get/?suggestion_id=<n> -> the Suggestion plus evidenceClaimIds (the evidence entries it cites).
export async function fetchSuggestion(suggestionId) {
  const { data } = await api.get('notes-actions/suggestion/get/', { params: { suggestion_id: suggestionId } });
  return data;
}

// Deciding a suggestion. Any signed-in person may; each suggestion is decided once (a second time is a 409) and it cannot be undone.
// A missing suggestion is a 404. Send these in the body, as here.

// PUT notes-actions/suggestion/accept/ { suggestion_id, optional assigned_to_id, due_at (UTC), priority, title (max 255), message
//   (max 10,000) } -> { suggestion, action }. Creates exactly one follow-up; it is a draft unless an assignee and a due time are both
//   known. Nothing is sent to anyone.
export async function acceptSuggestion(suggestionId, changes = {}) {
  const { data } = await api.put('notes-actions/suggestion/accept/', { suggestion_id: suggestionId, ...changes });
  return data;
}

// PUT notes-actions/suggestion/dismiss/ { suggestion_id, decision_reason (required, trimmed, max 5,000) } -> the Suggestion.
export async function dismissSuggestion(suggestionId, reason) {
  const { data } = await api.put('notes-actions/suggestion/dismiss/', { suggestion_id: suggestionId, decision_reason: reason });
  return data;
}
