import { api } from './client.js';

// GET research/source/get_all/ (docs/frontend-changes-sources.md in the backend folder). Any signed-in person; read-only.
// The list has 11 rows and the default page holds 10, so ALWAYS send limit=100 (max). Filters: state (AVAILABLE, DISABLED, NEEDS_SETUP,
// NO_ADAPTER; anything else is 400), search_key (name and description); sort_by takes only `name` (+ sort_order); filter_key is a 400;
// page_num past the end is a 400. The default order is the server's own: the four sources with an adapter first, then the seven without.
// A key or secret is never returned. Row: { sourceKey, name, description, state, isEnabled, accessVerified, accessVerifiedAt,
// rateLimitPerMinute, termsUrl, licenseNotes, callsLast30Days, lastCallAt }; null = does not apply (never 0).
export async function fetchSources({ state = '', search = '', sortOrder = '' } = {}, { signal } = {}) {
  const params = { limit: 100 };
  if (state) params.state = state;
  if (search) params.search_key = search;
  if (sortOrder) { params.sort_by = 'name'; params.sort_order = sortOrder; }
  const { data } = await api.get('research/source/get_all/', { params, signal });
  return data;
}
