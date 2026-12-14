import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FIT_CHANGED, announceFitChanged, createFitScore, fetchFitConfig, fetchFitScores } from '../api/scoring.js';
import { useMayEditCompany } from '../auth/useMayEditCompany.js';
import { useCompanyId } from '../hooks/useCompanySection.js';
import { dateTimeLabel } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { fitCriterionLabel, fitValueLabel, orderFit, percentText } from '../format/fit.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import LongText from './LongText.jsx';

const NO_SETUP = /no fit config is active/i;

function Criteria({ components }) {
  return (
    <ul className="list-unstyled row g-0 mt-2 mb-2" id="fitCriteria">
      {orderFit(components).map((component) => (
        <li className="score-row" key={component.criterion} data-criterion={component.criterion}>
          <div className="d-flex justify-content-between align-items-baseline gap-2">
            <span className="score-name">{fitCriterionLabel(component.criterion)}</span>
            <span className={component.value === null ? 'score-value score-none' : 'score-value'}>{fitValueLabel(component.value)}</span>
          </div>
          <small>{component.value === null ? 'Not counted' : `Counts for ${percentText(component.weightUsed)}`}</small>
          <details>
            <summary>Why</summary>
            <div className="score-why">{(component.value === null ? component.insufficientDataReason : component.rationale) || UNKNOWN}</div>
          </details>
        </li>
      ))}
    </ul>
  );
}

function Rules({ config }) {
  const weights = Object.entries(config.weights || {});
  return (
    <div className="mt-2" id="fitRules">
      <p className="small mb-1"><b>Fit setup version {config.version}</b>{config.approvedByName ? ` · approved by ${config.approvedByName}` : ''}{config.approvedAt ? ` on ${dateTimeLabel(config.approvedAt) || UNKNOWN}` : ''}</p>
      <p className="small mb-1">Weights: {weights.map(([key, weight]) => `${fitCriterionLabel(key)} ${percentText(weight)}`).join(', ')}.</p>
      <p className="small mb-1">Wanted company sizes: {config.wantedBands?.length ? config.wantedBands.join(', ') : 'none named'}. Wanted price positions: {config.wantedPricePositions?.length ? config.wantedPricePositions.join(', ') : 'none named'}.</p>
      <p className="small mb-1">At least {config.minimumKnownCriteria} of the five must be known, or there is no fit score. Wanted countries, product categories and customer types come from the <Link to="/tanshu-setup">Tanshu setup</Link>.</p>
      {config.description && <p className="small text-secondary mb-0" style={{ whiteSpace: 'pre-wrap' }}>{config.description}</p>}
    </div>
  );
}

