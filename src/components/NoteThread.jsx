import { useEffect, useState } from 'react';
import axios from 'axios';
import { fetchReplies } from '../api/notes.js';
import { dateTimeLabel, pick } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { NOTE_TYPE } from '../format/timeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import LongText from './LongText.jsx';
import StatusBadge from './StatusBadge.jsx';

// "Show N replies" under a top-level note: the replies in order (GET notes-actions/note/get_all/?parent_note_id=), read when opened.
// Read-only here: each reply is also its own timeline entry, where its author can edit or delete it.
export default function NoteThread({ noteId, count }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ rows: null, total: 0, error: null });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setState({ rows: null, total: 0, error: null });
    fetchReplies(noteId, { signal: controller.signal })
      .then((page) => setState({ rows: page.data, total: page.totalCount, error: null }))
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ rows: null, total: 0, error }); });
    return () => controller.abort();
  }, [open, noteId, retry]);

  return (
    <div className="note-thread" data-thread={noteId}>
      <button type="button" className="btn btn-link btn-sm p-0" aria-expanded={open} data-thread-toggle={noteId} onClick={() => setOpen((was) => !was)}>
        {open ? 'Hide replies' : `Show ${count === 1 ? 'the reply' : `${count.toLocaleString()} replies`}`}
      </button>
      {open && state.error && <div className="mt-2"><ApiErrorAlert error={state.error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" data-thread-retry={noteId} onClick={() => setRetry((key) => key + 1)}>Try again</button></div>}
      {open && !state.error && !state.rows && <LoadingState label="Loading replies…" />}
      {open && state.rows && state.rows.length === 0 && <p className="small text-secondary mb-0 mt-1">The replies were removed.</p>}
      {open && state.rows && state.rows.length > 0 && (
        <ol className="list-unstyled border-start ps-3 mt-2 mb-0" data-thread-list={noteId}>
          {state.rows.map((reply) => (
            <li key={reply.noteId} className="mb-2" data-reply-id={reply.noteId}>
              <div className="d-flex flex-wrap align-items-center gap-2"><b className="small">{pick(NOTE_TYPE, reply.noteType)}</b><StatusBadge status={reply.verificationStatus} /></div>
              <LongText content={reply.content} what="reply" textClass="timeline-text" buttonClass="timeline-more" />
              <small className="text-secondary">{[dateTimeLabel(reply.createdAt) || UNKNOWN, `by ${reply.createdByName || UNKNOWN}`, reply.contactName && `about ${reply.contactName}`].filter(Boolean).join(' · ')}</small>
            </li>
          ))}
          {state.total > state.rows.length && <li className="small text-secondary">Only the first {state.rows.length} of {state.total.toLocaleString()} replies are shown.</li>}
        </ol>
      )}
    </div>
  );
}
