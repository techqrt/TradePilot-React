import { useEffect, useState } from 'react';
import axios from 'axios';
import { useSearchParams } from 'react-router-dom';
import { announceResearchFinished } from '../api/companies.js';
import { fetchLatestRun, fetchRun } from '../api/research.js';
import { useMayEditCompany } from '../auth/useMayEditCompany.js';
import { dateTimeLabel, pick, pillOf } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { RUN_PILL, RUN_STATUS, count, isActive, readable, sentence, used } from '../format/research.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import ResearchStartConfirm from './ResearchStartConfirm.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;
const POLL_MS = 5000;
const POLL_LIMIT = 180; // about 15 minutes; after that the user refreshes by hand

const when = (iso) => dateTimeLabel(iso) || UNKNOWN;
const percent = (value) => (Number.isInteger(value) ? `${value}%` : UNKNOWN);

function Fact({ name, label, children }) {
  return <div className="research-fact" data-run-fact={name}><dt>{label}</dt><dd>{children}</dd></div>;
}

function Steps({ steps }) {
  if (!steps?.length) return <p className="small text-secondary mb-0" id="researchNoSteps">No steps yet.</p>;
  return (
    <ol className="list-unstyled mb-0" id="researchSteps">
      {[...steps].sort((a, b) => a.position - b.position).map((step) => (
        <li className="research-step" key={step.stepId} data-step={step.stepId}>
          <div className="d-flex flex-wrap justify-content-between gap-2">
            <b>{readable(step.agentType)}</b>
            <span className="pill pill-grey">{readable(step.status)}</span>
          </div>
          <small>
            {[count(step.attempts, 'attempt'), count(step.queriesUsed, 'search', 'searches'), step.addedEvidence === true ? 'added evidence' : 'no evidence added', step.failureCode && `Problem: ${readable(step.failureCode)}`].filter(Boolean).join(' · ')}
          </small>
        </li>
      ))}
    </ol>
  );
}

function Run({ run }) {
  const cost = run.cost;
  return (
    <div id="researchRun" data-run-id={run.runId}>
      <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
        <b>Latest run #{run.runId}</b>
        <span className={`pill ${pillOf(RUN_PILL, run.status)}`} id="researchStatus">{pick(RUN_STATUS, run.status)}</span>
        {isActive(run) && <span className="spinner-border spinner-border-sm text-primary" role="status" aria-label="Research in progress" />}
      </div>
      {run.stopReason && <p className="small mb-0 mt-1" id="researchStopReason">{sentence(run.stopReason)}</p>}
      <div className="row g-3 mt-0">
        <div className="col-lg-5">
          <dl className="mb-0">
            <Fact name="requested" label="Requested">{when(run.createdAt)}</Fact>
            <Fact name="started" label="Started">{when(run.startedAt)}</Fact>
            <Fact name="finished" label="Finished">{run.finishedAt ? when(run.finishedAt) : isActive(run) ? 'Not yet' : UNKNOWN}</Fact>
            <Fact name="identity" label="Identity confidence">{percent(run.identityConfidenceAtStart)} → {percent(run.identityConfidenceAtEnd)}</Fact>
            {run.identityOverrideReason && <Fact name="override" label="Continued because">{run.identityOverrideReason}</Fact>}
            <Fact name="searches" label="Searches used">{used(run.queriesUsed, run.maxSourceQueries)}</Fact>
            <Fact name="paid" label="Paid searches used">{used(run.groundedQueriesUsed, run.maxGroundedQueries)}</Fact>
            <Fact name="cost" label="Estimated cost">{cost?.estimatedUsd || UNKNOWN}</Fact>
          </dl>
          {cost && <p className="research-note" id="researchCostNote">An estimate at list price; the provider’s invoice is what counts.{cost.unpricedCalls > 0 ? ` ${cost.unpricedCalls} paid call${cost.unpricedCalls === 1 ? ' has' : 's have'} no known price and ${cost.unpricedCalls === 1 ? 'is' : 'are'} counted as zero.` : ''}</p>}
        </div>
        <div className="col-lg-7"><Steps steps={run.steps} /></div>
      </div>
    </div>
  );
}

// The company page's research card, bound to GET research/run/get_all/ and get/ (the latest run, followed while it is active) and
// POST research/run/create/ ("Start research", behind a confirmation because it costs money). Cancelling a run is not offered.
export default function CompanyResearchCard() {
  const [params] = useSearchParams();
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [state, setState] = useState({ id, error: null, loaded: false, run: null, total: 0 });
  const [reloadKey, setReloadKey] = useState(0);
  const [asking, setAsking] = useState(false);
  // How following the active run is going: 'ok', 'trouble' (the last check failed) or 'given-up'.
  const [follow, setFollow] = useState('ok');
  const mayStart = useMayEditCompany(id);

  useEffect(() => { setAsking(false); }, [id]);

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
  const refresh = () => { setAsking(false); setReloadKey((key) => key + 1); };
  const started = (next) => { setAsking(false); setFollow('ok'); setState({ id, error: null, loaded: true, run: next, total: total + 1 }); };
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
      {run && <Run run={run} />}
      {run && total > 1 && <p className="research-note mt-2 mb-0" id="researchTotal">{total.toLocaleString()} runs in total; only the latest is shown.</p>}
    </div>
  );
}
