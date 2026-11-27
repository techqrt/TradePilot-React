import { api } from './client.js';

// POST notes-actions/note/create/ -> Note (201). Body is snake_case; required: company_id, content.
// content: trimmed, 1 to 5,000 characters (counted as characters, not JavaScript units; line breaks kept; a number is stored as text).
// note_type: CALL|MEETING|EMAIL|WHATSAPP|REQUIREMENT|OBJECTION|SAMPLE_FEEDBACK|GENERAL (default GENERAL; null and "" are 400).
// verification_status: USER_PROVIDED (default) or CONFLICTING; VERIFIED is a 409 unless a verified claim is linked.
// contact_id / action_id must be active (400) and of the same company (409). A missing or deactivated company is a 404.
// Every role may write on any active company, a Do-not-contact contact included. Identical notes are accepted, so never send twice.
// Quirk: the server also creates a note from query parameters with no body; always send a JSON body (a note must not travel in a URL).
export async function createNote({ companyId, contactId, content, noteType, conflicting = false }) {
  const body = { company_id: companyId, contact_id: contactId, content, note_type: noteType };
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
