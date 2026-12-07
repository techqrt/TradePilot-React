import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchResolution } from '../api/resolution.js';
import { UNKNOWN, market } from '../format/company.js';
import { STATE, stateLabel } from '../format/resolution.js';
import useUsers from '../hooks/useUsers.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import IdentityDetail from './IdentityDetail.jsx';
import LoadingState from './LoadingState.jsx';
import UserOptions from './UserOptions.jsx';
import { Pager, SortHeader } from './listParts.jsx';

const PAGE_SIZES = [10, 25, 50, 100];
const SEARCH_DELAY_MS = 300;
const VALID_ID = /^[1-9]\d{0,14}$/;

function ResolutionList({ onOpen }) {
  const users = useUsers();
  const [filters, setFilters] = useState({ search: '', state: '', ownerId: '', sortBy: 'displayName', sortOrder: 'asc', page: 1, limit: 10 });
  const [searchText, setSearchText] = useState('');
  const [load, setLoad] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);
  const change = (patch) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (current.search === searchText.trim() ? current : { ...current, search: searchText.trim(), page: 1 })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);
  useEffect(() => {
    const controller = new AbortController();
    setLoad((current) => ({ ...current, loading: true, error: null }));
    fetchResolution(filters, { signal: controller.signal })
      .then((result) => setLoad({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        if (error.fieldErrors?.page_num && filters.page > 1) { change({}); return; }
        setLoad((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [filters, reloadKey]);

  const sort = (field) => change(filters.sortBy === field
    ? { sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc' }
    : { sortBy: field, sortOrder: field === 'displayName' ? 'asc' : 'desc' });
  const sortProps = { sortBy: filters.sortBy, sortOrder: filters.sortOrder, onSort: sort };
  const { loading, error, result } = load;
  const rows = result?.data || [];
  const filtered = Boolean(filters.search || filters.state || filters.ownerId);

  return (
    <div className="card p-0 overflow-hidden" id="resolutionList">
      <div className="toolbar">
        <input type="search" id="resolutionSearch" aria-label="Search companies" className="form-control form-control-sm" style={{ maxWidth: '18rem' }} placeholder="Search name, domain or alias" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
        <select id="resolutionState" aria-label="Identity" className="form-select form-select-sm" style={{ maxWidth: '12rem' }} value={filters.state} onChange={(event) => change({ state: event.target.value })}>
          <option value="">All identities</option>
          {Object.entries(STATE).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select id="resolutionOwner" aria-label="Owner" className="form-select form-select-sm" style={{ maxWidth: '14rem' }} value={filters.ownerId} onChange={(event) => change({ ownerId: event.target.value })}>
          <option value="">All owners</option>
          {users && <UserOptions users={users} />}
        </select>
        <select id="resolutionLimit" aria-label="Rows per page" className="form-select form-select-sm" style={{ maxWidth: '7.5rem' }} value={filters.limit} onChange={(event) => change({ limit: Number(event.target.value) })}>
          {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
        </select>
        <button type="button" className="btn btn-sm btn-outline-brand" id="resolutionRefresh" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
      </div>
      {error && <div className="p-3"><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-3" id="resolutionRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>}
      {!error && loading && !result && <div className="p-3"><LoadingState label="Loading companies…" /></div>}
      {!error && result && rows.length === 0 && !loading && <p className="small text-secondary p-3 mb-0" id="resolutionEmpty">{filtered ? 'No companies match these filters.' : 'There are no companies yet.'}</p>}
      {!error && rows.length > 0 && (
        <>
          <div className="table-responsive" aria-busy={loading}>
            <table className="table table-hover align-middle" id="resolutionTable">
              <thead>
                <tr>
                  <SortHeader field="displayName" label="Company" {...sortProps} />
                  <th>Country</th>
                  <th>Owner</th>
                  <SortHeader field="identityConfidence" label="Confidence" {...sortProps} />
                  <th>Identity</th>
                  <SortHeader field="candidateCount" label="Candidates" {...sortProps} />
                  <th>Confirmed legal entity</th>
                  <th>Imported from</th>
                  <th><span className="visually-hidden">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const [label, pill] = stateLabel(row.state);
                  return (
                    <tr key={row.companyId} data-company={row.companyId} data-state={row.state}>
                      <td className="text-break"><b>{row.displayName}</b>{row.primaryDomain && <small className="d-block text-secondary">{row.primaryDomain}</small>}</td>
                      <td>{row.countryCode ? market(row.countryCode) : UNKNOWN}</td>
                      <td>{row.ownerName || 'Unassigned'}</td>
                      <td>{Number.isInteger(row.identityConfidence) ? row.identityConfidence : UNKNOWN}</td>
                      <td><span className={`pill ${pill}`}>{label}</span></td>
                      <td>{row.candidateCount}</td>
                      <td className="text-break">{row.confirmedLegalName ? <>{row.confirmedLegalName}{row.confirmedLei && <small className="d-block text-secondary">LEI {row.confirmedLei}</small>}</> : <span className="text-secondary">—</span>}</td>
                      <td className="text-break">{row.importFileName ? `${row.importFileName}, row ${row.importRowNumber ?? '?'}` : Number.isInteger(row.importRowNumber) ? `A file, row ${row.importRowNumber}` : <span className="text-secondary">—</span>}</td>
                      <td><button type="button" className="btn btn-sm btn-outline-brand text-nowrap" data-open={row.companyId} onClick={() => onOpen(row.companyId)}>{row.state === 'NEEDS_REVIEW' ? 'Review' : 'Open'}</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager result={result} rows={rows} limit={filters.limit} loading={loading} rangeId="resolutionRange" onPrevious={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} onNext={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} />
        </>
      )}
    </div>
  );
}

// Entity Resolution: which registered legal entity each company is (GET companies/resolution/get_all/), and one company's identity
// (`?company=<id>`): candidates, aliases, relationships and merging duplicates.
export default function ResolutionPanel() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('company');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const open = (companyId) => setParams({ company: String(companyId) });
  const back = () => setParams({});
  if (raw && !id) return <div className="alert alert-warning small" role="alert" id="resolutionBadId">This is not a valid company link. <Link to="/entity-resolution">Back to the list</Link></div>;
  return (
    <>
      <div className="alert alert-warning small" role="note"><i className="bi bi-exclamation-triangle me-2" />A suggested match is a hypothesis until a person confirms it. Merging two companies cannot be undone.</div>
      {id ? <IdentityDetail key={id} companyId={id} onBack={back} /> : <ResolutionList onOpen={open} />}
    </>
  );
}
