import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { createCompany } from '../api/companies.js';
import { useSession } from '../auth/session.js';
import { KIND_LABELS, market } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

const MAX = 'Ensure this field has no more than 255 characters.';

// Shape and length rules in the server's wording. The domain rule is a screen-only convenience: the server
// accepts any text up to 255 characters, but a pasted web address is never a valid primary domain.
const schema = yup.object({
  displayName: yup.string().trim().required('This field is required.').max(255, MAX),
  entityKind: yup.string().oneOf(['', ...Object.keys(KIND_LABELS)]),
  primaryDomain: yup.string().trim().max(255, MAX).matches(/^[^\s/]*$/, 'Enter the domain only, for example example.com (no spaces, no http:// and no path).'),
  countryCode: yup.string().trim().matches(/^([A-Za-z]{2})?$/, 'Use the two-letter country code, for example US or DE.'),
  externalRef: yup.string().trim().max(255, MAX),
});

// Server field name -> form field name
const SERVER_FIELDS = { display_name: 'displayName', entity_kind: 'entityKind', primary_domain: 'primaryDomain', country_code: 'countryCode', owner_id: 'owner', external_ref: 'externalRef' };

function Field({ id, label, error, hint, className = 'col-md-6', children }) {
  return (
    <div className={className}>
      <label className="form-label" htmlFor={id}>{label}</label>
      {children}
      {error && <div className="invalid-feedback d-block fw-normal">{error.message}</div>}
      {!error && hint && <div className="form-text">{hint}</div>}
    </div>
  );
}

// Add company, bound to POST companies/company/create/. Only the fields the API has are offered; the old
// sample form's industry, size, city, HS code and notes have no place on the server, so they are gone.
export default function CompanyNewForm() {
  const { user } = useSession();
  const navigate = useNavigate();
  const [formError, setFormError] = useState(null);
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { displayName: '', entityKind: '', primaryDomain: '', countryCode: '', externalRef: '' },
  });
  const countryCode = watch('countryCode').trim();
  // After a reload the user is empty until /auth/me answers; saving waits for it so the owner is never missing.
  const ownerReady = Boolean(user?.userId);
  const ownerName = ownerReady ? (user.name || user.email || `User #${user.userId}`) : 'Loading…';

  const onSubmit = async (values) => {
    setFormError(null);
    // Only send what was filled in; the server fills the rest (entity kind defaults to Unresolved).
    const body = { display_name: values.displayName.trim() };
    if (values.entityKind) body.entity_kind = values.entityKind;
    if (values.primaryDomain.trim()) body.primary_domain = values.primaryDomain.trim();
    if (values.countryCode.trim()) body.country_code = values.countryCode.trim().toUpperCase();
    // The person who adds a company owns it. The API has no user list, so there is no one else to pick yet.
    body.owner_id = user.userId;
    if (values.externalRef.trim()) body.external_ref = values.externalRef.trim();
    try {
      const company = await createCompany(body);
      navigate(`/company?id=${company.companyId}`, { state: { created: true } });
    } catch (error) {
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (shown.length === 0) setFormError(error);
    }
  };

  const invalid = (field) => `${field === 'entityKind' ? 'form-select' : 'form-control'}${errors[field] ? ' is-invalid' : ''}`;

  return (
    <form className="card form-card" id="companyNewForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <div className="section-title">Company identity</div>
      <div className="row g-3">
        <Field id="companyName" label="Company name *" error={errors.displayName}>
          <input id="companyName" className={invalid('displayName')} placeholder="e.g. Acme Imports" autoComplete="off" aria-invalid={Boolean(errors.displayName)} {...register('displayName')} />
        </Field>
        <Field id="companyDomain" label="Website / domain" error={errors.primaryDomain} hint="Domain only, for example example.com.">
          <input id="companyDomain" className={invalid('primaryDomain')} placeholder="example.com" autoComplete="off" aria-invalid={Boolean(errors.primaryDomain)} {...register('primaryDomain')} />
        </Field>
        <Field id="companyCountry" label="Country code" className="col-md-4" error={errors.countryCode}
          hint={/^[A-Za-z]{2}$/.test(countryCode) ? market(countryCode) : 'Two letters, for example US or DE.'}>
          <input id="companyCountry" className={invalid('countryCode')} maxLength={2} placeholder="US" autoComplete="off" aria-invalid={Boolean(errors.countryCode)} {...register('countryCode')} />
        </Field>
        <Field id="companyKind" label="Type" className="col-md-4" error={errors.entityKind} hint="Leave empty if you do not know yet; it is saved as Unresolved.">
          <select id="companyKind" className={invalid('entityKind')} {...register('entityKind')}>
            <option value="">Not set</option>
            {Object.entries(KIND_LABELS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </Field>
        <Field id="companyOwner" label="Account owner" className="col-md-4" error={errors.owner} hint="Companies you add are assigned to you.">
          <input id="companyOwner" className={invalid('owner')} value={ownerName} readOnly disabled />
        </Field>
        <Field id="companyExternalRef" label="External reference" error={errors.externalRef} hint="Your own id for this account, if you keep one.">
          <input id="companyExternalRef" className={invalid('externalRef')} autoComplete="off" aria-invalid={Boolean(errors.externalRef)} {...register('externalRef')} />
        </Field>
      </div>
      <ApiErrorAlert error={formError} />
      {formError?.status === 0 && (
        <div className="small text-secondary mt-2" id="companyNewUnsure">If you are not sure it was saved, look in the Companies list before trying again, so the company is not added twice.</div>
      )}
      <div className="form-actions">
        <Link className="btn btn-light" to="/companies">Cancel</Link>
        <button className="btn btn-brand text-white" type="submit" disabled={isSubmitting || !ownerReady}>{isSubmitting ? 'Saving…' : 'Save company'}</button>
      </div>
    </form>
  );
}
