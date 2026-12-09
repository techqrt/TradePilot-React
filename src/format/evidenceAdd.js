import { isEmptyValue } from './profile.js';

// Adding a value by hand (evidence/claim/create). The server checks the type; these are the screen's own checks and what it offers.
export const ENTRY_TYPES = new Set(['TEXT', 'LONG_TEXT', 'NUMBER', 'DATE', 'URL', 'EMAIL', 'PHONE', 'COUNTRY', 'ENUM', 'LIST']);
export const TEXT_LIMIT = 255;

// Research fields a person may add to: not sales fields (profile editing does those), not computed or system ones.
export const addableFields = (profile) => (profile?.modules || []).flatMap((module) => module.fields || [])
  .filter((field) => field.ownerType === 'RESEARCH' && field.allowUserEntry === true && ENTRY_TYPES.has(field.dataType))
  .sort((a, b) => String(a.label || a.fieldKey).localeCompare(String(b.label || b.fieldKey)));

export const isMany = (field) => field.cardinality === 'MANY' || field.dataType === 'LIST';

// What the person should know before saving: adding to a field that already has a value, or an open conflict, may open or change a conflict.
export function consequence(field) {
  if (!field) return '';
  if (isMany(field)) return 'The items are added to the ones already known. A wrong item cannot be removed here.';
  if (field.hasConflict) return 'This field is already in conflict. Your value becomes one more competing value until a manager decides.';
  if (!isEmptyValue(field.value)) return 'This field already has a value. If yours is different, it opens a conflict and the profile shows NO value for the field until a manager decides.';
  return '';
}

// -> { value } to send, or { error } to show.
export function parseEntry(field, text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return { error: 'Enter a value.' };
  if (isMany(field)) {
    const items = [...new Set(trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];
    if (items.some((item) => [...item].length > TEXT_LIMIT)) return { error: `Each item can have up to ${TEXT_LIMIT} characters.` };
    return items.length ? { value: items } : { error: 'Enter at least one item.' };
  }
  if (field.dataType === 'NUMBER') {
    if (!/^-?\d+(\.\d+)?$/.test(trimmed) || !Number.isFinite(Number(trimmed))) return { error: 'Enter a number.' };
    return { value: Number(trimmed) };
  }
  if (field.dataType === 'DATE') return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? { value: trimmed } : { error: 'Choose a date.' };
  if (field.dataType === 'COUNTRY') return /^[A-Za-z]{2}$/.test(trimmed) ? { value: trimmed.toUpperCase() } : { error: 'Use the two-letter country code, for example DE.' };
  if (field.dataType === 'ENUM') return (field.enumValues || []).includes(trimmed) ? { value: trimmed } : { error: 'Choose one of the listed values.' };
  if (field.dataType !== 'LONG_TEXT' && [...trimmed].length > TEXT_LIMIT) return { error: `Use at most ${TEXT_LIMIT} characters.` };
  return { value: trimmed };
}
