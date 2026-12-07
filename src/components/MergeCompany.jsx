import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { mergeCompanies, previewMerge } from '../api/resolution.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import CompanyPicker from './CompanyPicker.jsx';
import LoadingState from './LoadingState.jsx';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Merge two companies that are the same one (MANAGER or ADMIN). This company is one side; the other is chosen here; "Swap" decides which
// stays. The preview changes nothing and is shown first; the merge itself has NO UNDO, so it needs a ticked box and a second click.
export default function MergeCompany({ company, onMerged }) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState(null);
  const [thisStays, setThisStays] = useState(true);
  const [preview, setPreview] = useState({ loading: false, error: null, data: null });
  const [understood, setUnderstood] = useState(false);
  const [run, setRun] = useState({ busy: false, error: null, done: null });
  const sending = useRef(false);
  const mine = { companyId: company.companyId, displayName: company.displayName };
  const survivor = thisStays ? mine : other;
  const duplicate = thisStays ? other : mine;
  const same = other && other.companyId === company.companyId;

  useEffect(() => {
    setUnderstood(false);
    if (!open || !survivor || !duplicate || same) { setPreview({ loading: false, error: null, data: null }); return undefined; }
    const controller = new AbortController();
    setPreview({ loading: true, error: null, data: null });
    previewMerge(survivor.companyId, duplicate.companyId, { signal: controller.signal })
      .then((data) => setPreview({ loading: false, error: null, data }))
      .catch((error) => { if (!axios.isCancel(error)) setPreview({ loading: false, error, data: null }); });
    return () => controller.abort();
  }, [open, survivor?.companyId, duplicate?.companyId, same]); // eslint-disable-line react-hooks/exhaustive-deps

  const data = preview.data;
  const blocked = !data || data.blockers.length > 0;
  const merge = async () => {
    if (sending.current || blocked || !understood) return;
    sending.current = true;
    setRun({ busy: true, error: null, done: null });
    try {
      const done = await mergeCompanies(survivor.companyId, duplicate.companyId);
      setRun({ busy: false, error: null, done });
      onMerged(done);
    } catch (error) {
      sending.current = false;
      setRun({ busy: false, error, done: null });
    }
  };

  if (run.done) {
    return (
      <div className="alert alert-success small mt-3 mb-0" role="status" id="mergeDone">
        Merged: <b>{run.done.duplicateName}</b> is now hidden and <b>{run.done.survivorName}</b> stays. {plural(run.done.contactsMoving, 'contact', 'contacts')}, {plural(run.done.followUpsMoving, 'follow-up', 'follow-ups')} and {plural(run.done.notesMoving, 'note', 'notes')} moved.
        <div className="mt-2"><Link className="btn btn-sm btn-brand text-white" to={`/company?id=${run.done.survivorId}`} id="mergeToSurvivor">Open {run.done.survivorName}</Link></div>
      </div>
    );
  }

  return (
    <div className="card p-3 mt-3" id="mergeCompany">
      <div className="panel-title">Merge a duplicate</div>
      <p className="small text-secondary mb-2">If another company in the list is the same business, merge them. One company stays; the other is hidden for good.</p>
      {!open && <div><button type="button" className="btn btn-sm btn-outline-brand" id="mergeOpen" onClick={() => setOpen(true)}>Merge with another company…</button></div>}
      {open && (
        <>
          <div className="row g-3">
            <div className="col-md-6">
              <div className="small fw-bold">{thisStays ? 'Stays (kept)' : 'Hidden (the duplicate)'}</div>
              {thisStays ? <div className="form-control bg-light" data-side="this">{company.displayName}</div> : <CompanyPicker value={other} onChange={setOther} disabled={run.busy} />}
            </div>
            <div className="col-md-6">
              <div className="small fw-bold">{thisStays ? 'Hidden (the duplicate)' : 'Stays (kept)'}</div>
              {thisStays ? <CompanyPicker value={other} onChange={setOther} disabled={run.busy} /> : <div className="form-control bg-light" data-side="this">{company.displayName}</div>}
            </div>
          </div>
          <div className="mt-2"><button type="button" className="btn btn-sm btn-link p-0" id="mergeSwap" disabled={run.busy} onClick={() => setThisStays((current) => !current)}>Swap: keep {thisStays ? 'the other company' : 'this company'} instead</button></div>
          {same && <div className="alert alert-warning small mt-2 mb-0" id="mergeSame">Choose a different company: a company cannot be merged into itself.</div>}
          {preview.loading && <LoadingState label="Checking what a merge would do…" />}
          <ApiErrorAlert error={preview.error} />
          {data && (
            <div className="mt-3" id="mergePreview">
              <div className="small fw-bold mb-1">What a merge would do</div>
              <ul className="small mb-2">
                <li><b>{data.duplicateName}</b> is hidden and <b>{data.survivorName}</b> stays. {data.survivorName}’s own values are not changed.</li>
                <li>{plural(data.contactsMoving, 'contact moves', 'contacts move')} to {data.survivorName}{data.contactsStayingBehind > 0 && <>; {plural(data.contactsStayingBehind, 'contact stays', 'contacts stay')} behind because {data.survivorName} already has that email{data.doNotContactCarried > 0 && <> ({plural(data.doNotContactCarried, 'Do-not-contact flag is', 'Do-not-contact flags are')} copied across)</>}</>}.</li>
                <li>{plural(data.followUpsMoving, 'follow-up moves', 'follow-ups move')} and {plural(data.notesMoving, 'note moves', 'notes move')}{data.notesStayingBehind > 0 && <>; {plural(data.notesStayingBehind, 'note stays', 'notes stay')} behind because {data.notesStayingBehind === 1 ? 'it rests' : 'they rest'} on evidence</>}.</li>
                {data.nameBecomesAlias && <li>The hidden company’s name is saved on {data.survivorName} as another name.</li>}
                <li>Profile values, claims, scores, research runs and gaps stay with the hidden company and are no longer shown.</li>
              </ul>
              {data.blockers.length > 0 && <div className="alert alert-warning small" role="alert" id="mergeBlockers"><b>It cannot go ahead right now:</b><ul className="mb-0">{data.blockers.map((text) => <li key={text}>{text}</li>)}</ul></div>}
              <div className="alert alert-danger small" role="note" id="mergeWarning"><b>This cannot be undone.</b> {data.duplicateName} will answer “not found” everywhere afterwards and cannot be restored.</div>
              <div className="form-check mb-2">
                <input className="form-check-input" type="checkbox" id="mergeUnderstood" checked={understood} disabled={blocked || run.busy} onChange={(event) => setUnderstood(event.target.checked)} />
                <label className="form-check-label small" htmlFor="mergeUnderstood">I understand that this cannot be undone.</label>
              </div>
              <ApiErrorAlert error={run.error} />
              <div className="d-flex gap-2 mt-2">
                <button type="button" className="btn btn-sm btn-danger" id="mergeRun" disabled={blocked || !understood || run.busy} onClick={merge}>{run.busy ? 'Merging…' : `Merge ${data.duplicateName} into ${data.survivorName}`}</button>
                <button type="button" className="btn btn-sm btn-light" id="mergeCancel" disabled={run.busy} onClick={() => { setOpen(false); setOther(null); setThisStays(true); }}>Cancel</button>
              </div>
            </div>
          )}
          {!data && !preview.loading && <div className="mt-2"><button type="button" className="btn btn-sm btn-light" id="mergeCancel" onClick={() => { setOpen(false); setOther(null); setThisStays(true); }}>Cancel</button></div>}
        </>
      )}
    </div>
  );
}
