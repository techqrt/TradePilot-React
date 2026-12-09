import { useRef, useState } from 'react';
import { verifyClaim } from '../api/evidence.js';
import { NOTE_MAX, noteLength, noteProblem } from '../format/claimVerify.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// "I checked this claim against the page it cites" (POST evidence/claim/verify/). The note is required. It adds a new, VERIFIED claim and
// replaces the old one in the list (the old one stays in the history), and cannot be undone. A 409 or 404 means the claim changed or is not
// allowed: the server's words are shown and the form offers a reload. With no answer at all the confirmation may be saved, so the form
// offers a reload instead of sending it again.
export default function ClaimVerifyForm({ claim, onDone, onCancel, onReload }) {
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const sending = useRef(false); // clicks can arrive faster than the button is disabled

  const save = async (event) => {
    event.preventDefault();
    if (sending.current) return;
    const message = noteProblem(note);
    setProblem(message);
    if (message) return;
    sending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      onDone(await verifyClaim({ claimId: claim.claimId, note: note.trim() }));
    } catch (error) {
      sending.current = false;
      setBusy(false);
      if (error.fieldErrors?.note) setProblem(error.fieldErrors.note.join(' '));
      setFailure(error);
    }
  };

  const unsure = failure && (failure.status === 0 || failure.status >= 500);
  const stale = failure?.status === 409 || failure?.status === 404 || failure?.status === 403;
  const elsewhere = Object.entries(failure?.fieldErrors || {}).filter(([name]) => name !== 'note').flatMap(([, messages]) => messages);

  return (
    <form className="claim-verify-form border rounded bg-white p-2 mt-2" id="claimVerifyForm" noValidate onSubmit={save} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onCancel(); }}>
      <label className="form-label small mb-1" htmlFor="claimVerifyNote">What did you check against the cited page? * (saved with the confirmation)</label>
      <textarea className={`form-control form-control-sm${problem ? ' is-invalid' : ''}`} id="claimVerifyNote" rows={2} readOnly={busy} aria-invalid={Boolean(problem)} value={note} onChange={(event) => setNote(event.target.value)} />
      {problem && <div className="invalid-feedback d-block" role="alert" id="claimVerifyNoteError">{problem}</div>}
      <div className="small text-secondary text-end" id="claimVerifyCount">{noteLength(note).toLocaleString()} / {NOTE_MAX.toLocaleString()}</div>
      <p className="small text-secondary mb-0" id="claimVerifyWarning">This records the value as verified by you and replaces this entry in the list (it stays in the history). It cannot be undone. A field that needs two kinds of source stays unverified until two different kinds are confirmed.</p>
      <ApiErrorAlert error={failure && { message: failure.message, errors: [...(failure.errors || []), ...elsewhere] }} />
      {unsure && <p className="small text-secondary mt-2 mb-0" id="claimVerifyMaybe">The confirmation may already be saved. Reload to check before confirming again.</p>}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {(stale || unsure)
          ? <button type="button" className="btn btn-sm btn-outline-brand" id="claimVerifyReload" onClick={onReload}>Reload the evidence</button>
          : <button type="submit" className="btn btn-sm btn-brand text-white" id="claimVerifySave" disabled={busy}>{busy ? 'Saving…' : 'Confirm this value'}</button>}
        <button type="button" className="btn btn-sm btn-light" id="claimVerifyCancel" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
