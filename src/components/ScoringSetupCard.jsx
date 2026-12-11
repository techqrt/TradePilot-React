import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { activateConfig, fetchConfigs } from '../api/scoring.js';
import { canActivateScoring } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import { UNKNOWN } from '../format/company.js';
import { dateTimeLabel } from '../format/action.js';
import { DIMENSIONS } from '../format/score.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

const STATUS = { ACTIVE: ['Active', 'pill-green'], DRAFT: ['Draft', 'pill-yellow'], RETIRED: ['Retired', 'pill-grey'] };
const statusPill = (status) => { const [label, pill] = STATUS[status] || [status || UNKNOWN, 'pill-grey']; return <span className={`pill ${pill}`}>{label}</span>; };
const dimensionName = Object.fromEntries(DIMENSIONS);
const weightSum = (weights) => Object.values(weights || {}).reduce((sum, weight) => sum + (Number(weight) || 0), 0);
// The server needs exactly 100 (as decimals): allow for rounding in what it sends.
const addsUp = (weights) => Math.abs(weightSum(weights) - 100) < 0.001;
const ready = (config) => addsUp(config.weights) && Boolean((config.formulaDescription || '').trim());

function SetupDetails({ config }) {
  const weights = config.weights || {};
  const keys = [...DIMENSIONS.map(([key]) => key).filter((key) => key in weights), ...Object.keys(weights).filter((key) => !dimensionName[key])];
  const thresholds = config.priorityThresholds || {};
  const minimum = config.minimumDataRules?.minimum_known_dimensions;
  return (
    <div className="border rounded p-3 mt-2" data-config-details={config.configId}>
      <p className="small mb-2" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><b>How it is calculated:</b> {(config.formulaDescription || '').trim() || 'No description yet.'}</p>
      <div className="row g-2 small">
        <div className="col-md-7">
          <b>Weights</b>
          <table className="table table-sm mt-1"><tbody>
            {keys.map((key) => <tr key={key}><td>{dimensionName[key] || key}</td><td className="text-end">{weights[key]}%</td></tr>)}
            <tr><td><b>Total</b></td><td className={`text-end ${addsUp(weights) ? '' : 'text-danger'}`} data-weight-total={config.configId}><b>{Math.round(weightSum(weights) * 1000) / 1000}%</b></td></tr>
          </tbody></table>
        </div>
        <div className="col-md-5">
          <b>Priority levels</b>
          <ul className="list-unstyled mt-1 mb-2">
            <li>High: {Number.isFinite(thresholds.HIGH) ? `${thresholds.HIGH} or more` : 'not set'}</li>
            <li>Medium: {Number.isFinite(thresholds.MEDIUM) ? `${thresholds.MEDIUM} or more` : 'not set'}</li>
            <li>Low: below that</li>
          </ul>
          <b>Minimum data</b>
          <p className="mb-0 mt-1">{Number.isFinite(minimum) ? `An overall score needs at least ${minimum} of the ${DIMENSIONS.length} dimensions; with fewer it reads “Not enough data”.` : 'No minimum set.'}</p>
        </div>
      </div>
    </div>
  );
}

function ActivateConfirm({ config, active, onDone, onCancel }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const sending = useRef(false);
  const go = async () => {
    if (sending.current || !sure) return;
    sending.current = true; setBusy(true); setError(null);
    try { onDone(await activateConfig(config.configId)); } catch (failure) { setError(failure); } finally { sending.current = false; setBusy(false); }
  };
  const unsure = error && (error.status === 0 || error.status >= 500);
  return (
    <div className="alert alert-warning mt-2 mb-0" role="alertdialog" aria-labelledby="activateTitle" id="activateConfirm">
      <b id="activateTitle">Activate version {config.version}?</b>
      <ul className="small mb-2 mt-1">
        <li>Every new score from now on uses version {config.version}: “Score this company”, scores entered by hand, and the score a finished research run saves.</li>
        <li>{active ? `Version ${active.version} stops being used and is retired. A retired setup can never be active again.` : 'No setup is active now.'}</li>
        <li>Scores already saved keep the version they were made with.</li>
        <li>This cannot be undone from the app. A different setup needs a new draft made in the backend admin site.</li>
      </ul>
      <div className="form-check small">
        <input type="checkbox" className="form-check-input" id="activateSure" checked={sure} disabled={busy} onChange={(event) => setSure(event.target.checked)} />
        <label className="form-check-label" htmlFor="activateSure">I understand this cannot be undone</label>
      </div>
      <ApiErrorAlert error={error} />
      {unsure && <p className="small mt-2 mb-0" id="activateMaybe">It may have been activated anyway: reload the list before trying again.</p>}
      <div className="d-flex gap-2 mt-2">
        <button type="button" className="btn btn-sm btn-danger" id="activateYes" disabled={!sure || busy || unsure} onClick={go}>{busy ? 'Activating…' : `Yes, activate version ${config.version}`}</button>
        <button type="button" className="btn btn-sm btn-light" id="activateNo" disabled={busy} onClick={onCancel}>Keep the current setup</button>
      </div>
    </div>
  );
}

