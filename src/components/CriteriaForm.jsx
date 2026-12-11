import { useRef, useState } from 'react';
import { createCriteria, updateCriteria } from '../api/criteria.js';
import { NAME_MAX, SOURCE_STATE_TEXT, changesOf, createBody, emptyCriteria, formOf, problemsOf, thresholdNote } from '../format/criteria.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// Make or change one saved set of research choices (POST / PUT research/criteria/). Saving starts nothing and costs nothing.
export default function CriteriaForm({ options, set, onSaved, onCancel }) {
  const original = set ? formOf(set) : null;
  const [values, setValues] = useState(() => original || emptyCriteria(options));
  const [problems, setProblems] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const changes = original ? changesOf(values, original) : null;
  const changed = !original || Object.keys(changes).length > 0;
  const put = (field, value) => { setValues((c) => ({ ...c, [field]: value })); setProblems((c) => ({ ...c, [field]: undefined })); };
  const toggle = (field, key) => put(field, values[field].includes(key) ? values[field].filter((k) => k !== key) : [...values[field], key]);

  const submit = async (event) => {
    event.preventDefault();
    if (sending.current || !changed) return;
    const found = problemsOf(values);
    setProblems(found);
    if (Object.keys(found).length) return;
    sending.current = true; setBusy(true); setError(null);
    try {
      onSaved(set ? await updateCriteria(set.criteriaId, changes) : await createCriteria(createBody(values)));
    } catch (failure) {
      sending.current = false; setBusy(false);
      const fields = failure.fieldErrors || {};
      const mapped = {};
      ['name', 'questions', 'sources'].forEach((key) => { if (fields[key]) mapped[key] = fields[key].join(' '); });
      if (failure.status === 409 && /name/i.test(failure.message || '')) mapped.name = failure.message;
      setProblems(mapped);
      if (Object.keys(mapped).length === 0) setError(failure);
    }
  };
  const unsure = error?.status === 0 || error?.status >= 500;

  return (
    <form className="border rounded p-3 mb-3" id="criteriaForm" onSubmit={submit} noValidate>
      <div className="fw-bold mb-2">{set ? 'Change this set' : 'New set of research choices'}</div>
      <label className="form-label" htmlFor="criteriaName">Name *</label>
      <input className={`form-control${problems.name ? ' is-invalid' : ''}`} id="criteriaName" value={values.name} maxLength={NAME_MAX + 50} disabled={busy} onChange={(e) => put('name', e.target.value)} />
      {problems.name && <div className="invalid-feedback d-block" id="criteriaNameError">{problems.name}</div>}

      <div className="form-section-title mt-3">Questions to answer *</div>
      <div className="row g-2" id="criteriaQuestions">
        {options.questions.map((q) => (
          <div className="col-md-6" key={q.value}><label className="form-check"><input className="form-check-input me-2" type="checkbox" data-question={q.value} checked={values.questions.includes(q.value)} disabled={busy} onChange={() => toggle('questions', q.value)} /><span className="form-check-label">{q.label}</span></label></div>
        ))}
      </div>
      {problems.questions && <div className="text-danger small mt-1" id="criteriaQuestionsError">{problems.questions}</div>}
      <p className="small text-secondary mb-0 mt-1">Who the company is (identity) is always checked first.</p>

      <div className="row g-3 mt-1">
        <div className="col-md-4"><label className="form-label" htmlFor="criteriaDepth">Research depth</label>
          <select className="form-select" id="criteriaDepth" value={values.depth} disabled={busy} onChange={(e) => put('depth', e.target.value)}>
            {options.depths.map((d) => <option key={d.value} value={d.value}>{d.label} (up to {d.searchBudget} searches)</option>)}
          </select></div>
        <div className="col-md-4"><label className="form-label" htmlFor="criteriaThreshold">Evidence threshold</label>
          <select className="form-select" id="criteriaThreshold" value={values.evidenceThreshold} disabled={busy} onChange={(e) => put('evidenceThreshold', e.target.value)}>
            {options.evidenceThresholds.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
          <div className="form-text" id="criteriaThresholdNote">{thresholdNote(options.evidenceThresholds.find((d) => d.value === values.evidenceThreshold))}</div></div>
        <div className="col-md-4"><label className="form-label" htmlFor="criteriaRecency">Recency window</label>
          <select className="form-select" id="criteriaRecency" value={values.recency} disabled={busy} onChange={(e) => put('recency', e.target.value)}>
            {options.recencies.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
          <div className="form-text">For news and trade-fair events.</div></div>
      </div>

      <div className="form-section-title mt-3">Sources the run may use</div>
      <div id="criteriaSources">
        {options.sources.map((s) => (
          <label className="form-check" key={s.sourceKey}><input className="form-check-input me-2" type="checkbox" data-source={s.sourceKey} checked={values.sources.includes(s.sourceKey)} disabled={busy} onChange={() => toggle('sources', s.sourceKey)} /><span className="form-check-label">{s.name} <span className="text-secondary small">({SOURCE_STATE_TEXT[s.state] || 'Unknown'})</span></span></label>
        ))}
      </div>
      {problems.sources && <div className="text-danger small mt-1" id="criteriaSourcesError">{problems.sources}</div>}
      <p className="small text-secondary mb-0 mt-1">Ticking a source here does not switch it on: a source an admin has switched off stays off.</p>

      <ApiErrorAlert error={error} />
      {unsure && <p className="small text-secondary mt-2 mb-0" id="criteriaMaybe">The set may already be saved. Cancel and check the list before saving again.</p>}
      <div className="d-flex gap-2 mt-3">
        <button type="submit" className="btn btn-brand text-white" id="criteriaSave" disabled={busy || !changed} title={changed ? undefined : 'Nothing has been changed yet'}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn btn-light" id="criteriaCancel" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
