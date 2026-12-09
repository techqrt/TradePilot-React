import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { searchFromUrl } from '../api/search.js';
import { fetchCompanies, restoreCompany } from '../api/companies.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import { KIND_LABELS, UNKNOWN, confidenceLabel, contactCountLabel, creatorLabel, currentScoreLabel, dateLabel, kindLabel, market, ownerLabel } from '../format/company.js';
import { personLabel } from '../format/people.js';
import useUsers from '../hooks/useUsers.js';
import { SortHeader } from './listParts.jsx';
import LoadingState from './LoadingState.jsx';
import { useSession } from '../auth/session.js';
import { canDeleteCompany } from '../auth/permissions.js';

const many = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;

// "Company deleted." with what the server hid and, for a MANAGER or ADMIN, an Undo (PUT companies/company/restore/).
function DeletedNote({ info, onRestored }) {
  const { user } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [restored, setRestored] = useState(false);
  const hidden = info.hidden;
  const counts = hidden && [hidden.hiddenContacts, hidden.hiddenFollowUps, hidden.hiddenDoNotContact].every(Number.isInteger) ? hidden : null;
  const undo = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await restoreCompany(info.company.id);
      setRestored(true);
      onRestored();
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  };
  if (restored) return <div className="alert alert-success small" role="status" id="companiesRestoredNote">Company restored{info.company.name ? `: ${info.company.name}` : ''}, with its contacts and follow-ups.</div>;
  return (
    <div className="alert alert-success small" role="status" id="companiesDeletedNote">
      Company deleted{info.company.name ? `: ${info.company.name}` : ''}.
      {counts && <span id="companiesDeletedCounts"> Hidden with it: {many(counts.hiddenContacts, 'contact')} ({counts.hiddenDoNotContact} marked Do not contact) and {many(counts.hiddenFollowUps, 'follow-up')}.</span>}
      {info.company.id && canDeleteCompany(user) && (
        <button type="button" className="btn btn-sm btn-outline-success ms-2" id="companyUndoDelete" onClick={undo} disabled={busy}>{busy ? 'Restoring…' : 'Undo'}</button>
      )}
      {error && <div className="text-danger mt-1" id="companyUndoError">{error.status === 409 || error.status === 403 || error.status === 404 ? error.message : 'Could not undo the delete. Try again in a moment.'}</div>}
    </div>
  );
}

