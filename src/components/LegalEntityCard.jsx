import { useRef, useState } from 'react';
import { confirmEntity, rejectEntity } from '../api/resolution.js';
import { dateTimeLabel } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { linkLabel, matchReasons } from '../format/resolution.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

const Fact = ({ label, children }) => (children ? <div className="research-fact"><dt>{label}</dt><dd className="text-break">{children}</dd></div> : null);

// One registry entity linked to the company, with why it may match and, for people who may decide, Confirm / Reject (an optional note).
export default function LegalEntityCard({ entity, companyId, mayDecide, busyElsewhere, onChanged }) {
  const [form, setForm] = useState(null); // 'confirm' | 'reject' | null
  const [note, setNote] = useState('');
  const [state, setState] = useState({ busy: false, error: null });
  const sending = useRef(false);
  const [label, pill] = linkLabel(entity.linkType);
  const confirmed = entity.linkType === 'PRIMARY';
  const rejected = entity.linkType === 'REJECTED';
  const reasons = matchReasons(entity.matchReasons);

  const send = async (event) => {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setState({ busy: true, error: null });
    try {
      const run = form === 'confirm' ? confirmEntity : rejectEntity;
      const data = await run(companyId, entity.legalEntityId, note);
      setForm(null); setNote(''); setState({ busy: false, error: null });
      onChanged(data);
    } catch (error) {
      setState({ busy: false, error });
    } finally {
      sending.current = false;
    }
  };

  return (
    <div className={`border rounded p-3 mb-3${confirmed ? ' border-success' : ''}`} data-entity={entity.legalEntityId} data-link={entity.linkType}>
      <div className="d-flex flex-wrap justify-content-between gap-2">
        <div>
          <div className="fw-semibold text-break">{entity.legalName || UNKNOWN}</div>
          <small className="text-secondary">{[entity.lei && `LEI ${entity.lei}`, entity.jurisdiction].filter(Boolean).join(' · ')}</small>
        </div>
        <span className={`pill ${pill} align-self-start`}>{label}</span>
      </div>
      <ul className="list-inline small mt-2 mb-2" aria-label="Why it may match">
        {reasons.map((reason) => (
          <li key={reason.key} className={`list-inline-item badge ${reason.tone === 'good' ? 'text-bg-success' : reason.tone === 'bad' ? 'text-bg-warning' : 'text-bg-light border'}`} data-reason={reason.key} data-tone={reason.tone}>{reason.label}: {reason.text}</li>
        ))}
      </ul>
      <dl className="mb-2">
        <Fact label="Registry status">{entity.entityStatus && entity.entityStatus !== 'UNKNOWN' ? entity.entityStatus.toLowerCase() : ''}</Fact>
        <Fact label="Registry">{[entity.registryName, entity.registrationNumber].filter(Boolean).join(' · ')}</Fact>
        <Fact label="Legal form">{entity.legalForm}</Fact>
        <Fact label="Registered address">{entity.registeredAddress}</Fact>
        <Fact label="Other names">{(entity.otherNames || []).join(', ')}</Fact>
        <Fact label="Registry parents">{(entity.parents || []).map((parent) => `${parent.legalName}${parent.lei ? ` (${parent.lei})` : ''}`).join('; ')}</Fact>
        <Fact label="Decided">{entity.decidedByName ? `${confirmed ? 'Confirmed' : 'Rejected'} by ${entity.decidedByName}${entity.decidedAt ? `, ${dateTimeLabel(entity.decidedAt)}` : ''}${entity.decisionNote ? `: “${entity.decisionNote}”` : ''}` : ''}</Fact>
      </dl>
      {mayDecide && !form && (
        <div className="d-flex gap-2">
          {!confirmed && <button type="button" className="btn btn-sm btn-brand text-white" data-act="confirm" disabled={busyElsewhere} onClick={() => setForm('confirm')}>Confirm this is the company</button>}
          {!rejected && <button type="button" className="btn btn-sm btn-outline-danger" data-act="reject" disabled={busyElsewhere} onClick={() => setForm('reject')}>{confirmed ? 'Reject (it is not this company)' : 'Not this company'}</button>}
        </div>
      )}
      {form && (
        <form className="border-top pt-2 mt-2" onSubmit={send} noValidate>
          <div className="small fw-bold">{form === 'confirm' ? 'Confirm this entity as the company?' : 'Say this is not the company?'}</div>
          <p className="small text-secondary mb-2" data-role="effect">
            {form === 'confirm'
              ? 'It becomes the company’s confirmed legal entity and identity confidence rises to 95. Any entity confirmed before goes back to candidate. Nothing is copied into the profile: the next research run or lookup does that.'
              : `It is not proposed again${confirmed ? ', and the company’s identity confidence is cleared' : ''}. Values already taken from it stay in the profile. You can still confirm it later.`}
          </p>
          <label className="form-label small mb-1" htmlFor={`note-${entity.legalEntityId}`}>Note (optional, up to 500 characters)</label>
          <textarea className="form-control form-control-sm mb-2" id={`note-${entity.legalEntityId}`} rows={2} maxLength={500} value={note} disabled={state.busy} onChange={(event) => setNote(event.target.value)} />
          <ApiErrorAlert error={state.error} />
          <div className="d-flex gap-2 mt-2">
            <button type="submit" className={`btn btn-sm ${form === 'confirm' ? 'btn-brand text-white' : 'btn-outline-danger'}`} data-act="send" disabled={state.busy}>{state.busy ? 'Saving…' : form === 'confirm' ? 'Yes, confirm' : 'Yes, reject'}</button>
            <button type="button" className="btn btn-sm btn-light" data-act="cancel" disabled={state.busy} onClick={() => { setForm(null); setState({ busy: false, error: null }); }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
