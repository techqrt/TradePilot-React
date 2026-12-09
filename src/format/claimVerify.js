import { isReplaced } from './evidence.js';
import { isEmptyValue } from './profile.js';

export const NOTE_MAX = 5000;

// Characters as a person counts them (the server counts characters, not UTF-16 units).
export const noteLength = (text) => [...String(text ?? '')].length;

// A message for the note box, or '' when the note can be sent.
export function noteProblem(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return 'Say what you checked.';
  if (noteLength(trimmed) > NOTE_MAX) return `Keep it to ${NOTE_MAX.toLocaleString()} characters or fewer.`;
  return '';
}

// Whether the screen offers "Confirm" on a claim. It only hides what the server certainly refuses (replaced, already verified, in a
// conflict, typed by a person, nothing quoted, no value); every other refusal (the field takes no person's entry, an erased person) is the
// server's message, shown as it is.
export function canOfferConfirm(claim) {
  if (!claim || isReplaced(claim) || claim.verificationStatus === 'VERIFIED') return false;
  if (claim.conflictSetId) return false;
  if (claim.sourceType === 'USER_ENTRY' || claim.sourceId == null) return false;
  if (isEmptyValue(claim.value) || !String(claim.supportingEvidence || '').trim()) return false;
  return true;
}
