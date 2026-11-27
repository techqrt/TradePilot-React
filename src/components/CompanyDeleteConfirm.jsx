import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchActionCount } from '../api/actions.js';
import { deleteCompany } from '../api/companies.js';
import { fetchContacts } from '../api/contacts.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

const UNFINISHED = ['DRAFT', 'OPEN', 'IN_PROGRESS'];
const many = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;

// How many records disappear with the company. Throws if any answer is missing a number, so "none" is never guessed.
async function loadAttached(companyId, signal) {
  const [contacts, flagged, followups] = await Promise.all([
    fetchContacts({ companyId, limit: 1 }, { signal }),
    fetchContacts({ companyId, limit: 1, filterKey: 'doNotContact', filterValue: 'true' }, { signal }),
    fetchActionCount({ companyId }, { signal }),
  ]);
  const attached = {
    contacts: contacts?.totalCount,
    doNotContact: flagged?.totalCount,
    followups: followups?.total,
    unfinished: UNFINISHED.reduce((sum, status) => sum + followups?.byStatus?.[status], 0),
  };
  if (!Object.values(attached).every(Number.isInteger)) throw new Error('unexpected answer');
  return attached;
}

function Attached({ attached }) {
  if (attached === null) return <p className="small text-secondary mb-3" id="companyDeleteAttached">Checking its contacts and follow-ups…</p>;
  if (attached === 'failed') {
    return <div className="alert alert-warning small mb-3" id="companyDeleteAttached">Could not check its contacts and follow-ups. Any that exist will disappear with the company.</div>;
  }
  const { contacts, followups, unfinished } = attached;
  if (contacts === 0 && followups === 0) return <p className="small text-secondary mb-3" id="companyDeleteAttached">It has no contacts or follow-ups.</p>;
  return (
    <div className="alert alert-warning small mb-3" id="companyDeleteAttached">
      <b>{many(contacts, 'contact')} and {many(followups, 'follow-up')} will disappear with it</b>
      {followups > 0 && ` (${unfinished.toLocaleString()} of the follow-ups unfinished: draft, open or in progress)`}. They leave every list and count, and cannot be opened, changed or moved to another company afterwards.
    </div>
  );
}

// The confirmation before a delete (DELETE companies/company/delete/). One click on "Delete" sends nothing: this step names the company, says
// what goes with it, and only "Yes, delete" sends the request. A 404 means it is already gone.
export default function CompanyDeleteConfirm({ company, onDeleted, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // null = still checking, an object = what is attached, 'failed' = could not check
  const [attached, setAttached] = useState(null);
  const gone = error?.status === 404;

  useEffect(() => {
    const controller = new AbortController();
    setAttached(null);
    loadAttached(company.companyId, controller.signal)
      .then(setAttached)
      .catch((failure) => { if (!axios.isCancel(failure) && !controller.signal.aborted) setAttached('failed'); });
    return () => controller.abort();
  }, [company.companyId]);

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteCompany(company.companyId);
      onDeleted();
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  };

  const flagged = typeof attached === 'object' ? attached?.doNotContact || 0 : 0;
  return (
    <div className="card form-card mb-3 border-danger" id="companyDeleteConfirm" role="alertdialog" aria-labelledby="companyDeleteHeading">
      <div className="section-title text-danger" id="companyDeleteHeading">Delete this company?</div>
      <p className="mb-2"><b>{company.displayName}</b> {company.primaryDomain && <span className="text-secondary">({company.primaryDomain})</span>}</p>
      <p className="small text-secondary mb-3">The company and its profile disappear from every screen, together with its contacts and follow-ups. The server keeps the records for its audit trail, but they cannot be brought back from here.</p>
      <Attached attached={attached} />
      {flagged > 0 && (
        <div className="alert alert-danger small mb-3" id="companyDeleteDnc"><b>{many(flagged, 'contact')} marked Do not contact.</b> Deleting the company also removes {flagged === 1 ? 'that warning' : 'those warnings'}: the same {flagged === 1 ? 'person' : 'people'} could be added again without {flagged === 1 ? 'it' : 'them'}.</div>
      )}
      {error && !gone && <ApiErrorAlert error={error} />}
      {gone && <div className="alert alert-warning small mb-3" role="alert" id="companyDeleteGone">This company is already gone: it was deleted or deactivated by someone else. <Link to="/companies">Back to companies</Link></div>}
      <div className="form-actions">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={busy}>Keep it</button>
        <button type="button" className="btn btn-danger" id="companyDeleteYes" onClick={remove} disabled={busy || gone || attached === null}>{busy ? 'Deleting…' : 'Yes, delete'}</button>
      </div>
    </div>
  );
}
