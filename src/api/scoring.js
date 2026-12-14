import { api } from './client.js';
import { loadBrief } from './research.js';
import { forgetShared, shared } from './shared.js';

// The company's CURRENT score. Not score/get_all limit=1: that is the newest score of either kind, which may not be the current one
// (the latest manual score wins; a research run adds a system score but never replaces a manual one). The brief names the current score
// (`score.scoreId`, `scoredByType`, and `systemScore` = the system score beside a manual one), then score/get adds its dimensions.
// GET scoring/score/get/?score_id=<n> -> Score + { components: [{ dimension, value, insufficientDataReason, rationale, weightUsed,
//   evidenceClaimIds }] }
// Score: { scoreId, companyId, companyName, configId, configVersion, researchRunId, overallScore, priorityTier (HIGH|MEDIUM|LOW|null),
//   explanation, scoredByType (SYSTEM|MANUAL), scoredByName, recommendedProduct, recommendedNextAction, pitchAngle, computedAt, createdAt }
// A score says how completely and reliably the company's profile is known (system) or what a person judged (manual). value null = not
// enough data (never zero); overallScore null = too few dimensions have data. A missing or deactivated company is a 404; every role
// reads. Never send an empty company_id, or the generic filter_key/filter_value pair (a bad or missing value is a server 500).
export async function fetchLatestScore(companyId) {
  if (!companyId) throw new Error('a company is required');
  const brief = await loadBrief(companyId);
  const current = brief?.score;
  if (!current) return { score: null, systemScore: null };
  if (!Number.isInteger(current.scoreId)) throw new Error('the current score has no id');
  const { data: score } = await api.get('scoring/score/get/', { params: { score_id: current.scoreId } });
  return { score, systemScore: Number.isFinite(current.systemScore) ? current.systemScore : null };
}

export const loadLatestScore = (companyId) => shared(`score:${companyId}`, () => fetchLatestScore(companyId));

// GET scoring/score/get_all/?company_id=<n> -> the company's score history, newest first: Score rows WITHOUT components (score/get adds
// them). scored_by_type MANUAL | SYSTEM (anything else 400); page_num (not `page`, which is ignored), limit 1 to 100, a page past the end
// is a 400; sort_by uses response names (an unknown one is a 400). A missing or deactivated company is a 404; every role reads the same.
// The newest row is NOT necessarily the current score (a later system score never replaces a manual one): the brief names the current one.
export async function fetchScores(companyId, { page = 1, limit = 5, type = '' } = {}, { signal } = {}) {
  if (!companyId) throw new Error('a company is required'); // an empty company_id would list every company's scores
  const params = { company_id: companyId, page_num: page, limit };
  if (type) params.scored_by_type = type;
  const { data } = await api.get('scoring/score/get_all/', { params, signal });
  return data;
}

export async function fetchScore(scoreId, { signal } = {}) {
  const { data } = await api.get('scoring/score/get/', { params: { score_id: scoreId }, signal });
  return data;
}

// POST scoring/score/create/ { company_id } -> the new score with its components (201). The server calculates it from the current
// profile and keeps it FOR GOOD: a score cannot be edited or deleted, and every accepted call adds another one. Allowed: the
// company's creator, its sales owner, a MANAGER or an ADMIN (403); 404 missing company; 409 when no scoring setup is active.
export async function createScore(companyId) {
  if (!companyId) throw new Error('a company is required');
  const { data } = await api.post('scoring/score/create/', { company_id: Number(companyId) });
  forgetShared();
  return data;
}

// GET scoring/queue/get_all/ (any signed-in role): one row per ACTIVE company.
//   { companyId, displayName, primaryDomain, countryCode, ownerId, ownerName, productCategory(+Status), state (SCORED|PENDING),
//     currentScoreId, currentScore, currentScoreType (MANUAL|SYSTEM), priorityTier, scoredAt, scoreConfigVersion, scoredByName,
//     systemScoreId, systemScore, systemScoredAt, recommendedProduct, recommendedNextAction, pitchAngle }
// PENDING = the current score has no overall number, or there is none. Parameters: state, category (contains), country_code, owner_id,
// search_key, sort_by (displayName, currentScore, scoredAt; an unknown name is a 400), sort_order, page_num (not page), limit 1 to 100.
// filter_key is refused. null means unknown, never 0.
const queueParams = ({ state = '', category = '', ownerId = '', countryCode = '', search = '', sortBy = '', sortOrder = '' }) => {
  const params = {};
  if (state) params.state = state;
  if (category) params.category = category;
  if (ownerId) params.owner_id = ownerId;
  if (countryCode) params.country_code = countryCode;
  if (search) params.search_key = search;
  if (sortBy) { params.sort_by = sortBy; if (sortOrder) params.sort_order = sortOrder; }
  return params;
};

