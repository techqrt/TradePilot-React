import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { fetchCompany } from '../api/companies.js';
import { createContact } from '../api/contacts.js';
import { SERVER_FIELDS, contactSchema } from '../format/contactForm.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import CompanyPicker from './CompanyPicker.jsx';
import ContactFields from './ContactFormParts.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;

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
    resolver: yupResolver(contactSchema),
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
      <ContactFields register={register} errors={errors} />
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
