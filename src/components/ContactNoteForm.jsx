import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { createNote } from '../api/notes.js';
import { NOTE_MAX, NOTE_SERVER_FIELDS, SUMMARY_TYPES, characters, noteSchema } from '../format/noteForm.js';
import { NOTE_TYPE } from '../format/timeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// The "Add note" form in the contact's history card (POST notes-actions/note/create/). A note is an internal record: nothing is sent
// to the contact.
export default function ContactNoteForm({ companyId, contactId, onSaved, onCancel }) {
  const [formError, setFormError] = useState(null);
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(noteSchema),
    defaultValues: { noteType: 'GENERAL', content: '', conflicting: false },
  });
  // The server accepts identical notes, and clicks can arrive faster than the button is disabled, so only one submit runs at a time.
  const sending = useRef(false);
  const length = characters(watch('content'));
  const type = watch('noteType');
  // The contact or its company disappeared while the note was being written.
  const gone = Boolean(formError && (formError.fieldErrors?.contact_id || formError.fieldErrors?.company_id || formError.status === 404));

  const onSubmit = async (values) => {
    setFormError(null);
    try {
      onSaved(await createNote({ companyId, contactId, content: values.content.trim(), noteType: values.noteType, conflicting: values.conflicting }));
    } catch (error) {
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => NOTE_SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(NOTE_SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (shown.length === 0) setFormError(error);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    try { await handleSubmit(onSubmit)(); } finally { sending.current = false; }
  };

  return (
    <form className="note-form border rounded p-3 mt-3" id="noteForm" noValidate onSubmit={submit}>
      <div className="row g-2">
        <div className="col-md-4">
          <label className="form-label" htmlFor="noteType">Type</label>
          <select className={`form-select form-select-sm${errors.noteType ? ' is-invalid' : ''}`} id="noteType" disabled={isSubmitting} {...register('noteType')}>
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
      <p className="small text-secondary mt-2 mb-2" id="noteHelp">Notes are internal and are not sent to anyone. This app cannot edit or delete a note yet, so check it before saving.</p>
      {gone && <div className="alert alert-warning small mb-2" role="alert" id="noteGone">This contact was not found, so the note was not saved. It may have been deleted. Copy your text before leaving the page.</div>}
      {!gone && <ApiErrorAlert error={formError} />}
      {formError?.status === 0 && <p className="small text-secondary mt-2 mb-2" id="noteMaybeSaved">The note may already be saved: check the timeline before saving it again.</p>}
      <div className="d-flex gap-2 mt-2">
        <button type="submit" className="btn btn-sm btn-brand text-white" id="noteSave" disabled={isSubmitting || gone}>{isSubmitting ? 'Saving…' : 'Save note'}</button>
        <button type="button" className="btn btn-sm btn-light" id="noteCancel" disabled={isSubmitting} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
