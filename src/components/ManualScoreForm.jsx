import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { loadCompany } from '../api/companies.js';
import { announceBriefChanged, loadBrief } from '../api/research.js';
import { createManualScore, fetchConfigs } from '../api/scoring.js';
import { useMayEditCompany } from '../auth/useMayEditCompany.js';
import { dateTimeLabel } from '../format/action.js';
import { UNKNOWN, market } from '../format/company.js';
import { TIER_LABEL, TIER_PILL } from '../format/pipeline.js';
import { DIMENSIONS, DIMENSION_HELP, NEXT_ACTIONS, SCORE_TYPE, weightText } from '../format/score.js';
import { PITCH_MAX, PRODUCT_MAX, RATIONALE_MAX, activeSetup, blankForm, bodyOf, componentsMessage, counts, countedOn, problemsOf, scoredCount } from '../format/scoreForm.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;

function Current({ brief }) {
  const score = brief?.score;
  if (score === undefined) return null;
  if (score === null) return <p className="small mb-0" id="manualCurrent">This company has no score yet.</p>;
  return (
    <p className="small mb-0" id="manualCurrent">
      Current score: <b>{Number.isFinite(score.overallScore) ? score.overallScore : 'not enough data'}</b>
      {TIER_LABEL[score.priorityTier] && <span className={`pill ms-1 ${TIER_PILL[score.priorityTier]}`}>{TIER_LABEL[score.priorityTier]}</span>}
      {' '}· {SCORE_TYPE[score.scoredByType] || UNKNOWN} · {dateTimeLabel(score.computedAt) || UNKNOWN}
    </p>
  );
}

