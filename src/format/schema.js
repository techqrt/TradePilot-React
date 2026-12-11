import { toCsv } from './csv.js';

// Display helpers for the field schema (dictionary/field/get_all). A value that is not listed is shown as the server sent it.
export const DATA_TYPE = {
  TEXT: 'Text', LONG_TEXT: 'Long text', NUMBER: 'Number', DECIMAL: 'Decimal', BOOLEAN: 'Yes/No', DATE: 'Date', DATETIME: 'Date and time',
  EMAIL: 'Email', PHONE: 'Phone', URL: 'URL', COUNTRY: 'Country', ENUM: 'Choice', LIST: 'List',
};

export const OWNER_TYPE = { RESEARCH: 'Research', SALES: 'Sales team', DERIVED: 'Derived', SYSTEM: 'System' };

// One group per uiGroup, in dictionary order (a group's place is set by its first field). Each field keeps its position in its
// group, so the numbering does not change while the list is filtered.
export function groupBySortOrder(fields) {
  const groups = new Map();
  [...fields].sort((a, b) => a.sortOrder - b.sortOrder || a.fieldDefinitionId - b.fieldDefinitionId).forEach((field) => {
    const name = field.uiGroup || 'Other';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push({ ...field, position: groups.get(name).length + 1 });
  });
  return [...groups].map(([name, list]) => ({ name, fields: list }));
}

// The fields on screen as CSV, in screen order (`groups` = the shown groups, each with `shown` fields). Codes are written as the screen
// names them; choices are joined with "; ". Design notes (internal descriptions) are a column only when the screen shows them.
export function schemaCsv(groups, { notes = false, labelOf = (value) => value } = {}) {
  const named = (labels, value) => (value ? (Object.hasOwn(labels, value) ? labels[value] : value) : '');
  const head = ['Group', 'No.', 'Field', 'Key', 'Filled by', 'Data type', 'Several values', 'User entry allowed', 'Status', 'Choices', ...(notes ? ['Design notes'] : [])];
  const rows = groups.flatMap((group) => group.shown.map((field) => [
    group.name, field.position, field.label, field.fieldKey, named(OWNER_TYPE, field.ownerType), named(DATA_TYPE, field.dataType),
    field.cardinality === 'MANY' ? 'Yes' : 'No', field.allowUserEntry === true ? 'Yes' : 'No',
    named({ APPROVED: 'Approved', DRAFT: 'Draft', DEPRECATED: 'Deprecated' }, field.dictionaryStatus),
    Array.isArray(field.enumValues) ? field.enumValues.map((value) => labelOf(String(value))).join('; ') : '',
    ...(notes ? [field.description || ''] : []),
  ]));
  return toCsv(head, rows);
}
