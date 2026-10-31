import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchCompanies } from '../api/companies.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

const PAGE_SIZES = [10, 25, 50, 100];
const SEARCH_DELAY_MS = 300;
const KIND_LABELS = { COMPANY: 'Company', BRAND: 'Brand', BOTH: 'Both', UNRESOLVED: 'Unresolved' };
const UNKNOWN = 'Unknown';

const regionNames = (() => {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; }
})();

// "US" -> "🇺🇸 United States". A missing code is "Unknown", never a blank that looks like a fact.
function market(code) {
  if (!code) return UNKNOWN;
  const upper = String(code).toUpperCase();
  const flag = /^[A-Z]{2}$/.test(upper) ? String.fromCodePoint(...[...upper].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65)) : '';
  let name = upper;
  try { name = regionNames?.of(upper) || upper; } catch { /* keep the code */ }
  return `${flag} ${name}`.trim();
}

const owner = (company) => company.ownerName || (company.ownerId ? `User #${company.ownerId}` : 'Unassigned');
const added = (iso) => (iso ? new Date(iso).toLocaleDateString() : UNKNOWN);

function SortHeader({ field, label, sortBy, sortOrder, onSort }) {
  const active = sortBy === field;
  return (
    <th aria-sort={active ? (sortOrder === 'desc' ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className="btn btn-link p-0 text-reset fw-semibold text-decoration-none" onClick={() => onSort(field)}>
        {label}{active ? (sortOrder === 'desc' ? ' ▼' : ' ▲') : ''}
      </button>
    </th>
  );
}

// Companies list, bound to GET companies/company/get_all/. It shows only what the API provides.
export default function CompaniesPanel() {
  const [filters, setFilters] = useState({ search: '', country: '', kind: '', sortBy: '', sortOrder: 'asc', page: 1, limit: 10 });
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

  const countryCode = /^[A-Za-z]{2}$/.test(filters.country) ? filters.country.toUpperCase() : '';
  const queryKey = JSON.stringify({
    page: filters.page, limit: filters.limit, search: filters.search, countryCode, entityKind: filters.kind,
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
  const filtered = Boolean(filters.search || countryCode || filters.kind);
  const clearFilters = () => { setSearchText(''); setFilters((current) => ({ ...current, search: '', country: '', kind: '', page: 1 })); };

  const { loading, error, result } = state;
  const rows = result?.data || [];
  const total = result?.totalCount;
  const first = result && rows.length ? (result.presentPage - 1) * filters.limit + 1 : 0;

  return (
    <>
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
                    <th>Identity confidence</th>
                    <th>Owner</th>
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
                      <td>{KIND_LABELS[company.entityKind] || UNKNOWN}</td>
                      <td>{market(company.countryCode)}</td>
                      <td>{Number.isInteger(company.identityConfidence) ? company.identityConfidence : UNKNOWN}</td>
                      <td>{owner(company)}</td>
                      <td>{added(company.createdAt)}</td>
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
