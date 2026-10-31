import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { changePassword } from '../api/auth.js';
import { setTokens } from '../auth/session.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// Only the shape and the length rules are checked here, with the server's wording. The rest of the
// strength rules (not too common, not all digits, not similar to the email) need the user, so the
// server applies them and its messages are shown next to the field.
const schema = yup.object({
  currentPassword: yup.string().required('This field is required.').max(128, 'Password is too long.'),
  newPassword: yup
    .string()
    .required('This field is required.')
    .min(8, 'This password is too short. It must contain at least 8 characters.')
    .max(128, 'Password is too long.')
    .notOneOf([yup.ref('currentPassword')], 'The new password must be different from the current one.'),
  confirmPassword: yup
    .string()
    .required('Repeat the new password.')
    .oneOf([yup.ref('newPassword')], 'The passwords do not match.'),
});

// Server field names are snake_case; form fields are camelCase.
const SERVER_FIELDS = { current_password: 'currentPassword', new_password: 'newPassword' };

function PasswordField({ id, label, hint, autoComplete, error, registration }) {
  return (
    <label className="form-label small fw-semibold w-100 mt-3" htmlFor={id}>
      {label}
      <input
        id={id}
        type="password"
        autoComplete={autoComplete}
        className={`form-control mt-1${error ? ' is-invalid' : ''}`}
        aria-invalid={Boolean(error)}
        {...registration}
      />
      {error && <div className="invalid-feedback d-block fw-normal">{error.message}</div>}
      {!error && hint && <div className="form-text fw-normal">{hint}</div>}
    </label>
  );
}

export default function ChangePasswordCard() {
  const [formError, setFormError] = useState(null);
  const [done, setDone] = useState(false);
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const onSubmit = async ({ currentPassword, newPassword }) => {
    setFormError(null);
    setDone(false);
    try {
      const pair = await changePassword({ currentPassword, newPassword });
      // The server ended every other session and issued a fresh pair for this one.
      setTokens(pair);
      reset();
      setDone(true);
    } catch (error) {
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => SERVER_FIELDS[field]);
      shown.forEach(([field, messages]) => setError(SERVER_FIELDS[field], { type: 'server', message: messages.join(' ') }));
      if (shown.length === 0) setFormError(error);
    }
  };

  return (
    <div className="card p-4">
      <h5>Change password</h5>
      <p className="small text-secondary mb-0">
        Changing your password signs you out of every other device and browser. You stay signed in here.
      </p>
      <form id="changePasswordForm" noValidate onSubmit={handleSubmit(onSubmit)}>
        <PasswordField id="currentPassword" label="Current password" autoComplete="current-password" error={errors.currentPassword} registration={register('currentPassword')} />
        <PasswordField id="newPassword" label="New password" autoComplete="new-password" error={errors.newPassword} registration={register('newPassword')} />
        <PasswordField id="confirmPassword" label="Repeat new password" autoComplete="new-password" error={errors.confirmPassword} registration={register('confirmPassword')} />
        <ApiErrorAlert error={formError} />
        {done && (
          <div className="alert alert-success small mb-0 mt-3" role="status">
            Password changed. Your other sessions have been signed out.
          </div>
        )}
        <button className="btn btn-brand text-white mt-3" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </div>
  );
}
