import { useEffect, useState } from 'react';
import axios from 'axios';
import { useSearchParams } from 'react-router-dom';
import { announceResearchFinished } from '../api/companies.js';
import { fetchLatestRun, fetchRun } from '../api/research.js';
import { useMayEditCompany } from '../auth/useMayEditCompany.js';
import { pick, pillOf } from '../format/action.js';
import { RUN_PILL, RUN_STATUS, isActive } from '../format/research.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import ResearchStartConfirm from './ResearchStartConfirm.jsx';
import RunBody from './RunBody.jsx';
import RunStop from './RunStop.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;
const POLL_MS = 5000;
const POLL_LIMIT = 180; // about 15 minutes; after that the user refreshes by hand

function Run({ run, onStopped, onEnded }) {
  return (
    <div id="researchRun" data-run-id={run.runId}>
      <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
        <b>Latest run #{run.runId}</b>
        <span className={`pill ${pillOf(RUN_PILL, run.status)}`} id="researchStatus">{pick(RUN_STATUS, run.status)}</span>
        {isActive(run) && <span className="spinner-border spinner-border-sm text-primary" role="status" aria-label="Research in progress" />}
      </div>
      <RunStop run={run} onStopped={onStopped} onEnded={onEnded} />
      <RunBody run={run} />
    </div>
  );
}

// The company page's research card, bound to GET research/run/get_all/ and get/ (the latest run, followed while it is active) and
// POST research/run/create/ ("Start research", behind a confirmation because it costs money) and PUT research/run/cancel/ ("Stop research"
// on an active run, behind a confirmation; `RunStop`).
export default function CompanyResearchCard() {
  const [params] = useSearchParams();
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [state, setState] = useState({ id, error: null, loaded: false, run: null, total: 0 });
  const [reloadKey, setReloadKey] = useState(0);
  const [asking, setAsking] = useState(false);
  // How following the active run is going: 'ok', 'trouble' (the last check failed) or 'given-up'.
  const [follow, setFollow] = useState('ok');
  const [stopped, setStopped] = useState(false); // "Research stopped." after this person stopped the run here
  const mayStart = useMayEditCompany(id);

  useEffect(() => { setAsking(false); setStopped(false); }, [id]);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    const signal = controller.signal;
    setState((current) => (current.id === id ? { ...current, error: null, loaded: false } : { id, error: null, loaded: false, run: null, total: 0 }));
    setFollow('ok');
    fetchLatestRun(id, { signal })
      .then(async ({ total, run }) => ({ total, run: run ? await fetchRun(run.runId, { signal }) : null }))
      .then(({ total, run }) => setState({ id, error: null, loaded: true, run, total }))
      .catch((error) => { if (!axios.isCancel(error) && !signal.aborted) setState({ id, error, loaded: true, run: null, total: 0 }); });
    return () => controller.abort();
  }, [id, reloadKey]);

  const current = state.id === id ? state : { error: null, loaded: false, run: null, total: 0 };
  const { error, loaded, run, total } = current;
  const following = isActive(run) ? run.runId : null;

  // While the run is active, ask for it again every few seconds. When it ends, the profile is read again: it may hold new values.
  useEffect(() => {
    if (!id || !following) return undefined;
    const controller = new AbortController();
    let timer = null;
    let checks = 0;
    const check = () => {
      timer = setTimeout(async () => {
        checks += 1;
        try {
          const next = await fetchRun(following, { signal: controller.signal });
          if (controller.signal.aborted) return;
          setFollow('ok');
          setState((was) => (was.id === id ? { ...was, run: next } : was));
          if (!isActive(next)) { announceResearchFinished(); return; }
        } catch (failure) {
          if (axios.isCancel(failure) || controller.signal.aborted) return;
          setFollow('trouble');
        }
        if (checks >= POLL_LIMIT) { setFollow('given-up'); return; }
        check();
      }, POLL_MS);
    };
    check();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, following, reloadKey]);

  if (!id) return null;
  const refresh = () => { setAsking(false); setStopped(false); setReloadKey((key) => key + 1); };
  const started = (next) => { setAsking(false); setStopped(false); setFollow('ok'); setState({ id, error: null, loaded: true, run: next, total: total + 1 }); };
  // The answer is the cancelled run: show it at once; the profile and evidence cards read again (what it found stays saved).
  const stoppedRun = (next) => { setStopped(true); setState((was) => (was.id === id ? { ...was, run: next } : was)); announceResearchFinished(); };
  const startTitle = mayStart === 'checking' ? 'Checking whether you may start research…'
    : mayStart === 'no' ? 'Only the person who created this company, its owner, a manager or an admin can start research.'
      : isActive(run) ? 'A research run is already active for this company' : 'Start a research run';

  return (
    <div className="card p-3 mb-3" id="companyResearch">
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
        <div>
          <div className="eyebrow">AI RESEARCH</div>
          <div className="panel-title">Research runs</div>
          <p className="text-secondary small mb-0">One run looks for public information about this company and saves what it finds, with its sources.</p>
        </div>
        <div className="d-flex gap-2">
          <button type="button" className="btn btn-sm btn-outline-brand" id="researchRefresh" disabled={!loaded} onClick={refresh}>Refresh</button>
          {error?.status !== 404 && <button type="button" className="btn btn-sm btn-brand text-white" id="researchStart" disabled={!loaded || Boolean(error) || asking || mayStart !== 'yes' || isActive(run)} title={startTitle} onClick={() => setAsking(true)}>Start research</button>}
        </div>
      </div>

      {asking && <ResearchStartConfirm key={id} companyId={id} onStarted={started} onCancel={() => setAsking(false)} onRefresh={refresh} />}

      {error?.status === 404 && <p className="small text-secondary mt-3 mb-0">This company was not found.</p>}
      {error && error.status !== 404 && <div className="mt-3"><ApiErrorAlert error={error} /></div>}
      {!error && !loaded && !run && <LoadingState label="Loading research…" />}
      {!error && loaded && !run && <p className="small text-secondary mt-3 mb-0" id="researchNone">No research has been run for this company.</p>}
      {following && follow === 'trouble' && <p className="small text-warning-emphasis mt-2 mb-0" id="researchTrouble">Could not check the run just now. Trying again.</p>}
      {following && follow === 'given-up' && <p className="small text-secondary mt-2 mb-0" id="researchGivenUp">The run is still active. Use Refresh to check on it.</p>}
      {stopped && run?.status === 'CANCELLED' && <p className="small text-success mt-3 mb-0" id="researchStopped" role="status">Research stopped. What it found before stopping stays saved.</p>}
      {run && <Run run={run} onStopped={stoppedRun} onEnded={refresh} />}
      {run && total > 1 && <p className="research-note mt-2 mb-0" id="researchTotal">{total.toLocaleString()} runs in total; only the latest is shown.</p>}
    </div>
  );
}
