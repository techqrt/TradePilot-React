import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { fetchActions } from '../api/actions.js';
import {
  ACTION_OUTCOME, ACTION_PRIORITY, ACTION_CHANNEL, ACTION_STATUS, ACTION_TYPE, DUE_FILTER, PRIORITY_PILL, STATUS_PILL,
  assigneeLabel, dateTimeLabel, pick, pillOf,
} from '../format/action.js';
import { UNKNOWN, dateLabel } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import { Pager, SortHeader } from './listParts.jsx';

const PAGE_SIZES = [10, 25, 50, 100];
const SEARCH_DELAY_MS = 300;

// Follow-ups list, bound to GET notes-actions/action/get_all/. It shows only what the API provides.
export default function FollowupsPanel() {
  const location = useLocation();
  const navigate = useNavigate();
  // Arriving from the Start follow-up form: show "saved" once, then drop it from the history entry so a reload does not repeat it.
  const [justCreated] = useState(() => location.state?.created === true);
  const [justDeleted] = useState(() => location.state?.deleted === true);
  useEffect(() => {
    if (justCreated || justDeleted) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Newest first by default (the server's own default); the Due header sorts by due date, undated last both ways.
  const [filters, setFilters] = useState({ search: '', status: '', priority: '', actionType: '', due: '', mine: false, sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 10 });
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
    page: filters.page, limit: filters.limit, search: filters.search, status: filters.status, priority: filters.priority, actionType: filters.actionType,
    due: filters.due, assignedTo: filters.mine ? 'me' : '', sortBy: filters.sortBy, sortOrder: filters.sortBy ? filters.sortOrder : '',
  });

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchActions(JSON.parse(queryKey), { signal: controller.signal })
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
  const sortProps = { sortBy: filters.sortBy, sortOrder: filters.sortOrder, onSort: sort };
  const filtered = Boolean(filters.search || filters.status || filters.priority || filters.actionType || filters.due || filters.mine);
  const clearFilters = () => { setSearchText(''); setFilters((current) => ({ ...current, search: '', status: '', priority: '', actionType: '', due: '', mine: false, page: 1 })); };

  const { loading, error, result } = state;
  const rows = result?.data || [];
  const total = result?.totalCount;

  return (
    <>
      {justCreated && <div className="alert alert-success small" role="status" id="followupCreatedNote">Follow-up saved. It is at the top of the list.</div>}
      {justDeleted && <div className="alert alert-success small" role="status" id="followupDeletedNote">Follow-up deleted. It no longer appears in the list or the sidebar count.</div>}
      <div className="row g-3 mb-3">
        <div className="col-md-3">
          <div className="card p-3">
            <small className="text-secondary">{filtered ? 'Matching follow-ups' : 'Follow-ups'}</small>
            <div className="metric-number" aria-live="polite">{total === undefined ? '…' : total.toLocaleString()}</div>
          </div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="toolbar">
          <div className="filter-search">
            <i className="bi bi-search" />
            <input aria-label="Search follow-ups" placeholder="Search text, contact or company" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
          </div>
          <select aria-label="Status" className="form-select form-select-sm" value={filters.status} onChange={(event) => change({ status: event.target.value })}>
            <option value="">All statuses</option>
            {Object.entries(ACTION_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Priority" className="form-select form-select-sm" value={filters.priority} onChange={(event) => change({ priority: event.target.value })}>
            <option value="">All priorities</option>
            {Object.entries(ACTION_PRIORITY).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Type" className="form-select form-select-sm" value={filters.actionType} onChange={(event) => change({ actionType: event.target.value })}>
            <option value="">All types</option>
            {Object.entries(ACTION_TYPE).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Due" className="form-select form-select-sm" value={filters.due} onChange={(event) => change({ due: event.target.value })}>
            <option value="">Any due date</option>
            {Object.entries(DUE_FILTER).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Assigned to" className="form-select form-select-sm" value={filters.mine ? 'me' : ''} onChange={(event) => change({ mine: event.target.value === 'me' })}>
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
          </select>
          <select aria-label="Rows per page" className="form-select form-select-sm" style={{ maxWidth: '7.5rem' }} value={filters.limit} onChange={(event) => change({ limit: Number(event.target.value) })}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
          </select>
        </div>
        {filters.due && <div className="px-3 pb-2 small text-secondary" id="followupsDueNote">Due filters look at open and in-progress follow-ups only.</div>}

        {error && (
          <div className="p-3">
            <ApiErrorAlert error={error} />
            <button type="button" className="btn btn-sm btn-outline-brand mt-3" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          </div>
        )}

        {!error && loading && !result && <LoadingState label="Loading follow-ups…" />}

        {!error && result && total === 0 && (
          <div className="p-5 text-center text-secondary" id="followupsEmpty">
            {filtered ? (
              <>
                <p className="mb-2">No follow-ups match these filters.</p>
                <button type="button" className="btn btn-sm btn-outline-brand" onClick={clearFilters}>Clear filters</button>
              </>
            ) : (
              <p className="mb-0">There are no follow-ups yet.</p>
            )}
          </div>
        )}

        {!error && result && total > 0 && (
          <>
            <div className="table-responsive" style={{ opacity: loading ? 0.55 : 1 }} aria-busy={loading}>
              <table className="table table-hover align-middle mb-0" id="followupsTable">
                <thead>
                  <tr>
                    <SortHeader field="dueAt" label="Due" {...sortProps} />
                    <th>Follow-up</th>
                    <th>Company</th>
                    <th>Contact</th>
                    <th>Channel</th>
                    <SortHeader field="status" label="Status" {...sortProps} />
                    <SortHeader field="priority" label="Priority" {...sortProps} />
                    <th>Assigned to</th>
                    <th>Outcome</th>
                    <SortHeader field="createdAt" label="Added" {...sortProps} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((action) => {
                    const due = dateTimeLabel(action.dueAt);
                    const done = dateTimeLabel(action.completedAt);
                    return (
                      <tr key={action.actionId} data-action-id={action.actionId}>
                        <td>
                          {due || <span className="text-secondary">No due date</span>}
                          {action.isOverdue === true && <span className="pill pill-red ms-1">Overdue</span>}
                          {done && <small>Done {done}</small>}
                        </td>
                        <td>
                          <Link to={`/followup-detail?id=${action.actionId}`}><b>{action.title || UNKNOWN}</b></Link>
                          <small>{pick(ACTION_TYPE, action.actionType)}</small>
                        </td>
                        <td>{action.companyId ? <Link to={`/company?id=${action.companyId}`}>{action.companyName || UNKNOWN}</Link> : UNKNOWN}</td>
                        <td>{action.contactId ? <Link to={`/contact-detail?id=${action.contactId}`}>{action.contactName || UNKNOWN}</Link> : <span className="text-secondary">Not linked</span>}</td>
                        <td>{action.channel ? pick(ACTION_CHANNEL, action.channel) : <span className="text-secondary">None</span>}</td>
                        <td><span className={`pill ${pillOf(STATUS_PILL, action.status)}`}>{pick(ACTION_STATUS, action.status)}</span></td>
                        <td><span className={`pill ${pillOf(PRIORITY_PILL, action.priority)}`}>{pick(ACTION_PRIORITY, action.priority)}</span></td>
                        <td>{assigneeLabel(action)}</td>
                        <td>{action.outcome ? pick(ACTION_OUTCOME, action.outcome) : <span className="text-secondary">None yet</span>}</td>
                        <td>{dateLabel(action.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              result={result} rows={rows} limit={filters.limit} loading={loading} rangeId="followupsRange"
              onPrevious={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
              onNext={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
            />
          </>
        )}
      </div>
    </>
  );
}
