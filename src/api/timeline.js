import { api } from './client.js';

// GET notes-actions/timeline/get_all/?contact_id=<n> -> TimelinePage { presentPage, totalPage, totalCount, nextPageUrl?, previousPageUrl?,
//   data: TimelineItem[] }
// TimelineItem: { kind: NOTE|ACTION|SUGGESTION_DECISION, id, occurredAt, updatedAt, replyCount (notes only: active replies), title, companyId, contactId, contactName, actorId, actorName,
//   notes: noteType, content, verificationStatus, parentNoteId (title is the note type's code);
//   follow-ups: actionType, channel, status, priority, outcome, dueAt, isOverdue, assignedToName;
//   suggestion decisions: suggestionType, state, decisionReason, acceptedActionId }. Fields of the other kinds are null.
//
// The history of a contact (or of a company with company_id; both together must match, 400): its notes, follow-ups of every status and
// decided suggestions. Newest first unless sort_order=asc. A DONE follow-up happens when it was finished, any other when it was added;
// actorName is who added it. Deleted notes and follow-ups are left out. `kind` narrows (upper case only). Paging: page_num (not `page`),
// limit 1 to 100, past-the-end 400. Dates filter with from_date / to_date (DD-MM-YY). A missing or deleted contact is a 404. Every role reads.
export async function fetchContactTimeline({ contactId, kind = '', sortOrder = 'desc', page = 1, limit = 10 }, { signal } = {}) {
  const params = { contact_id: contactId, sort_order: sortOrder, page_num: page, limit };
  if (kind) params.kind = kind;
  const { data } = await api.get('notes-actions/timeline/get_all/', { params, signal });
  return data;
}

// The whole company's history: company_id only. Items of every contact (also deleted ones, which keep their name) and items with no contact
// (contactId null). Same paging, order and kind rules; a missing or deleted company is a 404. Never send an empty company_id.
export async function fetchCompanyTimeline({ companyId, kind = '', sortOrder = 'desc', page = 1, limit = 10 }, { signal } = {}) {
  if (!companyId) throw new Error('a company is required');
  const params = { company_id: companyId, sort_order: sortOrder, page_num: page, limit };
  if (kind) params.kind = kind;
  const { data } = await api.get('notes-actions/timeline/get_all/', { params, signal });
  return data;
}
