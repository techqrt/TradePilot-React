import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchContacts } from '../api/contacts.js';
import { UNKNOWN, initials } from '../format/company.js';
import { BUYING_ROLE, label } from '../format/contact.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import { EmailLink, LinkedInLink } from './ContactFields.jsx';
import LoadingState from './LoadingState.jsx';
import { Pager } from './listParts.jsx';
import StatusBadge from './StatusBadge.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;
const PAGE_SIZE = 5;

// The company page's contacts card, bound to GET companies/contact/get_all/?company_id=<n>.
// The API has no ranking of "key" contacts, so this lists every active contact of the company.
export default function CompanyContactsCard() {
  const [params] = useSearchParams();
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [view, setView] = useState({ id, page: 1 });
  const page = view.id === id ? view.page : 1; // a different company always starts on page 1
  const [state, setState] = useState({ loading: Boolean(id), error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchContacts({ companyId: id, page, limit: PAGE_SIZE, sortBy: 'createdAt', sortOrder: 'desc' }, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        if (error.fieldErrors?.page_num && page > 1) { setView({ id, page: 1 }); return; }
        setState((current) => ({ loading: false, error, result: error.status === 404 ? null : current.result }));
      });
    return () => controller.abort();
  }, [id, page, reloadKey]);

  if (!id) return null;
  const { loading, error, result } = state;
  const rows = result?.data || [];

  return (
    <div className="card p-3 h-100" id="companyContacts">
      <div className="d-flex justify-content-between align-items-baseline">
        <div className="panel-title">Contacts</div>
        <div className="d-flex align-items-baseline gap-2">
          {result && <small className="text-secondary">{result.totalCount.toLocaleString()} in total</small>}
          {error?.status !== 404 && <Link className="btn btn-sm btn-outline-brand" id="companyAddContact" to={`/contact-new?company_id=${id}`}>Add contact</Link>}
        </div>
      </div>

      {error?.status === 404 && <p className="small text-secondary mt-3 mb-0">This company was not found.</p>}
      {error && error.status !== 404 && (
        <div className="mt-2">
          <ApiErrorAlert error={error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-3" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      )}
      {!error && loading && !result && <LoadingState label="Loading contacts…" />}
      {!error && result && result.totalCount === 0 && <p className="small text-secondary mt-3 mb-0" id="companyContactsEmpty">No contacts for this company yet.</p>}

      {!error && result && rows.length > 0 && (
        <>
          <div style={{ opacity: loading ? 0.55 : 1 }} aria-busy={loading}>
            {rows.map((contact) => {
              const role = [contact.jobTitle, label(BUYING_ROLE, contact.buyingRole)].filter((text) => text && text !== UNKNOWN).join(' · ');
              return (
                <div key={contact.contactId} className="d-flex gap-2 align-items-start py-3 border-bottom" data-contact-id={contact.contactId}>
                  <span className="avatar" aria-hidden="true">{initials(contact.fullName)}</span>
                  <div style={{ minWidth: 0 }}>
                    <Link to={`/contact-detail?id=${contact.contactId}`}><b>{contact.fullName || UNKNOWN}</b></Link>
                    <small className="d-block text-secondary">{role || UNKNOWN}</small>
                    <div className="small" style={{ overflowWrap: 'anywhere' }}>
                      <EmailLink value={contact.email} />
                      {contact.linkedinUrl && <> · <LinkedInLink value={contact.linkedinUrl} /></>}
                    </div>
                    <div className="mt-1">
                      <StatusBadge status={contact.verificationStatus} />
                      {contact.doNotContact === true && <span className="badge text-bg-danger ms-1">Do not contact</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {result.totalPage > 1 && (
            <Pager
              result={result} rows={rows} limit={PAGE_SIZE} loading={loading} rangeId="companyContactsRange"
              onPrevious={() => setView({ id, page: page - 1 })}
              onNext={() => setView({ id, page: page + 1 })}
            />
          )}
        </>
      )}
    </div>
  );
}
