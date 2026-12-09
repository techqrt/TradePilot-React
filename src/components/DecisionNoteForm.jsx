import { useRef, useState } from 'react';
import { NOTE_MAX, noteLength, noteProblem } from '../format/claimVerify.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// A small form for an action that needs a written reason: the person gives a note (required, 1 to 5,000 characters) and `run(note)` sends it.
// One request however fast the clicks come. A 409, 404 or 403 shows the server's words and offers only a reload; a 5xx or no answer says it may
// already be saved and offers only a reload, so nothing is sent twice. Used for closing and reopening a gap and for reopening a conflict.
export default function DecisionNoteForm({ idPrefix, label, confirmLabel, warning, run, onDone, onCancel, onReload }) {
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const sending = useRef(false);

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
      onDone(await run(note.trim()));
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
    <form className="border rounded bg-white p-2 mt-2 decision-note-form" id={`${idPrefix}Form`} noValidate onSubmit={save} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onCancel(); }}>
      <label className="form-label small mb-1" htmlFor={`${idPrefix}Note`}>{label}</label>
      <textarea className={`form-control form-control-sm${problem ? ' is-invalid' : ''}`} id={`${idPrefix}Note`} rows={2} readOnly={busy} aria-invalid={Boolean(problem)} value={note} onChange={(event) => setNote(event.target.value)} />
      {problem && <div className="invalid-feedback d-block" role="alert" id={`${idPrefix}NoteError`}>{problem}</div>}
      <div className="small text-secondary text-end" id={`${idPrefix}Count`}>{noteLength(note).toLocaleString()} / {NOTE_MAX.toLocaleString()}</div>
      {warning && <p className="small text-secondary mb-0" id={`${idPrefix}Warning`}>{warning}</p>}
      <ApiErrorAlert error={failure && { message: failure.message, errors: [...(failure.errors || []), ...elsewhere] }} />
      {unsure && <p className="small text-secondary mt-2 mb-0" id={`${idPrefix}Maybe`}>It may already be saved. Reload to check before trying again.</p>}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {(stale || unsure)
          ? <button type="button" className="btn btn-sm btn-outline-brand" id={`${idPrefix}Reload`} onClick={onReload}>Reload</button>
          : <button type="submit" className="btn btn-sm btn-brand text-white" id={`${idPrefix}Save`} disabled={busy}>{busy ? 'Saving…' : confirmLabel}</button>}
        <button type="button" className="btn btn-sm btn-light" id={`${idPrefix}Cancel`} disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
