import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { loadCompany, announceCompanyChanged } from '../api/companies.js';
import { loadProfile, updateProfileField } from '../api/profile.js';
import { useMayEditCompany } from '../auth/useMayEditCompany.js';
import { UNKNOWN } from '../format/company.js';
import { STAGES } from '../format/pipeline.js';
import { currentText, parseValue } from '../format/profileEdit.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import CompanyPicker from './CompanyPicker.jsx';
import LoadingState from './LoadingState.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;
// The four opportunity fields on the company profile (all sales-owned). There is no opportunity record: saving sets these fields.
const FIELDS = [
  { key: 'stage', fieldKey: 'internal.opportunity_stage', dataType: 'TEXT', label: 'Stage' },
  { key: 'value', fieldKey: 'internal.opportunity_value', dataType: 'DECIMAL', label: 'Estimated value' },
  { key: 'probability', fieldKey: 'internal.opportunity_probability', dataType: 'NUMBER', label: 'Chance of winning (0 to 100)' },
  { key: 'date', fieldKey: 'internal.expected_order_date', dataType: 'DATE', label: 'Expected order date' },
];
const BLANK = { stage: '', value: '', probability: '', date: '' };

// "Create opportunity": sets the pipeline fields of one company, one profile/field/update call per filled field. The server stores them as
// history (every accepted call adds a claim), so only filled boxes are sent, and a retry sends only the ones that did not save. The old
// values, when there are any, are shown first.
export default function OpportunityNewForm() {
  const [params] = useSearchParams();
  const rawId = params.get('company_id');
  const presetId = rawId && VALID_ID.test(rawId) ? Number(rawId) : null;
  const [company, setCompany] = useState(null);
  const [preset, setPreset] = useState({ loading: Boolean(presetId), problem: rawId && !presetId ? 'That is not a valid company link.' : null });
  const [form, setForm] = useState(BLANK);
  const [errors, setErrors] = useState({});
  const [profile, setProfile] = useState(null);
  const [saved, setSaved] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const companyId = company?.companyId || null;
  const may = useMayEditCompany(companyId);

  useEffect(() => {
    if (!presetId) return undefined;
    let live = true;
    loadCompany(presetId)
      .then((found) => { if (live) { setCompany({ companyId: found.companyId, displayName: found.displayName }); setPreset({ loading: false, problem: null }); } })
      .catch((error) => { if (live) setPreset({ loading: false, problem: error.status === 404 ? 'That company was not found (it may have been deleted).' : 'That company could not be loaded.' }); });
    return () => { live = false; };
  }, [presetId]);

  useEffect(() => {
    setProfile(null); setSaved({}); setFailure(null); setErrors({});
    if (!companyId) return undefined;
    let live = true;
    loadProfile(companyId)
      .then((data) => { if (live) setProfile({ ok: true, data }); })
      .catch(() => { if (live) setProfile({ ok: false }); });
    return () => { live = false; };
  }, [companyId]);

  const existing = (field) => {
    const list = profile?.ok ? profile.data.modules.flatMap((module) => module.fields) : [];
    const found = list.find((item) => item.fieldKey === field.fieldKey);
    return found && currentText(found) ? currentText(found) : '';
  };
  const done = FIELDS.length > 0 && FIELDS.filter((field) => form[field.key].trim()).every((field) => saved[field.key]) && Object.keys(saved).length > 0;

  async function submit(event) {
    event.preventDefault();
    if (sending.current || !companyId || done) return;
    const found = {}; const toSend = [];
    for (const field of FIELDS) {
      const text = form[field.key];
      if (!text.trim() || saved[field.key]) continue;
      const parsed = parseValue(field, text);
      if (parsed.error) found[field.key] = parsed.error; else toSend.push({ field, value: parsed.value });
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    if (!toSend.length && !Object.keys(saved).length) { setErrors({ stage: 'Fill at least one box.' }); return; }
    sending.current = true; setBusy(true); setFailure(null);
    const next = { ...saved };
    let stop = null;
    for (const item of toSend) {
      try { await updateProfileField({ companyId, fieldKey: item.field.fieldKey, value: item.value }); next[item.field.key] = true; setSaved({ ...next }); } catch (error) { stop = { error, field: item.field }; break; }
    }
    if (Object.keys(next).length) announceCompanyChanged();
    setBusy(false); sending.current = false;
    if (stop) setFailure(stop);
  }

  if (preset.loading) return <LoadingState label="Loading the company…" />;
  const locked = busy || done;
  const complete = done && !failure;

  return (
    <form className="card form-card" id="opportunityNew" onSubmit={submit} noValidate>
      {preset.problem && <div className="alert alert-warning small" id="opportunityProblem">{preset.problem} Choose a company below.</div>}
      <div className="row g-3">
        <div className="col-12">
          <label className="form-label">Company</label>
          <CompanyPicker value={company} onChange={(value) => setCompany(value)} disabled={locked || Object.keys(saved).length > 0} />
        </div>
        {companyId && may === 'no' && <div className="col-12"><div className="alert alert-warning small mb-0" id="opportunityReadOnly">Only the company's creator or owner, a manager or an admin can change its pipeline fields. You can read them but not save.</div></div>}
        {companyId && profile === null && <div className="col-12"><LoadingState label="Reading the current values…" /></div>}
        {companyId && profile && !profile.ok && <div className="col-12"><p className="small text-secondary mb-0" id="opportunityNoCurrent">The current values could not be read, so they are not shown. Saving still works.</p></div>}
        {companyId && profile?.ok && (
          <div className="col-12"><p className="small text-secondary mb-0" id="opportunityCurrent">
            Now saved: {FIELDS.map((field) => `${field.label.replace(/ \(.*\)/, '')} ${existing(field) || UNKNOWN}`).join(' · ')}. Saving a box replaces that value; the old one stays in the history.
          </p></div>
        )}
        <div className="col-md-6">
          <label className="form-label" htmlFor="oppStage">Stage</label>
          <select id="oppStage" className={`form-select${errors.stage ? ' is-invalid' : ''}`} value={form.stage} disabled={locked} onChange={(event) => setForm({ ...form, stage: event.target.value })}>
            <option value="">Leave as it is</option>
            {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
          </select>
          {errors.stage && <div className="invalid-feedback d-block">{errors.stage}</div>}
        </div>
        {FIELDS.slice(1).map((field) => (
          <div className="col-md-6" key={field.key}>
            <label className="form-label" htmlFor={`opp-${field.key}`}>{field.label}</label>
            <input
              id={`opp-${field.key}`} className={`form-control${errors[field.key] ? ' is-invalid' : ''}`} type={field.dataType === 'DATE' ? 'date' : 'text'}
              inputMode={field.dataType === 'DATE' ? undefined : 'decimal'} value={form[field.key]} disabled={locked} autoComplete="off"
              placeholder={field.key === 'value' ? 'For example 125000.50' : field.key === 'probability' ? 'For example 60' : undefined}
              onChange={(event) => setForm({ ...form, [field.key]: event.target.value })}
            />
            {field.key === 'value' && <div className="form-text">No currency is stored with it.</div>}
            {errors[field.key] && <div className="invalid-feedback d-block">{errors[field.key]}</div>}
          </div>
        ))}
      </div>
      {failure && (
        <div className="mt-3" id="opportunityFailed">
          <ApiErrorAlert error={failure.error} />
          <p className="small mt-2 mb-0">{failure.field.label} was not saved{Object.keys(saved).length ? `; ${Object.keys(saved).length} earlier box(es) were saved` : ''}. Fix it and press Save again: only the boxes not yet saved are sent.</p>
        </div>
      )}
      {complete && (
        <div className="alert alert-success small mt-3 mb-0" id="opportunityDone">
          Saved. <Link to={`/company?id=${companyId}`} id="opportunityToCompany">Open the company</Link> · <Link to="/pipeline">Open the pipeline</Link>
        </div>
      )}
      <div className="form-actions">
        <Link className="btn btn-light" to="/pipeline">{complete ? 'Close' : 'Cancel'}</Link>
        <button type="submit" className="btn btn-brand text-white" id="opportunitySave" disabled={!companyId || locked || may === 'no' || may === 'checking' || !FIELDS.some((field) => form[field.key].trim() && !saved[field.key])}>{busy ? 'Saving…' : 'Save opportunity'}</button>
      </div>
    </form>
  );
}
