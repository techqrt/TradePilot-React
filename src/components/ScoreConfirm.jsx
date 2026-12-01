import { useRef, useState } from 'react';
import { createScore } from '../api/scoring.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// The confirmation before a company is scored (POST scoring/score/create/). A score is permanent, so "Score this company" sends
// nothing: only "Yes, score it" does, once.
export default function ScoreConfirm({ companyId, onScored, onCancel, onCheck }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // clicks can arrive faster than the button is disabled

  const submit = async (event) => {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setError(null);
    setBusy(true);
    try {
      onScored(await createScore(companyId));
    } catch (failure) {
      sending.current = false;
      setError(failure);
      setBusy(false);
    }
  };

  // The server's only conflict here: no scoring setup has been approved.
  const noSetup = error?.status === 409 && /no scoring config is active/i.test(error.errors.join(' '));
  // No answer at all, or a server fault: the score may have been saved, and a second one could not be removed.
  const unsure = error?.status === 0 || error?.status >= 500;

  return (
    <form className="border border-primary-subtle rounded p-3 mt-3" id="scoreConfirm" onSubmit={submit} noValidate>
      <div className="small fw-bold">Score this company?</div>
      <p className="small text-secondary mb-0" id="scoreWarning">The server calculates a score from what the profile holds now and keeps it for good: a score cannot be edited or deleted.</p>
      {noSetup
        ? <div className="alert alert-warning small mt-2 mb-0" role="alert" id="scoreNoSetup">Nothing was saved. No scoring setup is active yet: an admin has to approve one before a company can be scored.</div>
        : <ApiErrorAlert error={error} />}
      {unsure && <p className="small text-secondary mt-2 mb-0" id="scoreMaybe">The score may already have been saved. Check before scoring again.</p>}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {unsure && <button type="button" className="btn btn-sm btn-outline-brand" id="scoreCheck" onClick={onCheck}>Check</button>}
        {!unsure && !noSetup && <button type="submit" className="btn btn-sm btn-brand text-white" id="scoreYes" disabled={busy}>{busy ? 'Scoring…' : 'Yes, score it'}</button>}
        <button type="button" className="btn btn-sm btn-light" id="scoreCancel" disabled={busy} onClick={onCancel}>{noSetup || unsure ? 'Close' : 'Cancel'}</button>
      </div>
    </form>
  );
}
