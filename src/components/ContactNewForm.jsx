import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { fetchCompany } from '../api/companies.js';
import { createContact } from '../api/contacts.js';
import { BUYING_ROLE, CHANNEL, DEPARTMENT, EMAIL_SHAPE, INFLUENCE, SENIORITY, safeUrl } from '../format/contact.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import CompanyPicker from './CompanyPicker.jsx';
import { Field } from './CompanyFormParts.jsx';

const MAX = 'Ensure this field has no more than 255 characters.';
const VALID_ID = /^[1-9]\d{0,14}$/;

// Shape and length rules in the server's wording. The server accepts http, https, ftp and ftps URLs; the screen only takes
// http(s) because that is the only kind the app ever turns into a link.
const schema = yup.object({
  fullName: yup.string().trim().required('This field is required.').max(255, MAX),
  jobTitle: yup.string().trim().max(255, MAX),
  seniority: yup.string().oneOf(['', ...Object.keys(SENIORITY)]),
  department: yup.string().oneOf(['', ...Object.keys(DEPARTMENT)]),
  buyingRole: yup.string().oneOf(['', ...Object.keys(BUYING_ROLE)]),
  influenceLevel: yup.string().oneOf(['', ...Object.keys(INFLUENCE)]),
  email: yup.string().trim().max(254, 'Ensure this field has no more than 254 characters.').test('email', 'Enter a valid email address.', (value) => !value || EMAIL_SHAPE.test(value)),
  phone: yup.string().trim().max(50, 'Ensure this field has no more than 50 characters.'),
  linkedinUrl: yup.string().trim().max(500, 'Ensure this field has no more than 500 characters.').test('url', 'Enter a valid web address starting with https://', (value) => !value || Boolean(safeUrl(value))),
  preferredChannel: yup.string().oneOf(['', ...Object.keys(CHANNEL)]),
  externalRef: yup.string().trim().max(255, MAX),
  doNotContact: yup.boolean(),
});

// Server field name -> form field name (company_id is handled by the company picker)
const SERVER_FIELDS = {
  full_name: 'fullName', job_title: 'jobTitle', seniority: 'seniority', department: 'department', buying_role: 'buyingRole', influence_level: 'influenceLevel',
  email: 'email', phone: 'phone', linkedin_url: 'linkedinUrl', preferred_channel: 'preferredChannel', external_ref: 'externalRef', do_not_contact: 'doNotContact',
};

