import { api } from './client.js';

// Saved research criteria (docs/frontend-changes-criteria.md in the backend folder), all under research/criteria/. Checked on the sample
// database 2026-12-09 (25 curl checks).
// options/get: any signed-in person; { questions[12] {value,label}, depths {value,label,searchBudget}, evidenceThresholds {value,label,enforced},
//   recencies {value,label,days}, sources {sourceKey,name,state} }. The form is built from this, never from typed-in lists.
// A set: { criteriaId, name (<=150), questions[], depth, evidenceThreshold, recency, sources[], createdById, createdByName, createdAt, updatedAt }.
// create: name, questions, sources required; depth COMPREHENSIVE, evidence_threshold ANY_SOURCE, recency MONTHS_24 by default; a name is unique in
//   any letter case (409); an unknown or repeated question or source is 400; web search or the website reader must stay ticked (400).
// update: criteria_id + only what changes (id alone is 400); delete: ?criteria_id= (the address only; the body alone is 400). 403 for anyone but
//   the creator, a manager or an admin. get_all: page_num, limit, depth, recency, created_by_id (integer), search_key (name), sort_by (response
//   field names; an unknown one is 400), filter_key is 400, a page past the end is 400.
let cachedOptions = null;
export async function fetchOptions({ signal } = {}) {
  if (cachedOptions) return cachedOptions;
  const { data } = await api.get('research/criteria/options/get/', { signal });
  cachedOptions = data;
  return data;
}

export async function fetchCriteria({ page = 1, limit = 10, depth = '', recency = '', search = '', createdById = '', sortBy = 'name', sortOrder = 'asc' } = {}, { signal } = {}) {
  const params = { page_num: page, limit, sort_by: sortBy, sort_order: sortOrder };
  if (depth) params.depth = depth;
  if (recency) params.recency = recency;
  if (search) params.search_key = search;
  if (createdById) params.created_by_id = createdById;
  const { data } = await api.get('research/criteria/get_all/', { params, signal });
  return data;
}

// Every set, for the picker before a run (names are what people choose by; there are few).
export async function fetchAllCriteria({ signal } = {}) {
  const { data } = await api.get('research/criteria/get_all/', { params: { limit: 100, sort_by: 'name', sort_order: 'asc' }, signal });
  return data.data;
}

export async function createCriteria(body) { const { data } = await api.post('research/criteria/create/', body); return data; }
export async function updateCriteria(criteriaId, changes) { const { data } = await api.put('research/criteria/update/', { criteria_id: Number(criteriaId), ...changes }); return data; }
export async function deleteCriteria(criteriaId) { await api.delete('research/criteria/delete/', { params: { criteria_id: criteriaId } }); }
