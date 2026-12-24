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

// A choice from the dictionary: a known label, else the code in words ("TRADE_FAIR" -> "Trade fair").
export const enumLabel = (value) => {
  if (Object.hasOwn(ENUM_LABELS, value)) return ENUM_LABELS[value];
  const words = String(value).replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// false and 0 are real answers; only a missing value, an empty text or an empty list is "nothing known".
export const isEmptyValue = (value) => value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

// A sales field a person emptied: the server keeps an empty entry (so it still has a status and a claim) but there is no value.
export const isCleared = (field) => field.ownerType === 'SALES' && isEmptyValue(field.value) && field.claimCount > 0
  && field.hasConflict !== true && field.hasRestrictedEvidence !== true;

export const hasInformation = (field) => !isEmptyValue(field.value) || (field.openGaps?.length || 0) > 0
  || (!isCleared(field) && (Boolean(field.verificationStatus) || field.claimCount > 0 || field.hasConflict === true || field.hasRestrictedEvidence === true));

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

// The newest claim of each field that has not been replaced, keyed by field key (claims come oldest first).
export function currentClaims(claims) {
  const map = new Map();
  (claims || []).forEach((claim) => {
    if (claim.supersededById === null || claim.supersededById === undefined) map.set(claim.fieldKey, claim);
  });
  return map;
}

// The brief's "Primary Product Category" card shows the company's product list instead (from the profile): same place, the list's own
// value, status and evidence. With no list stored (or no profile) the primary value stays.
export function withProductList(fact, profile) {
  if (fact.fieldKey !== 'product.primary_product_category') return fact;
  const list = (profile?.modules || []).flatMap((module) => module.fields || []).find((field) => field.fieldKey === 'product.product_categories');
  if (!list || isEmptyValue(list.value)) return fact;
  return { ...fact, label: 'Product Categories', value: list.value, verificationStatus: list.verificationStatus, claimCount: list.claimCount, confidence: list.confidence, lastVerifiedAt: list.lastVerifiedAt, sourceKey: list.fieldKey };
}

// One product-details entry is written as "Name; colors: …; size: …; material: …; price: …" (older runs may use " | "). It is split into the
// name and its labelled parts so a long line is easier to read. A part with no known label is kept as it is, and a line with no labelled part
// at all is not split (null: the caller shows it whole).
const DETAIL_LABELS = { color: 'Colours', colors: 'Colours', colour: 'Colours', colours: 'Colours', size: 'Size', sizes: 'Size', material: 'Material', materials: 'Material', price: 'Price', feature: 'Features', features: 'Features' };
export function productParts(line) {
  const pieces = String(line ?? '').split(/\s*;\s*|\s+\|\s+/).map((piece) => piece.trim()).filter(Boolean);
  if (pieces.length < 2) return null;
  const parts = pieces.slice(1).map((piece) => {
    const match = /^([A-Za-z]+)\s*:\s*(.+)$/.exec(piece);
    const label = match && DETAIL_LABELS[match[1].toLowerCase()];
    return label ? { label, value: match[2] } : { label: '', value: piece };
  });
  return parts.some((part) => part.label) ? { name: pieces[0], parts } : null;
}
