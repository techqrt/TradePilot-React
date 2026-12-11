import { api } from './client.js';

// GET companies/dashboard/get/?top=<1..20, default 5> (any signed-in role). Worked out when asked, nothing stored; unknown is null, never 0.
//   { currency, prospects: { total, atStartOfMonth, changePercent|null }, highIntent: { threshold|null, count|null, shareOfProspects|null },
//     pipeline: { open: { count, countWithValue, totalValue|null, weightedValue|null }, stages: [7 x { stage, count, countWithValue, totalValue,
//     weightedValue }], noStage, unrecognised }, priorityAccounts: [{ companyId, displayName, countryCode, ownerName, stage, score, scoreType,
//     priorityTier }] (highest current score first; unscored companies are left out), recentProspects: [same + createdAt] (newest first),
//     contacts, followUps: { open, overdue }, waitingSuggestions,
//     prospectsBySource: { days: 30, since, total, bySource: [{ value, count }] (every lead source choice, dictionary order), notSet } }
// No trade figures exist on the server.
export async function fetchDashboard({ top = 5 } = {}, { signal } = {}) {
  const { data } = await api.get('companies/dashboard/get/', { params: { top }, signal });
  return data;
}
