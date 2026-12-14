// Display helpers and decision form rules for suggestions (notes-actions/suggestion).
import * as yup from 'yup';

export const SUGGESTION_STATE = { SUGGESTED: 'Waiting for a decision', ACCEPTED: 'Accepted', DISMISSED: 'Dismissed' };
export const SUGGESTION_TYPE = {
  NEXT_ACTION: 'Next action', OPENING_MESSAGE: 'Opening message', APPROACH: 'Approach', CONTACT_TO_APPROACH: 'Contact to approach',
  TIMING: 'Timing', RESEARCH_GAP: 'Research gap',
};

// A suggested timing is free text ("Next 30 days") or, for a trade fair, a plain date (2027-02-05). A date is shown the way dates are
// everywhere else; anything else is shown exactly as the server wrote it. The date is read as written, with no time zone shift.
export function windowLabel(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (date.getFullYear() !== Number(match[1]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return value;
  return date.toLocaleDateString([], { dateStyle: 'medium' });
}

// How often each type occurs, most frequent first.
export function byType(suggestions) {
  const counts = new Map();
  suggestions.forEach((item) => counts.set(item.suggestionType, (counts.get(item.suggestionType) || 0) + 1));
  return [...counts].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
}

export const suggestionMatches = (item, search) => [item.title, item.body, item.rationale, item.missingInformation, item.contactName]
  .some((text) => String(text || '').toLowerCase().includes(search));

// The server counts characters, not UTF-16 units, and trims the text.
const fits = (max) => (value) => [...(value || '').trim()].length <= max;
const filled = (value) => Boolean(value && value.trim());
const tooLong = (max) => `Ensure this field has no more than ${max} characters.`;

export const dismissSchema = yup.object({
  reason: yup.string().test('required', 'Say why you are dismissing it.', filled).test('long', tooLong(5000), fits(5000)),
});

// A title may be left alone, but one the suggestion already has cannot be blanked.
export const acceptSchema = (suggestion) => yup.object({
  title: yup.string().test('blank', 'A title cannot be blank.', (value) => !filled(suggestion.title) || filled(value)).test('long', tooLong(255), fits(255)),
  priority: yup.string(),
  assignMe: yup.boolean(),
  dueAt: yup.string().test('valid', 'Enter a valid date and time.', (value) => !value || !Number.isNaN(new Date(value).getTime())),
  message: yup.string().test('long', tooLong(10000), fits(10000)),
});

// Only what the person changed or added is sent; the server takes the rest from the suggestion. Times go out as explicit UTC.
export function acceptChanges(values, suggestion, userId) {
  const changes = {};
  const title = (values.title || '').trim();
  if (title && title !== (suggestion.title || '').trim()) changes.title = title;
  if (values.priority) changes.priority = values.priority;
  if (values.assignMe) changes.assigned_to_id = userId;
  if (values.dueAt) changes.due_at = new Date(values.dueAt).toISOString();
  if (filled(values.message)) changes.message = values.message.trim();
  return changes;
}
