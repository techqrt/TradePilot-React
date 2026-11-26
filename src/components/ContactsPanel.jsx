import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { fetchContacts } from '../api/contacts.js';
import { UNKNOWN, confidenceLabel, dateLabel } from '../format/company.js';
import { BUYING_ROLE, DEPARTMENT, FILTERS, SENIORITY, humanize, label } from '../format/contact.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import { EmailLink, LinkedInLink } from './ContactFields.jsx';
import LoadingState from './LoadingState.jsx';
import { Pager, SortHeader } from './listParts.jsx';
import StatusBadge from './StatusBadge.jsx';

const PAGE_SIZES = [10, 25, 50, 100];
const SEARCH_DELAY_MS = 300;

// Contacts list, bound to GET companies/contact/get_all/. It shows only what the API provides.
export default function ContactsPanel() {
  const location = useLocation();
  const navigate = useNavigate();
  // Arriving from a delete on the contact page: show "deleted" once, then drop it from the history entry so a reload does not repeat it.
  const [justDeleted] = useState(() => location.state?.deleted === true);
  useEffect(() => {
    if (justDeleted) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Newest first by default: the server's own default order is not by age, which hides a contact you just added.
  const [filters, setFilters] = useState({ search: '', filterKey: '', filterValue: '', sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 10 });
  const [searchText, setSearchText] = useState('');
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);

  // Any filter, sort or page-size change goes back to page 1: a page that no longer exists is a 400.
  const change = (patch) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.search === searchText.trim() ? current : { ...current, search: searchText.trim(), page: 1 }));
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const queryKey = JSON.stringify({
    page: filters.page, limit: filters.limit, search: filters.search,
    filterKey: filters.filterValue ? filters.filterKey : '', filterValue: filters.filterValue,
    sortBy: filters.sortBy, sortOrder: filters.sortBy ? filters.sortOrder : '',
  });

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchContacts(JSON.parse(queryKey), { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        if (error.fieldErrors?.page_num && JSON.parse(queryKey).page > 1) { change({}); return; }
        setState((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [queryKey, reloadKey]);

  const sort = (field) => change(filters.sortBy === field
    ? { sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc' }
    : { sortBy: field, sortOrder: 'asc' });
  const filtered = Boolean(filters.search || (filters.filterKey && filters.filterValue));
  const clearFilters = () => { setSearchText(''); setFilters((current) => ({ ...current, search: '', filterKey: '', filterValue: '', page: 1 })); };
  const valueOptions = filters.filterKey ? Object.entries(FILTERS[filters.filterKey].options) : [];

  const { loading, error, result } = state;
  const rows = result?.data || [];
  const total = result?.totalCount;
  const sortProps = { sortBy: filters.sortBy, sortOrder: filters.sortOrder, onSort: sort };

  return (
    <>
      {justDeleted && <div className="alert alert-success small" role="status" id="contactsDeletedNote">Contact deleted.</div>}
      <div className="row g-3 mb-3">
        <div className="col-md-3">
          <div className="card p-3">
            <small className="text-secondary">{filtered ? 'Matching contacts' : 'Contacts'}</small>
            <div className="metric-number" aria-live="polite">{total === undefined ? '…' : total.toLocaleString()}</div>
          </div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="toolbar">
          <div className="filter-search">
            <i className="bi bi-search" />
            <input aria-label="Search contacts" placeholder="Search by name" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
          </div>
          <select aria-label="Filter by" className="form-select form-select-sm" value={filters.filterKey} onChange={(event) => change({ filterKey: event.target.value, filterValue: '' })}>
            <option value="">No filter</option>
            {Object.entries(FILTERS).map(([key, { label: text }]) => <option key={key} value={key}>{text}</option>)}
          </select>
          {filters.filterKey && (
            <select aria-label="Filter value" className="form-select form-select-sm" value={filters.filterValue} onChange={(event) => change({ filterValue: event.target.value })}>
              <option value="">Choose…</option>
              {valueOptions.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          )}
          <select aria-label="Rows per page" className="form-select form-select-sm" style={{ maxWidth: '7.5rem' }} value={filters.limit} onChange={(event) => change({ limit: Number(event.target.value) })}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
          </select>
        </div>

        {error && (
          <div className="p-3">
            <ApiErrorAlert error={error} />
            <button type="button" className="btn btn-sm btn-outline-brand mt-3" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          </div>
        )}

        {!error && loading && !result && <LoadingState label="Loading contacts…" />}

        {!error && result && total === 0 && (
          <div className="p-5 text-center text-secondary" id="contactsEmpty">
            {filtered ? (
              <>
                <p className="mb-2">No contacts match these filters.</p>
                <button type="button" className="btn btn-sm btn-outline-brand" onClick={clearFilters}>Clear filters</button>
              </>
            ) : (
              <p className="mb-0">There are no contacts yet.</p>
            )}
          </div>
        )}

        {!error && result && total > 0 && (
          <>
            <div className="table-responsive" style={{ opacity: loading ? 0.55 : 1 }} aria-busy={loading}>
              <table className="table table-hover align-middle mb-0" id="contactsTable">
                <thead>
                  <tr>
                    <SortHeader field="fullName" label="Person" {...sortProps} />
                    <th>Company</th>
                    <SortHeader field="seniority" label="Role" {...sortProps} />
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Verification</th>
                    <th>Confidence</th>
                    <th>Source</th>
                    <SortHeader field="createdAt" label="Added" {...sortProps} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((contact) => {
                    const detail = [label(SENIORITY, contact.seniority), label(DEPARTMENT, contact.department)].filter((text) => text !== UNKNOWN).join(' · ');
                    return (
                      <tr key={contact.contactId}>
                        <td>
                          <Link to={`/contact-detail?id=${contact.contactId}`}><b>{contact.fullName || UNKNOWN}</b></Link>
                          <small>{contact.jobTitle || UNKNOWN}</small>
                          {contact.linkedinUrl && <small><LinkedInLink value={contact.linkedinUrl} /></small>}
                        </td>
                        <td>{contact.companyId ? <Link to={`/company?id=${contact.companyId}`}>{contact.companyName || UNKNOWN}</Link> : UNKNOWN}</td>
                        <td>{label(BUYING_ROLE, contact.buyingRole)}{detail && <small>{detail}</small>}</td>
                        <td><EmailLink value={contact.email} /></td>
                        <td>{contact.phone || UNKNOWN}</td>
                        <td>
                          <StatusBadge status={contact.verificationStatus} />
                          {contact.doNotContact === true && <span className="badge text-bg-danger ms-1">Do not contact</span>}
                        </td>
                        <td>{confidenceLabel(contact.confidence)}</td>
                        <td>{humanize(contact.dataOrigin)}</td>
                        <td>{dateLabel(contact.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              result={result} rows={rows} limit={filters.limit} loading={loading} rangeId="contactsRange"
              onPrevious={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
              onNext={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
            />
          </>
        )}
      </div>
    </>
  );
}
