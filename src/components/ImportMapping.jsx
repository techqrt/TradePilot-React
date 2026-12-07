import { useState } from 'react';
import { saveMapping } from '../api/imports.js';
import { IMPORT_FIELDS, mappingProblem, startMapping } from '../format/importData.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

const LABELS = Object.fromEntries(IMPORT_FIELDS.map(([key, label]) => [key, label]));

// Step 2: which column fills which field. Starts from the saved mapping, else the server's suggestion; nothing is saved until "Save and check".
export default function ImportMapping({ upload, onSaved, onCancelUpload }) {
  const saved = upload.mapping && Object.keys(upload.mapping).length > 0;
  const [mapping, setMapping] = useState(() => startMapping(upload));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [tried, setTried] = useState(false);
  const problem = mappingProblem(mapping, LABELS);
  const used = new Set(Object.values(mapping).filter(Boolean));
  const unmapped = upload.columns.filter((column) => !used.has(column));

  const choose = (key, column) => setMapping((current) => {
    const next = { ...current };
    if (column) next[key] = column; else delete next[key];
    return next;
  });
  const submit = async (event) => {
    event.preventDefault();
    setTried(true);
    if (problem || busy) return;
    setBusy(true); setError(null);
    try {
      onSaved(await saveMapping(upload.batchId, mapping));
    } catch (failure) {
      setError(failure); setBusy(false);
    }
  };
  const serverMessage = error?.fieldErrors?.mapping?.join(' ');

  return (
    <form className="card p-4" id="importMappingForm" onSubmit={submit} noValidate>
      <div className="panel-title">Match your columns to our fields</div>
      <p className="small text-secondary">
        <b>{upload.fileName}</b> has {upload.rowCount.toLocaleString()} {upload.rowCount === 1 ? 'row' : 'rows'} and {upload.columns.length} columns.{' '}
        {saved ? 'This is the mapping you saved.' : 'The choices below are suggested from the column names; nothing is saved until you press the button.'}
      </p>
      <div className="table-responsive">
        <table className="table align-middle">
          <thead><tr><th>Field</th><th>Column in your file</th></tr></thead>
          <tbody>
            {IMPORT_FIELDS.map(([key, label, help, required]) => (
              <tr key={key} data-field={key}>
                <td>
                  <label htmlFor={`map-${key}`} className="fw-semibold">{label}{required && <span className="text-danger"> *</span>}</label>
                  {help && <small className="d-block text-secondary">{help}</small>}
                </td>
                <td style={{ minWidth: '14rem' }}>
                  <select className="form-select form-select-sm" id={`map-${key}`} value={mapping[key] || ''} disabled={busy} onChange={(event) => choose(key, event.target.value)}>
                    <option value="">{required ? 'Choose a column' : 'Skip this field'}</option>
                    {upload.columns.map((column) => <option key={column} value={column}>{column}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unmapped.length > 0 && <p className="small text-secondary" id="importUnmapped">Not used: {unmapped.join(', ')}. These stay with the row in the file and are saved nowhere else.</p>}
      {tried && problem && <div className="alert alert-warning small" role="alert" id="importMappingProblem">{problem}</div>}
      {serverMessage ? <div className="alert alert-danger small" role="alert" id="importMappingRefused">{serverMessage}</div> : <ApiErrorAlert error={error} />}
      <div className="d-flex flex-wrap gap-2 mt-2">
        <button type="submit" className="btn btn-brand text-white" id="importMappingSave" disabled={busy}>{busy ? 'Saving…' : 'Save and check the rows'}</button>
        <button type="button" className="btn btn-outline-secondary" id="importCancelUpload" disabled={busy} onClick={onCancelUpload}>Cancel this upload</button>
      </div>
    </form>
  );
}
