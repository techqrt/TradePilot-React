// Editing a sales-owned profile field (profile/field/update). The server checks the type; the extra rules here are the screen's own.
import { enumLabel, isEmptyValue } from './profile.js';
import { STAGES } from './pipeline.js';

const SALES_OWNER = 'internal.sales_owner'; // the company's owner: changed with "Edit" on the company, not here
const PROBABILITY = 'internal.opportunity_probability';
const TYPES = new Set(['TEXT', 'LONG_TEXT', 'NUMBER', 'DECIMAL', 'DATE', 'ENUM']); // one value each
export const TEXT_MAX = 255;
export const LONG_TEXT_MAX = 20000;
// The server counts characters as Python does (code points), so an emoji is one character, not two.
export const characters = (text) => [...text].length;

// Since 2026-12-07 the server accepts only the seven stages for the stage (any capitalisation, stored as listed), probability 0 to 100, and amounts
// of 0 or more, below 1,000,000,000,000, with at most 2 decimals. The dictionary lists the stage as plain TEXT, so the stages are kept here.
const STAGE = 'internal.opportunity_stage';
const AMOUNTS = new Set(['internal.opportunity_value', 'internal.first_order_value']);
export const isStageField = (field) => field.fieldKey === STAGE;
export const stageOf = (text) => STAGES.find((stage) => stage.toLowerCase() === String(text || '').trim().toLowerCase()) || null;

export const isListField = (field) => field.dataType === 'LIST' && field.cardinality === 'MANY';
export const isEnumField = (field) => field.dataType === 'ENUM' && Array.isArray(field.enumValues) && field.enumValues.length > 0;
export const isEditableField = (field) => field.ownerType === 'SALES' && field.allowUserEntry === true && field.fieldKey !== SALES_OWNER
  && ((field.cardinality === 'ONE' && TYPES.has(field.dataType) && (field.dataType !== 'ENUM' || isEnumField(field))) || isListField(field));

// Since 2026-12-10 three sales fields hold a LIST. The server ADDS what is sent to the stored list (it matches items ignoring letter case
// and spacing), and neither a save nor "clear" can take an item away (verified 2026-12-11; reported to the backend developer).
// So a list is edited by adding items, and it offers no "Clear value".
export const mayClear = (field) => !isListField(field) && !isEmptyValue(field.value);
const itemKey = (item) => String(item).split(/\s+/).filter(Boolean).join(' ').toLowerCase();
export const listItems = (field) => (Array.isArray(field.value) ? field.value : isEmptyValue(field.value) ? [] : [field.value]);
// The text box starts with the stored value, except for a list, where it holds only the items to add.
export const initialText = (field) => {
  if (isListField(field)) return '';
  if (isStageField(field)) return stageOf(currentText(field)) || currentText(field);
  return currentText(field);
};

// A text field can hold several lines (saved through the API); line ends are made the same as a text box makes them.
export const currentText = (field) => (isEmptyValue(field.value) ? ''
  : Array.isArray(field.value) ? field.value.join('\n') : String(field.value).replace(/\r\n?/g, '\n'));

export function hintFor(field) {
  if (field.fieldKey === STAGE) return 'Choose one of the seven stages.';
  if (field.fieldKey === PROBABILITY) return 'A number from 0 to 100.';
  if (AMOUNTS.has(field.fieldKey)) return 'Digits only, at most 2 decimals, below 1,000,000,000,000, for example 125000.50. No currency is stored with it.';
  if (field.dataType === 'DECIMAL') return 'Digits only, for example 125000.50. No currency is stored with it.';
  if (field.dataType === 'TEXT') return `Up to ${TEXT_MAX} characters.`;
  if (field.dataType === 'LONG_TEXT') return `Up to ${LONG_TEXT_MAX.toLocaleString('en')} characters. Line breaks are kept.`;
  if (isListField(field)) return `One item per line, up to ${TEXT_MAX} characters each. Items already in the list are skipped. Items cannot be removed or changed yet.`;
  return '';
}

// 0012.50 and 12.5 are the same amount; compared as text so long values keep every digit.
const plain = (text) => text.replace(/^(-?)0+(?=\d)/, '$1').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

// -> { value } to send, or { error } to show.
export function parseValue(field, text) {
  const trimmed = text.trim();
  if (!trimmed) return { error: 'Enter a value. To empty the field, use “Clear value”.' };
  if (field.fieldKey === STAGE) return stageOf(trimmed) ? { value: stageOf(trimmed) } : { error: `Choose one of: ${STAGES.join(', ')}.` };
  if (field.dataType === 'ENUM') {
    return field.enumValues?.includes(trimmed) ? { value: trimmed } : { error: `Choose one of: ${(field.enumValues || []).map(enumLabel).join(', ')}.` };
  }
  if (isListField(field)) {
    const seen = new Set(listItems(field).map(itemKey));
    const lines = trimmed.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean);
    const tooLong = lines.find((line) => characters(line) > TEXT_MAX);
    if (tooLong) return { error: `Use at most ${TEXT_MAX} characters per item (one item has ${characters(tooLong)}).` };
    const added = [];
    lines.forEach((line) => { if (!seen.has(itemKey(line))) { seen.add(itemKey(line)); added.push(line); } });
    return added.length ? { value: added, skipped: lines.length - added.length } : { error: 'Every item is already in the list.' };
  }
  if (field.dataType === 'LONG_TEXT') {
    return characters(trimmed) > LONG_TEXT_MAX ? { error: `Use at most ${LONG_TEXT_MAX.toLocaleString('en')} characters (this has ${characters(trimmed).toLocaleString('en')}).` } : { value: trimmed };
  }
  if (field.dataType === 'NUMBER') {
    if (!/^-?\d+(\.\d+)?$/.test(trimmed) || !Number.isFinite(Number(trimmed))) return { error: 'Enter a number.' };
    const number = Number(trimmed);
    if (field.fieldKey === PROBABILITY && (number < 0 || number > 100)) return { error: 'Enter a number from 0 to 100.' };
    return { value: number };
  }
  if (field.dataType === 'DECIMAL') {
    if (!/^\d+(\.\d+)?$/.test(trimmed) || trimmed.length > 30) return { error: 'Enter an amount using digits and at most one decimal point.' };
    if (AMOUNTS.has(field.fieldKey)) {
      if (/\.\d{3,}/.test(trimmed.replace(/0+$/, ''))) return { error: 'Use at most 2 decimals.' };
      if (Number(trimmed) >= 1e12) return { error: 'Enter an amount below 1,000,000,000,000.' };
    }
    return { value: plain(trimmed) };
  }
  if (field.dataType === 'DATE') {
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? { value: trimmed } : { error: 'Choose a date.' };
  }
  if (characters(trimmed) > TEXT_MAX) return { error: `Use at most ${TEXT_MAX} characters.` };
  return { value: trimmed };
}

// Saving the stored value again would add a pointless history entry, so it is not a change.
export function isUnchanged(field, text) {
  const trimmed = text.trim();
  if (isListField(field)) return !trimmed; // nothing typed to add
  const current = currentText(field);
  if (!current) return !trimmed;
  if (field.fieldKey === STAGE) return stageOf(trimmed) !== null && stageOf(trimmed) === stageOf(current);
  if (field.dataType === 'NUMBER') return trimmed !== '' && Number(trimmed) === Number(current);
  if (field.dataType === 'DECIMAL') return plain(trimmed) === plain(current);
  return trimmed === current.trim();
}
