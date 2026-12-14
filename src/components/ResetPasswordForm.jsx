import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { resetPassword } from '../api/auth.js';
import { clearSession } from '../auth/session.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// Shape and length are checked here; the strength rules (too common, all digits, close to the email or name)
// need the account, so the server applies them and the link keeps working after such a refusal.
const schema = yup.object({
  password: yup.string().required('This field is required.')
    .min(8, 'This password is too short. It must contain at least 8 characters.')
    .max(128, 'Ensure this field has no more than 128 characters.'),
  confirmPassword: yup.string().required('Repeat the password.').oneOf([yup.ref('password')], 'The passwords do not match.'),
});

const TOO_MANY = { message: 'Too many attempts from this address. Please try again later.', errors: [] };

function BadLink({ text }) {
  return (
    <div id="resetBadLink" className="mt-4">
      <div className="alert alert-warning small" role="alert">{text}</div>
      <Link className="btn btn-brand text-white w-100 py-2" to="/forgot-password">Get a new link</Link>
    </div>
  );
}

// The one-time link carries `uid` and `token` in the address. They are read once into state and taken out of the
// address bar, so they are not left in the history entry, a bookmark or a copied address.
export default function ResetPasswordForm() {
  const location = useLocation();
  const navigate = useNavigate();
  const [link] = useState(() => {
    const params = new URLSearchParams(location.search);
    return { uid: params.get('uid') || '', token: params.get('token') || '' };
  });
  const [formError, setFormError] = useState(null);
  const [expired, setExpired] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: yupResolver(schema),
    defaultValues: { password: '', confirmPassword: '' },
  });
  useEffect(() => {
    if (window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

  if (!link.uid || !link.token) return <BadLink text="This reset link is incomplete. Ask for a new one." />;
  if (expired) return <BadLink text="This reset link is invalid or has expired. Ask for a new one." />;

  const onSubmit = async ({ password }) => {
    setFormError(null);
    try {
      await resetPassword({ uid: link.uid, token: link.token, newPassword: password });
      // Every session of the account has ended on the server, this browser's included.
      clearSession();
      navigate('/login', { replace: true, state: { passwordReset: true } });
    } catch (error) {
      if (error.fieldErrors?.new_password) setError('password', { type: 'server', message: error.fieldErrors.new_password.join(' ') });
      else if (error.status === 400) setExpired(true);
      else setFormError(error.status === 429 ? TOO_MANY : error);
    }
  };

  const invalid = (field) => `form-control${errors[field] ? ' is-invalid' : ''}`;
  return (
    <form className="mt-4" id="resetForm" noValidate onSubmit={handleSubmit(onSubmit)}>
      <label className="form-label small fw-semibold mb-1" htmlFor="resetPassword">New password</label>
      <input id="resetPassword" type="password" autoComplete="new-password" className={invalid('password')} aria-invalid={Boolean(errors.password)} {...register('password')} />
      {errors.password && <div className="invalid-feedback d-block fw-normal">{errors.password.message}</div>}
      <label className="form-label small fw-semibold mb-1 mt-3" htmlFor="resetConfirm">Repeat new password</label>
      <input id="resetConfirm" type="password" autoComplete="new-password" className={invalid('confirmPassword')} aria-invalid={Boolean(errors.confirmPassword)} {...register('confirmPassword')} />
      {errors.confirmPassword && <div className="invalid-feedback d-block fw-normal">{errors.confirmPassword.message}</div>}
      <ApiErrorAlert error={formError} />
      <button className="btn btn-brand text-white w-100 py-2 mt-3" type="submit" disabled={isSubmitting}>
        {isSubmitting ? 'Saving…' : 'Reset password'}
      </button>
    </form>
  );
}
