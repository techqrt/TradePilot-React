import { api } from './client.js';
import { forgetShared, readAllOfCompany, shared } from './shared.js';

// GET research/run/get_all/?company_id=<n> -> RunPage { presentPage, totalPage, totalCount, data: Run[] }, newest first.
// GET research/run/get/?run_id=<n> -> Run + { steps: [{ stepId, agentType, position, status, attempts, queriesUsed, addedEvidence,
//   failureCode, startedAt, finishedAt }], cost: { estimatedUsd (text), searches, unpricedCalls } }
// Run: { runId, companyId, companyName, status (PLANNED|RUNNING|STOPPED_THRESHOLDS_MET|STOPPED_BUDGET|STOPPED_NO_PROGRESS|FAILED|
//   CANCELLED), stopReason, lane, identityConfidenceAtStart, identityConfidenceAtEnd, identityOverrideReason, maxSourceQueries,
//   queriesUsed, maxGroundedQueries, groundedQueriesUsed, requestedById, startedAt, finishedAt, createdAt, updatedAt }
// A missing or deactivated company is a 404; every role reads. Never use the generic filter_key/filter_value pair (a bad value is a 500).
export async function fetchLatestRun(companyId, { signal } = {}) {
  const { data } = await api.get('research/run/get_all/', { params: { company_id: companyId, limit: 1 }, signal });
  return { total: data.totalCount, run: data.data[0] || null };
}

// The same list across ALL companies (no company_id), for the AI Research screen. Only status filtering, sorting (createdAt, status,
// queriesUsed, runId; NOT companyName) and paging work: the server accepts search_key, from_date and to_date here and IGNORES them,
// so they are never offered. Runs of deleted companies are left out. page_num (not `page`); a page past the end is a 400.
// search_key (company name), from_date and to_date (DD-MM-YY) work since 2026-12-07.
export async function fetchRuns({ page = 1, limit = 10, status = '', sortBy = '', sortOrder = '', search = '', fromDate = '', toDate = '' } = {}, { signal } = {}) {
  const params = { page_num: page, limit };
  if (status) params.status = status;
  if (search) params.search_key = search;
  if (fromDate) params.from_date = fromDate;
  if (toDate) params.to_date = toDate;
  if (sortBy) {
    params.sort_by = sortBy;
    if (sortOrder) params.sort_order = sortOrder;
  }
  const { data } = await api.get('research/run/get_all/', { params, signal });
  return data;
}

export async function fetchRun(runId, { signal } = {}) {
  const { data } = await api.get('research/run/get/', { params: { run_id: runId }, signal });
  return data;
}

// POST research/run/create/ { company_id, identity_override_reason? } -> Run with steps (201). EVERY ACCEPTED CALL COSTS MONEY: it
// starts an AI research pass that runs in the background (poll fetchRun). Allowed: the company's creator, its sales owner, a MANAGER or
// an ADMIN (403). 409 when the company already has an active run, when research cannot start (the message says why) or a daily limit is
// reached. The reason (at most 1,000 characters) lets the run continue although the identity check is below 95.
// criteria_id (optional) = a saved set from research/criteria/: the run keeps its own copy. 404 when the set is gone.
export async function startRun({ companyId, overrideReason = '', criteriaId = '' }) {
  const body = { company_id: Number(companyId) };
  if (criteriaId) body.criteria_id = Number(criteriaId);
  if (overrideReason) body.identity_override_reason = overrideReason;
  const { data } = await api.post('research/run/create/', body);
  return data;
}

// PUT research/run/cancel/ { run_id } -> the run as run/get gives it (status CANCELLED, stopReason "cancelled by a person", finishedAt,
// steps not yet started SKIPPED). Allowed: the person who asked for the run, the company's sales owner, a MANAGER or an ADMIN (403; the
// company's creator alone is NOT enough). 409 "This research run has already ended"; 404 unknown. The address with no body is a 400.
// Evidence already stored stays; a cancelled run saves no score and raises no threshold gaps (only a run that ends by itself does).
export async function cancelRun(runId) {
  const { data } = await api.put('research/run/cancel/', { run_id: Number(runId) });
  return data;
}

