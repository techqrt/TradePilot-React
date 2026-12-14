import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { sendAction } from '../api/actions.js';
import { fetchContact } from '../api/contacts.js';
import { isStale, withExpected } from '../api/stale.js';
import { pick, ACTION_STATUS } from '../format/action.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import StaleNotice from './StaleNotice.jsx';

// The confirmation before an email follow-up is sent (PUT notes-actions/action/send/). Sending cannot be undone, so one click on "Send email" only
// opens this step: it names the recipient, shows the subject and message exactly as they will go out, and only "Yes, send the email" sends.
// The server emails the contact from its own sender address (replies go to the signed-in person) and moves the follow-up to Done with the outcome
// "No response" (sent, waiting for a reply).
export default function FollowupSendConfirm({ action, onSent, onCancel, onReload }) {
  const [contact, setContact] = useState({ loading: true, error: null, data: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [stale, setStale] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchContact(action.contactId, { signal: controller.signal })
      .then((data) => setContact({ loading: false, error: null, data }))
      .catch((failure) => { if (!axios.isCancel(failure)) setContact({ loading: false, error: failure, data: null }); });
    return () => controller.abort();
  }, [action.contactId]);

  const person = contact.data;
  const blockedText = contact.error
    ? 'The contact could not be checked, so nothing can be sent. Try again later.'
    : person && person.doNotContact === true ? 'This contact is marked Do not contact. No email can be sent to them.'
      : person && !person.email ? 'This contact has no email address. Add one on the contact page first.' : null;

  const send = async () => {
    if (sending.current || busy || blockedText || !person) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      onSent(await sendAction(withExpected({ action_id: action.actionId }, action)));
    } catch (failure) {
      if (isStale(failure)) setStale(true);
      else if (failure.status === 503) setError({ message: 'The email was not sent: email is not set up on the server, or the mail server refused it. Nothing was changed, so you can try again later.', errors: [] });
      else if (!failure.status || failure.status >= 500) setUnknown(true);
      else setError(failure);
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="card form-card mt-3 mb-3 border-warning" id="followupSendConfirm" role="alertdialog" aria-labelledby="followupSendHeading">
      <div className="section-title" id="followupSendHeading">Send this email now?</div>
      <p className="mb-2"><b>{action.title}</b> <span className="text-secondary">({pick(ACTION_STATUS, action.status)})</span></p>
      {contact.loading && <p className="small text-secondary mb-2" id="followupSendLoading">Checking the contact…</p>}
      {person && <p className="mb-2" id="followupSendTo"><b>To:</b> {person.fullName} {person.email ? <span style={{ overflowWrap: 'anywhere' }}>&lt;{person.email}&gt;</span> : <span className="text-secondary">(no email address)</span>}</p>}
      <p className="mb-1"><b>Subject:</b> <span id="followupSendSubject">{action.subject}</span></p>
      <p className="mb-3" id="followupSendMessage" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{action.message}</p>
      <p className="small text-secondary mb-3">This really sends an email, from the server's sender address; a reply goes to you. It cannot be unsent. The follow-up then moves to Done with the outcome "No response" (sent, waiting for a reply). When they answer, log it as a new activity.</p>
      {blockedText && <div className="alert alert-warning small" role="alert" id="followupSendBlocked">{blockedText}</div>}
      {stale && <StaleNotice onReload={onReload} />}
      {unknown && (
        <div className="alert alert-warning small" role="alert" id="followupSendUnknown">
          There was no clear answer, so the email may have been sent. Check the follow-up before trying again.
          <div className="mt-2"><button type="button" className="btn btn-sm btn-outline-brand" id="followupSendCheck" onClick={onReload}>Check the follow-up</button></div>
        </div>
      )}
      {error && <ApiErrorAlert error={error} />}
      <div className="form-actions">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={busy}>Keep it</button>
        <button type="button" className="btn btn-brand text-white" id="followupSendYes" onClick={send} disabled={busy || contact.loading || Boolean(blockedText) || stale || unknown}>{busy ? 'Sending…' : 'Yes, send the email'}</button>
      </div>
    </div>
  );
}
