import { UNKNOWN } from './company.js';
import { dateTimeLabel } from './action.js';

// [label, dot class from legacy.css, one line of meaning]. The four states the server defines; anything else reads "Unknown".
export const SOURCE_STATE = {
  AVAILABLE: ['Available', 'status-connected', 'Set up and switched on.'],
  DISABLED: ['Switched off', 'status-review', 'Set up, but an administrator switched it off in the admin site.'],
  NEEDS_SETUP: ['Needs setup', 'status-review', 'The server has no key or address for it yet.'],
  NO_ADAPTER: ['Not built yet', '', 'Nothing is built for this source yet.'],
};
export const STATE_ORDER = ['AVAILABLE', 'DISABLED', 'NEEDS_SETUP', 'NO_ADAPTER'];
export const stateOf = (state) => (Object.hasOwn(SOURCE_STATE, state) ? SOURCE_STATE[state] : [UNKNOWN, '', 'The server sent a state this app does not know.']);

// Small facts for a card, only the ones the server filled in (null means "does not apply", never zero).
// The website reader has no switch (isEnabled is always true and access is never checked), so it says so.
export function sourceFacts(source) {
  const facts = [];
  if (source.sourceKey === 'WEBSITE_FETCH') facts.push(['Switch', 'None: always on']);
  else if (typeof source.isEnabled === 'boolean') facts.push(['Switched on', source.isEnabled ? 'Yes' : 'No']);
  if (typeof source.accessVerified === 'boolean') facts.push(['Access checked', source.accessVerified ? `Yes${source.accessVerifiedAt ? `, ${dateTimeLabel(source.accessVerifiedAt)}` : ''}` : 'Not yet']);
  if (Number.isInteger(source.rateLimitPerMinute)) facts.push(['Rate limit', `${source.rateLimitPerMinute.toLocaleString()} calls a minute`]);
  if (Number.isInteger(source.callsLast30Days)) facts.push(['Calls in the last 30 days', source.callsLast30Days.toLocaleString()]);
  if (source.lastCallAt) facts.push(['Last call', dateTimeLabel(source.lastCallAt)]);
  return facts;
}
