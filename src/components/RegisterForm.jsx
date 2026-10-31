import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { register as registerAccount } from '../api/auth.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// Same fields and password rules as creating a user. Shape and length are checked here; the strength
// rules (too common, all digits, similar to the email) need the user, so the server applies them.
const schema = yup.object({
  name: yup.string().trim().required('This field is required.').max(255, 'Ensure this field has no more than 255 characters.'),
  email: yup.string().trim().required('This field is required.').email('Enter a valid email address.').max(254, 'Ensure this field has no more than 254 characters.'),
  password: yup
    .string()
    .required('This field is required.')
    .min(8, 'This password is too short. It must contain at least 8 characters.')
    .max(128, 'Ensure this field has no more than 128 characters.'),
  confirmPassword: yup.string().required('Repeat the password.').oneOf([yup.ref('password')], 'The passwords do not match.'),
});

const SERVER_FIELDS = ['name', 'email', 'password'];

// The registration limit is per hour, so the generic "in a moment" wording would mislead.
const TOO_MANY = { message: 'Too many registration requests from this address. Please try again later.', errors: [] };

function Field({ id, label, error, children }) {
  return (
    <div className="mt-3">
      <label className="form-label small fw-semibold mb-1" htmlFor={id}>{label}</label>
      {children}
      {error && <div className="invalid-feedback d-block fw-normal">{error.message}</div>}
    </div>
  );
}

export default function RegisterForm() {
  const [formError, setFormError] = useState(null);
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });

  const onSubmit = async ({ name, email, password }) => {
    setFormError(null);
    try {
      await registerAccount({ name, email, password });
      setSent(true);
    } catch (error) {
      const shown = Object.entries(error.fieldErrors || {}).filter(([field]) => SERVER_FIELDS.includes(field));
      shown.forEach(([field, messages]) => setError(field, { type: 'server', message: messages.join(' ') }));
      if (shown.length === 0) setFormError(error.status === 429 ? TOO_MANY : error);
    }
  };

  // The server answers the same way whether or not the email is already registered, so this text must
  // never say that an account was created or that the person can sign in.
  if (sent) {
    return (
      <div id="registerDone" className="mt-4">
        <div className="alert alert-success small" role="status">
          <div className="fw-semibold">Request received</div>
          If the details are valid, an administrator will review your request. You cannot sign in until the account has been activated.
        </div>
        <Link className="btn btn-brand text-white w-100 py-2" to="/login">Back to sign in</Link>
      </div>
    );
  }

  const invalid = (field) => `form-control${errors[field] ? ' is-invalid' : ''}`;
  return (
    <form className="mt-4" id="registerForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <Field id="regName" label="Name" error={errors.name}>
        <input id="regName" type="text" autoComplete="name" className={invalid('name')} aria-invalid={Boolean(errors.name)} {...register('name')} />
      </Field>
      <Field id="regEmail" label="Email" error={errors.email}>
        <input id="regEmail" type="email" autoComplete="email" className={invalid('email')} aria-invalid={Boolean(errors.email)} {...register('email')} />
      </Field>
      <Field id="regPassword" label="Password" error={errors.password}>
        <input id="regPassword" type="password" autoComplete="new-password" className={invalid('password')} aria-invalid={Boolean(errors.password)} {...register('password')} />
      </Field>
      <Field id="regConfirm" label="Repeat password" error={errors.confirmPassword}>
        <input id="regConfirm" type="password" autoComplete="new-password" className={invalid('confirmPassword')} aria-invalid={Boolean(errors.confirmPassword)} {...register('confirmPassword')} />
      </Field>
      <ApiErrorAlert error={formError} />
      <button className="btn btn-brand text-white w-100 py-2 mt-3" type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Sending…' : 'Request access'}
      </button>
      <p className="small text-secondary text-center mt-3 mb-0">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </form>
  );
}
