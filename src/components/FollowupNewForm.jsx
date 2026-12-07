import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { createAction } from '../api/actions.js';
import { fetchCompany } from '../api/companies.js';
import { fetchContact, fetchContacts } from '../api/contacts.js';
import { useSession } from '../auth/session.js';
import { ACTION_CHANNEL, ACTION_OUTCOME, ACTION_PRIORITY, ACTION_TYPE } from '../format/action.js';
import { MODES, SENTIMENT, SERVER_FIELDS, bodyOf, followupSchema } from '../format/actionForm.js';
import UserOptions from './UserOptions.jsx';
import useUsers from '../hooks/useUsers.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import CompanyPicker from './CompanyPicker.jsx';
import { Field } from './CompanyFormParts.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;
const idOf = (raw) => (VALID_ID.test(raw || '') ? raw : null);
const options = (map) => Object.entries(map).map(([value, label]) => <option key={value} value={value}>{label}</option>);

// Start follow-up / Log activity, bound to POST notes-actions/action/create/. One form, three modes (schedule, draft, log). Opened from the
// Follow-ups page, a company page (?company_id=) or a contact page (?contact_id=&company_id=). Nothing is sent to anyone: a message is a draft.
export default function FollowupNewForm() {
  const navigate = useNavigate();
  const { user } = useSession();
  const [params] = useSearchParams();
  const presetCompany = idOf(params.get('company_id'));
  const presetContact = idOf(params.get('contact_id'));
  const startMode = params.get('mode') === 'log' ? 'LOG' : 'SCHEDULE';
  const [company, setCompany] = useState(null);
  const [companyError, setCompanyError] = useState('');
  const [presetLoading, setPresetLoading] = useState(Boolean(presetCompany || presetContact));
  const [contactId, setContactId] = useState(presetContact || '');
  const [contacts, setContacts] = useState({ loading: false, error: null, rows: [], total: 0 });
  const [formError, setFormError] = useState(null);
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(followupSchema),
    defaultValues: { mode: startMode, actionType: 'FOLLOW_UP', title: '', subject: '', message: '', priority: 'MEDIUM', channel: '', dueAt: '', outcome: '', responseSentiment: '', outcomeNote: '', completedAt: '', assignee: 'me', quotationValue: '', quotationCurrency: '' },
  });
  const mode = watch('mode');
  const actionType = watch('actionType');

  // A different preset starts from a clean choice (the page does not remount when only the query changes).
  useEffect(() => {
    setCompany(null); setCompanyError(''); setContactId(presetContact || '');
    if (!presetCompany && !presetContact) { setPresetLoading(false); return undefined; }
    const controller = new AbortController();
    setPresetLoading(true);
    const load = async () => {
      let companyId = presetCompany;
      if (presetContact) {
        const contact = await fetchContact(presetContact, { signal: controller.signal });
        companyId = String(contact.companyId);
      }
      const found = await fetchCompany(companyId, { signal: controller.signal });
      setCompany({ companyId: found.companyId, displayName: found.displayName });
    };
    load().catch((failure) => {
      if (axios.isCancel(failure)) return;
      setContactId('');
      setCompanyError(failure.status === 404 ? 'That company or contact was not found. It may have been deactivated. Choose a company.' : failure.message);
    }).finally(() => { if (!controller.signal.aborted) setPresetLoading(false); });
    return () => controller.abort();
  }, [presetCompany, presetContact]);

  // The company's contacts for the contact choice.
  const companyId = company?.companyId;
  useEffect(() => {
    if (!companyId) { setContacts({ loading: false, error: null, rows: [], total: 0 }); return undefined; }
    const controller = new AbortController();
    setContacts({ loading: true, error: null, rows: [], total: 0 });
    fetchContacts({ companyId, limit: 100, sortBy: 'fullName', sortOrder: 'asc' }, { signal: controller.signal })
      .then((result) => setContacts({ loading: false, error: null, rows: result.data || [], total: result.totalCount }))
      .catch((failure) => { if (!axios.isCancel(failure)) setContacts({ loading: false, error: failure, rows: [], total: 0 }); });
    return () => controller.abort();
  }, [companyId]);

  const chosen = contacts.rows.find((row) => String(row.contactId) === String(contactId));
  const blocked = Boolean(chosen?.doNotContact) && mode !== 'LOG';
  const users = useUsers();
  const ownerReady = Boolean(user?.userId);
  const myName = user?.name || user?.email || `User #${user?.userId}`;

  const onSubmit = async (values) => {
    setFormError(null);
    if (!company) { setCompanyError('Choose a company.'); return; }
    if (blocked) return;
    try {
      await createAction(bodyOf(values, { companyId: company.companyId, contactId: contactId ? Number(contactId) : null, userId: user.userId }));
      navigate('/followups', { state: { created: true } });
    } catch (error) {
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (error.fieldErrors?.company_id) setCompanyError(error.fieldErrors.company_id.join(' '));
      else if (error.status === 404) setCompanyError('That company was not found. It may have been deactivated. Choose another.');
      else if (error.fieldErrors?.contact_id) setFormError({ ...error, message: error.fieldErrors.contact_id.join(' '), errors: [] });
      else if (shown.length === 0) setFormError(error);
    }
  };

  const invalid = (name, base = 'form-control') => `${base}${errors[name] ? ' is-invalid' : ''}`;

  return (
    <form className="card form-card" id="followupNewForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <div className="section-title">What do you want to do?</div>
      <div className="d-flex flex-wrap gap-3 mb-3" role="radiogroup" aria-label="What do you want to do?">
        {Object.entries(MODES).map(([value, info]) => (
          <div className="form-check" key={value}>
            <input id={`mode-${value}`} className="form-check-input" type="radio" value={value} {...register('mode')} />
            <label className="form-check-label" htmlFor={`mode-${value}`}>{info.label}</label>
            <div className="form-text">{info.hint}</div>
          </div>
        ))}
      </div>

      <div className="section-title">Who</div>
      <div className="row g-3 mb-3">
        <div className="col-md-6">
          <label className="form-label" htmlFor="contactCompanySearch">Company *</label>
          {presetLoading ? <div className="form-control bg-light text-secondary" id="followupCompanyLoading">Loading company…</div>
            : <CompanyPicker value={company} error={companyError} onChange={(next) => { setCompany(next); setCompanyError(''); setContactId(''); }} disabled={isSubmitting} />}
        </div>
        <div className="col-md-6">
          <label className="form-label" htmlFor="followupContact">Contact</label>
          <select id="followupContact" className="form-select" value={contactId} disabled={!company || contacts.loading || isSubmitting} onChange={(event) => setContactId(event.target.value)}>
            <option value="">{!company ? 'Choose a company first' : contacts.loading ? 'Loading contacts…' : 'No contact (the company as a whole)'}</option>
            {contacts.rows.map((row) => (
              <option key={row.contactId} value={row.contactId}>{row.fullName}{row.jobTitle ? ` · ${row.jobTitle}` : ''}{row.doNotContact ? ' (Do not contact)' : ''}</option>
            ))}
          </select>
          {contacts.error && <div className="form-text text-danger">Could not load the contacts. {contacts.error.message}</div>}
          {!contacts.error && contacts.total > contacts.rows.length && <div className="form-text">Showing the first {contacts.rows.length} of {contacts.total} contacts.</div>}
          {company && !contacts.loading && !contacts.error && contacts.total === 0 && <div className="form-text">This company has no contacts yet.</div>}
        </div>
      </div>
      {blocked && (
        <div className="alert alert-danger small" role="alert" id="followupDncBlock">
          <b>Do not contact.</b> {chosen.fullName} has asked not to be contacted, so you cannot schedule or draft outreach to them. Choose another contact, or log something that already happened.
        </div>
      )}
      {chosen?.doNotContact && mode === 'LOG' && (
        <div className="alert alert-warning small" role="note" id="followupDncNote"><b>Do not contact.</b> {chosen.fullName} is marked Do not contact. Only log what already happened.</div>
      )}

      <div className="section-title">What</div>
      <div className="row g-3">
        <Field id="followupType" label="Type *" className="col-md-4" error={errors.actionType}>
          <select id="followupType" className={invalid('actionType', 'form-select')} {...register('actionType')}>{options(ACTION_TYPE)}</select>
        </Field>
        <Field id="followupChannel" label="Channel" className="col-md-4" error={errors.channel} hint="Optional. Email, Call and Meeting use their own channel unless you choose another.">
          <select id="followupChannel" className={invalid('channel', 'form-select')} {...register('channel')}><option value="">Not set</option>{options(ACTION_CHANNEL)}</select>
        </Field>
        <Field id="followupPriority" label="Priority" className="col-md-4" error={errors.priority}>
          <select id="followupPriority" className={invalid('priority', 'form-select')} {...register('priority')}>{options(ACTION_PRIORITY)}</select>
        </Field>
        <Field id="followupTitle" label={mode === 'LOG' ? 'Title' : 'Title *'} className="col-12" error={errors.title} hint={mode === 'LOG' ? 'Optional: left out, it is named after the type.' : undefined}>
          <input id="followupTitle" className={invalid('title')} placeholder="e.g. Send the sample catalogue" autoComplete="off" aria-invalid={Boolean(errors.title)} {...register('title')} />
        </Field>
        <Field id="followupSubject" label="Subject" className="col-12" error={errors.subject}>
          <input id="followupSubject" className={invalid('subject')} autoComplete="off" {...register('subject')} />
        </Field>
        <Field id="followupMessage" label="Message / talking points" className="col-12" error={errors.message} hint="Nothing is sent to anyone. This is a draft a person sends elsewhere.">
          <textarea id="followupMessage" rows={5} className={invalid('message')} {...register('message')} />
        </Field>
      </div>

      {mode === 'SCHEDULE' && (
        <>
          <hr />
          <div className="section-title">When</div>
          <div className="row g-3">
            <Field id="followupDue" label="Due *" className="col-md-6" error={errors.dueAt} hint="Your local time. A time in the past will show as overdue.">
              <input id="followupDue" type="datetime-local" className={invalid('dueAt')} aria-invalid={Boolean(errors.dueAt)} {...register('dueAt')} />
            </Field>
            <div className="col-md-6">
              <label className="form-label" htmlFor="followupAssignee">Assigned to</label>
              {users ? (
                <select id="followupAssignee" className="form-select" {...register('assignee')}>
                  <option value="me">Me ({myName})</option>
                  <UserOptions users={users} exceptId={user?.userId} />
                </select>
              ) : <input id="followupAssignee" className="form-control" value={ownerReady ? myName : 'Loading…'} readOnly disabled />}
              <div className="form-text">{users ? 'Choose who should do it. The default is you.' : 'Scheduled follow-ups are assigned to you (the list of people could not be read).'}</div>
            </div>
          </div>
        </>
      )}

      {mode === 'LOG' && (
        <>
          <hr />
          <div className="section-title">What happened</div>
          <div className="row g-3">
            <Field id="followupOutcome" label="Outcome *" className="col-md-4" error={errors.outcome}>
              <select id="followupOutcome" className={invalid('outcome', 'form-select')} {...register('outcome')}><option value="">Choose…</option>{options(ACTION_OUTCOME)}</select>
            </Field>
            <Field id="followupSentiment" label="Their response" className="col-md-4" error={errors.responseSentiment}>
              <select id="followupSentiment" className={invalid('responseSentiment', 'form-select')} {...register('responseSentiment')}><option value="">Not set</option>{options(SENTIMENT)}</select>
            </Field>
            <Field id="followupCompleted" label="When" className="col-md-4" error={errors.completedAt} hint="Your local time. Empty means now.">
              <input id="followupCompleted" type="datetime-local" className={invalid('completedAt')} {...register('completedAt')} />
            </Field>
            <Field id="followupOutcomeNote" label="Note" className="col-12" error={errors.outcomeNote}>
              <textarea id="followupOutcomeNote" rows={3} className={invalid('outcomeNote')} {...register('outcomeNote')} />
            </Field>
          </div>
        </>
      )}

      {actionType === 'SEND_QUOTATION' && (
        <>
          <hr />
          <div className="section-title">Quotation</div>
          <div className="row g-3">
            <Field id="followupQuoteValue" label="Value" className="col-md-4" error={errors.quotationValue}>
              <input id="followupQuoteValue" inputMode="decimal" className={invalid('quotationValue')} placeholder="2500.50" autoComplete="off" {...register('quotationValue')} />
            </Field>
            <Field id="followupQuoteCurrency" label="Currency" className="col-md-4" error={errors.quotationCurrency}>
              <input id="followupQuoteCurrency" maxLength={3} className={invalid('quotationCurrency')} placeholder="USD" autoComplete="off" {...register('quotationCurrency')} />
            </Field>
          </div>
        </>
      )}

      <ApiErrorAlert error={formError} />
      {formError?.status === 0 && (
        <div className="small text-secondary mt-2" id="followupNewUnsure">If you are not sure it was saved, look in the Follow-ups list before trying again, so it is not added twice.</div>
      )}
      <div className="form-actions">
        <Link className="btn btn-light" to="/followups">Cancel</Link>
        <button className="btn btn-brand text-white" type="submit" disabled={isSubmitting || presetLoading || blocked || (mode === 'SCHEDULE' && !ownerReady)}>
          {isSubmitting ? 'Saving…' : mode === 'LOG' ? 'Log activity' : mode === 'DRAFT' ? 'Save draft' : 'Schedule follow-up'}
        </button>
      </div>
    </form>
  );
}
