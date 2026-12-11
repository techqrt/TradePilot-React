import { useEffect, useState } from 'react';
import axios from 'axios';
import { fetchActionNotes } from '../api/notes.js';
import { dateTimeLabel, pick } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { NOTE_TYPE } from '../format/timeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import ContactNoteForm from './ContactNoteForm.jsx';
import LoadingState from './LoadingState.jsx';
import LongText from './LongText.jsx';
import StatusBadge from './StatusBadge.jsx';

// "Notes on this follow-up" on the follow-up page: the notes tied to it (GET notes-actions/note/get_all/?action_id=, newest first, at most
// 100) and "Add note", which writes a note tied to it (POST note/create/ with action_id), about the follow-up's contact or the company.
// Every signed-in person may add one. Editing and deleting stay in the timelines (they cannot show the link: the history has no actionId).
export default function FollowupNotes({ action }) {
  const [state, setState] = useState({ rows: null, total: 0, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ rows: null, total: 0, error: null });
    fetchActionNotes(action.actionId, { signal: controller.signal })
      .then((page) => setState({ rows: page.data, total: page.totalCount, error: null }))
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ rows: null, total: 0, error }); });
    return () => controller.abort();
  }, [action.actionId, reloadKey]);

  const { rows, total, error } = state;
  return (
    <div className="card p-3 mb-3" id="followupNotes">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div className="panel-title mb-0">Notes on this follow-up</div>
        <button type="button" className="btn btn-sm btn-outline-brand" id="followupAddNote" disabled={adding} onClick={() => { setAdded(false); setAdding(true); }}>Add note</button>
      </div>
      {added && <div className="alert alert-success small mt-3 mb-0" role="status" id="followupNoteAdded">Note added.</div>}
      {adding && (
        <ContactNoteForm companyId={action.companyId} action={action}
          onSaved={() => { setAdding(false); setAdded(true); setReloadKey((key) => key + 1); }}
          onCancel={() => setAdding(false)} />
      )}
      {error && <div className="mt-3"><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="followupNotesRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>}
      {!error && !rows && <LoadingState label="Loading notes…" />}
      {rows && rows.length === 0 && <p className="small text-secondary mt-2 mb-0" id="followupNotesEmpty">No note is tied to this follow-up yet.</p>}
      {rows && rows.length > 0 && (
        <ol className="list-unstyled mt-3 mb-0" id="followupNotesList">
          {rows.map((note) => (
            <li key={note.noteId} className="border-top pt-2 mb-2" data-action-note={note.noteId}>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <b className="small">{pick(NOTE_TYPE, note.noteType)}</b>
                <StatusBadge status={note.verificationStatus} />
                {note.parentNoteId && <span className="pill pill-grey">Reply</span>}
              </div>
              <LongText content={note.content} what="note" textClass="timeline-text" buttonClass="timeline-more" />
              <small className="text-secondary">{[dateTimeLabel(note.createdAt) || UNKNOWN, `by ${note.createdByName || UNKNOWN}`, note.contactName ? `about ${note.contactName}` : 'about the company'].join(' · ')}</small>
            </li>
          ))}
          {total > rows.length && <li className="small text-secondary">Only the newest {rows.length} of {total.toLocaleString()} notes are shown.</li>}
        </ol>
      )}
    </div>
  );
}
