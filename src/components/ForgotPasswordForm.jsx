import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { forgotPassword } from '../api/auth.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

const schema = yup.object({
  email: yup.string().trim().required('This field is required.').email('Enter a valid email address.').max(254, 'Ensure this field has no more than 254 characters.'),
});

// The limit is per hour, so the generic "in a moment" wording would mislead.
const TOO_MANY = { message: 'Too many requests. Please try again later.', errors: [] };

export default function ForgotPasswordForm() {
  const [formError, setFormError] = useState(null);
  const [done, setDone] = useState(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { email: '' },
  });

  const onSubmit = async ({ email }) => {
    setFormError(null);
    try {
      // The server's answer is the same for every email: show it as it is.
      setDone(await forgotPassword({ email }));
    } catch (error) {
      if (error.fieldErrors?.email) setError('email', { type: 'server', message: error.fieldErrors.email.join(' ') });
      else setFormError(error.status === 429 ? TOO_MANY : error);
    }
  };

  if (done) {
    return (
      <div id="forgotDone" className="mt-4">
        <div className="alert alert-success small" role="status">{done}</div>
        <Link className="btn btn-brand text-white w-100 py-2" to="/login">Back to sign in</Link>
      </div>
    );
  }
  return (
    <form className="mt-4" id="forgotForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <label className="form-label small fw-semibold mb-1" htmlFor="forgotEmail">Email</label>
      <input id="forgotEmail" type="email" autoComplete="email" className={`form-control${errors.email ? ' is-invalid' : ''}`} aria-invalid={Boolean(errors.email)} {...register('email')} />
      {errors.email && <div className="invalid-feedback d-block fw-normal">{errors.email.message}</div>}
      <ApiErrorAlert error={formError} />
      <button className="btn btn-brand text-white w-100 py-2 mt-3" type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Sending…' : 'Send reset link'}
      </button>
      <p className="small text-secondary text-center mt-3 mb-0">
        Remembered it? <Link to="/login">Sign in</Link>
      </p>
    </form>
  );
}
