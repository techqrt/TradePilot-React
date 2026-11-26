import { useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteAction } from '../api/actions.js';
import { pick, ACTION_STATUS } from '../format/action.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// The confirmation before a delete (DELETE notes-actions/action/delete/). Nothing is deleted by one click on "Delete": this step names the
// follow-up, says what will happen, and only "Yes, delete" sends the request. A 404 means it is already gone (someone else deleted it).
export default function FollowupDeleteConfirm({ action, onDeleted, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const gone = error?.status === 404;

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAction(action.actionId);
      onDeleted();
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  };

  return (
    <div className="card form-card mt-3 mb-3 border-danger" id="followupDeleteConfirm" role="alertdialog" aria-labelledby="followupDeleteHeading">
      <div className="section-title text-danger" id="followupDeleteHeading">Delete this follow-up?</div>
      <p className="mb-2"><b>{action.title}</b> <span className="text-secondary">({pick(ACTION_STATUS, action.status)})</span></p>
      <p className="small text-secondary mb-3">It disappears from the Follow-ups list, the sidebar count and every other screen. The server keeps the record for its audit trail, but it cannot be brought back from here.</p>
      {error && !gone && <ApiErrorAlert error={error} />}
      {gone && <div className="alert alert-warning small mb-3" role="alert" id="followupDeleteGone">This follow-up is already gone: it was deleted or deactivated by someone else. <Link to="/followups">Back to follow-ups</Link></div>}
      <div className="form-actions">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={busy}>Keep it</button>
        <button type="button" className="btn btn-danger" id="followupDeleteYes" onClick={remove} disabled={busy || gone}>{busy ? 'Deleting…' : 'Yes, delete'}</button>
      </div>
    </div>
  );
}
