import { useMemo, useRef, useState } from 'react';
import { addEvidence } from '../api/evidence.js';
import { NOTE_MAX, noteLength } from '../format/claimVerify.js';
import { addableFields, consequence, isMany, parseEntry } from '../format/evidenceAdd.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// "Add a value" on the evidence list (POST evidence/claim/create/): a person enters what they know about one research field, with an optional note.
// The entry is recorded as USER_PROVIDED under them. A value that disagrees with research on a single-value field opens a conflict, which the form
// says before saving. A 4xx shows the server's words; a 5xx or no answer says it may be saved and offers only a reload.
export default function EvidenceAddForm({ companyId, profile, onDone, onCancel, onReload }) {
  const fields = useMemo(() => addableFields(profile), [profile]);
  const [key, setKey] = useState('');
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const sending = useRef(false);
  const field = fields.find((item) => item.fieldKey === key) || null;
  const warning = consequence(field);

  const save = async (event) => {
    event.preventDefault();
    if (sending.current) return;
    if (!field) { setProblem('Choose a field.'); return; }
    const parsed = parseEntry(field, text);
    if (parsed.error) { setProblem(parsed.error); return; }
    if (noteLength(note) > NOTE_MAX) { setProblem(`Keep the note to ${NOTE_MAX.toLocaleString()} characters or fewer.`); return; }
    setProblem('');
    sending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      onDone(await addEvidence({ companyId, fieldKey: field.fieldKey, value: parsed.value, note: note.trim() }), { opensConflict: Boolean(field && !isMany(field) && warning) });
    } catch (error) {
      sending.current = false;
      setBusy(false);
      // The server names the field key in front of its message; the form is already about that field.
      error.errors = (error.errors || []).map((line) => String(line).replace(`${field.fieldKey}: `, ''));
      setFailure(error);
    }
  };

  const unsure = failure && (failure.status === 0 || failure.status >= 500);
  const closed = failure?.status === 403 || failure?.status === 404;
  const control = () => {
    if (!field) return <input className="form-control form-control-sm" id="evidenceAddValue" disabled aria-label="Value" placeholder="Choose a field first" />;
    const common = { id: 'evidenceAddValue', 'aria-label': `Value for ${field.label}`, value: text, readOnly: busy, onChange: (event) => { setText(event.target.value); setProblem(''); } };
    if (field.dataType === 'ENUM') return <select className="form-select form-select-sm" {...common} disabled={busy}><option value="">Choose…</option>{(field.enumValues || []).map((value) => <option key={value} value={value}>{value}</option>)}</select>;
    if (field.dataType === 'LONG_TEXT' || isMany(field)) return <textarea className="form-control form-control-sm" rows={isMany(field) ? 3 : 2} {...common} placeholder={isMany(field) ? 'One item per line' : ''} />;
    if (field.dataType === 'DATE') return <input type="date" className="form-control form-control-sm" {...common} />;
    return <input className="form-control form-control-sm" autoComplete="off" {...common} placeholder={field.dataType === 'COUNTRY' ? 'Two-letter code, e.g. DE' : ''} />;
  };

  return (
    <form className="border rounded bg-white p-2 mt-2" id="evidenceAddForm" noValidate onSubmit={save} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onCancel(); }}>
      <div className="row g-2">
        <div className="col-md-5">
          <label className="form-label small mb-1" htmlFor="evidenceAddField">Field *</label>
          <select className="form-select form-select-sm" id="evidenceAddField" value={key} disabled={busy} onChange={(event) => { setKey(event.target.value); setText(''); setProblem(''); }}>
            <option value="">Choose a field…</option>
            {fields.map((item) => <option key={item.fieldKey} value={item.fieldKey}>{item.label || item.fieldKey}</option>)}
          </select>
        </div>
        <div className="col-md-7">
          <label className="form-label small mb-1" htmlFor="evidenceAddValue">Value *</label>
          {control()}
        </div>
      </div>
      <label className="form-label small mt-2 mb-1" htmlFor="evidenceAddNote">Where does it come from? (optional, saved with the value)</label>
      <textarea className="form-control form-control-sm" id="evidenceAddNote" rows={2} readOnly={busy} value={note} onChange={(event) => setNote(event.target.value)} />
      {problem && <div className="text-danger small mt-1" role="alert" id="evidenceAddProblem">{problem}</div>}
      {warning && <div className="alert alert-warning small mt-2 mb-0" id="evidenceAddWarning">{warning}</div>}
      <p className="small text-secondary mt-2 mb-0" id="evidenceAddHelp">Recorded as entered by you and not yet verified. It does not close the field&rsquo;s research gaps, and it cannot be removed here.</p>
      <ApiErrorAlert error={failure} />
      {unsure && <p className="small text-secondary mt-2 mb-0" id="evidenceAddMaybe">It may already be saved. Reload to check before adding it again.</p>}
      <div className="d-flex flex-wrap gap-2 mt-2">
        {(unsure || closed)
          ? <button type="button" className="btn btn-sm btn-outline-brand" id="evidenceAddReload" onClick={onReload}>Reload the evidence</button>
          : <button type="submit" className="btn btn-sm btn-brand text-white" id="evidenceAddSave" disabled={busy}>{busy ? 'Saving…' : 'Add this value'}</button>}
        <button type="button" className="btn btn-sm btn-light" id="evidenceAddCancel" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
