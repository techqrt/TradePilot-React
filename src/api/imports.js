import { api } from './client.js';

// intake/import/* (companies from a CSV or XLSX file). Any signed-in person uploads; only the uploader, a MANAGER or an ADMIN sees, maps,
// runs or deletes an upload (403 otherwise). Upload = { batchId, fileName, rowCount, status (PENDING | PROCESSED), columns, mapping,
// suggestedMapping, importedCount, skippedCount, failedCount, createdById, createdByName, createdAt, updatedAt }.
export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 1000;

// POST multipart `file` (.csv UTF-8 or .xlsx; NOT .xls; first sheet; first row = column names; at most 1,000 rows, 100 columns, 10 MB).
// A JSON body is a 415. Nothing is created yet. Do not set Content-Type: the browser adds the boundary.
export async function uploadImport(file) {
  const body = new FormData();
  body.append('file', file);
  const { data } = await api.post('intake/import/create/', body, { timeout: 120000 });
  return data;
}

export async function fetchImport(batchId, { signal } = {}) {
  const { data } = await api.get('intake/import/get/', { params: { batch_id: batchId }, signal });
  return data;
}

// Newest first; a SALES user sees their own uploads, a MANAGER or ADMIN all. page_num (not page), limit 1 to 100.
export async function fetchImports({ page = 1, limit = 10 } = {}, { signal } = {}) {
  const { data } = await api.get('intake/import/get_all/', { params: { page_num: page, limit }, signal });
  return data;
}

// PUT { batch_id, mapping: { ourField: 'Column name' } } replaces the whole mapping; company_name is required; only before the run.
export async function saveMapping(batchId, mapping) {
  const { data } = await api.put('intake/import/update_mapping/', { batch_id: Number(batchId), mapping });
  return data;
}

// Rows in file order: { rowId, rowNumber, state, values (by column name), errors: [{ field, message }], duplicate: { reason
// (SAME_WEBSITE|SAME_NAME_AND_COUNTRY), companyId | rowNumber } | null, companyId }. 409 until a mapping is saved. Only state, page_num,
// limit and sort_order apply (anything else is a 400).
export async function fetchImportRows(batchId, { state = '', page = 1, limit = 10 } = {}, { signal } = {}) {
  const params = { batch_id: batchId, page_num: page, limit };
  if (state) params.state = state;
  const { data } = await api.get('intake/import/row/get_all/', { params, signal });
  return data;
}

// PUT { batch_id, include_duplicate_rows: [row numbers] }: creates a company for every row without errors; a likely duplicate is skipped
// unless listed. ONCE only (409 "already been run"); a request cut off while the status is still PENDING may be sent again (each row is
// saved on its own). A large file can take a while: long timeout.
export async function runImport(batchId, includeDuplicateRows) {
  const body = { batch_id: Number(batchId) };
  if (includeDuplicateRows.length) body.include_duplicate_rows = includeDuplicateRows;
  const { data } = await api.put('intake/import/run/', body, { timeout: 600000 });
  return data;
}

// DELETE ?batch_id= cancels an upload that was not run (409 once it has been). The rows are removed for good.
export async function deleteImport(batchId) {
  await api.delete('intake/import/delete/', { params: { batch_id: batchId } });
}