// Add contact, bound to POST companies/contact/create/. A contact belongs to one company: it is preselected when the page is
// opened from a company (?company_id=<n>), otherwise chosen with the company search. Only the fields the API has are offered;
// the old sample form's location and fixed company list are gone.
export default function ContactNewForm() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const rawCompany = params.get('company_id');
  const presetId = VALID_ID.test(rawCompany || '') ? rawCompany : null;
  const [company, setCompany] = useState(null);
  const [companyError, setCompanyError] = useState('');
  const [presetLoading, setPresetLoading] = useState(Boolean(presetId));
  const [formError, setFormError] = useState(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { fullName: '', jobTitle: '', seniority: '', department: '', buyingRole: '', influenceLevel: '', email: '', phone: '', linkedinUrl: '', preferredChannel: '', externalRef: '', doNotContact: false },
  });

  useEffect(() => {
    // A different ?company_id (the page does not remount) starts from a clean company choice.
    setCompany(null);
    setCompanyError('');
    if (!presetId) { setPresetLoading(false); return undefined; }
    const controller = new AbortController();
    setPresetLoading(true);
    fetchCompany(presetId, { signal: controller.signal })
      .then((found) => { setCompany({ companyId: found.companyId, displayName: found.displayName }); setPresetLoading(false); })
      .catch((failure) => {
        if (axios.isCancel(failure)) return;
        setCompanyError(failure.status === 404 ? 'That company was not found. It may have been deactivated. Choose another.' : failure.message);
        setPresetLoading(false);
      });
    return () => controller.abort();
  }, [presetId]);

  const onSubmit = async (values) => {
    setFormError(null);
    if (!company) { setCompanyError('Choose a company.'); return; }
    // Only send what was filled in. do_not_contact is always a real boolean (the server also accepts text like "yes").
    const body = { company_id: company.companyId, full_name: values.fullName.trim(), do_not_contact: Boolean(values.doNotContact) };
    const optional = { job_title: values.jobTitle, seniority: values.seniority, department: values.department, buying_role: values.buyingRole, influence_level: values.influenceLevel, email: values.email, phone: values.phone, linkedin_url: values.linkedinUrl, preferred_channel: values.preferredChannel, external_ref: values.externalRef };
    Object.entries(optional).forEach(([key, value]) => { if (value && value.trim()) body[key] = value.trim(); });
    try {
      const contact = await createContact(body);
      navigate(`/contact-detail?id=${contact.contactId}`, { state: { created: true } });
    } catch (error) {
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (error.fieldErrors?.company_id) setCompanyError(error.fieldErrors.company_id.join(' '));
      else if (error.status === 404) setCompanyError('That company was not found. It may have been deactivated. Choose another.');
      else if (error.status === 409) setError('email', { type: 'server', message: error.message });
      else if (shown.length === 0) setFormError(error);
    }
  };

  return (
    <form className="card form-card" id="contactNewForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <div className="section-title">Company</div>
      <div className="row g-3 mb-3">
        <div className="col-12">
          <label className="form-label" htmlFor="contactCompanySearch">Company *</label>
          {presetLoading ? <div className="form-control bg-light text-secondary" id="contactCompanyLoading">Loading company…</div>
            : <CompanyPicker value={company} error={companyError} onChange={(chosen) => { setCompany(chosen); setCompanyError(''); }} disabled={isSubmitting} />}
        </div>
      </div>
      <div className="section-title">Person</div>
      <div className="row g-3">
        <Field id="contactFullName" label="Full name *" error={errors.fullName}>
          <input id="contactFullName" className={`form-control${errors.fullName ? ' is-invalid' : ''}`} autoComplete="off" aria-invalid={Boolean(errors.fullName)} {...register('fullName')} />
        </Field>
        <Field id="contactJobTitle" label="Job title" error={errors.jobTitle}>
          <input id="contactJobTitle" className={`form-control${errors.jobTitle ? ' is-invalid' : ''}`} placeholder="e.g. Head of Sourcing" autoComplete="off" {...register('jobTitle')} />
        </Field>
        <Field id="contactSeniority" label="Seniority" error={errors.seniority}>
          <select id="contactSeniority" className={`form-select${errors.seniority ? ' is-invalid' : ''}`} {...register('seniority')}>
            <option value="">Not set</option>
            {Object.entries(SENIORITY).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </Field>
        <Field id="contactDepartment" label="Department" error={errors.department}>
          <select id="contactDepartment" className={`form-select${errors.department ? ' is-invalid' : ''}`} {...register('department')}>
            <option value="">Not set</option>
            {Object.entries(DEPARTMENT).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </Field>
        <Field id="contactBuyingRole" label="Buying role" error={errors.buyingRole}>
          <select id="contactBuyingRole" className={`form-select${errors.buyingRole ? ' is-invalid' : ''}`} {...register('buyingRole')}>
            <option value="">Not set</option>
            {Object.entries(BUYING_ROLE).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </Field>
        <Field id="contactInfluence" label="Influence" error={errors.influenceLevel}>
          <select id="contactInfluence" className={`form-select${errors.influenceLevel ? ' is-invalid' : ''}`} {...register('influenceLevel')}>
            <option value="">Not set</option>
            {Object.entries(INFLUENCE).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </Field>
      </div>
      <hr />
      <div className="section-title">How to reach them</div>
      <div className="row g-3">
        <Field id="contactEmail" label="Email" error={errors.email} hint="Saved in lower case. Must not already belong to another contact of this company.">
          <input id="contactEmail" type="email" className={`form-control${errors.email ? ' is-invalid' : ''}`} autoComplete="off" aria-invalid={Boolean(errors.email)} {...register('email')} />
        </Field>
        <Field id="contactPhone" label="Phone" error={errors.phone}>
          <input id="contactPhone" className={`form-control${errors.phone ? ' is-invalid' : ''}`} autoComplete="off" {...register('phone')} />
        </Field>
        <Field id="contactLinkedin" label="LinkedIn URL" error={errors.linkedinUrl} hint="A full web address, for example https://www.linkedin.com/in/name.">
          <input id="contactLinkedin" className={`form-control${errors.linkedinUrl ? ' is-invalid' : ''}`} autoComplete="off" aria-invalid={Boolean(errors.linkedinUrl)} {...register('linkedinUrl')} />
        </Field>
        <Field id="contactChannel" label="Preferred channel" error={errors.preferredChannel}>
          <select id="contactChannel" className={`form-select${errors.preferredChannel ? ' is-invalid' : ''}`} {...register('preferredChannel')}>
            <option value="">Not set</option>
            {Object.entries(CHANNEL).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </Field>
        <Field id="contactExternalRef" label="External reference" error={errors.externalRef} hint="Your own id for this person, if you keep one.">
          <input id="contactExternalRef" className={`form-control${errors.externalRef ? ' is-invalid' : ''}`} autoComplete="off" {...register('externalRef')} />
        </Field>
        <div className="col-md-6 d-flex align-items-center">
          <div className="form-check">
            <input id="contactDoNotContact" type="checkbox" className="form-check-input" {...register('doNotContact')} />
            <label className="form-check-label" htmlFor="contactDoNotContact">Do not contact</label>
            <div className="form-text">Tick this if the person has asked not to be contacted. It is shown in red wherever they appear.</div>
          </div>
        </div>
      </div>
      <ApiErrorAlert error={formError} />
      {formError?.status === 0 && (
        <div className="small text-secondary mt-2" id="contactNewUnsure">If you are not sure it was saved, look in the company's Contacts before trying again, so the person is not added twice.</div>
      )}
      <div className="form-actions">
        <Link className="btn btn-light" to={presetId ? `/company?id=${presetId}` : '/contacts'}>Cancel</Link>
        <button className="btn btn-brand text-white" type="submit" disabled={isSubmitting || presetLoading}>{isSubmitting ? 'Saving…' : 'Save contact'}</button>
      </div>
    </form>
  );
}
