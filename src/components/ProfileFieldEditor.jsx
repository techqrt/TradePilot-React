import { useState } from 'react';
import { updateProfileField } from '../api/profile.js';
import { enumLabel } from '../format/profile.js';
import { hintFor, initialText, isEnumField, isListField, isStageField, isUnchanged, listItems, mayClear, parseValue, stageOf } from '../format/profileEdit.js';
import { STAGES } from '../format/pipeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import ProfileFieldClearConfirm from './ProfileFieldClearConfirm.jsx';

// The form inside one profile field card (PUT profile/field/update/). It sends nothing unless the value really changed. A field that
// holds a value can also be emptied: "Clear value" swaps the form for a confirmation. Choices (ENUM) come from the dictionary's
// enumValues; a LIST field only takes items to ADD (the server cannot remove one), so it shows the stored items and has no "Clear value".
export default function ProfileFieldEditor({ companyId, field, onSaved, onCleared, onReload, onCancel }) {
  const [text, setText] = useState(() => initialText(field));
  const [problem, setProblem] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const unchanged = isUnchanged(field, text);
  const hint = hintFor(field);
  const isList = isListField(field);
  const isLong = field.dataType === 'LONG_TEXT';
  const multiline = field.dataType === 'TEXT' || isLong || isList; // a text box keeps the lines a value may already have
  const isStage = isStageField(field);
  const isChoice = isEnumField(field);
  const choices = isStage ? STAGES : isChoice ? field.enumValues : null;
  const choiceLabel = isStage ? (value) => value : enumLabel;
  const known = isStage ? stageOf(text) : choices?.includes(text) ? text : null;
  const Control = multiline ? 'textarea' : 'input';
  const stored = isList ? listItems(field) : [];

  const save = async (event) => {
    event.preventDefault();
    if (busy || unchanged) return;
    const parsed = parseValue(field, text);
    if (parsed.error) { setProblem(parsed.error); return; }
    setProblem('');
    setError(null);
    setBusy(true);
    try {
      const saved = await updateProfileField({ companyId, fieldKey: field.fieldKey, value: parsed.value });
      onSaved(saved, parsed.skipped ? `Saved. ${parsed.skipped} item${parsed.skipped === 1 ? ' was' : 's were'} already in the list.` : undefined);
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
      {isList && (
        <div id="profileListStored" className="profile-note mb-1">
          {stored.length ? <>In the list now ({stored.length}): {stored.map((item, index) => <span key={index} className="badge text-bg-light border me-1 fw-normal text-wrap text-start">{String(item)}</span>)}</> : 'The list is empty.'}
        </div>
      )}
      {choices ? (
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
          {!known && <option value={text}>{text ? `${text} (${isStage ? 'saved before the current stages' : 'no longer a choice'})` : isStage ? 'Choose a stage' : 'Choose one'}</option>}
          {choices.map((choice) => <option key={choice} value={choice}>{choiceLabel(choice)}</option>)}
        </select>
      ) : (
      <Control
        id="profileEditValue"
        className={`form-control form-control-sm${problem || error?.fieldErrors?.value ? ' is-invalid' : ''}`}
        {...(multiline ? { rows: isLong ? 6 : isList ? 3 : 2 } : { type: field.dataType === 'DATE' ? 'date' : 'text', inputMode: field.dataType === 'DATE' ? undefined : 'decimal' })}
        aria-label={isList ? `Items to add to ${field.label}` : `New value for ${field.label}`}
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
        <button type="submit" id="profileEditSave" className="btn btn-sm btn-brand text-white" disabled={busy || unchanged} title={unchanged ? 'Nothing has changed' : undefined}>{busy ? 'Saving…' : isList ? 'Add to the list' : 'Save'}</button>
        <button type="button" id="profileEditCancel" className="btn btn-sm btn-light" disabled={busy} onClick={onCancel}>Cancel</button>
        {mayClear(field) && <button type="button" id="profileEditClear" className="btn btn-sm btn-outline-danger ms-auto" disabled={busy} onClick={askToClear}>Clear value</button>}
      </div>
    </form>
  );
}
