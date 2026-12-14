import { api } from './client.js';

// GET notes-actions/action/get_all/ -> ActionPage { presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?, data: Action[] }
// Action: { actionId, companyId, companyName, contactId?, contactName?, actionType, channel?, title, subject?, message?, status, priority,
//   dueAt?, assignedToId?, assignedToName?, outcome?, responseSentiment?, outcomeNote?, quotationValue?, quotationCurrency?, completedAt?,
//   origin, sourceSuggestionId?, createdById, createdByName, isOverdue, createdAt, updatedAt }
//
// Same paging contract as the other lists: `page_num` (NOT `page`, which is silently ignored), `limit` 1 to 100, a page past the end is a 400.
// Default order is newest first. Use the DEDICATED filters (status, priority, action_type, channel, outcome, company_id, contact_id,
// assigned_to=<id>|me, due=overdue|today|this_week, due_from/due_to ISO, from_date/to_date DD-MM-YY, search_key = title, subject, message,
// contact name and company name),
// NOT the generic filter_key/filter_value pair: a half pair is not ignored (filter_key alone returns nothing), an unknown value silently
// returns nothing, and filter_key=companyId with a non-number is a server 500. `due` looks at open and in-progress actions only.
// Sorting by dueAt puts actions WITHOUT a due date last, in both directions.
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
export async function fetchActionCount({ assignedTo = '', contactId = '', companyId = '' } = {}, { signal } = {}) {
  const params = {};
  if (assignedTo) params.assigned_to = assignedTo;
  if (contactId) params.contact_id = contactId;
  if (companyId) params.company_id = companyId;
  const { data } = await api.get('notes-actions/action/count/', { params, signal });
  return data;
}

// POST notes-actions/action/create/ -> Action (201). Body is snake_case; required: action_type, company_id.
// A TITLE is required for a draft or scheduled action (blank/null is a 400; only a logged activity, status DONE, may leave it out and
// then gets the type's name). status is DRAFT (default), OPEN (needs assigned_to_id AND due_at: 409) or DONE (needs outcome: 400;
// completed_at defaults to now; completed_at on a non-DONE is a 400). IN_PROGRESS and CANCELLED cannot be created. contact_id must be an
// active contact OF THE SAME COMPANY (400 / 409). A quotation value and currency belong only to SEND_QUOTATION (409) and a value needs
// a currency (409; a currency alone is accepted). The channel does NOT have to match the type. The server does NOT refuse an action for
// a contact marked Do not contact, and it reads a date-time without a zone as UTC, so the screen sends explicit UTC and blocks outreach
// to a Do-not-contact contact itself. It coerces a number title to text. Nothing is ever sent to anyone: a message is only a draft.
export async function createAction(body) {
  const { data } = await api.post('notes-actions/action/create/', body);
  return data;
}

// GET notes-actions/action/get/?action_id=<n> -> Action (see fetchActions for the fields). action_id must be a positive integer (400
// otherwise); a never-existing id (and the 20-digit id) is a clean 404 "Action not found"; `values` is validated BEFORE the lookup; a
// repeated action_id takes the LAST value. Every role can read. quotationValue is a plain JSON number.
export async function fetchAction(actionId, { signal } = {}) {
  const { data } = await api.get('notes-actions/action/get/', { params: { action_id: actionId }, signal });
  return data;
}

// PUT notes-actions/action/update_status/ -> Action (200). Body: action_id, status (OPEN | IN_PROGRESS | DONE | CANCELLED; nothing moves TO
// DRAFT) plus optional outcome, outcome_note, response_sentiment, assigned_to_id, due_at. Allowed moves: DRAFT -> OPEN|CANCELLED,
// OPEN -> IN_PROGRESS|DONE|CANCELLED, IN_PROGRESS -> DONE|CANCELLED, DONE|CANCELLED -> OPEN; anything else (including the same status
// and IN_PROGRESS -> OPEN) is a 409 "An action cannot move from X to Y". OPEN needs an assignee AND a due time, sent here or already set
// (409); DONE needs an outcome (409) and stamps completedAt; reopening needs a reason in outcome_note (409, blank is refused), CLEARS
// completedAt, KEEPS the old outcome and sentiment, and REPLACES the old outcome_note with the reason. 403 unless the caller is the
// creator, the assignee, a MANAGER or an ADMIN. A past due_at is accepted (it becomes overdue). The server does not check Do not contact.
export async function updateActionStatus(body) {
  const { data } = await api.put('notes-actions/action/update_status/', body);
  return data;
}

// Tells other parts of the page (the sidebar badge) that a follow-up changed.
export const FOLLOWUPS_CHANGED = 'tp:followups-changed';
export const announceFollowupsChanged = () => window.dispatchEvent(new Event(FOLLOWUPS_CHANGED));

// PUT notes-actions/action/update/ -> Action (200). Send ONLY the fields that changed: null clears a field where it may be empty; the title, type
// and priority can never be cleared (400) and the status and company cannot change here. An update with only action_id is a 400. Works on EVERY status
// (done and cancelled too). Rules: a quotation value needs a currency (409) and belongs only to SEND_QUOTATION, so changing the type away from it
// while a value or currency is stored is a 409; a DONE action cannot lose its outcome (409); an OPEN, IN_PROGRESS or DONE action cannot lose its
// assignee (409); **clearing due_at on an OPEN or IN_PROGRESS action is an HTTP 500 (backend bug), so the screen never sends it**; clearing the
// channel makes the server re-derive it from the type; changing the type does not change the channel; "" clears subject and message;
// contact_id must be an active contact of the same company (400/409) and the server does NOT refuse a Do-not-contact contact. 403 for anyone
// but the creator, the assignee, a MANAGER or an ADMIN. It coerces a number title to text.
export async function updateAction(body) {
  const { data } = await api.put('notes-actions/action/update/', body);
  return data;
}

// DELETE notes-actions/action/delete/?action_id=<n> -> envelope only (200 "Action deleted", no data). A SOFT delete: the row stays for audit but the
// action disappears from every read, list and count (get, update and update_status then answer 404, a second delete is a 404). Any status can be
// deleted. 403 "Only the creator, the assignee, a manager or an admin can change an action" otherwise. Not reversible through the API.
// Quirk: the server also accepts action_id in a JSON body; always use the documented query parameter.
export async function deleteAction(actionId) {
  await api.delete('notes-actions/action/delete/', { params: { action_id: actionId } });
}

// PUT notes-actions/action/send/ -> the follow-up as action/get returns it (200 "Follow-up sent"). EMAILS the follow-up's subject and message,
// exactly as written, to the contact's email from the server's sender address, with Reply-To the signed-in person. Then the follow-up is DONE with
// outcome NO_RESPONSE, completedAt and sentAt now and closedBy the sender. Body: action_id and optional expected_updated_at. Refused with 409 (the
// server's own words): not open or in progress, not an EMAIL channel, no active contact, the contact has no email or is marked Do not contact,
// no subject or message, a subject with a line break, or changed since read. 403 unless the creator, the assignee, a MANAGER or an ADMIN; 404
// unknown; 503 when email is not set up or the mail server refused (nothing changed). It cannot be undone. The id only in the address is a 400.
export async function sendAction(body) {
  const { data } = await api.put('notes-actions/action/send/', body);
  return data;
}
