import { KIND_LABELS, market } from '../format/company.js';

export function Field({ id, label, error, hint, className = 'col-md-6', children }) {
  return (
    <div className={className}>
      <label className="form-label" htmlFor={id}>{label}</label>
      {children}
      {error && <div className="invalid-feedback d-block fw-normal">{error.message}</div>}
      {!error && hint && <div className="form-text">{hint}</div>}
    </div>
  );
}

// The company fields both forms share. `owner` is the owner control (it differs: read-only on Add, a choice on Edit);
// `notSetLabel` adds an empty "Not set" type (Add only: an existing company's type can never be cleared).
export function CompanyFields({ register, errors, countryCode, owner, notSetLabel }) {
  const invalid = (field, base = 'form-control') => `${base}${errors[field] ? ' is-invalid' : ''}`;
  return (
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
      <Field id="companyKind" label="Type" className="col-md-4" error={errors.entityKind} hint={notSetLabel}>
        <select id="companyKind" className={invalid('entityKind', 'form-select')} {...register('entityKind')}>
          {notSetLabel && <option value="">Not set</option>}
          {Object.entries(KIND_LABELS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </Field>
      {owner}
      <Field id="companyExternalRef" label="External reference" error={errors.externalRef} hint="Your own id for this account, if you keep one.">
        <input id="companyExternalRef" className={invalid('externalRef')} autoComplete="off" aria-invalid={Boolean(errors.externalRef)} {...register('externalRef')} />
      </Field>
    </div>
  );
}
