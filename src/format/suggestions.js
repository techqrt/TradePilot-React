// Display helpers for suggestions (notes-actions/suggestion).
export const SUGGESTION_STATE = { SUGGESTED: 'Waiting for a decision', ACCEPTED: 'Accepted', DISMISSED: 'Dismissed' };
export const SUGGESTION_TYPE = {
  NEXT_ACTION: 'Next action', OPENING_MESSAGE: 'Opening message', APPROACH: 'Approach', CONTACT_TO_APPROACH: 'Contact to approach',
  TIMING: 'Timing', RESEARCH_GAP: 'Research gap',
};

// How often each type occurs, most frequent first.
export function byType(suggestions) {
  const counts = new Map();
  suggestions.forEach((item) => counts.set(item.suggestionType, (counts.get(item.suggestionType) || 0) + 1));
  return [...counts].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
}

export const suggestionMatches = (item, search) => [item.title, item.body, item.rationale, item.missingInformation, item.contactName]
  .some((text) => String(text || '').toLowerCase().includes(search));
