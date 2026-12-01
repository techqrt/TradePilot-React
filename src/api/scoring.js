import { api } from './client.js';
import { shared } from './shared.js';

// GET scoring/score/get_all/?company_id=<n>&limit=1 -> ScorePage { presentPage, totalPage, totalCount, data: Score[] }, newest first.
// GET scoring/score/get/?score_id=<n> -> Score + { components: [{ dimension, value, insufficientDataReason, rationale, weightUsed,
//   evidenceClaimIds }] }
// Score: { scoreId, companyId, companyName, configId, configVersion, researchRunId, overallScore, priorityTier (HIGH|MEDIUM|LOW|null),
//   explanation, scoredByType (SYSTEM|MANUAL), computedAt, createdAt }
// A score says how completely and reliably the company's profile is known, NOT how good a commercial fit it is. value null = not
// enough data (never zero); overallScore null = too few dimensions have data. A missing or deactivated company is a 404; every role
// reads. Never send an empty company_id, or the generic filter_key/filter_value pair (a bad or missing value is a server 500).
export async function fetchLatestScore(companyId) {
  if (!companyId) throw new Error('a company is required');
  const { data: page } = await api.get('scoring/score/get_all/', { params: { company_id: companyId, limit: 1 } });
  const latest = page.data[0];
  if (!latest) return { total: page.totalCount, score: null };
  const { data: score } = await api.get('scoring/score/get/', { params: { score_id: latest.scoreId } });
  return { total: page.totalCount, score };
}

export const loadLatestScore = (companyId) => shared(`score:${companyId}`, () => fetchLatestScore(companyId));
