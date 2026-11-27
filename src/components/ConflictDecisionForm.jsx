import { useRef, useState } from 'react';
import { yupResolver } from '@hookform/resolvers/yup';
import { useForm } from 'react-hook-form';
import { resolveConflict } from '../api/evidence.js';
import { dateLabel } from '../format/company.js';
import { UNRESOLVED, decisionOf, decisionSchema } from '../format/conflict.js';
import { SOURCE_TYPE } from '../format/evidence.js';
import { ClaimSource, ClaimValue } from './ClaimParts.jsx';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import StatusBadge from './StatusBadge.jsx';

const SHOWN_BY_FIELD = { note: 'note', claim_id: 'choice' };

export function Choice({ claim }) {
  const facts = [
    Object.hasOwn(SOURCE_TYPE, claim.sourceType) ? SOURCE_TYPE[claim.sourceType] : 'Unknown',
    claim.retrievedAt && `read ${dateLabel(claim.retrievedAt)}`,
    claim.researchRunId && `research run #${claim.researchRunId}`,
  ].filter(Boolean);
  return (
    <>
      <ClaimValue claim={claim} />
      <span className="d-flex flex-wrap align-items-center gap-2"><StatusBadge status={claim.verificationStatus} /><small>{facts.join(' · ')}</small></span>
    </>
  );
}

// The decision on one open conflict (PUT evidence/conflict/resolve/). It cannot be undone, so nothing is chosen in advance and a
// reason is required. A 409 means it was already decided; with no answer at all the decision may be saved, so the form offers a
// reload instead of sending it again.
export default function ConflictDecisionForm({ conflict, claims, onDecided, onCancel, onReload }) {
  const { register, handleSubmit, setError, formState: { errors } } = useForm({ resolver: yupResolver(decisionSchema), defaultValues: { choice: null, note: '' } });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const sending = useRef(false); // clicks can arrive faster than the button is disabled

  const save = async (values) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      onDecided(await resolveConflict(decisionOf(conflict.conflictId, values)));
    } catch (error) {
      sending.current = false;
      setBusy(false);
      setFailure(error);
      Object.entries(SHOWN_BY_FIELD).forEach(([server, field]) => {
        if (error.fieldErrors?.[server]) setError(field, { message: error.fieldErrors[server].join(' ') });
      });
    }
  };

  const unsure = failure && (failure.status === 0 || failure.status >= 500);
  const stale = failure?.status === 409 || failure?.status === 404;
  const elsewhere = Object.entries(failure?.fieldErrors || {}).filter(([name]) => !SHOWN_BY_FIELD[name]).flatMap(([, messages]) => messages);
  const labelled = `conflictLegend${conflict.conflictId}`;

  return (
    <form className="conflict-form border rounded bg-white p-2 mt-2" id="conflictForm" noValidate onSubmit={handleSubmit(save)} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onCancel(); }}>
      <fieldset disabled={busy} aria-describedby={errors.choice ? 'conflictChoiceError' : undefined}>
        <legend className="small fw-bold mb-1" id={labelled}>Which value is right?</legend>
        {claims.map((claim) => (
          <div className="form-check mb-2" key={claim.claimId} data-choice={claim.claimId}>
            <input type="radio" className="form-check-input" id={`conflictClaim${claim.claimId}`} value={String(claim.claimId)} {...register('choice')} />
            <label className="form-check-label d-block" htmlFor={`conflictClaim${claim.claimId}`}><Choice claim={claim} /></label>
            <ClaimSource claim={claim} />
          </div>
        ))}
        <div className="form-check mb-1">
          <input type="radio" className="form-check-input" id="conflictUnresolved" value={UNRESOLVED} {...register('choice')} />
          <label className="form-check-label" htmlFor="conflictUnresolved">None of these: leave the conflict unresolved</label>
        </div>
      </fieldset>
      {errors.choice && <div className="text-danger small" role="alert" id="conflictChoiceError">{errors.choice.message}</div>}
      <label className="form-label small mt-2 mb-1" htmlFor="conflictNote">Why? * (saved with your decision)</label>
      <textarea className={`form-control form-control-sm${errors.note ? ' is-invalid' : ''}`} id="conflictNote" rows={2} readOnly={busy} aria-invalid={Boolean(errors.note)} {...register('note')} />
      {errors.note && <div className="invalid-feedback" role="alert" id="conflictNoteError">{errors.note.message}</div>}
      <p className="small text-secondary mt-2 mb-0" id="conflictWarning">This cannot be undone: a decided conflict cannot be reopened. Every value stays listed in the evidence.</p>
      <ApiErrorAlert error={failure && { message: failure.message, errors: [...(failure.errors || []), ...elsewhere] }} />
      {unsure && <p className="small text-secondary mt-2 mb-0" id="conflictMaybe">The decision may already be saved. Reload to check before deciding again.</p>}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {(stale || unsure)
          ? <button type="button" className="btn btn-sm btn-outline-brand" id="conflictReload" onClick={onReload}>Reload the conflicts</button>
          : <button type="submit" className="btn btn-sm btn-brand text-white" id="conflictSave" disabled={busy}>{busy ? 'Saving…' : 'Save decision'}</button>}
        <button type="button" className="btn btn-sm btn-light" id="conflictCancel" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
