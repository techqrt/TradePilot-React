import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { createCompany } from '../api/companies.js';
import { useSession } from '../auth/session.js';
import { KIND_LABELS } from '../format/company.js';
import { SERVER_FIELDS, rules } from '../format/companyForm.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import { CompanyFields, Field } from './CompanyFormParts.jsx';
import CompanyIntakeFields from './CompanyIntakeFields.jsx';
import { INTAKE_SERVER_FIELDS, intakeBodyOf, intakeDefaults, intakeRules } from '../format/companyIntake.js';
import UserOptions from './UserOptions.jsx';
import useUsers from '../hooks/useUsers.js';
import { personId } from '../format/people.js';

const schema = yup.object({
  ...rules,
  ...intakeRules,
  entityKind: yup.string().oneOf(['', ...Object.keys(KIND_LABELS)]),
});

const FORM_FIELDS = { ...SERVER_FIELDS, ...INTAKE_SERVER_FIELDS };

// Add company, bound to POST companies/company/create/. Only the fields the API has are offered; the old
// sample form's industry, size, city, HS code and notes have no place on the server, so they are gone.
export default function CompanyNewForm() {
  const { user } = useSession();
  const navigate = useNavigate();
  const [formError, setFormError] = useState(null);
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { displayName: '', entityKind: '', primaryDomain: '', countryCode: '', externalRef: '', owner: 'me', ...intakeDefaults },
  });
  const users = useUsers();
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
    // The person who adds a company owns it unless they pick someone else from the list of people.
    body.owner_id = personId(values.owner, user.userId) || user.userId;
    if (values.externalRef.trim()) body.external_ref = values.externalRef.trim();
    Object.assign(body, intakeBodyOf(values));
    try {
      const company = await createCompany(body);
      navigate(`/company?id=${company.companyId}`, { state: { created: true } });
    } catch (error) {
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => FORM_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(FORM_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (shown.length === 0) setFormError(error);
    }
  };

  return (
    <form className="card form-card" id="companyNewForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <div className="section-title">Company identity</div>
      <CompanyFields
        register={register} errors={errors} countryCode={countryCode}
        notSetLabel="Leave as Not set if you do not know yet; it is saved as Unresolved."
        owner={(
          <Field id="companyOwner" label="Account owner" className="col-md-4" error={errors.owner} hint={users ? 'Assigned to you unless you pick someone else.' : 'Companies you add are assigned to you (the list of people could not be read).'}>
            {users ? (
              <select id="companyOwner" className={`form-select${errors.owner ? ' is-invalid' : ''}`} disabled={!ownerReady} {...register('owner')}>
                <option value="me">{ownerName} (you)</option>
                <UserOptions users={users} exceptId={user?.userId} />
              </select>
            ) : <input id="companyOwner" className={`form-control${errors.owner ? ' is-invalid' : ''}`} value={ownerName} readOnly disabled />}
          </Field>
        )}
      />
      <CompanyIntakeFields register={register} errors={errors} />
      {/* The server may be set to research every new company (RESEARCH_AUTO_ON_CREATE); the app cannot tell, so it says "may". Imports never do. */}
      <p className="small text-secondary mb-0 mt-2" id="companyNewResearchNote">Depending on how the server is set up, saving may start a research run on this company by itself, which costs money. If it does, the run shows on the company page under Research runs, where it can be stopped.</p>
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
