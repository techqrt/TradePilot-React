import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchContact } from '../api/contacts.js';
import { UNKNOWN, confidenceLabel, dateLabel, initials } from '../format/company.js';
import { BUYING_ROLE, CHANNEL, DEPARTMENT, INFLUENCE, SENIORITY, humanize, label, safeUrl } from '../format/contact.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import { EmailLink, LinkedInLink } from './ContactFields.jsx';
import LoadingState from './LoadingState.jsx';
import StatusBadge from './StatusBadge.jsx';

// contact_id must be a positive integer. The digit cap keeps it exact as a JavaScript number.
const VALID_ID = /^[1-9]\d{0,14}$/;

function Detail({ label: name, children }) {
  return <div><span>{name}</span><b style={{ overflowWrap: 'anywhere' }}>{children}</b></div>;
}

// The contact detail, bound to GET companies/contact/get/. The engagement timeline below it is still
// sample data and is labelled as such; it stays hidden until a contact has loaded.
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

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setState({ loading: true, error: null, contact: null });
    fetchContact(id, { signal: controller.signal })
      .then((contact) => setState({ loading: false, error: null, contact }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        setState({ loading: false, error, contact: null });
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  const loaded = Boolean(state.contact);
  useEffect(() => {
    const sections = document.getElementById('contactDemoSections');
    if (sections) sections.hidden = !loaded;
  }, [loaded]);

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
  const doNotContact = contact.doNotContact === true;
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
            : <Link className="btn btn-brand text-white" to="/followup-new">Start follow-up</Link>}
          <button type="button" className="btn btn-outline-brand" disabled title="Editing is not connected to the server yet">Edit</button>
        </div>
      </div>
      {justCreated && <div className="alert alert-success small mt-3 mb-0" role="status" id="contactCreatedNote">Contact added.</div>}
      {doNotContact && (
        <div className="alert alert-danger small mt-3 mb-0" role="note" id="contactDncNote">
          <b>Do not contact.</b> This person has asked not to be contacted, so no outreach should be started.
        </div>
      )}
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
              <Detail label="Last updated">{dateLabel(contact.updatedAt)}</Detail>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
