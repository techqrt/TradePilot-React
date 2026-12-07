import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchPipeline } from '../api/pipeline.js';
import { UNKNOWN, market } from '../format/company.js';
import { NO_STAGE, STAGES, TIER_LABEL, TIER_PILL, money, orderDate, percentLabel } from '../format/pipeline.js';
import useUsers from '../hooks/useUsers.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import UserOptions from './UserOptions.jsx';
import { Pager, SortHeader } from './listParts.jsx';

const PAGE_SIZES = [10, 25, 50, 100];
const SEARCH_DELAY_MS = 300;

// The Prospects list: every company with its pipeline fields, bound to GET companies/pipeline/get_all/. A prospect IS a company (there is no
// separate record), so a row opens the company page and "Add prospect" opens Add company. The stage is set on the company page.
export default function ProspectsPanel() {
  const users = useUsers();
  const [filters, setFilters] = useState({ search: '', stage: '', ownerId: '', sortBy: 'displayName', sortOrder: 'asc', page: 1, limit: 10 });
  const [searchText, setSearchText] = useState('');
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);
  // Any filter, sort or page-size change goes back to page 1: a page that no longer exists is a 400.
  const change = (patch) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (current.search === searchText.trim() ? current : { ...current, search: searchText.trim(), page: 1 })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchPipeline(filters, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        if (error.fieldErrors?.page_num && filters.page > 1) { change({}); return; }
        setState((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [filters, reloadKey]);

  const sort = (field) => change(filters.sortBy === field
    ? { sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc' }
    : { sortBy: field, sortOrder: field === 'displayName' ? 'asc' : 'desc' });
  const sortProps = { sortBy: filters.sortBy, sortOrder: filters.sortOrder, onSort: sort };
  const { loading, error, result } = state;
  const rows = result?.data || [];
  const filtered = Boolean(filters.search || filters.stage || filters.ownerId);

  return (
    <>
      <div className="row g-3 mb-3">
        <div className="col-md-3">
          <div className="card p-3">
            <small className="text-secondary">{filtered ? 'Matching prospects' : 'Prospects'}</small>
            <div className="metric-number" id="prospectsTotal" aria-live="polite">{result && !error ? result.totalCount.toLocaleString() : error ? UNKNOWN : '…'}</div>
          </div>
        </div>
      </div>
      <div className="card p-0 overflow-hidden" id="prospects">
        <div className="toolbar">
          <input type="search" id="prospectsSearch" aria-label="Search prospects" className="form-control form-control-sm" style={{ maxWidth: '18rem' }} placeholder="Search name, domain or alias" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
          <select id="prospectsStage" aria-label="Stage" className="form-select form-select-sm" style={{ maxWidth: '12rem' }} value={filters.stage} onChange={(event) => change({ stage: event.target.value })}>
            <option value="">All stages</option>
            {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
            <option value={NO_STAGE}>No stage yet</option>
          </select>
          <select id="prospectsOwner" aria-label="Owner" className="form-select form-select-sm" style={{ maxWidth: '14rem' }} value={filters.ownerId} onChange={(event) => change({ ownerId: event.target.value })}>
            <option value="">All owners</option>
            {users && <UserOptions users={users} />}
          </select>
          <select id="prospectsLimit" aria-label="Rows per page" className="form-select form-select-sm" style={{ maxWidth: '7.5rem' }} value={filters.limit} onChange={(event) => change({ limit: Number(event.target.value) })}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
          </select>
          <button type="button" className="btn btn-sm btn-outline-brand" id="prospectsRefresh" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
        </div>
        {error && (
          <div className="p-3">
            <ApiErrorAlert error={error} />
            <button type="button" className="btn btn-sm btn-outline-brand mt-3" id="prospectsRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          </div>
        )}
        {!error && loading && !result && <div className="p-3"><LoadingState label="Loading prospects…" /></div>}
        {!error && result && rows.length === 0 && !loading && (
          <p className="small text-secondary p-3 mb-0" id="prospectsEmpty">{filtered ? 'No prospects match these filters.' : 'There are no companies yet. Add the first one with “Add prospect”.'}</p>
        )}
        {!error && rows.length > 0 && (
          <>
            <div className="table-responsive" aria-busy={loading}>
              <table className="table table-hover" id="prospectsTable">
                <thead>
                  <tr>
                    <SortHeader field="displayName" label="Company" {...sortProps} />
                    <th>Country</th>
                    <th>Category</th>
                    <th>Stage</th>
                    <SortHeader field="opportunityValue" label="Value" {...sortProps} />
                    <SortHeader field="probability" label="Chance" {...sortProps} />
                    <SortHeader field="expectedOrderDate" label="Expected order" {...sortProps} />
                    <SortHeader field="latestScore" label="Score" {...sortProps} />
                    <th>Owner</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.companyId} data-company={row.companyId}>
                      <td className="text-break"><Link to={`/company?id=${row.companyId}`}><b>{row.displayName}</b></Link>{row.primaryDomain && <small className="d-block text-secondary">{row.primaryDomain}</small>}</td>
                      <td>{row.countryCode ? market(row.countryCode) : UNKNOWN}</td>
                      <td>{row.primaryProductCategory || UNKNOWN}</td>
                      <td>{row.stage ? <span className="pill pill-blue">{row.stage}</span> : <span className="text-secondary">No stage yet</span>}{row.stageRecognised === false && <small className="d-block text-warning-emphasis">Saved before the current stages</small>}</td>
                      <td>{money(row.opportunityValue, row.currency)}</td>
                      <td>{percentLabel(row.probability)}</td>
                      <td>{orderDate(row.expectedOrderDate)}</td>
                      <td>{Number.isFinite(row.latestScore) ? <>{row.latestScore} {TIER_LABEL[row.priorityTier] && <span className={`pill ${TIER_PILL[row.priorityTier]}`}>{TIER_LABEL[row.priorityTier]}</span>}</> : UNKNOWN}</td>
                      <td>{row.ownerName || 'Unassigned'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager result={result} rows={rows} limit={filters.limit} loading={loading} rangeId="prospectsRange" onPrevious={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} onNext={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} />
          </>
        )}
      </div>
    </>
  );
}
