import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchActionCount } from '../api/actions.js';
import { deleteContact } from '../api/contacts.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

const BLOCKING = ['OPEN', 'IN_PROGRESS'];

// Since 2026-12-07 the server refuses (409) to delete a contact that has open or in-progress follow-ups; drafts do not block and stay as they are.
function LinkedFollowups({ blocking, drafts }) {
  if (blocking === null) return <p className="small text-secondary mb-3" id="contactDeleteFollowups">Checking for linked follow-ups…</p>;
  if (blocking === 'failed') {
    return <div className="alert alert-warning small mb-3" id="contactDeleteFollowups">Could not check for linked follow-ups. If any are open or in progress the server will refuse the delete and say so.</div>;
  }
  if (blocking === 0) {
    return <p className="small text-secondary mb-3" id="contactDeleteFollowups">No open or in-progress follow-ups are linked to this contact.{drafts > 0 ? ` ${drafts} draft${drafts === 1 ? ' is' : 's are'} linked and will stay on the Follow-ups list.` : ''}</p>;
  }
  const one = blocking === 1;
  return (
    <div className="alert alert-danger small mb-3" id="contactDeleteFollowups">
      <b>{blocking} open or in-progress follow-up{one ? ' is' : 's are'} linked to this contact.</b> The contact cannot be deleted until {one ? 'it is' : 'they are'} finished, cancelled or given to someone else. Open the <Link to="/followups">Follow-ups</Link> list to do that.
    </div>
  );
}

// The confirmation before a delete (DELETE companies/contact/delete/). One click on "Delete" sends nothing: this step names the contact and
// says what will happen, and only "Yes, delete" sends the request. A 404 means it is already gone.
export default function ContactDeleteConfirm({ contact, onDeleted, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // null = still checking, a number = open or in-progress follow-ups linked to this contact, 'failed' = could not check
  const [blocking, setBlocking] = useState(null);
  const [drafts, setDrafts] = useState(0);
  const gone = error?.status === 404;

  useEffect(() => {
    const controller = new AbortController();
    setBlocking(null);
    fetchActionCount({ contactId: contact.contactId }, { signal: controller.signal })
      .then((count) => {
        const total = BLOCKING.reduce((sum, status) => sum + count?.byStatus?.[status], 0);
        setDrafts(Number.isInteger(count?.byStatus?.DRAFT) ? count.byStatus.DRAFT : 0);
        setBlocking(Number.isInteger(total) ? total : 'failed');
      })
      .catch((failure) => { if (!axios.isCancel(failure)) setBlocking('failed'); });
    return () => controller.abort();
  }, [contact.contactId]);

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteContact(contact.contactId);
      onDeleted();
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  };

  return (
    <div className="card form-card mt-3 mb-3 border-danger" id="contactDeleteConfirm" role="alertdialog" aria-labelledby="contactDeleteHeading">
      <div className="section-title text-danger" id="contactDeleteHeading">Delete this contact?</div>
      <p className="mb-2"><b>{contact.fullName}</b> {contact.companyName && <span className="text-secondary">({contact.companyName})</span>}</p>
      <p className="small text-secondary mb-3">They disappear from the Contacts list, the company page and the contact choices in follow-up forms. The server keeps the record for its audit trail, but it cannot be brought back from here.</p>
      {contact.doNotContact === true && (
        <div className="alert alert-danger small mb-3" id="contactDeleteDnc"><b>Marked Do not contact.</b> Deleting the record also removes that warning: the same person could be added again without it, even with the same email.</div>
      )}
      <LinkedFollowups blocking={blocking} drafts={drafts} />
      {error && !gone && <ApiErrorAlert error={error} />}
      {gone && <div className="alert alert-warning small mb-3" role="alert" id="contactDeleteGone">This contact is already gone: it was deleted or deactivated by someone else. <Link to="/contacts">Back to contacts</Link></div>}
      <div className="form-actions">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={busy}>Keep it</button>
        <button type="button" className="btn btn-danger" id="contactDeleteYes" onClick={remove} disabled={busy || gone || blocking === null || (Number.isInteger(blocking) && blocking > 0)}>{busy ? 'Deleting…' : 'Yes, delete'}</button>
      </div>
    </div>
  );
}
