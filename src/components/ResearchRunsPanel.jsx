import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchRuns } from '../api/research.js';
import { dateTimeLabel, pick, pillOf } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { RUN_PILL, RUN_STATUS, isActive, sentence, used } from '../format/research.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import { Pager, SortHeader } from './listParts.jsx';
import RunDetails from './RunDetails.jsx';

const PAGE_SIZES = [10, 25, 50, 100];
// <input type="date"> gives YYYY-MM-DD; the server wants DD-MM-YY.
const legacyDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(2, 4)}` : '');
const percent = (value) => (Number.isInteger(value) ? `${value}%` : UNKNOWN);

function Row({ run, open, onToggle }) {
  return (
    <tr data-run={run.runId} className={open ? 'table-active' : undefined}>
      <td>
        #{run.runId}
        <button type="button" className="btn btn-link btn-sm d-block p-0 run-open" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} details of run ${run.runId}`} onClick={() => onToggle(run.runId)}>{open ? 'Hide' : 'Details'}</button>
      </td>
      <td className="text-break">{run.companyId ? <Link to={`/company?id=${run.companyId}`}>{run.companyName || `Company #${run.companyId}`}</Link> : UNKNOWN}</td>
      <td className="run-status">
        <span className={`pill ${pillOf(RUN_PILL, run.status)}`}>{pick(RUN_STATUS, run.status)}</span>
        {run.stopReason && <small className="d-block text-secondary mt-1">{sentence(run.stopReason)}</small>}
      </td>
      <td>{dateTimeLabel(run.createdAt) || UNKNOWN}{run.requestedByName && <small className="d-block text-secondary">by {run.requestedByName}</small>}</td>
      <td>{run.finishedAt ? dateTimeLabel(run.finishedAt) || UNKNOWN : isActive(run) ? 'Not yet' : UNKNOWN}</td>
      <td>{percent(run.identityConfidenceAtStart)} → {percent(run.identityConfidenceAtEnd)}</td>
      <td>{used(run.queriesUsed, run.maxSourceQueries)}</td>
    </tr>
  );
}