export async function fetchQueue({ page = 1, limit = 10, ...filters } = {}, { signal } = {}) {
  const { data } = await api.get('scoring/queue/get_all/', { params: { page_num: page, limit, ...queueParams(filters) }, signal });
  return data;
}

// GET scoring/queue/summary/get/ -> { records, scored, pending, averageScore (null when nothing is scored) }.
// Parameters: search_key, category, country_code, owner_id (no state).
export async function fetchQueueSummary({ category = '', ownerId = '', countryCode = '', search = '' } = {}, { signal } = {}) {
  const { data } = await api.get('scoring/queue/summary/get/', { params: queueParams({ category, ownerId, countryCode, search }), signal });
  return data;
}

// Every row for the filters, one page of 100 at a time, for the CSV export. Fails as a whole (never a partial file).
export async function fetchWholeQueue(filters, { signal } = {}) {
  const rows = [];
  for (let page = 1; ; page += 1) {
    const result = await fetchQueue({ ...filters, page, limit: 100 }, { signal });
    rows.push(...result.data);
    if (page >= result.totalPage || result.data.length === 0) return rows;
  }
}

// POST scoring/score/create_manual/ { company_id, components: [{ dimension, value 0-100, rationale 1-2000 }], recommended_product (255)?,
//   recommended_next_action?, pitch_angle (2000)? } -> the new score with its components (201). PERMANENT: a score cannot be edited or
// deleted, and it becomes the company's CURRENT score (a research run adds a system score but never replaces a manual one).
// The server calculates the overall number and tier; never send them. Each dimension once, unscored ones left out; too few = 400 on
// `components` with the number needed in words (the minimum comes from the active setup, do not hard-code it). A value sent as text
// ("70") is accepted by the server; a decimal is a 400. 403 unless the company's creator, its owner, a MANAGER or an ADMIN; 404 missing
// company; 409 when no scoring setup is active. It also reads nothing from the address (a query-only call is a 400).
export async function createManualScore(body) {
  const { data } = await api.post('scoring/score/create_manual/', body);
  forgetShared();
  return data;
}

// ---- the scoring setup (scoring/config/*) ----

// GET scoring/config/get_all/ -> every setup version, newest first (page of at most 100; there are only a few). Every role reads. `status`
// DRAFT|ACTIVE|RETIRED (upper case only; else 400); sort_by uses response names (unknown 400). A setup: configId, version, status, weights
// {DIMENSION: number}, formulaDescription, priorityThresholds {HIGH, MEDIUM}, minimumDataRules {minimum_known_dimensions}, approvedById/Name/At
// (null for a draft), createdAt, updatedAt. Setups are MADE in the backend admin site: the API only reads and activates them.
export async function fetchConfigs({ signal } = {}) {
  const { data } = await api.get('scoring/config/get_all/', { params: { limit: 100, sort_by: 'version', sort_order: 'desc' }, signal });
  return data;
}

// PUT scoring/config/activate/ { config_id } (ADMIN only, 403 otherwise) -> the setup, now ACTIVE, approved by the caller now. The setup
// that was active becomes RETIRED and can NEVER be active again (409 "Only a DRAFT scoring config can be activated"); weights not adding
// up to 100 or no formula description are 409 with the reason; unknown 404; the id in the address with no body is a 400. Existing scores
// keep the version they were computed with; every new score (also the one a finished research run saves) uses the new one. Not reversible.
export async function activateConfig(configId) {
  const { data } = await api.put('scoring/config/activate/', { config_id: Number(configId) });
  return data;
}

