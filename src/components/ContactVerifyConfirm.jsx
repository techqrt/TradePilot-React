import { useRef, useState } from 'react';
import { verifyContact } from '../api/contacts.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// "Mark as verified" (PUT companies/contact/verify/). Evidence decides: the server accepts only when the company's profile already holds a
// verified value equal to this contact's email or phone, so the usual order is to confirm the claim in the company's evidence first. A 409
// shows the server's words (nothing was changed); a 404 or 403 offers only to close; a 5xx or no answer says it may have been saved.
export default function ContactVerifyConfirm({ contact, onCancel, onDone }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const sending = useRef(false); // clicks can arrive faster than the button is disabled
  const renewing = contact.verificationStatus === 'VERIFIED';

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      onDone(await verifyContact(contact.contactId));
    } catch (error) {
      sending.current = false;
      setBusy(false);
      setFailure(error);
    }
  };

  const unsure = failure && (failure.status === 0 || failure.status >= 500);
  const closed = failure?.status === 404 || failure?.status === 403;

  return (
    <div className="card p-3 mt-3 border-secondary-subtle" id="contactVerifyPanel" role="group" aria-label="Verify this contact">
      <div className="panel-title">{renewing ? 'Renew the verification' : 'Mark this contact as verified'}</div>
      <p className="small mb-2" id="contactVerifyHelp">This works only when the company&rsquo;s profile already holds a <b>verified</b> value equal to this contact&rsquo;s email or phone. If it does not, confirm the claim in the company&rsquo;s evidence list first, then come back. Nobody can verify a contact on their word alone.</p>
      <ApiErrorAlert error={failure} />
      {unsure && <p className="small text-secondary mb-2" id="contactVerifyMaybe">It may already be saved. Close this and check the status before trying again.</p>}
      <div className="d-flex flex-wrap gap-2">
        {!(unsure || closed) && <button type="button" className="btn btn-sm btn-brand text-white" id="contactVerifySave" disabled={busy} onClick={send}>{busy ? 'Checking…' : renewing ? 'Renew' : 'Verify'}</button>}
        <button type="button" className="btn btn-sm btn-light" id="contactVerifyCancel" disabled={busy} onClick={onCancel}>{failure ? 'Close' : 'Cancel'}</button>
      </div>
    </div>
  );
}