// The AI Research screen: every research run across companies, bound to GET research/run/get_all/, with one run's steps and cost
// (GET research/run/get/) on request. Read-only; a run is started on a company's own page, behind its cost warning. Runs in progress
// are not followed here: Refresh reads the list (and the open run) again.
export default function ResearchRunsPanel() {
  const [filters, setFilters] = useState({ status: '', search: '', from: '', to: '', sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 10 });
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [searchText, setSearchText] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [openId, setOpenId] = useState(null);
  // Another filter, sort or page may not hold the open run, so its details close.
  useEffect(() => { setOpenId(null); }, [filters]);
  // Any filter, sort or page-size change goes back to page 1: a page that no longer exists is a 400.
  const change = (patch) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  // Typing waits a moment before it asks the server.
  useEffect(() => {
    const trimmed = searchText.trim();
    const timer = setTimeout(() => setFilters((current) => (current.search === trimmed ? current : { ...current, search: trimmed, page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const badRange = Boolean(filters.from && filters.to && filters.from > filters.to);
  useEffect(() => {
    if (badRange) return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchRuns({ ...filters, fromDate: legacyDate(filters.from), toDate: legacyDate(filters.to) }, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return; // replaced by a newer request
        if (error.fieldErrors?.page_num && filters.page > 1) { change({}); return; }
        setState((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [filters, reloadKey, badRange]);

  const sort = (field) => change(filters.sortBy === field
    ? { sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc' }
    : { sortBy: field, sortOrder: 'asc' });
  const sortProps = { sortBy: filters.sortBy, sortOrder: filters.sortOrder, onSort: sort };
  const filtered = Boolean(filters.status || filters.search || filters.from || filters.to);
  const { loading, error, result } = state;
  const rows = result?.data || [];
  const shown = !error && rows.some((run) => run.runId === openId) ? openId : null;
  const toggle = (runId) => setOpenId((current) => (current === runId ? null : runId));
  const close = () => {
    document.querySelector(`#researchRunTable tr[data-run="${openId}"] .run-open`)?.focus();
    setOpenId(null);
  };

  return (
    <>
      <p className="small text-secondary" id="researchHow">To start a run, open the company from <Link to="/companies">Companies</Link> and use “Start research” on its page. Each run costs money.</p>
      <div className="row g-3 mb-3">
        <div className="col-md-3">
          <div className="card p-3">
            <small className="text-secondary">{filtered ? 'Matching runs' : 'Research runs'}</small>
            <div className="metric-number" id="researchRunTotal" aria-live="polite">{result && !error ? result.totalCount.toLocaleString() : error ? UNKNOWN : '…'}</div>
          </div>
        </div>
      </div>

      {shown !== null && <RunDetails key={shown} runId={shown} reloadKey={reloadKey} onClose={close} onChanged={() => setReloadKey((key) => key + 1)} />}

      <div className="card p-0 overflow-hidden" id="researchRuns">
        <div className="toolbar">
          <select aria-label="Status" id="researchRunStatus" className="form-select form-select-sm" value={filters.status} onChange={(event) => change({ status: event.target.value })}>
            <option value="">All statuses</option>
            {Object.entries(RUN_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <input type="search" aria-label="Search by company name" id="researchRunSearch" className="form-control form-control-sm" style={{ maxWidth: '14rem' }} placeholder="Search company name" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
          <label className="small text-secondary d-flex align-items-center gap-1">From <input type="date" id="researchRunFrom" className="form-control form-control-sm" value={filters.from} onChange={(event) => change({ from: event.target.value })} /></label>
          <label className="small text-secondary d-flex align-items-center gap-1">To <input type="date" id="researchRunTo" className="form-control form-control-sm" value={filters.to} onChange={(event) => change({ to: event.target.value })} /></label>
          <select aria-label="Rows per page" id="researchRunLimit" className="form-select form-select-sm" style={{ maxWidth: '7.5rem' }} value={filters.limit} onChange={(event) => change({ limit: Number(event.target.value) })}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
          </select>
          <button type="button" className="btn btn-sm btn-outline-brand" id="researchRunRefresh" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
        </div>
        {badRange && <div className="px-3 pb-2 small text-danger" id="researchRunBadRange">“From” is after “To”: no runs can match. Change one of the dates.</div>}
        {rows.some(isActive) && <div className="px-3 pb-2 small text-secondary" id="researchRunActive">A run is still going. This list does not update by itself: use Refresh.</div>}

        {error && (
          <div className="p-3">
            <ApiErrorAlert error={error} />
            <button type="button" className="btn btn-sm btn-outline-brand mt-3" id="researchRunRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          </div>
        )}
        {!error && loading && !result && <div className="p-3"><LoadingState label="Loading research runs…" /></div>}
        {!error && result && rows.length === 0 && !loading && (
          <p className="small text-secondary p-3 mb-0" id="researchRunEmpty">{filtered ? 'No runs match these filters.' : 'No research has been run yet.'}</p>
        )}
        {!error && rows.length > 0 && (
          <>
            <div className="table-responsive" aria-busy={loading}>
              <table className="table table-hover" id="researchRunTable">
                <thead>
                  <tr>
                    <th>Run</th>
                    <th>Company</th>
                    <SortHeader field="status" label="Status" {...sortProps} />
                    <SortHeader field="createdAt" label="Requested" {...sortProps} />
                    <th>Finished</th>
                    <th>Identity confidence</th>
                    <SortHeader field="queriesUsed" label="Searches used" {...sortProps} />
                  </tr>
                </thead>
                <tbody>{rows.map((run) => <Row key={run.runId} run={run} open={run.runId === shown} onToggle={toggle} />)}</tbody>
              </table>
            </div>
            <Pager result={result} rows={rows} limit={filters.limit} loading={loading} rangeId="researchRunRange" onPrevious={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} onNext={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} />
          </>
        )}
      </div>
    </>
  );
}
