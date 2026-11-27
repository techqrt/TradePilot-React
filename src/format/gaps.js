// Display helpers for research gaps (research/gap/get_all).
import { UNKNOWN } from './company.js';
import { GAP_REASONS, isEmptyValue } from './profile.js';

export const GAP_STATUS = { OPEN: 'Open', RESOLVED: 'Resolved', WONT_RESOLVE: 'Will not be resolved' };

const label = (map, code) => (Object.hasOwn(map, code) ? map[code] : UNKNOWN);
export const reasonLabel = (code) => label(GAP_REASONS, code);
export const statusLabel = (code) => label(GAP_STATUS, code);

// A gap with no field is about the company itself.
export const gapSubject = (gap) => gap.fieldLabel || gap.fieldKey || 'About the company';

// How often each reason occurs, most frequent first.
export function byReason(gaps) {
  const counts = new Map();
  gaps.forEach((gap) => counts.set(gap.reason, (counts.get(gap.reason) || 0) + 1));
  return [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}

export const gapMatches = (gap, search) => [gapSubject(gap), gap.description, gap.recommendedResearch]
  .some((text) => String(text || '').toLowerCase().includes(search));

const fieldsOf = (profile) => (profile?.modules || []).flatMap((module) => module.fields || []);

// The keys of the profile's fields that currently have a value.
export const valuedFields = (profile) => new Set(fieldsOf(profile).filter((field) => !isEmptyValue(field.value)).map((field) => field.fieldKey));

// Of the profile's research fields: how many have a value, and for the others what the server says about why. Each field is counted
// once, in this order.
export function fieldCoverage(profile) {
  const fields = fieldsOf(profile).filter((field) => field.ownerType === 'RESEARCH');
  const counts = { total: fields.length, filled: 0, conflict: 0, gap: 0, restricted: 0, unexplained: 0 };
  fields.forEach((field) => {
    if (!isEmptyValue(field.value)) counts.filled += 1;
    else if (field.hasConflict) counts.conflict += 1;
    else if (field.openGaps?.length) counts.gap += 1;
    else if (field.hasRestrictedEvidence) counts.restricted += 1;
    else counts.unexplained += 1;
  });
  return counts;
}
