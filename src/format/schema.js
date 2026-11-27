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
