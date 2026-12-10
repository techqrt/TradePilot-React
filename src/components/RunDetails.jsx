import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchRun } from '../api/research.js';
import { pick, pillOf } from '../format/action.js';
import { RUN_PILL, RUN_STATUS, isActive } from '../format/research.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import RunBody from './RunBody.jsx';
import RunStop from './RunStop.jsx';

// One run's steps and cost, opened from the AI Research list (GET research/run/get/), with "Stop research" while it is active
// (PUT research/run/cancel/, `RunStop`). It sits above the table, not inside it, so a phone does not have to scroll sideways to read
// it. It is read when opened and again when the list is refreshed; stopping a run refreshes the list (`onChanged`).
export default function RunDetails({ runId, reloadKey, onClose, onChanged }) {
  const [state, setState] = useState({ loading: true, error: null, run: null });
  const [retry, setRetry] = useState(0);
  const [stopped, setStopped] = useState(false);
  const heading = useRef(null);

  useEffect(() => {
    heading.current?.scrollIntoView({ block: 'nearest' });
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchRun(runId, { signal: controller.signal })
      .then((run) => setState({ loading: false, error: null, run }))
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ loading: false, error, run: null }); });
    return () => controller.abort();
  }, [runId, reloadKey, retry]);

  const { loading, error, run } = state;

  return (
    <div className="card p-3 mb-3" id="researchRunDetail" data-run-id={runId} aria-busy={loading} onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
        <div className="d-flex flex-wrap align-items-center gap-2 min-w-0">
          <h2 className="panel-title mb-0 text-break" id="researchRunDetailTitle" ref={heading} tabIndex={-1}>
            Run #{runId}
            {run?.companyId ? <> · <Link to={`/company?id=${run.companyId}`}>{run.companyName || `Company #${run.companyId}`}</Link></> : null}
          </h2>
          {run && <span className={`pill ${pillOf(RUN_PILL, run.status)}`} id="researchStatus">{pick(RUN_STATUS, run.status)}</span>}
        </div>
        <button type="button" className="btn btn-sm btn-light" id="researchRunClose" onClick={onClose}>Close</button>
      </div>
      {loading && !run && <div className="mt-3"><LoadingState label="Loading the run…" /></div>}
      {error?.status === 404 && <p className="small text-secondary mt-3 mb-0" id="researchRunGone">This run was not found. Its company may have been deleted. Use Refresh to read the list again.</p>}
      {error && error.status !== 404 && (
        <div className="mt-3">
          <ApiErrorAlert error={error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-3" id="researchRunDetailRetry" onClick={() => setRetry((key) => key + 1)}>Try again</button>
        </div>
      )}
      {run && isActive(run) && <p className="small text-secondary mt-2 mb-0" id="researchRunStill">This run is still going. It does not update by itself: use Refresh.</p>}
      {run && <RunStop run={run} onStopped={(next) => { setStopped(true); setState({ loading: false, error: null, run: next }); onChanged?.(); }} onEnded={() => onChanged?.()} />}
      {stopped && run?.status === 'CANCELLED' && <p className="small text-success mt-2 mb-0" id="researchStopped" role="status">Research stopped. What it found before stopping stays saved.</p>}
      {run && <RunBody run={run} />}
    </div>
  );
}
