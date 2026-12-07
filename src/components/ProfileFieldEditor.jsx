import { useState } from 'react';
import { updateProfileField } from '../api/profile.js';
import { isEmptyValue } from '../format/profile.js';
import { currentText, hintFor, isStageField, isUnchanged, parseValue, stageOf } from '../format/profileEdit.js';
import { STAGES } from '../format/pipeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import ProfileFieldClearConfirm from './ProfileFieldClearConfirm.jsx';

// The form inside one profile field card (PUT profile/field/update/). It sends nothing unless the value really changed. A field that
// holds a value can also be emptied: "Clear value" swaps the form for a confirmation.
export default function ProfileFieldEditor({ companyId, field, onSaved, onCleared, onReload, onCancel }) {
  const [text, setText] = useState(() => (isStageField(field) ? stageOf(currentText(field)) || currentText(field) : currentText(field)));
  const [problem, setProblem] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const unchanged = isUnchanged(field, text);
  const hint = hintFor(field);
  const multiline = field.dataType === 'TEXT'; // a text box keeps the lines a value may already have
  const isStage = isStageField(field);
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

  const askToClear = () => { setProblem(''); setError(null); setClearing(true); };

  if (clearing) return <ProfileFieldClearConfirm companyId={companyId} field={field} onCleared={onCleared} onReload={onReload} onKeep={() => setClearing(false)} />;

  return (
    <form id="profileEditForm" className="mt-1" onSubmit={save} noValidate>
      {isStage ? (
        <select
          id="profileEditValue"
          className={`form-select form-select-sm${problem || error?.fieldErrors?.value ? ' is-invalid' : ''}`}
          aria-label={`New value for ${field.label}`}
          aria-describedby="profileEditHelp"
          autoFocus
          value={text}
          disabled={busy}
          onChange={(event) => { setText(event.target.value); setProblem(''); }}
          onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onCancel(); }}
        >
          {!stageOf(text) && <option value={text}>{text ? `${text} (saved before the current stages)` : 'Choose a stage'}</option>}
          {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
        </select>
      ) : (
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
      )}
      <div id="profileEditHelp" className="profile-note mt-1">
        {problem && <span className="text-danger d-block" role="alert">{problem}</span>}
        {error?.fieldErrors?.value && <span className="text-danger d-block" role="alert">{[].concat(error.fieldErrors.value).join(' ')}</span>}
        {hint && <span className="text-secondary d-block">{hint}</span>}
      </div>
      <ApiErrorAlert error={error} />
      <div className="d-flex flex-wrap gap-2 mt-2">
        <button type="submit" id="profileEditSave" className="btn btn-sm btn-brand text-white" disabled={busy || unchanged} title={unchanged ? 'Nothing has changed' : undefined}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" id="profileEditCancel" className="btn btn-sm btn-light" disabled={busy} onClick={onCancel}>Cancel</button>
        {!isEmptyValue(field.value) && <button type="button" id="profileEditClear" className="btn btn-sm btn-outline-danger ms-auto" disabled={busy} onClick={askToClear}>Clear value</button>}
      </div>
    </form>
  );
}
