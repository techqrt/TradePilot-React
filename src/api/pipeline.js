import { api } from './client.js';

// GET companies/pipeline/get_all/ (any signed-in role): one row per ACTIVE company with its opportunity fields.
//   { companyId, displayName, primaryDomain, countryCode, ownerId, ownerName, contactCount, stage, stageRecognised, opportunityValue,
//     probability, weightedValue, currency, expectedOrderDate (YYYY-MM-DD), poStatus, customerStatus, primaryProductCategory(+Status),
//     businessModel(+Status), latestScore, priorityTier, latestScoreType, systemScore, scoredAt, scoreConfigVersion }
// `stage` is the stage NAME exactly as listed in STAGES (not upper case; anything else is a 400), or NONE (no stage) or UNRECOGNISED (an old
// value outside the list). owner_id, country_code, search_key (name, domain, alias), sort_by (displayName, opportunityValue, probability,
// expectedOrderDate, latestScore; unknown values last), sort_order, page_num (not page), limit 1 to 100. filter_key is refused (400).
// null means unknown, never 0.
export async function fetchPipeline({ page = 1, limit = 10, stage = '', ownerId = '', countryCode = '', search = '', sortBy = '', sortOrder = '' } = {}, { signal } = {}) {
  const params = { page_num: page, limit };
  if (stage) params.stage = stage;
  if (ownerId) params.owner_id = ownerId;
  if (countryCode) params.country_code = countryCode;
  if (search) params.search_key = search;
  if (sortBy) { params.sort_by = sortBy; if (sortOrder) params.sort_order = sortOrder; }
  const { data } = await api.get('companies/pipeline/get_all/', { params, signal });
  return data;
}

// GET companies/pipeline/summary/get/ -> { currency, totalCompanies, stages: [7 x {stage, count, countWithValue, totalValue, weightedValue}],
// noStage, unrecognised } (the last two without a name). Parameters: search_key, owner_id, country_code. One currency for every amount.
export async function fetchPipelineSummary({ ownerId = '', countryCode = '', search = '' } = {}, { signal } = {}) {
  const params = {};
  if (search) params.search_key = search;
  if (ownerId) params.owner_id = ownerId;
  if (countryCode) params.country_code = countryCode;
  const { data } = await api.get('companies/pipeline/summary/get/', { params, signal });
  return data;
}
