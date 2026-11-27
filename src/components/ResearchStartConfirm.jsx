import { useRef, useState } from 'react';
import { startRun } from '../api/research.js';
import { REASON_MAX } from '../format/research.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// The confirmation before a research run (POST research/run/create/). A run costs money, so "Start research" sends nothing: only
// "Yes, start research" does, once.
export default function ResearchStartConfirm({ companyId, onStarted, onCancel, onRefresh }) {
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // clicks can arrive faster than the button is disabled

  const submit = async (event) => {
    event.preventDefault();
    if (sending.current) return;
    const written = reason.trim();
    if (override && !written) { setProblem('Say why the run may continue.'); return; }
    if (override && [...written].length > REASON_MAX) { setProblem(`Use at most ${REASON_MAX.toLocaleString()} characters.`); return; }
    sending.current = true;
    setProblem('');
    setError(null);
    setBusy(true);
    try {
      onStarted(await startRun({ companyId, overrideReason: override ? written : '' }));
    } catch (failure) {
      sending.current = false;
      setError(failure);
      setBusy(false);
    }
  };

  // No answer at all: the run may have started, and a second one would be paid for again.
  const unsure = error?.status === 0 || error?.status >= 500;
  const serverReason = error?.fieldErrors?.identity_override_reason;

  return (
    <form className="border border-primary-subtle rounded p-3 mt-3 research-confirm" id="researchConfirm" onSubmit={submit} noValidate>
      <div className="small fw-bold">Start a research run?</div>
      <p className="small text-secondary mb-2" id="researchWarning">It costs money: the server uses paid outside AI and search services and sends them this company’s details. What it finds is saved on the company. A run cannot be stopped from this app.</p>
      <div className="form-check">
        <input type="checkbox" className="form-check-input" id="researchOverride" checked={override} disabled={busy} onChange={(event) => { setOverride(event.target.checked); setProblem(''); }} />
        <label className="form-check-label small" htmlFor="researchOverride">Continue even if the server is less than 95% sure of the company’s identity</label>
      </div>
      {override && (
        <div className="mt-2">
          <label className="form-label" htmlFor="researchReason">Why it may continue * (saved with the run)</label>
          <textarea className={`form-control form-control-sm${problem || serverReason ? ' is-invalid' : ''}`} id="researchReason" rows={2} value={reason} readOnly={busy} onChange={(event) => { setReason(event.target.value); setProblem(''); }} />
        </div>
      )}
      {(problem || serverReason) && <div className="text-danger small mt-1" role="alert" id="researchProblem">{problem || serverReason.join(' ')}</div>}
      <ApiErrorAlert error={error} />
      {unsure && <p className="small text-secondary mt-2 mb-0" id="researchMaybe">The run may already have started. Refresh and check before starting again.</p>}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {unsure
          ? <button type="button" className="btn btn-sm btn-outline-brand" id="researchCheck" onClick={onRefresh}>Refresh</button>
          : <button type="submit" className="btn btn-sm btn-brand text-white" id="researchYes" disabled={busy}>{busy ? 'Starting…' : 'Yes, start research'}</button>}
        <button type="button" className="btn btn-sm btn-light" id="researchCancel" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
