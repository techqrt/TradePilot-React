import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { createUser } from '../api/auth.js';
import { ROLE_OPTIONS, canCreateUsers, roleLabel } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// Shape and length rules only, in the server's wording. Strength rules (too common, all digits,
// similar to the email) need the user, so the server applies them and its messages show on the field.
const schema = yup.object({
  name: yup.string().trim().required('This field is required.').max(255, 'Ensure this field has no more than 255 characters.'),
  email: yup.string().trim().required('This field is required.').email('Enter a valid email address.').max(254, 'Ensure this field has no more than 254 characters.'),
  role: yup.string().oneOf(ROLE_OPTIONS, 'Choose a role.').required('Choose a role.'),
  password: yup
    .string()
    .required('This field is required.')
    .min(8, 'This password is too short. It must contain at least 8 characters.')
    .max(128, 'Ensure this field has no more than 128 characters.'),
});

const FORM_FIELDS = ['name', 'email', 'role', 'password'];

function Field({ id, label, error, hint, children }) {
  return (
    <div className="mt-3">
      <label className="form-label small fw-semibold mb-1" htmlFor={id}>{label}</label>
      {children}
      {error && <div className="invalid-feedback d-block fw-normal">{error.message}</div>}
      {!error && hint && <div className="form-text">{hint}</div>}
    </div>
  );
}

// Settings > Create user. Shown to ADMIN only; the server enforces it (403) regardless.
export default function CreateUserCard() {
  const { user } = useSession();
  const [formError, setFormError] = useState(null);
  const [created, setCreated] = useState(null);
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { name: '', email: '', role: 'SALES', password: '' },
  });

  if (!canCreateUsers(user?.role)) return null;

  const onSubmit = async ({ name, email, role, password }) => {
    setFormError(null);
    setCreated(null);
    try {
      const account = await createUser({ name, email, role, password });
      setCreated(account); // what the server stored, not what was typed
      reset();
    } catch (error) {
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => FORM_FIELDS.includes(field));
      shown.forEach(([field, messages]) => setError(field, { type: 'server', message: messages.join(' ') }));
      if (error.status === 409) setError('email', { type: 'server', message: error.message });
      else if (shown.length === 0) setFormError(error);
    }
  };

  const invalid = (field) => `form-control${errors[field] ? ' is-invalid' : ''}`;

  return (
    <div className="card p-4">
      <h5>Create user</h5>
      <p className="small text-secondary mb-0">
        Administrators only. The new person can sign in straight away with the initial password, and should change it at first sign-in.
      </p>
      <form id="createUserForm" noValidate onSubmit={handleSubmit(onSubmit)}>
        <Field id="newUserName" label="Name" error={errors.name}>
          <input id="newUserName" type="text" autoComplete="off" className={invalid('name')} aria-invalid={Boolean(errors.name)} {...register('name')} />
        </Field>
        <Field id="newUserEmail" label="Email" error={errors.email}>
          <input id="newUserEmail" type="email" autoComplete="off" className={invalid('email')} aria-invalid={Boolean(errors.email)} {...register('email')} />
        </Field>
        <Field id="newUserRole" label="Role" error={errors.role}>
          <select id="newUserRole" className={`form-select${errors.role ? ' is-invalid' : ''}`} {...register('role')}>
            {ROLE_OPTIONS.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
          </select>
        </Field>
        <Field id="newUserPassword" label="Initial password" error={errors.password} hint="At least 8 characters, not too common, not all digits, not similar to the email.">
          <input id="newUserPassword" type="password" autoComplete="new-password" className={invalid('password')} aria-invalid={Boolean(errors.password)} {...register('password')} />
        </Field>
        <ApiErrorAlert error={formError} />
        {created && (
          <div className="alert alert-success small mb-0 mt-3" role="status">
            Created <b>{created.name}</b> ({created.email}) as {roleLabel(created.role)}.
          </div>
        )}
        <button className="btn btn-brand text-white mt-3" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Creating…' : 'Create user'}
        </button>
      </form>
    </div>
  );
}
