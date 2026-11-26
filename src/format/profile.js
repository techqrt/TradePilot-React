// Display helpers for the company profile (profile/get).
export const GAP_REASONS = {
  UNKNOWN: 'Unknown',
  AMBIGUOUS: 'Ambiguous',
  RESTRICTED: 'Restricted source',
  CONFLICTING: 'Sources disagree',
  UNAVAILABLE: 'Unavailable',
  BELOW_THRESHOLD: 'Below the confidence threshold',
  NEEDS_VERIFICATION: 'Needs verification',
};

// Readable names for the dictionary's enum values. A value not listed here is shown exactly as the server sent it.
export const ENUM_LABELS = {
  C_LEVEL: 'C-level', VP: 'VP', DIRECTOR: 'Director', MANAGER: 'Manager', OTHER: 'Other',
  LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High',
  EMAIL: 'Email', CALL: 'Call', LINKEDIN: 'LinkedIn', WHATSAPP: 'WhatsApp', MEETING: 'Meeting',
  POSITIVE: 'Positive', NEUTRAL: 'Neutral', NEGATIVE: 'Negative',
};

// false and 0 are real answers; only a missing value, an empty text or an empty list is "nothing known".
export const isEmptyValue = (value) => value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

export const hasInformation = (field) => !isEmptyValue(field.value) || Boolean(field.verificationStatus) || field.claimCount > 0
  || field.hasConflict === true || field.hasRestrictedEvidence === true || (field.openGaps?.length || 0) > 0;

// The response is grouped by research module; the screen groups by the dictionary's uiGroup, in dictionary order
// (a group's place is set by its first field).
export function groupFields(modules) {
  const fields = (modules || []).flatMap((module) => module.fields || []).sort((a, b) => a.fieldDefinitionId - b.fieldDefinitionId);
  const groups = new Map();
  fields.forEach((field) => {
    const name = field.uiGroup || 'Other';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(field);
  });
  return [...groups].map(([name, list]) => ({ name, fields: list }));
}

// "2026-03-05" is a calendar day: build it from its parts so no time zone can move it to the day before.
export function dayLabel(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return String(value);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString();
}

export function momentLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}
