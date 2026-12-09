import { useEffect, useState } from 'react';
import axios from 'axios';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { updateAction } from '../api/actions.js';
import { isStale, withExpected } from '../api/stale.js';
import { fetchContacts } from '../api/contacts.js';
import { useSession } from '../auth/session.js';
import UserOptions from './UserOptions.jsx';
import useUsers from '../hooks/useUsers.js';
import { ACTION_CHANNEL, ACTION_OUTCOME, ACTION_PRIORITY, ACTION_STATUS, ACTION_TYPE, pick } from '../format/action.js';
import { SENTIMENT } from '../format/actionForm.js';
import { EDIT_SERVER_FIELDS, changesOf, editSchema, needsDue, valuesOf } from '../format/actionEdit.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import StaleNotice from './StaleNotice.jsx';
import { Field } from './CompanyFormParts.jsx';

const options = (map) => Object.entries(map).map(([value, label]) => <option key={value} value={value}>{label}</option>);

// Edit follow-up, bound to PUT notes-actions/action/update/. The status changes only through "Change status" and the company cannot change.
export default function FollowupEditForm({ action, onSaved, onCancel, onReload }) {
  const { user } = useSession();
  const users = useUsers();
  const [formError, setFormError] = useState(null);
  const [stale, setStale] = useState(false);
  const [contacts, setContacts] = useState({ loading: true, error: null, rows: [] });
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({ resolver: yupResolver(editSchema(action.status)), defaultValues: valuesOf(action) });
  const values = watch();
  const pending = changesOf(values, action, user?.userId);
  // Something the screen refuses to send (a blank title, a cleared due time on an open follow-up, a removed outcome on a done one) is not a "change",
  // but it must still enable Save so the message appears instead of a silent dead button.
  const problem = (values.title || '').trim() === '' || (needsDue(action.status) && !values.dueAt) || (action.status === 'DONE' && !values.outcome);
  const changed = Object.keys(pending).length > 0 || problem;

  useEffect(() => {
    const controller = new AbortController();
    fetchContacts({ companyId: action.companyId, limit: 100, sortBy: 'fullName', sortOrder: 'asc' }, { signal: controller.signal })
      .then((result) => setContacts({ loading: false, error: null, rows: result.data || [] }))
      .catch((failure) => { if (!axios.isCancel(failure)) setContacts({ loading: false, error: failure, rows: [] }); });
    return () => controller.abort();
  }, [action.companyId]);

  const currentRow = contacts.rows.find((row) => row.contactId === action.contactId);
  const chosen = contacts.rows.find((row) => String(row.contactId) === String(values.contactId));
  const contactChanged = String(values.contactId || '') !== (action.contactId ? String(action.contactId) : '');
  // The server does not refuse a Do-not-contact contact, so switching a live follow-up to one is blocked here. An existing one only warns.
  const blocked = Boolean(chosen?.doNotContact) && contactChanged && action.status !== 'DONE';
  const existingDnc = Boolean(chosen?.doNotContact) && !contactChanged && action.status !== 'DONE';
  const leavingQuotation = action.actionType === 'SEND_QUOTATION' && values.actionType !== 'SEND_QUOTATION' && (action.quotationValue !== null || action.quotationCurrency);
  const myName = user?.name || user?.email || `User #${user?.userId}`;
  const keepsAssignee = Boolean(action.assignedToId);
  const canUnassign = keepsAssignee && (action.status === 'DRAFT' || action.status === 'CANCELLED');

  const onSubmit = async (submitted) => {
    setFormError(null);
    if (blocked) return;
    const changes = changesOf(submitted, action, user.userId);
    if (Object.keys(changes).length === 0) return;
    try {
      onSaved(await updateAction(withExpected({ action_id: action.actionId, ...changes }, action)));
    } catch (error) {
      if (isStale(error)) { setStale(true); return; }
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => EDIT_SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(EDIT_SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      // An error on a field that is not on screen would be invisible, so then the server's text goes into the form itself.
      const onScreen = new Set(['actionType', 'title', 'channel', 'priority', 'subject', 'message', 'contactId', 'dueAt', 'assignee',
        ...(action.status === 'DONE' ? ['outcome', 'responseSentiment', 'outcomeNote'] : []), ...(values.actionType === 'SEND_QUOTATION' ? ['quotationValue', 'quotationCurrency'] : [])]);
      if (!shown.some(([field]) => onScreen.has(EDIT_SERVER_FIELDS[field]))) {
        const text = shown.flatMap(([, messages]) => messages).join(' ');
        setFormError(text ? { ...error, message: text, errors: [] } : error);
      }
    }
  };
  const invalid = (name, base = 'form-control') => `${base}${errors[name] ? ' is-invalid' : ''}`;

  return (
    <form className="card form-card mt-3 mb-3" id="followupEditForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <div className="section-title">Edit follow-up</div>
      <p className="small text-secondary mb-3">Status: <b>{pick(ACTION_STATUS, action.status)}</b> (use "Change status" to move it) · Company: <b>{action.companyName}</b> (cannot be changed).</p>
      <div className="row g-3">
        <Field id="followupEditTitle" label="Title *" className="col-12" error={errors.title}>
          <input id="followupEditTitle" className={invalid('title')} autoComplete="off" aria-invalid={Boolean(errors.title)} {...register('title')} />
        </Field>
        <Field id="followupEditType" label="Type *" className="col-md-4" error={errors.actionType}>
          <select id="followupEditType" className={invalid('actionType', 'form-select')} {...register('actionType')}>{options(ACTION_TYPE)}</select>
        </Field>
        <Field id="followupEditChannel" label="Channel" className="col-md-4" error={errors.channel} hint="Clearing it lets the server choose from the type.">
          <select id="followupEditChannel" className={invalid('channel', 'form-select')} {...register('channel')}><option value="">Not set</option>{options(ACTION_CHANNEL)}</select>
        </Field>
        <Field id="followupEditPriority" label="Priority" className="col-md-4" error={errors.priority}>
          <select id="followupEditPriority" className={invalid('priority', 'form-select')} {...register('priority')}>{options(ACTION_PRIORITY)}</select>
        </Field>
        <Field id="followupEditContact" label="Contact" className="col-md-6" error={errors.contactId}
          hint={contacts.error ? `Could not load the contacts. ${contacts.error.message}` : contacts.loading ? 'Loading contacts…' : undefined}>
          <select id="followupEditContact" className={invalid('contactId', 'form-select')} {...register('contactId')}>
            <option value="">No contact (the company as a whole)</option>
            {/* The current contact is ALWAYS the same first option, so the prefilled choice survives while the list loads (a swapped option would drop the selection). */}
            {action.contactId && <option key={`current-${action.contactId}`} value={String(action.contactId)}>{currentRow ? `${currentRow.fullName}${currentRow.jobTitle ? ` · ${currentRow.jobTitle}` : ''}${currentRow.doNotContact ? ' (Do not contact)' : ''}` : (action.contactName || `Contact #${action.contactId}`)}</option>}
            {contacts.rows.filter((row) => row.contactId !== action.contactId).map((row) => <option key={row.contactId} value={String(row.contactId)}>{row.fullName}{row.jobTitle ? ` · ${row.jobTitle}` : ''}{row.doNotContact ? ' (Do not contact)' : ''}</option>)}
          </select>
        </Field>
        <Field id="followupEditDue" label={action.status === 'OPEN' || action.status === 'IN_PROGRESS' ? 'Due *' : 'Due'} className="col-md-3" error={errors.dueAt}
          hint={action.status === 'OPEN' || action.status === 'IN_PROGRESS' ? 'Your local time. Required while it is open.' : 'Your local time.'}>
          <input id="followupEditDue" type="datetime-local" className={invalid('dueAt')} {...register('dueAt')} />
        </Field>
        <div className="col-md-3">
          <label className="form-label" htmlFor="followupEditAssignee">Assigned to</label>
          {keepsAssignee || action.status === 'DRAFT' || action.status === 'CANCELLED' ? (
            <select id="followupEditAssignee" className="form-select" {...register('assignee')}>
              <option value="keep">{keepsAssignee ? `Keep ${action.assignedToName || `User #${action.assignedToId}`}` : 'Unassigned'}</option>
              {users ? <UserOptions users={users} exceptId={action.assignedToId} /> : action.assignedToId !== user?.userId && <option value="me">Assign to me ({myName})</option>}
              {canUnassign && <option value="none">Remove the assignee</option>}
            </select>
          ) : <input id="followupEditAssignee" className="form-control" value="Unassigned" readOnly disabled />}
        </div>
        <Field id="followupEditSubject" label="Subject" className="col-12" error={errors.subject}>
          <input id="followupEditSubject" className={invalid('subject')} autoComplete="off" {...register('subject')} />
        </Field>
        <Field id="followupEditMessage" label="Message / talking points" className="col-12" error={errors.message} hint="Nothing is sent to anyone. This is a draft a person sends elsewhere.">
          <textarea id="followupEditMessage" rows={5} className={invalid('message')} {...register('message')} />
        </Field>
      </div>

      {blocked && <div className="alert alert-danger small mt-3" role="alert" id="followupEditDnc"><b>Do not contact.</b> {chosen.fullName} has asked not to be contacted, so a live follow-up cannot be moved to them. Choose another contact.</div>}
      {existingDnc && <div className="alert alert-warning small mt-3" role="note" id="followupEditDncNote"><b>Do not contact.</b> {chosen.fullName} is marked Do not contact. Consider cancelling this follow-up or choosing another contact.</div>}

      {action.status === 'DONE' && (
        <>
          <hr />
          <div className="section-title">Outcome</div>
          <div className="row g-3">
            <Field id="followupEditOutcome" label="Outcome *" className="col-md-4" error={errors.outcome}>
              <select id="followupEditOutcome" className={invalid('outcome', 'form-select')} {...register('outcome')}><option value="">Choose…</option>{options(ACTION_OUTCOME)}</select>
            </Field>
            <Field id="followupEditSentiment" label="Their response" className="col-md-4" error={errors.responseSentiment}>
              <select id="followupEditSentiment" className={invalid('responseSentiment', 'form-select')} {...register('responseSentiment')}><option value="">Not set</option>{options(SENTIMENT)}</select>
            </Field>
            <Field id="followupEditOutcomeNote" label="Note" className="col-12" error={errors.outcomeNote}>
              <textarea id="followupEditOutcomeNote" rows={3} className={invalid('outcomeNote')} {...register('outcomeNote')} />
            </Field>
          </div>
        </>
      )}

      {values.actionType === 'SEND_QUOTATION' && (
        <>
          <hr />
          <div className="section-title">Quotation</div>
          <div className="row g-3">
            <Field id="followupEditQuoteValue" label="Value" className="col-md-4" error={errors.quotationValue}>
              <input id="followupEditQuoteValue" inputMode="decimal" className={invalid('quotationValue')} autoComplete="off" {...register('quotationValue')} />
            </Field>
            <Field id="followupEditQuoteCurrency" label="Currency" className="col-md-4" error={errors.quotationCurrency}>
              <input id="followupEditQuoteCurrency" maxLength={3} className={invalid('quotationCurrency')} autoComplete="off" {...register('quotationCurrency')} />
            </Field>
          </div>
        </>
      )}
      {leavingQuotation && <div className="alert alert-warning small mt-3" role="note" id="followupEditQuoteWarning">A quotation belongs only to the type "Send quotation", so changing the type removes the stored quotation.</div>}

      {stale && <StaleNotice onReload={onReload} />}
      <ApiErrorAlert error={formError} />
      <div className="form-actions">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={isSubmitting}>Cancel</button>
        <button className="btn btn-brand text-white" type="submit" disabled={isSubmitting || blocked || !changed || stale} title={changed ? undefined : 'Nothing has been changed yet'}>{isSubmitting ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  );
}
