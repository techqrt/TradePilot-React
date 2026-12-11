import { useState } from 'react';
import { clearProfileField } from '../api/profile.js';
import { dayLabel, enumLabel } from '../format/profile.js';
import { currentText } from '../format/profileEdit.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// The confirmation before a sales-owned field is emptied (PUT profile/field/clear/). "Clear value" sends nothing: this step shows the value
// that will go, and only "Yes, clear" sends the request. A 409 means it is already empty, so the profile on screen is out of date.
export default function ProfileFieldClearConfirm({ companyId, field, onCleared, onKeep, onReload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const stale = error?.status === 409;
  const value = field.dataType === 'DATE' ? dayLabel(currentText(field)) : field.dataType === 'ENUM' ? enumLabel(currentText(field)) : currentText(field);

  const clear = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onCleared(await clearProfileField({ companyId, fieldKey: field.fieldKey }));
    } catch (failure) {
      // The server names the field key in front of some messages; this box is already about that field.
      failure.errors = (failure.errors || []).map((line) => String(line).replace(`${field.fieldKey}: `, ''));
      setError(failure);
      setBusy(false);
    }
  };

  return (
    <div id="profileClearConfirm" className="mt-1" role="alertdialog" aria-labelledby="profileClearHeading" aria-describedby="profileClearHelp" onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onKeep(); }}>
      <div id="profileClearHeading" className="small fw-bold text-danger">Clear this value?</div>
      <div id="profileClearValue" className="field-value profile-clear-value my-1">{value}</div>
      <div id="profileClearHelp" className="profile-note text-secondary mb-1">The field will have no value. The server keeps the old one in its history, but this app cannot show or restore it.</div>
      {stale && <div id="profileClearStale" className="alert alert-warning small my-2" role="alert">{error.message}</div>}
      {error && !stale && <ApiErrorAlert error={error} />}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {stale
          ? <button type="button" id="profileClearReload" className="btn btn-sm btn-outline-brand" onClick={onReload}>Reload the profile</button>
          : <button type="button" id="profileClearYes" className="btn btn-sm btn-danger" disabled={busy} onClick={clear}>{busy ? 'Clearing…' : 'Yes, clear'}</button>}
        <button type="button" id="profileClearKeep" className="btn btn-sm btn-light" autoFocus disabled={busy} onClick={onKeep}>Keep it</button>
      </div>
    </div>
  );
}
