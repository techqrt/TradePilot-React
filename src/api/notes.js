import { api } from './client.js';

// POST notes-actions/note/create/ -> Note (201). Body is snake_case; required: company_id, content.
// content: trimmed, 1 to 5,000 characters (counted as characters, not JavaScript units; line breaks kept; a number is stored as text).
// note_type: CALL|MEETING|EMAIL|WHATSAPP|REQUIREMENT|OBJECTION|SAMPLE_FEEDBACK|GENERAL (default GENERAL; null and "" are 400).
// verification_status: USER_PROVIDED (default) or CONFLICTING; VERIFIED is a 409 unless a verified claim is linked.
// contact_id / action_id must be active (400) and of the same company (409). A missing or deactivated company is a 404.
// Every role may write on any active company, a Do-not-contact contact included. Identical notes are accepted, so never send twice.
// Quirk: the server also creates a note from query parameters with no body; always send a JSON body (a note must not travel in a URL).
// A REPLY is the same call with parent_note_id (top-level notes only: a reply to a reply is a 409 "Replies go one level deep"; a parent of
// another company 409; an unknown or deleted parent 400). A reply does NOT take the parent's contact: send it, or the reply is stored about
// the company and leaves that contact's history. Any signed-in person may reply to anyone's note.
// A note can also be tied to a FOLLOW-UP (action_id): an active follow-up of the same company (another company 409 "The action must belong to
// the same company as the note"; unknown or deleted 400 "No active action has this id"); any status, CANCELLED included; the note's contact
// need not be the follow-up's. The timeline does NOT say which follow-up a note is tied to (no actionId there); `fetchActionNotes` does.
export async function createNote({ companyId, contactId, content, noteType, conflicting = false, parentNoteId = null, actionId = null }) {
  // No contact = a note about the company itself (contact_id left out; the server stores none).
  const body = { company_id: Number(companyId), content, note_type: noteType }; // the company page holds its id as text
  if (contactId) body.contact_id = Number(contactId);
  if (parentNoteId) body.parent_note_id = Number(parentNoteId);
  if (actionId) body.action_id = Number(actionId);
  if (conflicting) body.verification_status = 'CONFLICTING';
  const { data } = await api.post('notes-actions/note/create/', body);
  return data;
}

// PUT notes-actions/note/update/ -> Note. Send note_id and ONLY what changed. Only the AUTHOR (403 "Only the author can change a note",
// managers and admins included); a deleted or unknown note, or a deleted company, is a 404. The text, type and status can never be cleared
// (null and "" are 400); an update with only note_id is a 400; the same rules as create apply to the text and type. The company, thread and
// author cannot change. The note keeps its place in the history (it is dated by when it was written) and there is no version check.
// Quirk: like create, the server also applies query parameters sent with no body; always send a JSON body.
export async function updateNote(body) {
  const { data } = await api.put('notes-actions/note/update/', body);
  return data;
}

// DELETE notes-actions/note/delete/?note_id=<n> -> envelope only (200 "Note deleted", no data). A SOFT delete: the note leaves get, the
// history, the lists and the engagement summary, and cannot be updated or replied to. Only the AUTHOR (403, managers included). A note
// that still has replies is a 409 ("This note has replies; remove them first"). Unknown, already deleted or a deleted company: 404.
// Quirks: the server also accepts note_id in a JSON body, and takes the last of a repeated parameter; always use one query parameter.
export async function deleteNote(noteId) {
  await api.delete('notes-actions/note/delete/', { params: { note_id: noteId } });
}

// GET notes-actions/note/get_all/?parent_note_id=<n> -> the replies to one note, oldest first (sort_by createdAt asc), at most 100.
// Rows: Note (createdByName, content, noteType, verificationStatus, contactName, createdAt, updatedAt). Every role reads.
export async function fetchReplies(noteId, { signal } = {}) {
  const { data } = await api.get('notes-actions/note/get_all/', { params: { parent_note_id: noteId, sort_by: 'createdAt', sort_order: 'asc', limit: 100 }, signal });
  return data;
}

// GET notes-actions/note/get_all/?action_id=<n> -> the notes tied to one follow-up (replies included), newest first, at most 100. Every role
// reads. A note keeps its link after its follow-up is deleted (that list still answers it), and note/update can move or remove the link
// (`action_id` another id or null; not offered on screen).
export async function fetchActionNotes(actionId, { signal } = {}) {
  const { data } = await api.get('notes-actions/note/get_all/', { params: { action_id: actionId, sort_by: 'createdAt', sort_order: 'desc', limit: 100 }, signal });
  return data;
}
