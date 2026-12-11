import { UNKNOWN } from './company.js';

// The fields a column can fill, in the server's order: [key, label, help, required].
export const LEAD_SOURCE_KEY = 'internal.lead_source';
export const IMPORT_FIELDS = [
  ['company_name', 'Company name', 'Required. Every row becomes one new company.', true],
  ['website', 'Website', 'A domain or web address.'],
  ['country', 'Country', 'A two-letter code or a common English name.'],
  ['product_category', 'Product category', 'Saved on the profile as entered by a person.'],
  ['buyer_type', 'Buyer type', 'Saved on the profile as entered by a person.'],
  ['contact_name', 'Contact name', 'Needed if any other contact column in the row is filled.'],
  ['contact_job_title', 'Contact job title', ''],
  ['contact_email', 'Contact email', ''],
  ['contact_phone', 'Contact phone', ''],
  ['stage', 'Pipeline stage', 'One of Research, Contacted, Qualified, Quotation, Negotiation, Won, Lost.'],
  ['opportunity_value', 'Opportunity value', 'A number without thousands separators.'],
  ['probability', 'Probability (%)', '0 to 100.'],
  ['expected_order_date', 'Expected order date', 'Like 2027-03-01 (Excel date cells work).'],
  // Since 2026-12-10. Only the exact code is accepted (capitals and underscores: "Trade fair" is a row error); an empty cell, or no column, becomes IMPORT.
  ['lead_source', 'Lead source', 'The exact code, in capitals. An empty cell is saved as IMPORT.'],
  ['note', 'Note', 'Saved as a note on the company.'],
];

export const STATE_LABEL = {
  READY: ['Ready', 'pill-green'], ERROR: ['Has errors', 'pill-red'], DUPLICATE: ['Likely duplicate', 'pill-yellow'],
  IMPORTED: ['Imported', 'pill-green'], SKIPPED_ERROR: ['Skipped: errors', 'pill-grey'], SKIPPED_DUPLICATE: ['Skipped: duplicate', 'pill-grey'], FAILED: ['Failed', 'pill-red'],
};
export const stateLabel = (state) => (Object.hasOwn(STATE_LABEL, state) ? STATE_LABEL[state] : [UNKNOWN, 'pill-grey']);

// Why a row is a likely duplicate, in words; companyId / rowNumber say what it matches.
export const duplicateText = (duplicate) => {
  if (!duplicate) return '';
  const what = duplicate.reason === 'SAME_WEBSITE' ? 'Same website' : duplicate.reason === 'SAME_NAME_AND_COUNTRY' ? 'Same name and country' : 'Looks like a duplicate';
  return `${what} as ${duplicate.companyId ? 'an existing company' : duplicate.rowNumber ? `row ${duplicate.rowNumber} of this file` : 'another record'}`;
};

// What is wrong with a chosen file before anything is sent (the server checks again).
export function fileProblem(file, maxBytes) {
  if (!file) return 'Choose a file first.';
  const name = file.name.toLowerCase();
  if (name.endsWith('.xls')) return 'Old .xls files are not accepted. Save the sheet as .xlsx or .csv and choose it again.';
  if (!name.endsWith('.csv') && !name.endsWith('.xlsx')) return 'Choose a .csv or .xlsx file.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > maxBytes) return 'This file is larger than 10 MB. Split it into smaller files.';
  return '';
}

// Which step a saved upload is on: no mapping yet = 2, mapped but not run = 3, run = 4. null for a status this app does not know.
export function stepOf(upload) {
  if (upload.status === 'PROCESSED') return 4;
  if (upload.status !== 'PENDING') return null;
  return upload.mapping && Object.keys(upload.mapping).length ? 3 : 2;
}

// The mapping the form starts from: the saved one, else the suggestion, keeping only columns that exist in the file.
export function startMapping(upload) {
  const saved = upload.mapping && Object.keys(upload.mapping).length ? upload.mapping : upload.suggestedMapping || {};
  const columns = new Set(upload.columns || []);
  return Object.fromEntries(Object.entries(saved).filter(([, column]) => columns.has(column)));
}

// A column used for two fields is nearly always a slip; returns a sentence, or '' when each column is used once.
export function mappingProblem(mapping, labels) {
  if (!mapping.company_name) return 'Choose the column that holds the company name.';
  const seen = {};
  for (const [field, column] of Object.entries(mapping)) {
    if (!column) continue;
    if (seen[column]) return `The column “${column}” is chosen for both ${labels[seen[column]]} and ${labels[field]}. Choose a different column for one of them.`;
    seen[column] = field;
  }
  return '';
}
