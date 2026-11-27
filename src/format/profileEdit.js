// Editing a sales-owned profile field (profile/field/update). The server checks the type; the extra rules here are the screen's own.
import { isEmptyValue } from './profile.js';

const SALES_OWNER = 'internal.sales_owner'; // the company's owner: changed with "Edit" on the company, not here
const PROBABILITY = 'internal.opportunity_probability';
const TYPES = new Set(['TEXT', 'NUMBER', 'DECIMAL', 'DATE']); // the types the sales-owned fields use today
export const TEXT_MAX = 255;

export const isEditableField = (field) => field.ownerType === 'SALES' && field.allowUserEntry === true && field.fieldKey !== SALES_OWNER
  && field.cardinality === 'ONE' && TYPES.has(field.dataType);

// A text field can hold several lines (saved through the API); line ends are made the same as a text box makes them.
export const currentText = (field) => (isEmptyValue(field.value) ? '' : String(field.value).replace(/\r\n?/g, '\n'));

export function hintFor(field) {
  if (field.fieldKey === PROBABILITY) return 'A number from 0 to 100.';
  if (field.dataType === 'DECIMAL') return 'Digits only, for example 125000.50. No currency is stored with it.';
  if (field.dataType === 'TEXT') return `Up to ${TEXT_MAX} characters.`;
  return '';
}

// 0012.50 and 12.5 are the same amount; compared as text so long values keep every digit.
const plain = (text) => text.replace(/^(-?)0+(?=\d)/, '$1').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

// -> { value } to send, or { error } to show.
export function parseValue(field, text) {
  const trimmed = text.trim();
  if (!trimmed) return { error: 'Enter a value. To empty the field, use “Clear value”.' };
  if (field.dataType === 'NUMBER') {
    if (!/^-?\d+(\.\d+)?$/.test(trimmed) || !Number.isFinite(Number(trimmed))) return { error: 'Enter a number.' };
    const number = Number(trimmed);
    if (field.fieldKey === PROBABILITY && (number < 0 || number > 100)) return { error: 'Enter a number from 0 to 100.' };
    return { value: number };
  }
  if (field.dataType === 'DECIMAL') {
    if (!/^\d+(\.\d+)?$/.test(trimmed) || trimmed.length > 30) return { error: 'Enter an amount using digits and at most one decimal point.' };
    return { value: plain(trimmed) };
  }
  if (field.dataType === 'DATE') {
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? { value: trimmed } : { error: 'Choose a date.' };
  }
  if (trimmed.length > TEXT_MAX) return { error: `Use at most ${TEXT_MAX} characters.` };
  return { value: trimmed };
}

// Saving the stored value again would add a pointless history entry, so it is not a change.
export function isUnchanged(field, text) {
  const current = currentText(field);
  const trimmed = text.trim();
  if (!current) return !trimmed;
  if (field.dataType === 'NUMBER') return trimmed !== '' && Number(trimmed) === Number(current);
  if (field.dataType === 'DECIMAL') return plain(trimmed) === plain(current);
  return trimmed === current.trim();
}
