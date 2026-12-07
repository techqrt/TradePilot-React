import { Fragment, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { deleteImport, fetchImport } from '../api/imports.js';
import { stepOf } from '../format/importData.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import ImportMapping from './ImportMapping.jsx';
import ImportResult from './ImportResult.jsx';
import ImportReview from './ImportReview.jsx';
import ImportUpload from './ImportUpload.jsx';
import LoadingState from './LoadingState.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;
const STEPS = ['Upload', 'Map fields', 'Validate', 'Import'];

function Stepper({ current }) {
  return (
    <div className="stepper" id="importStepper" aria-label="Import steps">
      {STEPS.map((label, index) => {
        const number = index + 1;
        const state = number === current ? 'active' : number < current ? 'done' : '';
        return (
          <Fragment key={label}>
            {index > 0 && <i className="step-line" />}
            <div className={`step ${state}`} data-step={number} aria-current={number === current ? 'step' : undefined}><span className="dot">{number}</span><span>{label}</span></div>
          </Fragment>
        );
      })}
    </div>
  );
}

// Import data: companies from a CSV or XLSX file in four steps (intake/import/*). The upload in progress is `?batch=<id>`, so a reload or a
// later visit resumes where it stood: no mapping yet = step 2, mapped but not run = step 3, run = the result.
export default function ImportPanel() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('batch');
  const batch = VALID_ID.test(raw || '') ? raw : null;
  const [upload, setUpload] = useState(null);
  const [step, setStep] = useState(1);
  const [state, setState] = useState({ loading: false, error: null });
  const [cancel, setCancel] = useState({ asking: false, busy: false, error: null });
  const loaded = useRef(null); // the upload id already in `upload`, so a step change does not read it again

  useEffect(() => {
    setCancel({ asking: false, busy: false, error: null });
    if (!batch) { setUpload(null); setStep(1); setState({ loading: false, error: null }); loaded.current = null; return undefined; }
    if (loaded.current === batch) return undefined;
    const controller = new AbortController();
    setState({ loading: true, error: null });
    fetchImport(batch, { signal: controller.signal })
      .then((found) => { loaded.current = batch; setUpload(found); setStep(stepOf(found) ?? 0); setState({ loading: false, error: null }); })
      .catch((error) => { if (!axios.isCancel(error)) setState({ loading: false, error }); });
    return () => controller.abort();
  }, [batch]);

  const open = (found, next) => { loaded.current = String(found.batchId); setUpload(found); setStep(next); setParams({ batch: String(found.batchId) }); };
  const startOver = () => { loaded.current = null; setParams({}); };
  const confirmCancel = async () => {
    setCancel({ asking: true, busy: true, error: null });
    try { await deleteImport(upload.batchId); startOver(); } catch (error) { setCancel({ asking: true, busy: false, error }); }
  };

  const current = !batch ? 1 : step || 1;
  let body;
  if (raw && !batch) body = <div className="alert alert-warning small" role="alert" id="importBadId">This is not a valid import link. <Link to="/import-data">Start a new import</Link>.</div>;
  else if (!batch) body = <ImportUpload onUploaded={(found) => open(found, 2)} />;
  else if (state.loading || (!upload && !state.error)) body = <LoadingState label="Loading the upload…" />;
  else if (state.error) {
    body = (
      <div id="importLoadError">
        {state.error.status === 404 ? <div className="alert alert-warning small" role="alert">This upload was not found. It may have been cancelled.</div> : state.error.status === 403 ? <div className="alert alert-warning small" role="alert">Only the person who uploaded this file, a manager or an admin can open it.</div> : <ApiErrorAlert error={state.error} />}
        <Link className="btn btn-sm btn-outline-brand mt-2" to="/import-data">Back to Import data</Link>
      </div>
    );
  } else if (step === 0) body = <div className="alert alert-warning small" role="alert">This upload has a status this screen does not know ({String(upload.status)}). <Link to="/import-data">Back to Import data</Link></div>;
  else if (step === 2) body = <ImportMapping key={upload.batchId} upload={upload} onSaved={(saved) => open(saved, 3)} onCancelUpload={() => setCancel({ asking: true, busy: false, error: null })} />;
  else if (step === 3) body = <ImportReview key={upload.batchId} upload={upload} onBack={() => setStep(2)} onCancelUpload={() => setCancel({ asking: true, busy: false, error: null })} onRun={(done) => open(done, 4)} />;
  else body = <ImportResult upload={upload} />;

  return (
    <>
      <Stepper current={current} />
      {body}
      {cancel.asking && upload && (
        <div className="border border-danger-subtle rounded p-3 mt-3" id="importCancelConfirm" role="alertdialog" aria-label="Cancel this upload">
          <div className="small fw-bold">Cancel this upload?</div>
          <p className="small text-secondary mb-2">The file and its rows are removed for good. No company is created. To import it later you have to upload it again.</p>
          <ApiErrorAlert error={cancel.error} />
          <div className="d-flex gap-2 mt-2">
            <button type="button" className="btn btn-sm btn-outline-danger" id="importCancelYes" disabled={cancel.busy} onClick={confirmCancel}>{cancel.busy ? 'Removing…' : 'Yes, cancel the upload'}</button>
            <button type="button" className="btn btn-sm btn-light" id="importCancelKeep" disabled={cancel.busy} onClick={() => setCancel({ asking: false, busy: false, error: null })}>Keep it</button>
          </div>
        </div>
      )}
    </>
  );
}