const PAGE_SIZES = [10, 25, 50, 100];
const SEARCH_DELAY_MS = 300;
// Companies list, bound to GET companies/company/get_all/. It shows only what the API provides.
export default function CompaniesPanel() {
  const location = useLocation();
  const navigate = useNavigate();
  // Arriving from a delete on the company page: show "deleted" once, then drop it from the history entry so a reload does not repeat it.
  const [justDeleted] = useState(() => (location.state?.deleted === true
    ? { company: location.state.deletedCompany || {}, hidden: location.state.hidden ?? null }
    : null));
  useEffect(() => {
    if (justDeleted) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Newest first by default: the server's own default order is alphabetical, which hides a company you just added
  // in the middle of the list or on a later page.
  const urlSearch = searchFromUrl(location.search);
  const [filters, setFilters] = useState({ search: urlSearch, country: '', kind: '', createdById: '', sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 10 });
  const [searchText, setSearchText] = useState(urlSearch);
  // Reached again from the header search's "see all": show that term (the same term typed again after clearing the box too).
  useEffect(() => { setSearchText(urlSearch); }, [location.key, urlSearch]);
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

  const countryCode = /^[A-Za-z]{2}$/.test(filters.country) ? filters.country.toUpperCase() : '';
  const queryKey = JSON.stringify({
    page: filters.page, limit: filters.limit, search: filters.search, countryCode, entityKind: filters.kind, createdById: filters.createdById,
    sortBy: filters.sortBy, sortOrder: filters.sortBy ? filters.sortOrder : '',
  });

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchCompanies(JSON.parse(queryKey), { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return; // replaced by a newer request
        // The list shrank while the user was on a later page: go back to the first page.
        if (error.fieldErrors?.page_num && JSON.parse(queryKey).page > 1) { change({}); return; }
        setState((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [queryKey, reloadKey]);

  const sort = (field) => change(filters.sortBy === field
    ? { sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc' }
    : { sortBy: field, sortOrder: 'asc' });
  const people = useUsers();
  const filtered = Boolean(filters.search || countryCode || filters.kind || filters.createdById);
  const clearFilters = () => { setSearchText(''); setFilters((current) => ({ ...current, search: '', country: '', kind: '', createdById: '', page: 1 })); };

  const { loading, error, result } = state;
  const rows = result?.data || [];
  const total = result?.totalCount;
  const first = result && rows.length ? (result.presentPage - 1) * filters.limit + 1 : 0;

  return (
    <>
      {justDeleted && <DeletedNote info={justDeleted} onRestored={() => setReloadKey((key) => key + 1)} />}
      <div className="row g-3 mb-3">
        <div className="col-md-3">
          <div className="card p-3">
            <small className="text-secondary">{filtered ? 'Matching companies' : 'Companies'}</small>
            <div className="metric-number" aria-live="polite">{total === undefined ? '…' : total.toLocaleString()}</div>
          </div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="toolbar">
          <div className="filter-search">
            <i className="bi bi-search" />
            <input aria-label="Search companies" placeholder="Search name, domain or alias" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
          </div>
          <input
            aria-label="Country code"
            className={`form-control form-control-sm${filters.country.length === 1 ? ' is-invalid' : ''}`}
            style={{ maxWidth: '8.5rem' }}
            placeholder="Country (US)"
            maxLength={2}
            value={filters.country}
            onChange={(event) => change({ country: event.target.value.replace(/[^A-Za-z]/g, '').toUpperCase() })}
          />
          <select aria-label="Kind" className="form-select form-select-sm" value={filters.kind} onChange={(event) => change({ kind: event.target.value })}>
            <option value="">All kinds</option>
            {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {people && (
            <select aria-label="Created by" className="form-select form-select-sm" value={filters.createdById} onChange={(event) => change({ createdById: event.target.value })}>
              <option value="">Created by: anyone</option>
              {people.map((person) => <option key={person.userId} value={String(person.userId)}>{personLabel(person)}</option>)}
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

        {!error && loading && !result && <LoadingState label="Loading companies…" />}

        {!error && result && total === 0 && (
          <div className="p-5 text-center text-secondary" id="companiesEmpty">
            {filtered ? (
              <>
                <p className="mb-2">No companies match these filters.</p>
                <button type="button" className="btn btn-sm btn-outline-brand" onClick={clearFilters}>Clear filters</button>
              </>
            ) : (
              <p className="mb-0">There are no companies yet.</p>
            )}
          </div>
        )}

        {!error && result && total > 0 && (
          <>
            <div className="table-responsive" style={{ opacity: loading ? 0.55 : 1 }} aria-busy={loading}>
              <table className="table table-hover align-middle mb-0" id="companiesTable">
                <thead>
                  <tr>
                    <SortHeader field="displayName" label="Company" sortBy={filters.sortBy} sortOrder={filters.sortOrder} onSort={sort} />
                    <SortHeader field="entityKind" label="Kind" sortBy={filters.sortBy} sortOrder={filters.sortOrder} onSort={sort} />
                    <SortHeader field="countryCode" label="Market" sortBy={filters.sortBy} sortOrder={filters.sortOrder} onSort={sort} />
                    <th>Contacts</th>
                    <th>Current score</th>
                    <th>Identity confidence</th>
                    <th>Owner</th>
                    <SortHeader field="createdById" label="Created by" sortBy={filters.sortBy} sortOrder={filters.sortOrder} onSort={sort} />
                    <SortHeader field="createdAt" label="Added" sortBy={filters.sortBy} sortOrder={filters.sortOrder} onSort={sort} />
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((company) => (
                    <tr key={company.companyId}>
                      <td>
                        <Link to={`/company?id=${company.companyId}`}><b>{company.displayName || UNKNOWN}</b></Link>
                        <small>{company.primaryDomain || UNKNOWN}</small>
                      </td>
                      <td>{kindLabel(company.entityKind)}</td>
                      <td>{market(company.countryCode)}</td>
                      <td data-contacts>{contactCountLabel(company.contactCount)}</td>
                      <td data-score>{currentScoreLabel(company.currentScore)}</td>
                      <td>{confidenceLabel(company.identityConfidence)}</td>
                      <td>{ownerLabel(company)}</td>
                      <td>{creatorLabel(company)}</td>
                      <td>{dateLabel(company.createdAt)}</td>
                      <td><Link className="btn btn-sm btn-light" to={`/company?id=${company.companyId}`}>View</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 p-3 border-top small">
              <span className="text-secondary" id="companiesRange">Showing {first}–{first + rows.length - 1} of {total.toLocaleString()}</span>
              <div className="d-flex align-items-center gap-2">
                <button type="button" className="btn btn-sm btn-outline-brand" disabled={loading || result.presentPage <= 1} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}>Previous</button>
                <span>Page {result.presentPage} of {result.totalPage}</span>
                <button type="button" className="btn btn-sm btn-outline-brand" disabled={loading || result.presentPage >= result.totalPage} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