// Enter a score by hand for one company (POST scoring/score/create_manual/). The server calculates the overall number and tier. The score is
// permanent and becomes the company's current score, so "Save the score" only asks; "Yes, save it" sends, once.
export default function ManualScoreForm() {
  const [params] = useSearchParams();
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [info, setInfo] = useState({ id: null, company: null, brief: undefined, error: null });
  const [form, setForm] = useState(blankForm);
  const [asking, setAsking] = useState(false);
  const [touched, setTouched] = useState(false);
  const [submit, setSubmit] = useState({ busy: false, error: null, saved: null });
  const sending = useRef(false); // clicks can arrive faster than the button is disabled
  const may = useMayEditCompany(id);
  // undefined while loading, null when there is no active setup or it could not be read (the server's answer then decides).
  const [setup, setSetup] = useState(undefined);
  useEffect(() => {
    let wanted = true;
    fetchConfigs().then((page) => { if (wanted) setSetup(activeSetup(page)); }).catch(() => { if (wanted) setSetup(null); });
    return () => { wanted = false; };
  }, []);

  useEffect(() => {
    if (!id) return undefined;
    let wanted = true;
    setForm(blankForm()); setAsking(false); setTouched(false); setSubmit({ busy: false, error: null, saved: null });
    setInfo({ id, company: null, brief: undefined, error: null });
    Promise.all([loadCompany(id), loadBrief(id)])
      .then(([company, brief]) => { if (wanted) setInfo({ id, company, brief, error: null }); })
      .catch((error) => { if (wanted) setInfo({ id, company: null, brief: undefined, error }); });
    return () => { wanted = false; };
  }, [id]);

  if (!id) return <div className="alert alert-warning small" role="alert" id="manualBadId">This is not a valid company link. Open a company from the scoring queue.</div>;
  if (info.id !== id || (!info.company && !info.error)) return <LoadingState label="Loading the company…" />;
  if (info.error) {
    return (
      <div>
        {info.error.status === 404 ? <div className="alert alert-warning small" role="alert" id="manualNotFound">This company was not found. It may have been deleted.</div> : <ApiErrorAlert error={info.error} />}
        <Link className="btn btn-sm btn-outline-brand" to="/opportunity-scoring">Back to the scoring queue</Link>
      </div>
    );
  }
  const { company, brief } = info;
  const problems = problemsOf(form);
  const count = scoredCount(form);
  const counted = countedOn(form, setup);
  const tooFew = Boolean(setup?.minimum) && count > 0 && counted < setup.minimum;
  const locked = submit.busy || Boolean(submit.saved) || submit.unsure;
  const patch = (key, change) => setForm((current) => ({ ...current, dimensions: { ...current.dimensions, [key]: { ...current.dimensions[key], ...change } } }));
  const field = (change) => setForm((current) => ({ ...current, ...change }));
  const mayNot = may === 'no';
  const mayTitle = may === 'checking' ? 'Checking whether you may score this company…' : mayNot ? 'Only the person who created this company, its owner, a manager or an admin can score it.' : '';

  const review = (event) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(problems).length || count === 0 || tooFew) return;
    setSubmit((current) => ({ ...current, error: null }));
    setAsking(true);
  };

  const save = async () => {
    if (sending.current) return;
    sending.current = true;
    setSubmit({ busy: true, error: null, saved: null });
    try {
      const score = await createManualScore(bodyOf(id, form));
      announceBriefChanged();
      loadBrief(id).then((fresh) => setInfo((current) => (current.id === id ? { ...current, brief: fresh } : current))).catch(() => {});
      setSubmit({ busy: false, error: null, saved: score });
      setAsking(false);
    } catch (error) {
      sending.current = false;
      setSubmit({ busy: false, error, saved: null, unsure: error?.status === 0 || error?.status >= 500 });
      setAsking(false);
    }
  };

  const serverMessage = submit.error ? componentsMessage(submit.error) : '';
  const noSetup = submit.error?.status === 409 && /no scoring config is active/i.test(submit.error.errors.join(' '));

  return (
    <div className="card form-card" id="manualScore">
      <div className="alert alert-light border small">
        <b id="manualCompany">{company.displayName}</b>
        <div className="mt-1">{[company.countryCode ? market(company.countryCode) : null, company.ownerName ? `Owner: ${company.ownerName}` : 'No owner'].filter(Boolean).join(' · ')}</div>
        <Current brief={brief} />
      </div>
      {mayNot && <div className="alert alert-warning small" role="note" id="manualMayNot">{mayTitle}</div>}
      {submit.saved && (
        <div className="alert alert-success small" role="status" id="manualSaved">
          Score saved: <b>{Number.isFinite(submit.saved.overallScore) ? submit.saved.overallScore : 'no overall number'}</b>
          {TIER_LABEL[submit.saved.priorityTier] ? ` · ${TIER_LABEL[submit.saved.priorityTier]} priority` : ''}. It is now this company’s current score.
          <div className="mt-2 d-flex gap-2">
            <Link className="btn btn-sm btn-brand text-white" to={`/company?id=${id}`} id="manualToCompany">Open the company</Link>
            <Link className="btn btn-sm btn-outline-brand" to="/opportunity-scoring">Back to the scoring queue</Link>
          </div>
        </div>
      )}
      <form id="individualScoreForm" onSubmit={review} noValidate>
        <p className="small text-secondary">Turn on the dimensions you can judge and leave the rest off: an unscored dimension is simply left out, never counted as 0. The server calculates the overall score and the priority from the active scoring setup.</p>
        {setup && (
          <p className="small" id="manualSetup">
            Active scoring setup: <b>version {setup.version}</b>.{setup.minimum ? ` An overall score needs at least ${setup.minimum} of the dimensions that count; you have ${counted}.` : ''}
          </p>
        )}
        {DIMENSIONS.map(([key, label]) => {
          const item = form.dimensions[key];
          const problem = touched && problems[key];
          return (
            <div className="form-section" key={key} data-dimension={key}>
              <div className="d-flex justify-content-between align-items-center gap-2">
                <div>
                  <div className="form-check form-switch">
                    <input className="form-check-input" type="checkbox" role="switch" id={`dim-${key}`} checked={item.on} disabled={locked || mayNot} onChange={(event) => patch(key, { on: event.target.checked })} />
                    <label className="form-check-label form-section-title" htmlFor={`dim-${key}`}>{label}</label>
                  </div>
                  <div className="form-section-sub mb-2">{DIMENSION_HELP[key]}</div>
                  {setup && key in setup.weights && <div className="form-section-sub mb-2" data-weight={key}>{counts(setup, key) ? weightText(setup.weights[key]) : 'Shown with the score but not counted (weight 0), so it does not count towards the minimum.'}</div>}
                </div>
                <b className="score-value" id={`val-${key}`}>{item.on ? `${item.value}/100` : 'Not scored'}</b>
              </div>
              {item.on && (
                <>
                  <input className="form-range" type="range" min="0" max="100" step="1" id={`range-${key}`} aria-label={`${label} score`} value={item.value} disabled={locked} onChange={(event) => patch(key, { value: Number(event.target.value) })} />
                  <label className="form-label" htmlFor={`why-${key}`}>Evidence / rationale</label>
                  <input className={`form-control${problem ? ' is-invalid' : ''}`} id={`why-${key}`} value={item.rationale} maxLength={RATIONALE_MAX + 200} disabled={locked} placeholder="Explain the score with evidence or note the research gap" onChange={(event) => patch(key, { rationale: event.target.value })} />
                  {problem && <div className="invalid-feedback d-block" id={`whyerr-${key}`}>{problem}</div>}
                </>
              )}
            </div>
          );
        })}
        <div className="form-section">
          <label className="form-label" htmlFor="manualProduct">Recommended product / category <span className="text-secondary">(optional)</span></label>
          <input className={`form-control mb-1${touched && problems.product ? ' is-invalid' : ''}`} id="manualProduct" value={form.product} disabled={locked} onChange={(event) => field({ product: event.target.value })} />
          {touched && problems.product && <div className="invalid-feedback d-block mb-2">{problems.product}</div>}
          <label className="form-label mt-2" htmlFor="manualAction">Recommended next action <span className="text-secondary">(optional; only recorded, no follow-up is created)</span></label>
          <select className="form-select mb-3" id="manualAction" value={form.action} disabled={locked} onChange={(event) => field({ action: event.target.value })}>
            <option value="">No recommendation</option>
            {Object.entries(NEXT_ACTIONS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          <label className="form-label" htmlFor="manualPitch">Personalised pitch angle <span className="text-secondary">(optional)</span></label>
          <textarea className={`form-control${touched && problems.pitch ? ' is-invalid' : ''}`} id="manualPitch" rows={3} value={form.pitch} disabled={locked} placeholder="Why this product, why this buyer, why now…" onChange={(event) => field({ pitch: event.target.value })} />
          {touched && problems.pitch && <div className="invalid-feedback d-block">{problems.pitch}</div>}
          <div className="form-text">Product up to {PRODUCT_MAX} characters, pitch up to {PITCH_MAX}.</div>
        </div>

        {touched && count === 0 && <div className="alert alert-warning small" role="alert" id="manualNone">Turn on at least one dimension and score it.</div>}
        {touched && tooFew && <div className="alert alert-warning small" role="alert" id="manualTooFew">Turn on at least {setup.minimum} dimensions that count towards the overall score (now {counted}). A dimension with weight 0 does not count.</div>}
        {noSetup
          ? <div className="alert alert-warning small" role="alert" id="manualNoSetup">Nothing was saved. No scoring setup is active yet: an admin has to approve one before a company can be scored.</div>
          : serverMessage
            ? <div className="alert alert-warning small" role="alert" id="manualServerMessage">Nothing was saved. {serverMessage}</div>
            : <ApiErrorAlert error={submit.error} />}
        {submit.unsure && <div className="alert alert-warning small" id="manualMaybe">The score may already have been saved. Open the company and check before entering another: a saved score cannot be removed.</div>}

        {asking && !locked && (
          <div className="border border-primary-subtle rounded p-3 mb-3" id="manualConfirm">
            <div className="small fw-bold">Save this score for {company.displayName}?</div>
            <p className="small text-secondary mb-2" id="manualWarning">
              It scores {count} of {DIMENSIONS.length} dimensions. A score is kept for good: it cannot be edited or deleted. It becomes this company’s current score, and a later research run will not replace it. A newer score of yours would.
            </p>
            <div className="d-flex gap-2">
              <button type="button" className="btn btn-sm btn-brand text-white" id="manualYes" onClick={save}>Yes, save the score</button>
              <button type="button" className="btn btn-sm btn-light" id="manualKeep" onClick={() => setAsking(false)}>Keep editing</button>
            </div>
          </div>
        )}
        {submit.busy && <p className="small text-secondary" role="status" id="manualBusy">Saving the score…</p>}
        <div className="form-actions">
          <span className="small text-secondary align-self-center" id="manualCount">{count} of {DIMENSIONS.length} dimensions scored</span>
          <button className="btn btn-brand text-white" type="submit" id="manualSave" disabled={locked || asking || may !== 'yes'} title={mayTitle}>Save this score</button>
          <Link className="btn btn-outline-brand" to={`/company?id=${id}`} id="viewCompanyRecord">View company detail</Link>
          <Link className="btn btn-outline-brand" to="/opportunity-scoring">Return to scoring queue</Link>
        </div>
      </form>
    </div>
  );
}
