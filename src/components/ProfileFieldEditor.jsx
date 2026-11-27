import { useState } from 'react';
import { updateProfileField } from '../api/profile.js';
import { currentText, hintFor, isUnchanged, parseValue } from '../format/profileEdit.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// The form inside one profile field card (PUT profile/field/update/). It sends nothing unless the value really changed.
export default function ProfileFieldEditor({ companyId, field, onSaved, onCancel }) {
  const [text, setText] = useState(() => currentText(field));
  const [problem, setProblem] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const unchanged = isUnchanged(field, text);
  const hint = hintFor(field);
  const multiline = field.dataType === 'TEXT'; // a text box keeps the lines a value may already have
  const Control = multiline ? 'textarea' : 'input';

  const save = async (event) => {
    event.preventDefault();
    if (busy || unchanged) return;
    const parsed = parseValue(field, text);
    if (parsed.error) { setProblem(parsed.error); return; }
    setProblem('');
    setError(null);
    setBusy(true);
    try {
      onSaved(await updateProfileField({ companyId, fieldKey: field.fieldKey, value: parsed.value }));
    } catch (failure) {
      // The server names the field key in front of its message; the form is already about that field.
      const strip = (line) => String(line).replace(`${field.fieldKey}: `, '');
      failure.errors = (failure.errors || []).map(strip);
      setError(failure);
      setBusy(false);
    }
  };

  return (
    <form id="profileEditForm" className="mt-1" onSubmit={save} noValidate>
      <Control
        id="profileEditValue"
        className={`form-control form-control-sm${problem || error?.fieldErrors?.value ? ' is-invalid' : ''}`}
        {...(multiline ? { rows: 2 } : { type: field.dataType === 'DATE' ? 'date' : 'text', inputMode: field.dataType === 'DATE' ? undefined : 'decimal' })}
        aria-label={`New value for ${field.label}`}
        aria-describedby="profileEditHelp"
        autoFocus
        value={text}
        disabled={busy}
        onChange={(event) => { setText(event.target.value); setProblem(''); }}
        onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onCancel(); }}
      />
      <div id="profileEditHelp" className="profile-note mt-1">
        {problem && <span className="text-danger d-block" role="alert">{problem}</span>}
        {error?.fieldErrors?.value && <span className="text-danger d-block" role="alert">{[].concat(error.fieldErrors.value).join(' ')}</span>}
        {hint && <span className="text-secondary d-block">{hint}</span>}
      </div>
      <ApiErrorAlert error={error} />
      <div className="d-flex gap-2 mt-2">
        <button type="submit" id="profileEditSave" className="btn btn-sm btn-brand text-white" disabled={busy || unchanged} title={unchanged ? 'Nothing has changed' : undefined}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" id="profileEditCancel" className="btn btn-sm btn-light" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
