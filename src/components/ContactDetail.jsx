import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchCompany } from '../api/companies.js';
import { fetchContact } from '../api/contacts.js';
import { canDeleteContact, canEditContact, canVerifyContact } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import { UNKNOWN, confidenceLabel, dateLabel, initials, personName } from '../format/company.js';
import { BUYING_ROLE, CHANNEL, DEPARTMENT, INFLUENCE, SENIORITY, humanize, label, safeUrl } from '../format/contact.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import ContactDeleteConfirm from './ContactDeleteConfirm.jsx';
import ContactEditForm from './ContactEditForm.jsx';
import ContactTimeline from './ContactTimeline.jsx';
import { EmailLink, LinkedInLink } from './ContactFields.jsx';
import LoadingState from './LoadingState.jsx';
import ContactVerifyConfirm from './ContactVerifyConfirm.jsx';
import StatusBadge from './StatusBadge.jsx';

// contact_id must be a positive integer. The digit cap keeps it exact as a JavaScript number.
const VALID_ID = /^[1-9]\d{0,14}$/;

function Detail({ label: name, children }) {
  return <div><span>{name}</span><b style={{ overflowWrap: 'anywhere' }}>{children}</b></div>;
}

// The contact detail, bound to GET companies/contact/get/. Its history (ContactTimeline) is below, once the contact has loaded.
export default function ContactDetail() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Arriving from Add contact: show "added" once, then drop it from the history entry so a reload does not repeat it.
  const [justCreated] = useState(() => location.state?.created === true);
  useEffect(() => {
    if (justCreated) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [state, setState] = useState({ loading: Boolean(id), error: null, contact: null });
  const [reloadKey, setReloadKey] = useState(0);
  const { user } = useSession();
  const [editing, setEditing] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyNote, setVerifyNote] = useState('');
  // undefined = not looked up yet, null = unknown (lookup failed), number = the sales owner of the contact's company
  const [companyOwner, setCompanyOwner] = useState({ companyId: null, ownerId: undefined });

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setState({ loading: true, error: null, contact: null });
    setEditing(false);
    setVerifying(false);
    setVerifyNote('');
    setUpdated(false);
    setDeleting(false);
    fetchContact(id,{ signal: controller.signal })
      .then((contact) => setState({ loading: false, error: null, contact }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        setState({ loading: false, error, contact: null });
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  // A contact carries who added it but not who owns its company. A SALES user who did not add it may still edit it as the company's
  // owner, so look that up (one request) only when it can change the answer.
  const contactForOwner = state.contact;
  const needsOwner = Boolean(contactForOwner && user?.userId && user.role === 'SALES' && contactForOwner.createdById !== user.userId);
  useEffect(() => {
    if (!needsOwner) return undefined;
    const controller = new AbortController();
    fetchCompany(contactForOwner.companyId, { signal: controller.signal })
      .then((company) => setCompanyOwner({ companyId: contactForOwner.companyId, ownerId: company.ownerId }))
      .catch((error) => { if (!axios.isCancel(error)) setCompanyOwner({ companyId: contactForOwner.companyId, ownerId: null }); });
    return () => controller.abort();
  }, [needsOwner, contactForOwner?.companyId]);

  const back = <Link className="btn btn-sm btn-outline-brand" to="/contacts">Back to contacts</Link>;

  if (!id) {
    return (
      <div className="card p-4 mb-3" id="contactNotice">
        <p className="mb-3">{raw ? 'That is not a valid contact link.' : 'No contact selected.'} Open a contact from the list.</p>
        <div>{back}</div>
      </div>
    );
  }
  if (state.loading) return <LoadingState label="Loading contact…" />;
  if (state.error?.status === 404) {
    return (
      <div className="card p-4 mb-3" id="contactNotice">
        <p className="mb-3">This contact was not found. It may have been deactivated or the link may be wrong.</p>
        <div>{back}</div>
      </div>
    );
  }
  if (state.error) {
    return (
      <div className="card p-4 mb-3">
        <ApiErrorAlert error={state.error} />
        <div className="d-flex gap-2 mt-3">
          <button type="button" className="btn btn-sm btn-outline-brand" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          {back}
        </div>
      </div>
    );
  }

  const contact = state.contact;
  const ownerKnown = companyOwner.companyId === contact.companyId ? companyOwner.ownerId : undefined;
  const ownerPending = needsOwner && ownerKnown === undefined;
  // If the company lookup fails the button stays enabled and the server's 403 speaks.
  const mayEdit = canEditContact(user, contact, ownerKnown) || (needsOwner && ownerKnown === null);
  const editTitle = !user?.userId ? 'Loading your profile…' : ownerPending ? 'Checking whether you may edit this contact…' : mayEdit ? 'Edit this contact' : 'Only the person who added this contact, the owner of its company, a manager or an admin can edit it.';
  const doNotContact = contact.doNotContact === true;
  const mayDelete = canDeleteContact(user, contact);
  const hasHandle = Boolean(String(contact.email || '').trim() || String(contact.phone || '').trim());
  const mayVerify = canVerifyContact(user) && hasHandle;
  const verifyTitle = !hasHandle ? 'This contact has no email or phone to verify.' : 'Mark as verified, using the company\'s verified evidence';
  const deleteTitle = !user?.userId ? 'Loading your profile…' : mayDelete ? 'Delete this contact' : 'Only the person who added this contact, a manager or an admin can delete it.';
  return (
    <>
      <div className="profile-hero card" id="contactHeader">
        <div className="d-flex gap-3 align-items-center">
          <span className="avatar avatar-xl" aria-hidden="true">{initials(contact.fullName)}</span>
          <div>
            <div className="eyebrow">CONTACT</div>
            <h1 className="mb-1">{contact.fullName || UNKNOWN}</h1>
            <p className="mb-1 text-secondary">
              {contact.jobTitle || UNKNOWN}
              {' · '}
              {contact.companyId ? <Link to={`/company?id=${contact.companyId}`}>{contact.companyName || UNKNOWN}</Link> : UNKNOWN}
            </p>
            <div>
              <StatusBadge status={contact.verificationStatus} />
              {doNotContact && <span className="badge text-bg-danger ms-1">Do not contact</span>}
            </div>
          </div>
        </div>
        <div className="profile-actions">
          {doNotContact
            ? <button type="button" className="btn btn-brand text-white" disabled title="This person is marked Do not contact">Start follow-up</button>
            : <Link className="btn btn-brand text-white" to={`/followup-new?contact_id=${contact.contactId}&company_id=${contact.companyId}`}>Start follow-up</Link>}
          <button type="button" className="btn btn-outline-brand" id="contactEditButton" disabled={!mayEdit || editing || deleting} title={editTitle} onClick={() => { setUpdated(false); setEditing(true); }}>Edit</button>
          {canVerifyContact(user) && <button type="button" className="btn btn-outline-brand" id="contactVerifyButton" disabled={!mayVerify || editing || deleting || verifying} title={verifyTitle} onClick={() => { setUpdated(false); setVerifyNote(''); setVerifying(true); }}>{contact.verificationStatus === 'VERIFIED' ? 'Renew verification' : 'Mark as verified'}</button>}
          <button type="button" className="btn btn-outline-danger" id="contactDeleteButton" disabled={!mayDelete || editing || deleting} title={deleteTitle} onClick={() => { setUpdated(false); setDeleting(true); }}>Delete</button>
        </div>
      </div>
      {deleting && (
        <ContactDeleteConfirm
          contact={contact}
          onCancel={() => setDeleting(false)}
          onDeleted={() => navigate('/contacts', { state: { deleted: true } })}
        />
      )}
      {verifying && <ContactVerifyConfirm contact={contact} onCancel={() => setVerifying(false)} onDone={(made) => { setState({ loading: false, error: null, contact: made }); setVerifying(false); setVerifyNote('Contact verified: the company\'s verified evidence names this email or phone.'); }} />}
      {verifyNote && <div className="alert alert-success small mt-3 mb-0" role="status" id="contactVerifiedNote">{verifyNote}</div>}
      {updated && <div className="alert alert-success small mt-3 mb-0" role="status" id="contactUpdatedNote">Contact updated.</div>}
      {justCreated && <div className="alert alert-success small mt-3 mb-0" role="status" id="contactCreatedNote">Contact added.</div>}
      {doNotContact && (
        <div className="alert alert-danger small mt-3 mb-0" role="note" id="contactDncNote">
          <b>Do not contact.</b> This person has asked not to be contacted, so no outreach should be started.
        </div>
      )}
      {editing && (
        <ContactEditForm
          contact={contact}
          onCancel={() => setEditing(false)}
          onReload={() => setReloadKey((key) => key + 1)}
          onSaved={(saved) => { setVerifyNote(contact.verificationStatus === 'VERIFIED' && saved.verificationStatus !== 'VERIFIED' ? 'The email or phone changed, so the verification was removed. Verify again once the company\'s evidence names the new one.' : ''); setState({ loading: false, error: null, contact: saved }); setEditing(false); setUpdated(true); }}
        />
      )}
      {!editing && (
      <div className="row g-3 mt-0 mb-3">
        <div className="col-lg-4">
          <div className="card p-3 h-100" id="contactDetails">
            <div className="panel-title">Contact details</div>
            <div className="detail-list">
              <Detail label="Email"><EmailLink value={contact.email} /></Detail>
              <Detail label="Phone">{contact.phone || UNKNOWN}</Detail>
              <Detail label="LinkedIn">{contact.linkedinUrl ? (safeUrl(contact.linkedinUrl) ? <LinkedInLink value={contact.linkedinUrl} /> : contact.linkedinUrl) : UNKNOWN}</Detail>
              <Detail label="Preferred channel">{label(CHANNEL, contact.preferredChannel)}</Detail>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card p-3 h-100" id="contactRole">
            <div className="panel-title">Role</div>
            <div className="detail-list">
              <Detail label="Seniority">{label(SENIORITY, contact.seniority)}</Detail>
              <Detail label="Department">{label(DEPARTMENT, contact.department)}</Detail>
              <Detail label="Buying role">{label(BUYING_ROLE, contact.buyingRole)}</Detail>
              <Detail label="Influence">{label(INFLUENCE, contact.influenceLevel)}</Detail>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card p-3 h-100" id="contactRecord">
            <div className="panel-title">Record</div>
            <div className="detail-list">
              <Detail label="Data origin">{humanize(contact.dataOrigin)}</Detail>
              <Detail label="External reference">{contact.externalRef || UNKNOWN}</Detail>
              <Detail label="Confidence">{confidenceLabel(contact.confidence)}</Detail>
              <Detail label="Last verified">{dateLabel(contact.lastVerifiedAt)}</Detail>
              <Detail label="Added">{dateLabel(contact.createdAt)}</Detail>
              <Detail label="Added by">{personName(contact.createdByName, contact.createdById)}</Detail>
              <Detail label="Last updated">{dateLabel(contact.updatedAt)}</Detail>
            </div>
          </div>
        </div>
      </div>
      )}
      <ContactTimeline key={contact.contactId} contactId={contact.contactId} companyId={contact.companyId} />
    </>
  );
}
