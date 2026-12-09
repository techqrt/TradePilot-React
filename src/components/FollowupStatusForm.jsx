import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { updateActionStatus } from '../api/actions.js';
import { isStale, withExpected } from '../api/stale.js';
import { fetchContact } from '../api/contacts.js';
import { useSession } from '../auth/session.js';
import { ACTION_OUTCOME, ACTION_STATUS, pick } from '../format/action.js';
import { SENTIMENT } from '../format/actionForm.js';
import { MOVE_LABEL, STATUS_SERVER_FIELDS, TRANSITIONS, isReopen, statusBody, statusSchema, toLocalInput } from '../format/actionStatus.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import StaleNotice from './StaleNotice.jsx';
import { Field } from './CompanyFormParts.jsx';
import UserOptions from './UserOptions.jsx';
import useUsers from '../hooks/useUsers.js';

// Change status, bound to PUT notes-actions/action/update_status/. Offers only the moves the server allows from the current status.
// Shown on the follow-up detail in place of the cards; the server's answer replaces the follow-up on the page.
export default function FollowupStatusForm({ action, onSaved, onCancel, onReload }) {
  const { user } = useSession();
  const users = useUsers();
  const moves = TRANSITIONS[action.status] || [];
  const [formError, setFormError] = useState(null);
  const [stale, setStale] = useState(false);
  const [contactDnc, setContactDnc] = useState(false);
  const [contactGone, setContactGone] = useState(false);
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(statusSchema(action.status)),
    defaultValues: { target: moves.length === 1 ? moves[0] : '', dueAt: toLocalInput(action.dueAt), assignee: 'keep', outcome: '', responseSentiment: '', note: '' },
  });
  const target = watch('target');
  const reopening = isReopen(action.status, target);

  // The server does not refuse scheduling outreach for a Do-not-contact contact, so look the contact up and block it here.
  // A deleted contact stays linked to its follow-ups and answers 404, so its flag can no longer be checked: block that too.
  useEffect(() => {
    setContactDnc(false);
    setContactGone(false);
    if (!action.contactId) return undefined;
    const controller = new AbortController();
    fetchContact(action.contactId, { signal: controller.signal })
      .then((contact) => setContactDnc(contact.doNotContact === true))
      .catch((error) => { if (error.status === 404) setContactGone(true); });
    return () => controller.abort();
  }, [action.contactId]);
  const blocked = (contactDnc || contactGone) && target === 'OPEN';

  const onSubmit = async (values) => {
    setFormError(null);
    if (blocked) return;
    try {
      onSaved(await updateActionStatus(withExpected(statusBody(values, action, user.userId), action)));
    } catch (error) {
      if (isStale(error)) { setStale(true); return; }
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => STATUS_SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(STATUS_SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      // An error on a field that is not on screen for this move would be invisible, so then the server's text goes into the form itself.
      const onScreen = new Set(['target', ...(values.target === 'OPEN' ? ['dueAt', 'assignee'] : []), ...(values.target === 'DONE' ? ['outcome', 'responseSentiment', 'note'] : []), ...(values.target === 'CANCELLED' || isReopen(action.status, values.target) ? ['note'] : [])]);
      if (!shown.some(([field]) => onScreen.has(STATUS_SERVER_FIELDS[field]))) {
        const text = shown.flatMap(([, messages]) => messages).join(' ');
        setFormError(text ? { ...error, message: text, errors: [] } : error);
      }
    }
  };
  const invalid = (name, base = 'form-control') => `${base}${errors[name] ? ' is-invalid' : ''}`;
  const myName = user?.name || user?.email || `User #${user?.userId}`;

  return (
    <form className="card form-card mt-3 mb-3" id="followupStatusForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <div className="section-title">Change status</div>
      <p className="mb-3" id="followupStatusFrom">Now: <b>{pick(ACTION_STATUS, action.status)}</b>. {moves.length === 0 ? 'No move is available.' : 'These are the moves the server allows from here.'}</p>
      <div className="mb-3" role="radiogroup" aria-label="Move to">
        {moves.map((move) => (
          <div className="form-check" key={move}>
            <input id={`move-${move}`} className="form-check-input" type="radio" value={move} {...register('target')} />
            <label className="form-check-label" htmlFor={`move-${move}`}>{isReopen(action.status, move) ? 'Reopen it (open again)' : MOVE_LABEL[move]}</label>
          </div>
        ))}
        {errors.target && <div className="invalid-feedback d-block fw-normal">{errors.target.message}</div>}
      </div>

      {blocked && contactGone && (
        <div className="alert alert-danger small" role="alert" id="followupStatusContactGone"><b>Contact deleted.</b> The contact on this follow-up has been deleted, so it cannot be checked for Do not contact and you cannot schedule it. Use Edit to choose another contact or none, or cancel it.</div>
      )}
      {blocked && contactDnc && (
        <div className="alert alert-danger small" role="alert" id="followupStatusDnc"><b>Do not contact.</b> The contact on this follow-up has asked not to be contacted, so you cannot schedule it. You can cancel it instead.</div>
      )}

      {target === 'OPEN' && (
        <div className="row g-3 mb-3">
          <Field id="followupStatusDue" label="Due *" className="col-md-6" error={errors.dueAt} hint="Your local time. A time in the past will show as overdue.">
            <input id="followupStatusDue" type="datetime-local" className={invalid('dueAt')} {...register('dueAt')} />
          </Field>
          <div className="col-md-6">
            <label className="form-label" htmlFor="followupStatusAssignee">Assigned to</label>
            {action.assignedToId ? (
              <select id="followupStatusAssignee" className="form-select" {...register('assignee')}>
                <option value="keep">Keep {action.assignedToName || `User #${action.assignedToId}`}</option>
                {users ? <UserOptions users={users} exceptId={action.assignedToId} /> : <option value="me">Assign to me ({myName})</option>}
              </select>
            ) : users ? (
              <select id="followupStatusAssignee" className="form-select" {...register('assignee')}>
                <option value="keep">Me ({myName})</option>
                <UserOptions users={users} exceptId={user?.userId} />
              </select>
            ) : <input id="followupStatusAssignee" className="form-control" value={myName} readOnly disabled />}
            <div className="form-text">{users ? 'Choose who should do it.' : 'The list of people could not be read, so a follow-up can only stay with its assignee or come to you.'}</div>
          </div>
        </div>
      )}

      {target === 'DONE' && (
        <div className="row g-3 mb-3">
          <Field id="followupStatusOutcome" label="Outcome *" className="col-md-6" error={errors.outcome}>
            <select id="followupStatusOutcome" className={invalid('outcome', 'form-select')} {...register('outcome')}>
              <option value="">Choose…</option>
              {Object.entries(ACTION_OUTCOME).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field id="followupStatusSentiment" label="Their response" className="col-md-6" error={errors.responseSentiment}>
            <select id="followupStatusSentiment" className={invalid('responseSentiment', 'form-select')} {...register('responseSentiment')}>
              <option value="">Not set</option>
              {Object.entries(SENTIMENT).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
        </div>
      )}

      {(target === 'DONE' || target === 'CANCELLED' || reopening) && (
        <Field id="followupStatusNote" label={reopening ? 'Reason for reopening *' : target === 'DONE' ? 'Note' : 'Reason (optional)'} className="mb-3" error={errors.note}
          hint={reopening ? 'Required. It replaces the previous note on this follow-up; the old outcome stays.' : undefined}>
          <textarea id="followupStatusNote" rows={3} className={invalid('note')} {...register('note')} />
        </Field>
      )}

      {stale && <StaleNotice onReload={onReload} />}
      <ApiErrorAlert error={formError} />
      <div className="form-actions">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={isSubmitting}>Cancel</button>
        <button className="btn btn-brand text-white" type="submit" disabled={isSubmitting || blocked || !moves.length || !target || stale}>{isSubmitting ? 'Saving…' : 'Save status'}</button>
      </div>
    </form>
  );
}


