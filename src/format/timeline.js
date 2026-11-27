// Display helpers for the history of a contact (notes-actions/timeline/get_all).
export const TIMELINE_KINDS = { ACTION: 'Follow-ups', NOTE: 'Notes', SUGGESTION_DECISION: 'Suggestion decisions' };
export const NOTE_TYPE = {
  CALL: 'Call', MEETING: 'Meeting', EMAIL: 'Email', WHATSAPP: 'WhatsApp', REQUIREMENT: 'Requirement', OBJECTION: 'Objection',
  SAMPLE_FEEDBACK: 'Sample feedback', GENERAL: 'General',
};
export const SUGGESTION_STATE = { ACCEPTED: 'Accepted', DISMISSED: 'Dismissed' };
export const SUGGESTION_PILL = { ACCEPTED: 'pill-green', DISMISSED: 'pill-grey' };

// Long notes (the server allows 5,000 characters) start shortened.
export const NOTE_PREVIEW = 280;
