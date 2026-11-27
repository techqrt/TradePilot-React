import { useRef, useState } from 'react';
import { deleteNote } from '../api/notes.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// The confirmation before a note is deleted (DELETE notes-actions/note/delete/). "Delete" sends nothing: only "Yes, delete" does.
// A 409 means the note has replies (the history does not say so beforehand); a 404 means it is already gone.
export default function NoteDeleteConfirm({ noteId, onDeleted, onKeep, onReload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const sending = useRef(false); // clicks can arrive faster than the button is disabled
  const gone = error?.status === 404;
  const replied = error?.status === 409;

  const remove = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await deleteNote(noteId);
      onDeleted();
    } catch (failure) {
      sending.current = false;
      setError(failure);
      setBusy(false);
    }
  };

  return (
    <div className="note-delete border border-danger rounded p-2 mt-2" id="noteDeleteConfirm" role="alertdialog" aria-labelledby="noteDeleteHeading" aria-describedby="noteDeleteHelp" onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onKeep(); }}>
      <div className="small fw-bold text-danger" id="noteDeleteHeading">Delete this note?</div>
      <p className="small text-secondary mb-2" id="noteDeleteHelp">It leaves the timeline and the company’s engagement summary, and cannot be brought back from this app. The server keeps it for its audit trail.</p>
      {replied && <div className="alert alert-warning small mb-2" role="alert" id="noteDeleteReplies">This note has replies, so it cannot be deleted yet. Each reply has to be deleted first, by the person who wrote it.</div>}
      {gone && <div className="alert alert-warning small mb-2" role="alert" id="noteDeleteGone">This note is already gone: it was deleted, or its company was.</div>}
      {error && !gone && !replied && <ApiErrorAlert error={error} />}
      {error?.status === 0 && <p className="small text-secondary mt-2 mb-2" id="noteDeleteMaybe">The note may already be deleted: reload the timeline to check.</p>}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {(gone || error?.status === 0) && <button type="button" className="btn btn-sm btn-outline-brand" id="noteDeleteReload" onClick={onReload}>Reload the timeline</button>}
        {!gone && !replied && <button type="button" className="btn btn-sm btn-danger" id="noteDeleteYes" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Yes, delete'}</button>}
        {!gone && <button type="button" className="btn btn-sm btn-light" id="noteDeleteKeep" autoFocus disabled={busy} onClick={onKeep}>Keep it</button>}
      </div>
    </div>
  );
}
