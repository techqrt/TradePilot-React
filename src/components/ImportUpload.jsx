import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { MAX_BYTES, MAX_ROWS, fetchImports, uploadImport } from '../api/imports.js';
import { dateTimeLabel } from '../format/action.js';
import { fileProblem } from '../format/importData.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

const STATUS = { PENDING: 'Not run yet', PROCESSED: 'Run' };

// Step 1: choose a file and upload it (nothing is created until step 4), and the newest past imports.
export default function ImportUpload({ onUploaded }) {
  const [file, setFile] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const sending = useRef(false);
  const [past, setPast] = useState({ loading: true, error: null, rows: null });

  useEffect(() => {
    const controller = new AbortController();
    fetchImports({ page: 1, limit: 10 }, { signal: controller.signal })
      .then((page) => setPast({ loading: false, error: null, rows: page.data }))
      .catch((failure) => { if (!axios.isCancel(failure)) setPast({ loading: false, error: failure, rows: null }); });
    return () => controller.abort();
  }, []);

  const choose = (event) => {
    const chosen = event.target.files?.[0] || null;
    setFile(chosen); setError(null); setProblem(chosen ? fileProblem(chosen, MAX_BYTES) : '');
  };
  const upload = async (event) => {
    event.preventDefault();
    if (sending.current) return;
    const found = fileProblem(file, MAX_BYTES);
    setProblem(found);
    if (found) return;
    sending.current = true; setBusy(true); setError(null);
    try {
      onUploaded(await uploadImport(file));
    } catch (failure) {
      sending.current = false; setBusy(false); setError(failure);
    }
  };
  const fileMessage = error?.fieldErrors?.file?.join(' ');

  return (
    <>
      <form className="card p-4" id="importUploadForm" onSubmit={upload} noValidate>
        <div className="empty-state">
          <i className="bi bi-cloud-arrow-up fs-2" />
          <h5 className="mt-3">Choose a CSV or XLSX file</h5>
          <p>Up to 10 MB, {MAX_ROWS.toLocaleString()} rows and 100 columns. The first row must hold the column names. CSV files must be UTF-8; only the first sheet of an Excel file is read.</p>
          <input className="form-control mx-auto" style={{ maxWidth: '380px' }} type="file" id="importFile" accept=".csv,.xlsx" disabled={busy} onChange={choose} aria-label="File to import" />
          {problem && <div className="text-danger small mt-2" id="importFileProblem" role="alert">{problem}</div>}
          {fileMessage && <div className="text-danger small mt-2" id="importFileRefused" role="alert">{fileMessage}</div>}
          {error && !fileMessage && <ApiErrorAlert error={error} />}
          <button type="submit" className="btn btn-brand text-white mt-3" id="importUpload" disabled={busy || !file}>{busy ? 'Uploading…' : 'Upload and continue'}</button>
        </div>
        <div className="mt-3 small text-secondary">Each row becomes one new company, with an optional contact, pipeline values and a note. Nothing is created until step 4. Existing companies are never changed, and no research is started.</div>
      </form>

      <div className="card p-3 mt-3" id="importPast">
        <div className="panel-title mb-2">Your recent imports</div>
        {past.loading && <LoadingState label="Loading past imports…" />}
        {past.error && <ApiErrorAlert error={past.error} />}
        {past.rows && past.rows.length === 0 && <p className="small text-secondary mb-0" id="importPastEmpty">No files have been uploaded yet.</p>}
        {past.rows && past.rows.length > 0 && (
          <div className="table-responsive">
            <table className="table table-sm align-middle mb-0" id="importPastTable">
              <thead><tr><th>File</th><th>Uploaded</th><th>By</th><th>Rows</th><th>Imported</th><th>Skipped</th><th>Status</th><th /></tr></thead>
              <tbody>
                {past.rows.map((row) => (
                  <tr key={row.batchId} data-batch={row.batchId}>
                    <td className="text-break">{row.fileName}</td>
                    <td>{dateTimeLabel(row.createdAt)}</td>
                    <td>{row.createdByName || 'Unknown'}</td>
                    <td>{row.rowCount}</td>
                    <td>{row.status === 'PROCESSED' ? row.importedCount : '—'}</td>
                    <td>{row.status === 'PROCESSED' ? row.skippedCount + row.failedCount : '—'}</td>
                    <td>{STATUS[row.status] || 'Unknown'}</td>
                    <td><Link className="btn btn-sm btn-outline-brand" to={`/import-data?batch=${row.batchId}`}>{row.status === 'PROCESSED' ? 'Open' : 'Continue'}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
