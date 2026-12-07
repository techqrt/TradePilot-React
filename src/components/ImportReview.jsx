import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchImport, fetchImportRows, runImport } from '../api/imports.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import ImportRows from './ImportRows.jsx';
import LoadingState from './LoadingState.jsx';

const TABS = [['', 'All rows'], ['READY', 'Ready'], ['ERROR', 'Errors'], ['DUPLICATE', 'Duplicates']];

async function countOf(batchId, state) {
  const page = await fetchImportRows(batchId, { state, page: 1, limit: 1 });
  return page.totalCount;
}

// Step 3: what the server found in each row, then the confirmation and the run (step 4's action).
export default function ImportReview({ upload, onBack, onCancelUpload, onRun }) {
  const [counts, setCounts] = useState(null);
  const [countError, setCountError] = useState(null);
  const [included, setIncluded] = useState(() => new Set());
  const [asking, setAsking] = useState(false);
  const [run, setRun] = useState({ busy: false, error: null, unsure: false });
  const [allBusy, setAllBusy] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    let wanted = true;
    Promise.all([countOf(upload.batchId, ''), countOf(upload.batchId, 'READY'), countOf(upload.batchId, 'ERROR'), countOf(upload.batchId, 'DUPLICATE')])
      .then(([all, ready, error, duplicate]) => { if (wanted) setCounts({ ALL: all, READY: ready, ERROR: error, DUPLICATE: duplicate }); })
      .catch((failure) => { if (wanted) setCountError(failure); });
    return () => { wanted = false; };
  }, [upload.batchId]);

  const toggle = (rowNumber) => setIncluded((current) => {
    const next = new Set(current);
    if (next.has(rowNumber)) next.delete(rowNumber); else next.add(rowNumber);
    return next;
  });
  // Every duplicate row number, across all pages.
  const includeAll = async () => {
    setAllBusy(true);
    try {
      const numbers = [];
      for (let page = 1; ; page += 1) {
        const result = await fetchImportRows(upload.batchId, { state: 'DUPLICATE', page, limit: 100 });
        numbers.push(...result.data.map((row) => row.rowNumber).filter(Number.isInteger));
        if (page >= result.totalPage || result.data.length === 0) break;
      }
      setIncluded(new Set(numbers));
    } catch (failure) {
      setCountError(failure);
    } finally {
      setAllBusy(false);
    }
  };

  const willImport = counts ? counts.READY + included.size : null;
  const execute = async () => {
    if (sending.current) return;
    sending.current = true;
    setRun({ busy: true, error: null, unsure: false });
    try {
      onRun(await runImport(upload.batchId, [...included].sort((a, b) => a - b)));
    } catch (error) {
      sending.current = false;
      setRun({ busy: false, error, unsure: error?.status === 0 || error?.status >= 500 });
      setAsking(false);
    }
  };
  // After a cut-off request: ask the server where the upload stands.
  const check = async () => {
    setRun((current) => ({ ...current, busy: true }));
    try {
      const fresh = await fetchImport(upload.batchId);
      if (fresh.status === 'PROCESSED') { onRun(fresh); return; }
      setRun({ busy: false, error: null, unsure: false, pending: true });
    } catch (error) {
      setRun({ busy: false, error, unsure: true });
    }
  };

  return (
    <div id="importReview">
      <div className="card p-3">
        <div className="panel-title">Check the rows</div>
        <p className="small text-secondary mb-2"><b>{upload.fileName}</b>: each row is checked on its own. Rows with errors are skipped. A likely duplicate is skipped unless you choose to import it anyway.</p>
        {countError ? <ApiErrorAlert error={countError} /> : !counts ? <LoadingState label="Checking the rows…" /> : (
          <div className="row g-2" id="importCounts">
            <div className="col-6 col-md-3"><div className="metric-card"><div className="metric-label">Ready</div><div className="metric-number" id="importReady">{counts.READY}</div></div></div>
            <div className="col-6 col-md-3"><div className="metric-card"><div className="metric-label">With errors (skipped)</div><div className="metric-number" id="importErrors">{counts.ERROR}</div></div></div>
            <div className="col-6 col-md-3"><div className="metric-card"><div className="metric-label">Likely duplicates</div><div className="metric-number" id="importDuplicates">{counts.DUPLICATE}</div></div></div>
            <div className="col-6 col-md-3"><div className="metric-card"><div className="metric-label">Will be imported</div><div className="metric-number" id="importWill">{willImport}</div></div></div>
          </div>
        )}
        {counts && counts.DUPLICATE > 0 && (
          <div className="d-flex gap-2 mt-2">
            <button type="button" className="btn btn-sm btn-outline-brand" id="importIncludeAll" disabled={allBusy || run.busy} onClick={includeAll}>{allBusy ? 'Selecting…' : 'Import all duplicates anyway'}</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" id="importIncludeNone" disabled={included.size === 0} onClick={() => setIncluded(new Set())}>Import none of them</button>
          </div>
        )}
      </div>

      <ImportRows upload={upload} tabs={TABS} review included={included} onToggle={toggle} counts={counts} />

      {run.pending && <div className="alert alert-info small mt-3" role="status" id="importStillPending">The import has not been run yet. It is safe to run it again: rows that were already imported are not repeated.</div>}
      {run.unsure && (
        <div className="alert alert-warning small mt-3" role="alert" id="importMaybe">
          No answer came back, so the import may have run in part. Check where it stands before running it again.
          <div className="mt-2"><button type="button" className="btn btn-sm btn-outline-brand" id="importCheck" disabled={run.busy} onClick={check}>Check</button></div>
        </div>
      )}
      {!run.unsure && <ApiErrorAlert error={run.error} />}

      {asking && (
        <div className="border border-primary-subtle rounded p-3 mt-3" id="importConfirm">
          <div className="small fw-bold">Import {willImport} {willImport === 1 ? 'company' : 'companies'}?</div>
          <p className="small text-secondary mb-2" id="importWarning">
            This creates {willImport} new {willImport === 1 ? 'company' : 'companies'}, owned by the person who uploaded the file. {counts.ERROR} {counts.ERROR === 1 ? 'row' : 'rows'} with errors and {counts.DUPLICATE - included.size} likely {counts.DUPLICATE - included.size === 1 ? 'duplicate' : 'duplicates'} are skipped. Existing companies are never changed and no research is started. An upload runs once: to fix skipped rows, upload a corrected file.
          </p>
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-sm btn-brand text-white" id="importYes" disabled={run.busy} onClick={execute}>{run.busy ? 'Importing…' : 'Yes, import them'}</button>
            <button type="button" className="btn btn-sm btn-light" id="importKeep" disabled={run.busy} onClick={() => setAsking(false)}>Not yet</button>
          </div>
          {run.busy && <p className="small text-secondary mt-2 mb-0" role="status" id="importBusy">Importing. A large file can take a minute: keep this page open.</p>}
        </div>
      )}
      {!asking && (
        <div className="d-flex flex-wrap gap-2 mt-3">
          <button type="button" className="btn btn-brand text-white" id="importRun" disabled={!counts || willImport === 0 || run.busy || run.unsure} title={counts && willImport === 0 ? 'No rows would be imported' : ''} onClick={() => setAsking(true)}>Import {willImport ?? ''} {willImport === 1 ? 'company' : 'companies'}</button>
          <button type="button" className="btn btn-outline-brand" id="importBack" disabled={run.busy || run.unsure} onClick={onBack}>Back to the mapping</button>
          <button type="button" className="btn btn-outline-secondary" id="importCancelUpload" disabled={run.busy || run.unsure} onClick={onCancelUpload}>Cancel this upload</button>
          <Link className="btn btn-light" to="/import-data">Leave it for later</Link>
        </div>
      )}
    </div>
  );
}
