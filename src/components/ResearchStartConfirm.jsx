import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { fetchAllCriteria, fetchOptions } from '../api/criteria.js';
import { labelOf } from '../format/criteria.js';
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
  const [sets, setSets] = useState(null); // saved research criteria; null = loading, false = could not be read
  const [options, setOptions] = useState(null);
  const [criteriaId, setCriteriaId] = useState('');
  const sending = useRef(false); // clicks can arrive faster than the button is disabled

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchAllCriteria({ signal: controller.signal }), fetchOptions({ signal: controller.signal })]).then(([list, opts]) => { setSets(list); setOptions(opts); }).catch((e) => { if (!axios.isCancel(e)) setSets(false); });
    return () => controller.abort();
  }, []);
  const chosen = Array.isArray(sets) ? sets.find((x) => String(x.criteriaId) === criteriaId) : null;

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
      onStarted(await startRun({ companyId, overrideReason: override ? written : '', criteriaId }));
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
      <p className="small text-secondary mb-2" id="researchWarning">It costs money: the server uses paid outside AI and search services and sends them this company’s details. What it finds is saved on the company. When the run finishes, it also saves a new profile score for the company if a scoring setup is active (a score cannot be removed). You can stop the run while it is going; searches it has already made are still paid for.</p>
      {Array.isArray(sets) && sets.length > 0 && (
        <div className="mb-2">
          <label className="form-label small mb-1" htmlFor="researchCriteria">Research choices</label>
          <select className="form-select form-select-sm" id="researchCriteria" value={criteriaId} disabled={busy} onChange={(event) => setCriteriaId(event.target.value)}>
            <option value="">None: the usual run</option>
            {sets.map((x) => <option key={x.criteriaId} value={x.criteriaId}>{x.name}</option>)}
          </select>
          {chosen && options && <div className="form-text" id="researchCriteriaSummary">{chosen.questions.length} of {options.questions.length} questions, {labelOf(options.depths, chosen.depth).toLowerCase()} depth, {labelOf(options.recencies, chosen.recency).toLowerCase()}. The run keeps its own copy.</div>}
        </div>
      )}
      {sets === false && <p className="small text-secondary mb-2" id="researchCriteriaFailed">Saved research choices could not be read, so this run would use the usual choices.</p>}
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
