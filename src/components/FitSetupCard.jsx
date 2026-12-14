import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { activateFitConfig, fetchFitConfigs } from '../api/scoring.js';
import { canActivateScoring } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import { UNKNOWN } from '../format/company.js';
import { dateTimeLabel } from '../format/action.js';
import { fitCriterionLabel, percentText } from '../format/fit.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

const STATUS = { ACTIVE: ['Active', 'pill-green'], DRAFT: ['Draft', 'pill-yellow'], RETIRED: ['Retired', 'pill-grey'] };
const statusPill = (status) => { const [label, pill] = STATUS[status] || [status || UNKNOWN, 'pill-grey']; return <span className={`pill ${pill}`}>{label}</span>; };
const weightSum = (weights) => Object.values(weights || {}).reduce((sum, weight) => sum + (Number(weight) || 0), 0);
const addsUp = (weights) => Math.abs(weightSum(weights) - 100) < 0.001;
const ready = (config) => addsUp(config.weights) && Boolean((config.description || '').trim());
const list = (items) => (items?.length ? items.join(', ') : 'none named');

function Details({ config }) {
  const weights = Object.entries(config.weights || {});
  return (
    <div className="border rounded p-3 mt-2" data-fit-details={config.fitConfigId}>
      <p className="small mb-2" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><b>The rules:</b> {(config.description || '').trim() || 'No description yet.'}</p>
      <div className="row g-2 small">
        <div className="col-md-6">
          <b>Weights</b>
          <table className="table table-sm mt-1"><tbody>
            {weights.map(([key, weight]) => <tr key={key}><td>{fitCriterionLabel(key)}</td><td className="text-end">{percentText(weight)}</td></tr>)}
            <tr><td><b>Total</b></td><td className={`text-end ${addsUp(config.weights) ? '' : 'text-danger'}`} data-fit-total={config.fitConfigId}><b>{Math.round(weightSum(config.weights) * 1000) / 1000}%</b></td></tr>
          </tbody></table>
        </div>
        <div className="col-md-6">
          <p className="mb-1"><b>Wanted company sizes:</b> {list(config.wantedBands)}</p>
          <p className="mb-1"><b>Wanted price positions:</b> {list(config.wantedPricePositions)}</p>
          <p className="mb-0"><b>Minimum known:</b> {Number.isInteger(config.minimumKnownCriteria) ? `at least ${config.minimumKnownCriteria} of the five criteria, or there is no fit score.` : UNKNOWN}</p>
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
    try { onDone(await activateFitConfig(config.fitConfigId)); } catch (failure) { setError(failure); } finally { sending.current = false; setBusy(false); }
  };
  const unsure = error && (error.status === 0 || error.status >= 500);
  return (
    <div className="alert alert-warning mt-2 mb-0" role="alertdialog" aria-labelledby="fitActivateTitle" id="fitActivateConfirm">
      <b id="fitActivateTitle">Activate fit setup version {config.version}?</b>
      <ul className="small mb-2 mt-1">
        <li>Every new fit score from now on uses version {config.version}.</li>
        <li>{active ? `Version ${active.version} stops being used and is retired. A retired setup can never be active again.` : 'No fit setup is active now.'}</li>
        <li>Fit scores already saved keep the version they were made with.</li>
        <li>This cannot be undone from the app. A different setup needs a new draft made in the backend admin site.</li>
      </ul>
      <div className="form-check small">
        <input type="checkbox" className="form-check-input" id="fitActivateSure" checked={sure} disabled={busy} onChange={(event) => setSure(event.target.checked)} />
        <label className="form-check-label" htmlFor="fitActivateSure">I understand this cannot be undone</label>
      </div>
      <ApiErrorAlert error={error} />
      {unsure && <p className="small mt-2 mb-0" id="fitActivateMaybe">It may have been activated anyway: reload the list before trying again.</p>}
      <div className="d-flex gap-2 mt-2">
        <button type="button" className="btn btn-sm btn-danger" id="fitActivateYes" disabled={!sure || busy || unsure} onClick={go}>{busy ? 'Activating…' : `Yes, activate version ${config.version}`}</button>
        <button type="button" className="btn btn-sm btn-light" id="fitActivateNo" disabled={busy} onClick={onCancel}>Keep the current setup</button>
      </div>
    </div>
  );
}

