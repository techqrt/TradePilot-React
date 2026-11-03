import { api } from './client.js';

// GET notes-actions/action/get_all/ -> ActionPage { presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Action[] }
// Action: { actionId, companyId, companyName, contactId?, contactName?, actionType, channel?, title, subject?, message?, status, priority,
//   dueAt?, assignedToId?, assignedToName?, outcome?, responseSentiment?, outcomeNote?, quotationValue?, quotationCurrency?, completedAt?,
//   origin, sourceSuggestionId?, createdById, createdByName, isOverdue, createdAt, updatedAt }
//
// Same paging contract as the other lists: `page_num` (NOT `page`, which is silently ignored), `limit` 1 to 100, a page past the end is a 400.
// Default order is newest first. Use the DEDICATED filters (status, priority, action_type, channel, outcome, company_id, contact_id,
// assigned_to=<id>|me, due=overdue|today|this_week, due_from/due_to ISO, from_date/to_date DD-MM-YY, search_key = title and subject only),
// NOT the generic filter_key/filter_value pair: a half pair is not ignored (filter_key alone returns nothing), an unknown value silently
// returns nothing, and filter_key=companyId with a non-number is a server 500. `due` looks at open and in-progress actions only.
// Sorting by dueAt puts actions WITHOUT a due date first when ascending.
export async function fetchActions(
  { page = 1, limit = 10, search = '', status = '', priority = '', actionType = '', due = '', assignedTo = '', sortBy = '', sortOrder = '' } = {},
  { signal } = {},
) {
  const params = { page_num: page, limit };
  if (search) params.search_key = search;
  if (status) params.status = status;
  if (priority) params.priority = priority;
  if (actionType) params.action_type = actionType;
  if (due) params.due = due;
  if (assignedTo) params.assigned_to = assignedTo;
  if (sortBy) {
    params.sort_by = sortBy;
    if (sortOrder) params.sort_order = sortOrder;
  }
  const { data } = await api.get('notes-actions/action/get_all/', { params, signal });
  return data;
}

// GET notes-actions/action/count/ -> { total, overdue, byStatus: { DRAFT, OPEN, IN_PROGRESS, DONE, CANCELLED } }
// Takes the same filters as the list (status, priority, action_type, channel, outcome, company_id, contact_id, assigned_to=<id>|me,
// due, due_from/due_to, search_key). All five byStatus keys are always present (0 when none). A `status` filter limits byStatus to
// that one status. Paging parameters are ignored. company_id for a missing or deactivated company is a 404. Every role gets the
// same global numbers; assigned_to=me narrows them to the signed-in user.
export async function fetchActionCount({ assignedTo = '' } = {}, { signal } = {}) {
  const params = {};
  if (assignedTo) params.assigned_to = assignedTo;
  const { data } = await api.get('notes-actions/action/count/', { params, signal });
  return data;
}
