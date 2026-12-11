import { useEffect, useState } from 'react';
import axios from 'axios';
import { fetchAccounts, forgetUsers, resetPassword, updateAccount } from '../api/users.js';
import { ROLE_OPTIONS, canManageUsers, roleLabel } from '../auth/permissions.js';
import { patchCurrentUser, useSession } from '../auth/session.js';
import { UNKNOWN } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import { Pager } from './listParts.jsx';

const dateTime = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
const when = (value) => (Number.isNaN(new Date(value).getTime()) ? UNKNOWN : dateTime(value));

// Edit one account: name, role and active/inactive. Only changed fields are sent. Your own role and active flag are locked (the server
// refuses them with a 409). The email is shown but cannot change.
function EditAccount({ account, self, onSaved, onCancel }) {
  const [name, setName] = useState(account.name);
  const [role, setRole] = useState(account.role);
  const [active, setActive] = useState(account.isActive);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const body = { target_user_id: account.userId };
  if (name.trim() !== account.name) body.name = name.trim();
  if (!self && role !== account.role) body.role = role;
  if (!self && active !== account.isActive) body.is_active = active;
  const changed = Object.keys(body).length > 1;
  const fieldError = (field) => error?.fieldErrors?.[field]?.join(' ');
  const save = async (event) => {
    event.preventDefault();
    if (busy || !changed) return;
    if (!name.trim()) { setError({ fieldErrors: { name: ['This field is required.'] } }); return; }
    setBusy(true);
    setError(null);
    try {
      onSaved(await updateAccount(body), { deactivated: body.is_active === false, roleChanged: Boolean(body.role) });
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  };
  return (
    <form className="border rounded p-3 mb-3 bg-light" id="userEditForm" noValidate onSubmit={save}>
      <div className="fw-semibold mb-2">Edit {account.email}</div>
      <div className="row g-3">
        <div className="col-md-5">
          <label className="form-label small fw-semibold mb-1" htmlFor="userEditName">Name</label>
          <input id="userEditName" className={`form-control${fieldError('name') ? ' is-invalid' : ''}`} value={name} maxLength={255} onChange={(event) => setName(event.target.value)} autoComplete="off" />
          {fieldError('name') && <div className="invalid-feedback d-block fw-normal">{fieldError('name')}</div>}
        </div>
        <div className="col-md-3">
          <label className="form-label small fw-semibold mb-1" htmlFor="userEditRole">Role</label>
          <select id="userEditRole" className={`form-select${fieldError('role') ? ' is-invalid' : ''}`} value={role} disabled={self} onChange={(event) => setRole(event.target.value)}>
            {ROLE_OPTIONS.map((value) => <option key={value} value={value}>{roleLabel(value)}</option>)}
          </select>
          {fieldError('role') && <div className="invalid-feedback d-block fw-normal">{fieldError('role')}</div>}
        </div>
        <div className="col-md-4 d-flex align-items-end">
          <div className="form-check">
            <input id="userEditActive" type="checkbox" className="form-check-input" checked={active} disabled={self} onChange={(event) => setActive(event.target.checked)} />
            <label className="form-check-label" htmlFor="userEditActive">Account is active</label>
          </div>
        </div>
      </div>
      {self && <div className="form-text" id="userEditSelf">This is your own account: you can change your name here, but not your role or whether it is active.</div>}
      {!self && role !== account.role && <div className="form-text" id="userEditRoleNote">Changing the role signs {account.name} out; they sign in again with the new role.</div>}
      {!self && !active && account.isActive && <div className="alert alert-warning small mt-3 mb-0" id="userEditDeactivateNote">Deactivating signs {account.name} out at once and blocks sign-in. Companies and follow-ups they hold stay with them until you reassign them; the answer after saving says how many.</div>}
      {error && !error.fieldErrors && <div className="mt-3"><ApiErrorAlert error={error} /></div>}
      <div className="d-flex gap-2 mt-3">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-brand text-white" disabled={busy || !changed} title={changed ? undefined : 'Nothing has been changed yet'}>{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  );
}

// Reset someone else's password. The new password is never shown again and never stored here.
function ResetPassword({ account, onDone, onCancel }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const send = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < 8) { setError({ fieldErrors: { new_password: ['This password is too short. It must contain at least 8 characters.'] } }); return; }
    setBusy(true);
    setError(null);
    try {
      await resetPassword({ targetUserId: account.userId, newPassword: password });
      setPassword('');
      onDone();
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  };
  const fieldError = error?.fieldErrors?.new_password?.join(' ');
  return (
    <form className="border border-danger rounded p-3 mb-3" id="userResetForm" noValidate onSubmit={send}>
      <div className="fw-semibold mb-1">Reset the password of {account.name}</div>
      <p className="small text-secondary mb-2">This signs {account.name} out everywhere. Nothing forces them to change it afterwards, so tell them the new password in person and ask them to change it in Settings.</p>
      <label className="form-label small fw-semibold mb-1" htmlFor="userResetPassword">New password</label>
      <input id="userResetPassword" type="password" className={`form-control${fieldError ? ' is-invalid' : ''}`} value={password} maxLength={128} autoComplete="new-password" onChange={(event) => setPassword(event.target.value)} />
      {fieldError && <div className="invalid-feedback d-block fw-normal">{fieldError}</div>}
      {error && !error.fieldErrors?.new_password && <div className="mt-2"><ApiErrorAlert error={error} /></div>}
      <div className="d-flex gap-2 mt-3">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-danger" disabled={busy || !password}>{busy ? 'Resetting…' : 'Reset password'}</button>
      </div>
    </form>
  );
}

// Settings > Users. ADMIN only (the server enforces it too). Lists accounts, shows inactive ones (a person who registered and is waiting,
// or someone you deactivated: the server does not say which), edits name, role and active, and resets a password.
export default function UserManagementCard() {
  const { user } = useSession();
  const [filters, setFilters] = useState({ search: '', role: '', active: '', page: 1, limit: 10 });
  const [searchText, setSearchText] = useState('');
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [panel, setPanel] = useState(null); // { kind: 'edit' | 'reset', account }
  const [note, setNote] = useState(null);
  const allowed = canManageUsers(user?.role);

  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (current.search === searchText.trim() ? current : { ...current, search: searchText.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    if (!allowed) return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchAccounts(filters, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        if (error.fieldErrors?.page_num && filters.page > 1) { setFilters((current) => ({ ...current, page: 1 })); return; }
        setState((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [filters, reloadKey, allowed]);

  if (!allowed) return null;
  const change = (patch) => { setPanel(null); setFilters((current) => ({ ...current, page: 1, ...patch })); };
  const { loading, error, result } = state;
  const rows = result?.data || [];
  const filtered = Boolean(filters.search || filters.role || filters.active);

  const saved = (account, { deactivated, roleChanged }) => {
    setPanel(null);
    patchCurrentUser(account.userId, { name: account.name }); // an admin renaming themselves: the header follows at once
    forgetUsers(); // the people pickers read the names again
    const holds = deactivated && (account.ownedCompanies > 0 || account.openFollowUps > 0);
    setNote({
      kind: holds ? 'warning' : 'success',
      text: `${account.name} was updated${roleChanged ? ` (role: ${roleLabel(account.role)})` : ''}.${deactivated ? ` The account is now inactive.${Number.isInteger(account.ownedCompanies) && Number.isInteger(account.openFollowUps) ? ` They still own ${account.ownedCompanies} compan${account.ownedCompanies === 1 ? 'y' : 'ies'} and have ${account.openFollowUps} open follow-up${account.openFollowUps === 1 ? '' : 's'}: reassign ${account.ownedCompanies + account.openFollowUps === 1 ? 'it' : 'them'} to someone else.` : ''}` : ''}`,
    });
    setReloadKey((key) => key + 1);
  };

  return (
    <div className="card p-4" id="manageUsers">
      <h5>Users</h5>
      <p className="small text-secondary">Everyone with an account. Inactive accounts cannot sign in: they are people who asked for access and are waiting, or people you turned off. Setting an account active lets them in at once.</p>
      {note && <div className={`alert alert-${note.kind} small`} role="status" id="manageUsersNote">{note.text}</div>}
      <div className="d-flex flex-wrap gap-2 mb-3">
        <input type="search" id="manageUsersSearch" aria-label="Search by name" className="form-control form-control-sm" style={{ maxWidth: '14rem' }} placeholder="Search name" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
        <select id="manageUsersRole" aria-label="Role" className="form-select form-select-sm" style={{ maxWidth: '10rem' }} value={filters.role} onChange={(event) => change({ role: event.target.value })}>
          <option value="">All roles</option>
          {ROLE_OPTIONS.map((value) => <option key={value} value={value}>{roleLabel(value)}</option>)}
        </select>
        <select id="manageUsersActive" aria-label="Status" className="form-select form-select-sm" style={{ maxWidth: '12rem' }} value={filters.active} onChange={(event) => change({ active: event.target.value })}>
          <option value="">Active and inactive</option>
          <option value="true">Active only</option>
          <option value="false">Inactive only</option>
        </select>
      </div>
      {panel?.kind === 'edit' && <EditAccount key={panel.account.userId} account={panel.account} self={panel.account.userId === user.userId} onSaved={saved} onCancel={() => setPanel(null)} />}
      {panel?.kind === 'reset' && (
        <ResetPassword
          key={panel.account.userId}
          account={panel.account}
          onDone={() => { setNote({ kind: 'success', text: `The password of ${panel.account.name} was reset and they were signed out everywhere. Tell them the new password and ask them to change it.` }); setPanel(null); }}
          onCancel={() => setPanel(null)}
        />
      )}
      {error && <div className="mb-3"><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>}
      {!error && loading && !result && <LoadingState label="Loading users…" />}
      {!error && result && rows.length === 0 && !loading && <p className="small text-secondary mb-0" id="manageUsersEmpty">{filtered ? 'No accounts match these filters.' : 'No accounts yet.'}</p>}
      {!error && rows.length > 0 && (
        <>
          <div className="table-responsive" aria-busy={loading}>
            <table className="table table-sm align-middle" id="manageUsersTable">
              <thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
              <tbody>
                {rows.map((account) => (
                  <tr key={account.userId} data-user={account.userId}>
                    <td className="text-break">{account.name}{account.userId === user.userId && <span className="text-secondary"> (you)</span>}<small className="d-block text-secondary">{account.email}</small></td>
                    <td>{roleLabel(account.role)}</td>
                    <td><span className={`pill ${account.isActive ? 'pill-green' : 'pill-grey'}`}>{account.isActive ? 'Active' : 'Inactive'}</span></td>
                    <td>{account.lastLogin ? when(account.lastLogin) : 'Never'}</td>
                    <td className="text-end text-nowrap">
                      <button type="button" className="btn btn-sm btn-outline-brand me-1 user-edit" onClick={() => { setNote(null); setPanel({ kind: 'edit', account }); }}>Edit</button>
                      {account.userId !== user.userId && <button type="button" className="btn btn-sm btn-outline-danger user-reset" onClick={() => { setNote(null); setPanel({ kind: 'reset', account }); }}>Reset password</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager result={result} rows={rows} limit={filters.limit} loading={loading} rangeId="manageUsersRange" onPrevious={() => change({ page: filters.page - 1 })} onNext={() => change({ page: filters.page + 1 })} />
        </>
      )}
    </div>
  );
}
