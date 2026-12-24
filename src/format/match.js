// Display helpers for product matches (research/match/get_all).
import { UNKNOWN } from './company.js';

export const MATCH_LEVELS = {
  PRIMARY: { label: 'Primary match', pill: 'pill-green', hint: 'Everything that could be compared matches' },
  SECONDARY: { label: 'Secondary match', pill: 'pill-blue', hint: 'Half or more matches, or the type matches and nothing could be compared yet' },
  OTHER: { label: 'Other', pill: 'pill-grey', hint: 'Under half matches, or Tanshu has no such product' },
};

const known = (code) => Object.hasOwn(MATCH_LEVELS, code);
export const levelLabel = (code) => (known(code) ? MATCH_LEVELS[code].label : UNKNOWN);
export const levelPill = (code) => (known(code) ? MATCH_LEVELS[code].pill : 'pill-grey');
export const levelHint = (code) => (known(code) ? MATCH_LEVELS[code].hint : '');

// null means nothing could be compared: never 0%. A real 0 is shown as 0%.
export const percentLabel = (percent) => (Number.isInteger(percent) ? `${percent}%` : 'Not compared');

export const countByLevel = (rows) => Object.fromEntries(Object.keys(MATCH_LEVELS).map((code) => [code, rows.filter((row) => row.matchLevel === code).length]));

// Best match first (null percents last), then by title; the server order is by id.
export const bestFirst = (rows) => [...rows].sort((a, b) => (b.matchPercent ?? -1) - (a.matchPercent ?? -1) || String(a.title).localeCompare(String(b.title)));

export const matchMatches = (row, search) => [row.title, row.capabilityName, row.rationale].some((text) => String(text || '').toLowerCase().includes(search));

// The research writes the reason as "<the product's whole line> is the same kind as Tanshu's …". The title is already shown above it, so the
// repeated start is dropped ("Same kind as Tanshu's …"). Nothing else is changed; when the reason does not start with the title it is shown whole.
export function reasonText(row) {
  const why = String(row.rationale || '');
  const title = String(row.title || '').trim();
  if (!title || !why.startsWith(title)) return why;
  const rest = why.slice(title.length).trimStart().replace(/^is\s+/i, '');
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : why;
}
