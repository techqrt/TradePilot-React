import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { login } from '../api/auth.js';
import { setTokens, setUser } from '../auth/session.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// Messages mirror the server's. Limits come from the schema (email 254, password 128).
const schema = yup.object({
  email: yup.string().trim().required('This field is required.').email('Enter a valid email address.').max(254, 'Email is too long.'),
  password: yup.string().required('This field is required.').max(128, 'Password is too long.'),
});

// Wrong password, unknown email and inactive accounts all return the same 401 on purpose.
// Show one fixed message so the screen never hints at which of them it was.
const INVALID_CREDENTIALS = { message: 'Invalid email or password.', errors: [] };

export default function LoginForm() {
  const [formError, setFormError] = useState(null);
  const reset = Boolean(useLocation().state?.passwordReset);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async ({ email, password }) => {
    setFormError(null);
    try {
      const session = await login({ email, password });
      setUser(session.user);
      setTokens(session); // flips the session to authenticated; LoginPage then redirects
    } catch (error) {
      const fields = Object.entries(error.fieldErrors || {}).filter(([field]) => field === 'email' || field === 'password');
      fields.forEach(([field, messages]) => setError(field, { type: 'server', message: messages[0] }));
      if (fields.length === 0) setFormError(error.status === 401 ? INVALID_CREDENTIALS : error);
    }
  };

  return (
    <form className="mt-4" id="loginForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      {reset && <div id="loginResetNote" className="alert alert-success small" role="status">Password reset. Sign in with the new password.</div>}
      <label className="form-label small fw-semibold w-100" htmlFor="email">
        Email
        <input
          id="email"
          type="email"
          autoComplete="username"
          className={`form-control mt-1${errors.email ? ' is-invalid' : ''}`}
          aria-invalid={Boolean(errors.email)}
          {...register('email')}
        />
        {errors.email && <div className="invalid-feedback d-block fw-normal">{errors.email.message}</div>}
      </label>
      <label className="form-label small fw-semibold mt-3 w-100" htmlFor="password">
        Password
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          className={`form-control mt-1${errors.password ? ' is-invalid' : ''}`}
          aria-invalid={Boolean(errors.password)}
          {...register('password')}
        />
        {errors.password && <div className="invalid-feedback d-block fw-normal">{errors.password.message}</div>}
      </label>
      <ApiErrorAlert error={formError} />
      <button className="btn btn-brand text-white w-100 py-2 mt-3" type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Signing in…' : 'Sign in →'}
      </button>
      <p className="small text-center mt-3 mb-0"><Link id="forgotLink" to="/forgot-password">Forgot your password?</Link></p>
      <p className="small text-secondary text-center mt-2 mb-0">
        No account yet? <Link to="/register">Request access</Link>
      </p>
    </form>
  );
}
