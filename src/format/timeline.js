// Display helpers for the history of a contact (notes-actions/timeline/get_all).
export const TIMELINE_KINDS = { ACTION: 'Follow-ups', NOTE: 'Notes', SUGGESTION_DECISION: 'Suggestion decisions' };
export const NOTE_TYPE = {
  CALL: 'Call', MEETING: 'Meeting', EMAIL: 'Email', WHATSAPP: 'WhatsApp', REQUIREMENT: 'Requirement', OBJECTION: 'Objection',
  SAMPLE_FEEDBACK: 'Sample feedback', GENERAL: 'General',
};
export const SUGGESTION_STATE = { ACCEPTED: 'Accepted', DISMISSED: 'Dismissed' };
export const SUGGESTION_PILL = { ACCEPTED: 'pill-green', DISMISSED: 'pill-grey' };

// When a note was changed after it was written, else null. The server stamps updatedAt a few microseconds after creating a note, so
// "later" alone would mark every note. A company merge also moves updatedAt, so the screen says "updated", not "edited by".
const CHANGE_MARGIN_MS = 1000;
export const changedAt = (item) => (Date.parse(item.updatedAt) - Date.parse(item.occurredAt) > CHANGE_MARGIN_MS ? item.updatedAt : null);
export const replyLabel = (count) => (Number.isInteger(count) && count > 0 ? `${count.toLocaleString()} ${count === 1 ? 'reply' : 'replies'}` : '');