// ----- Commercial fit (backend cfc1f58): how well a company matches what Tanshu wants. Separate from the profile score and the opportunity score:
// never added to or merged with either. Five criteria (MARKET, CATEGORY, CUSTOMER_TYPE, SIZE, PRICE), each 100 (matches), 0 (does not) or null
// (not known: never zero). Wanted countries, categories and customer types come from the Tanshu setup; wanted bands and price positions from the fit
// setup ("config"), which an ADMIN activates (configs are made as drafts in the backend admin site).

// GET scoring/fit/config/get/ -> { fitConfigId, version, status, weights {criterion: percent, adding up to 100}, wantedBands[], wantedPricePositions[],
// minimumKnownCriteria, description, approvedByName, approvedAt }. Without an id: the ACTIVE one, a 404 "No fit config is ACTIVE" when there is none.
// Every signed-in role reads. A bad id is a 400, an unknown one a 404.
export async function fetchFitConfig({ signal } = {}) {
  const { data } = await api.get('scoring/fit/config/get/', { signal });
  return data;
}

// GET scoring/fit/score/get_all/?company_id=<n>&limit=1 -> the company's fit history, newest first. Rows are SUMMARIES (fitScoreId, companyId, fitConfigVersion,
// overallScore (null = too few criteria known), explanation, scoredByName, computedAt): the criteria come only with a score just created. page_num (not
// `page`), a page past the end is a 400, an unknown sort_by a 400, an unknown company a 404. Never send an empty company_id.
export async function fetchFitScores(companyId, { page = 1, limit = 1 } = {}, { signal } = {}) {
  if (!companyId) throw new Error('a company is required');
  const { data } = await api.get('scoring/fit/score/get_all/', { params: { company_id: companyId, page_num: page, limit }, signal });
  return data;
}

// POST scoring/fit/score/create/ {company_id} -> 201 the new fit score WITH its five criteria. Stores a new score (earlier ones stay; none can be removed).
// 409 "No fit config is ACTIVE; an ADMIN must approve one…" when no setup is active; 403 unless the company's creator, its sales owner, a MANAGER or an
// ADMIN; 404 unknown company. The id only in the address is a 400 (so it is sent in the body).
export async function createFitScore(companyId) {
  const { data } = await api.post('scoring/fit/score/create/', { company_id: Number(companyId) });
  return data;
}

export const FIT_CHANGED = 'tp:fit-changed';
export const announceFitChanged = () => window.dispatchEvent(new Event(FIT_CHANGED));

// GET scoring/fit/config/get/?fit_config_id=<n> -> one fit setup of any status (a 404 for an id that does not exist). There is NO list endpoint, so
// the Settings card reads ids 1, 2, 3 … in small batches and stops once a whole batch holds none (ids are handed out in order; a gap of five or more
// would hide later ones: tell the backend developer). A non-404 failure is thrown, so a half-read list is never shown as the whole list.
export async function fetchFitConfigById(configId, { signal } = {}) {
  const { data } = await api.get('scoring/fit/config/get/', { params: { fit_config_id: configId }, signal });
  return data;
}

export async function fetchFitConfigs({ signal } = {}) {
  const found = [];
  const BATCH = 5; const CAP = 60;
  for (let start = 1; start <= CAP; start += BATCH) {
    const ids = Array.from({ length: BATCH }, (_, index) => start + index);
    const answers = await Promise.allSettled(ids.map((id) => fetchFitConfigById(id, { signal })));
    let hit = false;
    answers.forEach((answer) => {
      if (answer.status === 'fulfilled') { found.push(answer.value); hit = true; } else if (answer.reason?.status !== 404) throw answer.reason;
    });
    if (!hit) break;
  }
  return found.sort((a, b) => b.version - a.version);
}

// PUT scoring/fit/config/activate/ { fit_config_id } (ADMIN only, 403 otherwise) -> the setup, now ACTIVE, approved by the caller now. The one that was
// active becomes RETIRED for good (409 "Only a DRAFT fit config can be activated" for anything but a draft); weights not adding up to 100 or no description
// are 409 with the reason; unknown 404; the id only in the address is a 400. Fit scores already saved keep the version they were made with. Not reversible.
export async function activateFitConfig(configId) {
  const { data } = await api.put('scoring/fit/config/activate/', { fit_config_id: Number(configId) });
  announceFitChanged();
  return data;
}