// Settings > "Scoring setup": every version of the scoring setup (weights, priority levels, minimum data, who approved it), readable by
// everyone; an ADMIN can activate a ready DRAFT behind a confirmation. Setups are made in the backend admin site, not here.
export default function ScoringSetupCard() {
  const { user } = useSession();
  const [state, setState] = useState({ rows: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [open, setOpen] = useState(null);
  const [asking, setAsking] = useState(null);
  const [done, setDone] = useState(null);
  const mayActivate = canActivateScoring(user?.role);

  useEffect(() => {
    const controller = new AbortController();
    setState({ rows: null, error: null });
    fetchConfigs({ signal: controller.signal })
      .then((page) => setState({ rows: page.data, error: null }))
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ rows: null, error }); });
    return () => controller.abort();
  }, [reloadKey]);

  const { rows, error } = state;
  const active = rows?.find((config) => config.status === 'ACTIVE') || null;
  return (
    <div className="card p-4" id="scoringSetupCard">
      <div className="d-flex justify-content-between align-items-start gap-2">
        <div>
          <h5>Scoring setup</h5>
          <p className="small text-secondary mb-2">How opportunity scores are calculated. New setups are drafted in the backend admin site; {mayActivate ? 'you can activate a ready draft here.' : 'only an admin can activate one.'}</p>
        </div>
        <button type="button" className="btn btn-sm btn-light" id="scoringSetupReload" disabled={!rows && !error} onClick={() => { setDone(null); setAsking(null); setReloadKey((key) => key + 1); }}>Reload</button>
      </div>
      {done && <div className="alert alert-success small mb-2" role="status" id="scoringSetupDone">Version {done.version} is now the active scoring setup.</div>}
      {error && <div><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="scoringSetupRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>}
      {!error && !rows && <LoadingState label="Loading the scoring setup…" />}
      {rows && (
        <>
          <p className="small mb-2" id="scoringSetupActive">{active ? <>Active now: <b>version {active.version}</b>, approved by {active.approvedByName || UNKNOWN} on {dateTimeLabel(active.approvedAt) || UNKNOWN}.</> : <b className="text-danger">No setup is active: nothing can be scored until an admin activates one.</b>}</p>
          {rows.length === 0 && <p className="small text-secondary mb-0" id="scoringSetupEmpty">No setup has been drafted yet.</p>}
          <ul className="list-unstyled mb-0" id="scoringSetupList">
            {rows.map((config) => {
              const blocked = config.status === 'DRAFT' && !ready(config);
              return (
                <li key={config.configId} className="border-top py-2" data-config={config.configId}>
                  <div className="d-flex flex-wrap align-items-center gap-2">
                    <b>Version {config.version}</b>{statusPill(config.status)}
                    <small className="text-secondary">{config.status === 'DRAFT' ? `drafted ${dateTimeLabel(config.createdAt) || UNKNOWN}` : `approved by ${config.approvedByName || UNKNOWN}, ${dateTimeLabel(config.approvedAt) || UNKNOWN}`}</small>
                    <div className="ms-auto d-flex gap-2">
                      <button type="button" className="btn btn-sm btn-link p-0" aria-expanded={open === config.configId} data-config-toggle={config.configId} onClick={() => setOpen((was) => (was === config.configId ? null : config.configId))}>{open === config.configId ? 'Hide details' : 'Show details'}</button>
                      {mayActivate && config.status === 'DRAFT' && (
                        <button type="button" className="btn btn-sm btn-outline-danger" data-activate={config.configId} disabled={blocked || asking !== null}
                          title={blocked ? 'This draft cannot be activated yet' : undefined} onClick={() => { setDone(null); setOpen(config.configId); setAsking(config.configId); }}>Activate</button>
                      )}
                    </div>
                  </div>
                  {blocked && <div className="small text-danger mt-1" data-config-blocked={config.configId}>{!addsUp(config.weights) ? `The weights add up to ${Math.round(weightSum(config.weights) * 1000) / 1000}%, not 100%.` : ''} {(config.formulaDescription || '').trim() ? '' : 'It has no description of how it is calculated.'} Fix it in the backend admin site.</div>}
                  {open === config.configId && <SetupDetails config={config} />}
                  {asking === config.configId && (
                    <ActivateConfirm config={config} active={active}
                      onDone={(saved) => { setAsking(null); setDone(saved); setReloadKey((key) => key + 1); }}
                      onCancel={() => setAsking(null)} />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