// The company's COMMERCIAL FIT: the newest stored fit score (GET scoring/fit/score/get_all/?company_id=&limit=1), the active setup's rules (GET scoring/fit/config/get/)
// and "Check fit" (POST scoring/fit/score/create/), which adds a new stored score and shows its five criteria (the server sends the criteria only then).
export default function CompanyFitCard() {
  const id = useCompanyId();
  const mayScore = useMayEditCompany(id);
  const [state, setState] = useState({ id: null, latest: undefined, config: undefined, latestError: null, configError: null });
  const [reload, setReload] = useState(0);
  const [created, setCreated] = useState({ id: null, score: null });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [rules, setRules] = useState(false);
  const working = useRef(false);

  useEffect(() => {
    const again = () => setReload((n) => n + 1);
    window.addEventListener(FIT_CHANGED, again);
    return () => window.removeEventListener(FIT_CHANGED, again);
  }, []);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, id, latest: current.id === id ? current.latest : undefined, config: current.id === id ? current.config : undefined, latestError: null, configError: null }));
    fetchFitScores(id, { limit: 1 }, { signal: controller.signal })
      .then((page) => setState((current) => (current.id === id ? { ...current, latest: page.data?.[0] || null, latestError: null } : current)))
      .catch((error) => { if (!controller.signal.aborted) setState((current) => (current.id === id ? { ...current, latestError: error } : current)); });
    fetchFitConfig({ signal: controller.signal })
      .then((config) => setState((current) => (current.id === id ? { ...current, config, configError: null } : current)))
      .catch((error) => { if (!controller.signal.aborted) setState((current) => (current.id === id ? { ...current, config: null, configError: error } : current)); });
    return () => controller.abort();
  }, [id, reload]);

  if (!id) return null;
  const own = state.id === id ? state : { latest: undefined, config: undefined, latestError: null, configError: null };
  const noSetup = own.config === null && own.configError?.status === 404;
  const configProblem = own.config === null && !noSetup ? own.configError : null;
  const fresh = created.id === id ? created.score : null;
  const shown = fresh || own.latest;

  const check = async () => {
    if (working.current) return;
    working.current = true;
    setBusy(true); setFailure(null);
    try {
      const score = await createFitScore(id);
      setCreated({ id, score });
      announceFitChanged();
    } catch (error) {
      setFailure(error);
    } finally {
      working.current = false;
      setBusy(false);
    }
  };
  const title = mayScore === 'checking' ? 'Checking whether you may score this company…'
    : mayScore === 'no' ? 'Only the person who created this company, its owner, a manager or an admin can score it.'
      : noSetup ? 'No fit setup is active yet.' : 'Calculate the fit now';
  const noSetupAnswer = failure?.status === 409 && NO_SETUP.test([failure.message, ...(failure.errors || [])].join(' '));

  return (
    <div className="card p-3 mb-3" id="companyFit">
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
        <div>
          <div className="eyebrow">COMMERCIAL FIT</div>
          <div className="panel-title">Fit with what Tanshu wants</div>
          <p className="small text-secondary mb-0" id="fitMeaning">How well this company matches what Tanshu wants: its country, product category, customer type, size and price position. It is separate from the profile score and the opportunity score; the three are never added together.</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button type="button" className="btn btn-sm btn-outline-brand" id="fitRulesToggle" aria-expanded={rules} disabled={!own.config} onClick={() => setRules((open) => !open)}>{rules ? 'Hide the rules' : 'Show the rules'}</button>
          <button type="button" className="btn btn-sm btn-brand text-white" id="fitCheck" disabled={busy || noSetup || own.config === undefined || mayScore !== 'yes'} title={title} onClick={check}>{busy ? 'Calculating…' : 'Check fit'}</button>
        </div>
      </div>
      {rules && own.config && <Rules config={own.config} />}
      {own.latest === undefined && !own.latestError && <LoadingState label="Loading the fit…" />}
      {own.latestError?.status === 404 && <p className="small text-secondary mt-3 mb-0">This company was not found.</p>}
      {own.latestError && own.latestError.status !== 404 && <div className="mt-3"><ApiErrorAlert error={own.latestError} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="fitRetry" onClick={() => setReload((n) => n + 1)}>Try again</button></div>}
      {configProblem && <div className="mt-3"><ApiErrorAlert error={configProblem} /></div>}
      {noSetup && <div className="alert alert-warning small mt-3 mb-0" role="status" id="fitNoSetup">No fit setup is active yet, so no company can be fit-scored. An admin has to activate one.</div>}
      {noSetupAnswer && <div className="alert alert-warning small mt-3 mb-0" role="alert" id="fitNoSetupAnswer">No fit setup is active, so nothing was scored. An admin has to activate one.</div>}
      {failure && !noSetupAnswer && <div className="mt-3" id="fitFailure"><ApiErrorAlert error={failure} /></div>}
      {fresh && <div className="alert alert-success small mt-3 mb-0" role="status" id="fitSaved">Fit calculated and saved. Earlier scores stay in the history.</div>}
      {own.latest === null && !fresh && !own.latestError && <p className="small mt-2 mb-0" id="fitEmpty">The fit of this company has not been calculated yet.</p>}
      {shown && (
        <>
          <div className="d-flex flex-wrap align-items-center gap-3 mt-2">
            <div>
              <small className="text-secondary d-block">Fit</small>
              <div id="fitOverall" className={shown.overallScore === null ? 'score-missing' : 'metric-number'}>{shown.overallScore === null ? 'No fit score' : shown.overallScore}</div>
            </div>
          </div>
          <p className="small text-secondary mb-1" id="fitFacts">{[`Calculated ${dateTimeLabel(shown.computedAt) || UNKNOWN}`, `Fit setup version ${shown.fitConfigVersion ?? UNKNOWN}`, shown.scoredByName && `by ${shown.scoredByName}`].filter(Boolean).join(' · ')}</p>
          <LongText content={shown.explanation} what="explanation" textClass="score-explanation" buttonClass="score-more" />
          {fresh?.components && <Criteria components={fresh.components} />}
          {!fresh && shown && <p className="small text-secondary mb-0" id="fitCriteriaNote">The criteria are listed in the sentence above. Press "Check fit" to calculate again and see each criterion.</p>}
        </>
      )}
    </div>
  );
}
