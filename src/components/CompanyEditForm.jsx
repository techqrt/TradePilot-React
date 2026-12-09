import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { updateCompany } from '../api/companies.js';
import { isStale, withExpected } from '../api/stale.js';
import { useSession } from '../auth/session.js';
import { KIND_LABELS, ownerLabel } from '../format/company.js';
import { SERVER_FIELDS, changesOf, rules } from '../format/companyForm.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import StaleNotice from './StaleNotice.jsx';
import { CompanyFields, Field } from './CompanyFormParts.jsx';
import UserOptions from './UserOptions.jsx';
import useUsers from '../hooks/useUsers.js';

const schema = yup.object({
  ...rules,
  entityKind: yup.string().oneOf(Object.keys(KIND_LABELS)).required(),
  owner: yup.string().test('person', 'Choose a person from the list.', (value) => ['keep', 'me', 'none'].includes(value) || /^[1-9]\d{0,14}$/.test(value || '')),
});

// Edit company, bound to PUT companies/company/update/. Shown inside the company page in place of the facts.
export default function CompanyEditForm({ company, onSaved, onCancel, onReload }) {
  const { user } = useSession();
  const users = useUsers();
  const [formError, setFormError] = useState(null);
  const [stale, setStale] = useState(false);
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: {
      displayName: company.displayName || '', entityKind: company.entityKind, primaryDomain: company.primaryDomain || '',
      countryCode: company.countryCode || '', externalRef: company.externalRef || '', owner: 'keep',
    },
  });
  const values = watch();
  const pending = changesOf(values, company, user);
  // A blanked name is not sendable, but it must still enable Save so the "required" message appears instead of a silent dead button.
  const changed = Object.keys(pending).length > 0 || (values.displayName || '').trim() === '';
  const countryCode = (values.countryCode || '').trim();
  const myName = user?.name || user?.email || `User #${user?.userId}`;

  const onSubmit = async (submitted) => {
    setFormError(null);
    const changes = changesOf(submitted, company, user);
    if (Object.keys(changes).length === 0) return;
    try {
      onSaved(await updateCompany(withExpected({ company_id: company.companyId, ...changes }, company)));
    } catch (error) {
      if (isStale(error)) { setStale(true); return; }
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (shown.length === 0) setFormError(error);
    }
  };

  return (
    <form className="card form-card mb-3" id="companyEditForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <div className="section-title">Edit company</div>
      <CompanyFields
        register={register} errors={errors} countryCode={countryCode}
        owner={(
          <Field id="companyOwner" label="Account owner" className="col-md-4" error={errors.owner} hint={users ? 'Pick any active person, or remove the owner.' : 'The list of people could not be read, so a company can only be given to you or left without an owner.'}>
            <select id="companyOwner" className={`form-select${errors.owner ? ' is-invalid' : ''}`} {...register('owner')}>
              <option value="keep">Keep current owner ({ownerLabel(company)})</option>
              {users ? <UserOptions users={users} exceptId={company.ownerId} /> : company.ownerId !== user?.userId && <option value="me">Assign to me ({myName})</option>}
              {company.ownerId && <option value="none">Remove the owner</option>}
            </select>
          </Field>
        )}
      />
      {stale && <StaleNotice onReload={onReload} />}
      <ApiErrorAlert error={formError} />
      <div className="form-actions">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={isSubmitting}>Cancel</button>
        <button className="btn btn-brand text-white" type="submit" disabled={isSubmitting || !changed || stale} title={changed ? undefined : 'Nothing has been changed yet'}>
          {isSubmitting ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
