import { api } from './client.js';

// GET dictionary/field/get_all/ -> FieldPage { presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Field[] }
// Field: { fieldDefinitionId, fieldKey, label, module, uiGroup, dataType, cardinality (ONE|MANY), enumValues, ownerType
//   (RESEARCH|SALES|DERIVED|SYSTEM), allowUserEntry, isRequiredForStop, requiredConfidence, minSourceCategories, description,
//   dictionaryStatus (APPROVED|DRAFT; DEPRECATED is left out unless asked for), version, sortOrder, approvedById, approvedAt,
//   createdAt, updatedAt }
//
// Same paging contract as the other lists: `page_num` (NOT `page`, which is silently ignored), `limit` 1 to 100, a page past the end
// is a 400. Default order is sortOrder. Do not use the generic filter_key/filter_value pair: filter_key alone returns nothing.
// Reading is the same for every role; the dictionary cannot be written through the API.
const PAGE_LIMIT = 100;

async function fetchPage(page, signal) {
  const params = { page_num: page, limit: PAGE_LIMIT, sort_by: 'sortOrder', sort_order: 'asc' };
  const { data } = await api.get('dictionary/field/get_all/', { params, signal });
  return data;
}

// The whole dictionary: the screen groups and filters it, so it reads every page.
export async function fetchAllFields({ signal } = {}) {
  const first = await fetchPage(1, signal);
  const rest = await Promise.all(Array.from({ length: Math.max((first?.totalPage || 1) - 1, 0) }, (_, index) => fetchPage(index + 2, signal)));
  return [first, ...rest].flatMap((page) => page?.data || []);
}

// One live field by its key (search_key matches key and label, so the exact key is picked from the answer); null when it is not there.
export async function fetchField(fieldKey, { signal } = {}) {
  const { data } = await api.get('dictionary/field/get_all/', { params: { search_key: fieldKey, limit: PAGE_LIMIT }, signal });
  return (data?.data || []).find((field) => field.fieldKey === fieldKey) || null;
}
