import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { createNote, updateNote } from '../api/notes.js';
import { isStale, withExpected } from '../api/stale.js';
import { NOTE_MAX, NOTE_SERVER_FIELDS, SUMMARY_TYPES, changesOf, characters, noteSchema, valuesOf } from '../format/noteForm.js';
import { UNKNOWN } from '../format/company.js';
import { NOTE_TYPE } from '../format/timeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import StaleNotice from './StaleNotice.jsx';

// The note form in a history card: "Add note" (POST notes-actions/note/create/), or, when `note` is given, editing that history entry
// (PUT notes-actions/note/update/; the contact a note is about is never changed here). A note is an internal record: nothing is sent to
// anyone. On the company's history (`contacts` given: the company's contacts, null while loading, false if they could not be read) a new
// note is about the company unless one of its contacts is chosen under "About".
// With `parent` (a top-level timeline note) it writes a REPLY to it, about the same contact as the note (or the company if it has none).
// With `action` (a follow-up) it writes a note TIED to that follow-up, about the follow-up's contact (or the company if it has none).
export default function ContactNoteForm({ companyId, contactId, contacts, parent = null, action = null, note = null, onSaved, onCancel, onReload }) {
  const choosing = !note && !parent && !action && contacts !== undefined;
  const [about, setAbout] = useState('');
  const [formError, setFormError] = useState(null);
  const [stale, setStale] = useState(false);
  const unknownType = note && note.noteType && !Object.hasOwn(NOTE_TYPE, note.noteType) ? note.noteType : null;
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(noteSchema(unknownType)),
    defaultValues: valuesOf(note),
  });
  // The server accepts identical notes, and clicks can arrive faster than the button is disabled, so only one submit runs at a time.
  const sending = useRef(false);
  const length = characters(watch('content'));
  const type = watch('noteType');
  const unchanged = Boolean(note) && Object.keys(changesOf(note, { noteType: type, content: watch('content'), conflicting: watch('conflicting') })).length === 0;
  // What is being written to disappeared meanwhile: the note itself, or the contact or company of a new one.
  const gone = Boolean(formError && (formError.fieldErrors?.contact_id || formError.fieldErrors?.company_id || formError.fieldErrors?.parent_note_id || formError.fieldErrors?.action_id || formError.status === 404));

  const onSubmit = async (values) => {
    setFormError(null);
    try {
      if (note) {
        const changes = changesOf(note, values);
        if (Object.keys(changes).length === 0) return;
        onSaved(await updateNote(withExpected({ note_id: note.id, ...changes }, note)));
      } else {
        const target = parent ? parent.contactId : action ? action.contactId : choosing ? about : contactId;
        onSaved(await createNote({ companyId, contactId: target, content: values.content.trim(), noteType: values.noteType, conflicting: values.conflicting, parentNoteId: parent?.id, actionId: action?.actionId }));
      }
    } catch (error) {
      if (isStale(error)) { setStale(true); return; }
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => NOTE_SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(NOTE_SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (shown.length === 0) setFormError(error);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (sending.current || unchanged) return;
    sending.current = true;
    try { await handleSubmit(onSubmit)(); } finally { sending.current = false; }
  };

  return (
    <form className="note-form border rounded p-3 mt-3" id={parent ? 'replyForm' : 'noteForm'} noValidate onSubmit={submit}>
      {action && <div className="small fw-bold mb-2" id="actionNoteHeading">Note on this follow-up{action.contactName ? ` (about ${action.contactName})` : ' (about the company)'}</div>}
      {parent && <div className="small fw-bold mb-2" id="replyHeading">Reply to this note{parent.contactName ? ` (about ${parent.contactName})` : ''}</div>}
      <div className="row g-2">
        {choosing && (
          <div className="col-md-8">
            <label className="form-label" htmlFor="noteAbout">About</label>
            <select className="form-select form-select-sm" id="noteAbout" value={about} disabled={isSubmitting || !Array.isArray(contacts)} onChange={(event) => setAbout(event.target.value)}>
              <option value="">The company (no particular contact)</option>
              {Array.isArray(contacts) && contacts.map((person) => <option key={person.contactId} value={person.contactId}>{person.fullName || `Contact #${person.contactId}`}{person.doNotContact === true ? ' (Do not contact)' : ''}</option>)}
            </select>
            {contacts === null && <div className="form-text">Loading the company’s contacts…</div>}
            {contacts === false && <div className="form-text" id="noteAboutFailed">The contacts could not be read, so this note will be about the company.</div>}
          </div>
        )}
        <div className="col-md-4">
          <label className="form-label" htmlFor="noteType">Type</label>
          <select className={`form-select form-select-sm${errors.noteType ? ' is-invalid' : ''}`} id="noteType" disabled={isSubmitting} {...register('noteType')}>
            {unknownType && <option value={unknownType}>{UNKNOWN} (keep)</option>}
            {Object.entries(NOTE_TYPE).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
          {errors.noteType && <div className="invalid-feedback">{errors.noteType.message}</div>}
          {SUMMARY_TYPES.has(type) && <div className="form-text" id="noteSummaryHint">The newest note of this type appears in the company’s engagement summary.</div>}
        </div>
        <div className="col-12">
          <label className="form-label" htmlFor="noteContent">Note *</label>
          {/* Read-only (not disabled) while saving, so the text stays part of the form and cannot be lost. */}
          <textarea className={`form-control form-control-sm${errors.content ? ' is-invalid' : ''}`} id="noteContent" rows={5} autoFocus readOnly={isSubmitting} aria-describedby="noteHelp" {...register('content')} />
          <div className="d-flex justify-content-between gap-2">
            <div>{errors.content && <div className="text-danger small" role="alert" id="noteContentError">{errors.content.message}</div>}</div>
            <div className={`form-text ${length > NOTE_MAX ? 'text-danger' : ''}`} id="noteCount">{length.toLocaleString()} / {NOTE_MAX.toLocaleString()}</div>
          </div>
        </div>
        <div className="col-12">
          <div className="form-check">
            <input type="checkbox" className="form-check-input" id="noteConflicting" disabled={isSubmitting} {...register('conflicting')} />
            <label className="form-check-label small" htmlFor="noteConflicting">It contradicts something we already know (marked “Conflicting”)</label>
          </div>
          {errors.conflicting && <div className="text-danger small" role="alert">{errors.conflicting.message}</div>}
        </div>
      </div>
      <p className="small text-secondary mt-2 mb-2" id="noteHelp">
        {note ? 'Saving replaces the note; this app cannot show the earlier version.' : action ? 'Notes are internal and are not sent to anyone. The note also appears in the contact’s and the company’s timeline, where you can edit or delete your own notes.' : parent ? 'Replies are internal and are not sent to anyone. Replies go one level deep. You can edit or delete your own reply later.' : 'Notes are internal and are not sent to anyone. You can edit or delete your own notes later.'}
      </p>
      {gone && (
        <div className="alert alert-warning small mb-2" role="alert" id="noteGone">
          {note ? 'This note was not found, so the change was not saved. It may have been deleted.' : parent ? 'The note or its contact was not found, so the reply was not saved. It may have been deleted.' : action ? 'The follow-up or its contact was not found, so the note was not saved. It may have been deleted.' : choosing ? 'The company or the chosen contact was not found, so the note was not saved. It may have been deleted.' : 'This contact was not found, so the note was not saved. It may have been deleted.'} Copy your text before leaving the page.
          {note && <button type="button" className="btn btn-sm btn-outline-brand d-block mt-2" id="noteReload" onClick={onReload}>Reload the timeline</button>}
        </div>
      )}
      {stale && <StaleNotice onReload={onReload} />}
      {!gone && <ApiErrorAlert error={formError} />}
      {formError?.status === 0 && <p className="small text-secondary mt-2 mb-2" id="noteMaybeSaved">{note ? 'The change may already be saved: reload the page to check.' : 'The note may already be saved: check the timeline before saving it again.'}</p>}
      <div className="d-flex gap-2 mt-2">
        <button type="submit" className="btn btn-sm btn-brand text-white" id="noteSave" disabled={isSubmitting || gone || unchanged || stale} title={unchanged ? 'Nothing has changed' : undefined}>{isSubmitting ? 'Saving…' : note ? 'Save changes' : parent ? 'Save reply' : 'Save note'}</button>
        <button type="button" className="btn btn-sm btn-light" id="noteCancel" disabled={isSubmitting} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