// Settings > "Commercial fit setup": every version of the fit rules (weights, wanted sizes and prices, minimum, who approved it), readable by everyone;
// an ADMIN can activate a ready DRAFT behind a confirmation. Setups are made as drafts in the backend admin site, not here.
export default function FitSetupCard() {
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
    fetchFitConfigs({ signal: controller.signal })
      .then((rows) => setState({ rows, error: null }))
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ rows: null, error }); });
    return () => controller.abort();
  }, [reloadKey]);

  const { rows, error } = state;
  const active = rows?.find((config) => config.status === 'ACTIVE') || null;
  return (
    <div className="card p-4" id="fitSetupCard">
      <div className="d-flex justify-content-between align-items-start gap-2">
        <div>
          <h5>Commercial fit setup</h5>
          <p className="small text-secondary mb-2">The rules of the fit score (how well a company matches what Tanshu wants). New setups are drafted in the backend admin site; {mayActivate ? 'you can activate a ready draft here.' : 'only an admin can activate one.'}</p>
        </div>
        <button type="button" className="btn btn-sm btn-light" id="fitSetupReload" disabled={!rows && !error} onClick={() => { setDone(null); setAsking(null); setReloadKey((key) => key + 1); }}>Reload</button>
      </div>
      {done && <div className="alert alert-success small mb-2" role="status" id="fitSetupDone">Fit setup version {done.version} is now the active one.</div>}
      {error && <div><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="fitSetupRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>}
      {!error && !rows && <LoadingState label="Loading the fit setup…" />}
      {rows && (
        <>
          <p className="small mb-2" id="fitSetupActive">{active ? <>Active now: <b>version {active.version}</b>, approved by {active.approvedByName || UNKNOWN} on {dateTimeLabel(active.approvedAt) || UNKNOWN}.</> : <b className="text-danger">No fit setup is active: no company can be fit-scored until an admin activates one.</b>}</p>
          {rows.length === 0 && <p className="small text-secondary mb-0" id="fitSetupEmpty">No fit setup has been drafted yet.</p>}
          <ul className="list-unstyled mb-0" id="fitSetupList">
            {rows.map((config) => {
              const blocked = config.status === 'DRAFT' && !ready(config);
              return (
                <li key={config.fitConfigId} className="border-top py-2" data-fit-config={config.fitConfigId}>
                  <div className="d-flex flex-wrap align-items-center gap-2">
                    <b>Version {config.version}</b>{statusPill(config.status)}
                    <small className="text-secondary">{config.status === 'DRAFT' ? `drafted ${dateTimeLabel(config.createdAt) || UNKNOWN}` : `approved by ${config.approvedByName || UNKNOWN}, ${dateTimeLabel(config.approvedAt) || UNKNOWN}`}</small>
                    <div className="ms-auto d-flex gap-2">
                      <button type="button" className="btn btn-sm btn-link p-0" aria-expanded={open === config.fitConfigId} data-fit-toggle={config.fitConfigId} onClick={() => setOpen((was) => (was === config.fitConfigId ? null : config.fitConfigId))}>{open === config.fitConfigId ? 'Hide details' : 'Show details'}</button>
                      {mayActivate && config.status === 'DRAFT' && (
                        <button type="button" className="btn btn-sm btn-outline-danger" data-fit-activate={config.fitConfigId} disabled={blocked || asking !== null}
                          title={blocked ? 'This draft cannot be activated yet' : undefined} onClick={() => { setDone(null); setOpen(config.fitConfigId); setAsking(config.fitConfigId); }}>Activate</button>
                      )}
                    </div>
                  </div>
                  {blocked && <div className="small text-danger mt-1" data-fit-blocked={config.fitConfigId}>{!addsUp(config.weights) ? `The weights add up to ${Math.round(weightSum(config.weights) * 1000) / 1000}%, not 100%.` : ''} {(config.description || '').trim() ? '' : 'It has no description of its rules.'} Fix it in the backend admin site.</div>}
                  {open === config.fitConfigId && <Details config={config} />}
                  {asking === config.fitConfigId && (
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
