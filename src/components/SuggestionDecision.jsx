import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { yupResolver } from '@hookform/resolvers/yup';
import { useForm } from 'react-hook-form';
import { fetchContact } from '../api/contacts.js';
import { acceptSuggestion, dismissSuggestion } from '../api/suggestions.js';
import { useSession } from '../auth/session.js';
import { ACTION_PRIORITY, pick } from '../format/action.js';
import { acceptChanges, acceptSchema, dismissSchema } from '../format/suggestions.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// The two decisions on a waiting suggestion. Neither can be undone, so each takes a second, explicit click. A 404 or 409 means the
// suggestion is gone or already decided; with no answer at all the decision may be saved, so the form offers a reload instead of
// sending it again.
function useDecision(send, onDone, fields, setError) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const sending = useRef(false); // clicks can arrive faster than the button is disabled

  const save = async (values) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      onDone(await send(values));
    } catch (error) {
      sending.current = false;
      setBusy(false);
      setFailure(error);
      Object.entries(fields).forEach(([server, field]) => {
        if (error.fieldErrors?.[server]) setError(field, { message: error.fieldErrors[server].join(' ') });
      });
    }
  };
  return { busy, failure, save };
}

function Footer({ busy, failure, fields, submit, blocked, onCancel, onReload }) {
  const unsure = failure && (failure.status === 0 || failure.status >= 500);
  const stale = failure?.status === 409 || failure?.status === 404;
  const elsewhere = Object.entries(failure?.fieldErrors || {}).filter(([name]) => !fields[name]).flatMap(([, messages]) => messages);
  return (
    <>
      <ApiErrorAlert error={failure && { message: failure.message, errors: [...(failure.errors || []), ...elsewhere] }} />
      {unsure && <p className="small text-secondary mt-2 mb-0 suggestion-maybe">The decision may already be saved. Reload to check before deciding again.</p>}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {(stale || unsure)
          ? <button type="button" className="btn btn-sm btn-outline-brand suggestion-reload" onClick={onReload}>Reload the suggestions</button>
          : <button type="submit" className="btn btn-sm btn-brand text-white suggestion-save" disabled={busy || blocked}>{busy ? 'Saving…' : submit}</button>}
        <button type="button" className="btn btn-sm btn-light suggestion-cancel" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </>
  );
}

function Box({ children, onSubmit, onCancel, busy, name }) {
  return (
    <form className="suggestion-form" data-decision={name} noValidate onSubmit={onSubmit} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onCancel(); }}>
      {children}
    </form>
  );
}

function Problem({ id, error }) {
  return error ? <div className="invalid-feedback d-block" role="alert" id={`${id}Error`}>{error.message}</div> : null;
}

const DISMISS_FIELDS = { decision_reason: 'reason' };

export function DismissSuggestionForm({ suggestion, onDone, onCancel, onReload }) {
  const { register, handleSubmit, setError, setFocus, formState: { errors } } = useForm({ resolver: yupResolver(dismissSchema), defaultValues: { reason: '' } });
  const { busy, failure, save } = useDecision(({ reason }) => dismissSuggestion(suggestion.suggestionId, reason.trim()), onDone, DISMISS_FIELDS, setError);
  useEffect(() => { setFocus('reason'); }, [setFocus]);

  return (
    <Box name="dismiss" busy={busy} onCancel={onCancel} onSubmit={handleSubmit(save)}>
      <label className="form-label small mb-1" htmlFor="suggestionReason">Why dismiss it? * (saved with your name)</label>
      <textarea id="suggestionReason" rows={2} className={`form-control form-control-sm${errors.reason ? ' is-invalid' : ''}`} readOnly={busy} aria-invalid={Boolean(errors.reason)} {...register('reason')} />
      <Problem id="suggestionReason" error={errors.reason} />
      <p className="small text-secondary mt-2 mb-0 suggestion-warning">This cannot be undone. No follow-up is created.</p>
      <Footer busy={busy} failure={failure} fields={DISMISS_FIELDS} submit="Dismiss this suggestion" onCancel={onCancel} onReload={onReload} />
    </Box>
  );
}

const ACCEPT_FIELDS = { title: 'title', priority: 'priority', assigned_to_id: 'assignMe', due_at: 'dueAt', message: 'message' };

// May a follow-up be made for the contact this suggestion names? The server does not check "Do not contact", so the screen does.
function useContactCheck(contactId) {
  const [check, setCheck] = useState(contactId ? 'checking' : 'ok');
  useEffect(() => {
    if (!contactId) return undefined;
    const controller = new AbortController();
    fetchContact(String(contactId), { signal: controller.signal })
      .then((contact) => setCheck(contact?.doNotContact === false ? 'ok' : contact?.doNotContact === true ? 'refused' : 'unchecked'))
      .catch((error) => { if (!axios.isCancel(error)) setCheck(error.status === 404 ? 'gone' : 'unchecked'); });
    return () => controller.abort();
  }, [contactId]);
  return check;
}