// GET research/gap/get_all/?company_id=<n> -> what research still does not know and why, newest first. Gap: { gapId, companyId,
//   fieldDefinitionId, fieldKey, fieldLabel (all three null = about the company itself), description, reason (UNKNOWN | AMBIGUOUS |
//   RESTRICTED | CONFLICTING | UNAVAILABLE | BELOW_THRESHOLD | NEEDS_VERIFICATION), recommendedResearch, status (OPEN | RESOLVED |
//   WONT_RESOLVE), runId, resolvedByClaimId, createdAt, updatedAt }. Read-only; a field with a value can still have a gap.
// A missing or deactivated company is a 404; every role reads. Never send an empty company_id (every company's gaps come back) or
// the generic filter pair (a bad value is a server 500).
export const loadGaps = (companyId) => shared(`gaps:${companyId}`, () => readAllOfCompany('research/gap/get_all/', companyId));

// GET research/brief/get/?company_id=<n> -> Brief { companyId, companyName, identityConfidence,
//   facts: [{ fieldKey, label, value, verificationStatus, confidence, claimCount }] (six fixed profile fields),
//   score: { scoreId, overallScore, priorityTier, configVersion, computedAt } | null,
//   opportunities: [{ kind (TOP_OPPORTUNITY|WHITE_SPACE), rank, title, rationale, gapDescription, verificationStatus, claimCount,
//   label }] (the newest research run only), suggestions: up to 3 of the newest waiting ones,
//   keyContacts: the first 5 BY NAME, not ranked, do-not-contact left out (name, title and buying role only),
//   openConflicts, openGaps, note }
// Assembled from stored data (no model is called); restricted sources are not counted. A missing or deactivated company is a 404;
// every role reads.
export async function fetchBrief(companyId) {
  if (!companyId) throw new Error('a company is required');
  const { data } = await api.get('research/brief/get/', { params: { company_id: companyId } });
  return data;
}

export const loadBrief = (companyId) => shared(`brief:${companyId}`, () => fetchBrief(companyId));

// The brief also summarises the score and the waiting suggestions: announce a change to either.
export const BRIEF_CHANGED = 'tp:brief-changed';
export const announceBriefChanged = () => { forgetShared(); window.dispatchEvent(new Event(BRIEF_CHANGED)); };

// GET research/coverage/get/?company_id=<n> -> Coverage { companyId, companyName,
//   layers: [{ layer, sourceTypes, status (FOUND|NOT_FOUND), claimCount, fieldCount, latestEvidenceAt }] (12 fixed layers),
//   layersFound, layersTotal, fieldsWithEvidence,
//   fieldsBelowMinimumCategories: [{ fieldKey, label, categoriesFound, categoriesNeeded }], openGapsByReason: [{ reason, count }] }
// NOT_FOUND means nothing is stored, not that it was checked and found empty. fieldCount counts a field twice when two source types
// of one layer back it, so it is not shown. Replaced and restricted claims are not counted. A missing or deactivated company is a
// 404; every role reads.
export async function fetchCoverage(companyId) {
  if (!companyId) throw new Error('a company is required');
  const { data } = await api.get('research/coverage/get/', { params: { company_id: companyId } });
  return data;
}

export const loadCoverage = (companyId) => shared(`coverage:${companyId}`, () => fetchCoverage(companyId));

// PUT research/gap/close/ { gap_id, status (RESOLVED | WONT_RESOLVE | OPEN), note } -> the gap, now with decidedById, decidedByName, decidedAt and
// decisionNote (empty while research itself closed it). Company creator, sales owner, MANAGER, ADMIN (403 otherwise). note is required (1 to 5,000).
// 409: the gap already has that status, or reopening while an open gap for the same field and reason exists. Research never raises a WONT_RESOLVE gap
// again. After a reopen the last decider and note stay on the row. The address with no body is a 400. Closing does not give the field a value.
export async function closeGap({ gapId, status, note }) {
  const { data } = await api.put('research/gap/close/', { gap_id: gapId, status, note });
  return data;
}

// GET research/match/get_all/?company_id=<n> -> each product the company sells, compared with Tanshu's products, from the NEWEST research
// run only (no run_id). Row: { matchId, companyId, runId, title (the company's product), matchLevel (PRIMARY | SECONDARY | OTHER),
//   matchPercent (whole number or null = nothing could be compared; 0 is a real answer), capabilityId, capabilityName (null for an OTHER
//   with no Tanshu product), rationale, verificationStatus (always INFERRED), createdAt }. Every role reads. A recommendation, never buyer
//   intent; colours are not compared. NEVER send an empty company_id (every company's rows come back). A missing company is a 404.
export const loadMatches = (companyId) => shared(`matches:${companyId}`, () => readAllOfCompany('research/match/get_all/', companyId));
