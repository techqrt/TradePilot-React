import { useRef, useState } from 'react';
import { forgetUsers, updateAccount } from '../api/users.js';
import { patchCurrentUser, useSession } from '../auth/session.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

const NAME_MAX = 255;
const characters = (text) => [...text].length; // the server counts characters, not JavaScript units

// Settings > "Your name": every signed-in person may change their OWN name (PUT auth/user/update/ { target_user_id: own id, name }).
// Only the name is sent; the server trims it, refuses blank, null, a number and more than 255 characters (400 on name). The email is the
// sign-in name and cannot be changed; role and active state are an admin's business (403 for anyone else). The header chip, the greeting
// and the people pickers follow at once. Records keep showing names the server reads fresh, so companies and history show the new name.
export default function MyNameCard() {
  const { user } = useSession();
  const [name, setName] = useState(null); // null = not touched: show the current name
  const [fieldError, setFieldError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedAs, setSavedAs] = useState(null);
  const sending = useRef(false);
  if (!user?.userId) return null;

  const value = name ?? user.name ?? '';
  const trimmed = value.trim();
  const unchanged = trimmed === (user.name || '');

  const submit = async (event) => {
    event.preventDefault();
    if (sending.current || unchanged) return;
    setFieldError(null); setFormError(null); setSavedAs(null);
    if (!trimmed) { setFieldError('Enter your name.'); return; }
    if (characters(trimmed) > NAME_MAX) { setFieldError(`At most ${NAME_MAX} characters.`); return; }
    sending.current = true; setSaving(true);
    try {
      const account = await updateAccount({ target_user_id: user.userId, name: trimmed });
      patchCurrentUser(user.userId, { name: account.name });
      forgetUsers();
      setName(null);
      setSavedAs(account.name);
    } catch (error) {
      if (error.fieldErrors?.name) setFieldError(error.fieldErrors.name.join(' '));
      else setFormError(error);
    } finally {
      sending.current = false; setSaving(false);
    }
  };

  return (
    <div className="card p-4" id="myNameCard">
      <h5>Your name</h5>
      <p className="small text-secondary mb-2">Shown in the header, as the owner or creator of records, and in people pickers. Your email (<span className="text-break">{user.email || 'unknown'}</span>) is your sign-in name and cannot be changed here.</p>
      <form noValidate onSubmit={submit} id="myNameForm">
        <label className="form-label small fw-semibold w-100" htmlFor="myName">
          Name
          <input id="myName" className={`form-control mt-1${fieldError ? ' is-invalid' : ''}`} value={value} readOnly={saving} autoComplete="name"
            aria-invalid={Boolean(fieldError)} onChange={(event) => { setName(event.target.value); setSavedAs(null); }} />
        </label>
        {fieldError && <div className="text-danger small" role="alert" id="myNameError">{fieldError}</div>}
        <ApiErrorAlert error={formError} />
        {formError?.status === 0 && <p className="small text-secondary mt-2 mb-0" id="myNameMaybe">The name may already be saved: reload the page to check.</p>}
        {savedAs && <div className="alert alert-success small mt-2 mb-0" role="status" id="myNameSaved">Your name is now {savedAs}.</div>}
        <div className="d-flex gap-2 mt-3">
          <button type="submit" className="btn btn-brand text-white" id="myNameSave" disabled={saving || unchanged} title={unchanged ? 'Nothing has changed' : undefined}>{saving ? 'Saving…' : 'Save name'}</button>
          {name !== null && !unchanged && <button type="button" className="btn btn-light" id="myNameUndo" disabled={saving} onClick={() => { setName(null); setFieldError(null); setFormError(null); }}>Cancel</button>}
        </div>
      </form>
    </div>
  );
}