const BLOCKED = {
  refused: 'This contact is marked Do not contact, so the suggestion cannot be accepted. You can dismiss it.',
  gone: 'The contact named here was not found and may have been deleted, so the suggestion cannot be accepted. You can dismiss it.',
  unchecked: 'Could not check whether this contact may be contacted. Press Cancel and try again.',
};

export function AcceptSuggestionForm({ suggestion, onDone, onCancel, onReload }) {
  const { user } = useSession();
  const check = useContactCheck(suggestion.contactId);
  const { register, handleSubmit, setError, setFocus, formState: { errors } } = useForm({
    resolver: yupResolver(acceptSchema(suggestion)),
    defaultValues: { title: suggestion.title || '', priority: '', assignMe: false, dueAt: '', message: '' },
  });
  const { busy, failure, save } = useDecision((values) => acceptSuggestion(suggestion.suggestionId, acceptChanges(values, suggestion, user?.userId)), onDone, ACCEPT_FIELDS, setError);
  useEffect(() => { setFocus('title'); }, [setFocus]);
  const invalid = (name, base = 'form-control form-control-sm') => `${base}${errors[name] ? ' is-invalid' : ''}`;
  const allowed = check === 'ok' && Boolean(user?.userId);
  // Checked again here: a disabled button is not the only way a form can be submitted.
  const submit = (values) => (allowed ? save(values) : undefined);

  return (
    <Box name="accept" busy={busy} onCancel={onCancel} onSubmit={handleSubmit(submit)}>
      <div className="row g-2">
        <div className="col-12">
          <label className="form-label small mb-1" htmlFor="suggestionTitle">Title of the follow-up</label>
          <input id="suggestionTitle" className={invalid('title')} readOnly={busy} aria-invalid={Boolean(errors.title)} {...register('title')} />
          <Problem id="suggestionTitle" error={errors.title} />
        </div>
        <div className="col-md-6">
          <label className="form-label small mb-1" htmlFor="suggestionPriority">Priority</label>
          <select id="suggestionPriority" className={invalid('priority', 'form-select form-select-sm')} disabled={busy} {...register('priority')}>
            <option value="">As suggested ({pick(ACTION_PRIORITY, suggestion.priorityHint)})</option>
            {Object.entries(ACTION_PRIORITY).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <Problem id="suggestionPriority" error={errors.priority} />
        </div>
        <div className="col-md-6">
          <label className="form-label small mb-1" htmlFor="suggestionDue">Due (optional, your local time)</label>
          <input id="suggestionDue" type="datetime-local" className={invalid('dueAt')} readOnly={busy} aria-invalid={Boolean(errors.dueAt)} {...register('dueAt')} />
          <Problem id="suggestionDue" error={errors.dueAt} />
        </div>
        <div className="col-12">
          <div className="form-check">
            <input id="suggestionAssign" type="checkbox" className="form-check-input" disabled={busy || !user?.userId} {...register('assignMe')} />
            <label className="form-check-label small" htmlFor="suggestionAssign">Assign it to me{user?.userId ? ` (${user.name || user.email || `User #${user.userId}`})` : ''}</label>
          </div>
          <Problem id="suggestionAssign" error={errors.assignMe} />
        </div>
        <div className="col-12">
          <label className="form-label small mb-1" htmlFor="suggestionMessage">Message (optional, kept as a draft)</label>
          <textarea id="suggestionMessage" rows={2} className={invalid('message')} readOnly={busy} aria-invalid={Boolean(errors.message)} {...register('message')} />
          <Problem id="suggestionMessage" error={errors.message} />
        </div>
      </div>
      <p className="small text-secondary mt-2 mb-0 suggestion-warning">Accepting creates one follow-up and cannot be undone. It is saved as a draft unless it has both a person and a due time. Nothing is sent to anyone.</p>
      {check === 'checking' && <p className="small text-secondary mt-2 mb-0 suggestion-checking">Checking the contact…</p>}
      {BLOCKED[check] && <div className="alert alert-warning small py-1 px-2 mt-2 mb-0 suggestion-blocked" role="alert">{BLOCKED[check]}</div>}
      <Footer busy={busy} failure={failure} fields={ACCEPT_FIELDS} submit="Accept and create the follow-up" blocked={!allowed} onCancel={onCancel} onReload={onReload} />
    </Box>
  );
}
