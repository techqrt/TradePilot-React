import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchPipeline, fetchPipelineSummary } from '../api/pipeline.js';
import { UNKNOWN, market } from '../format/company.js';
import { NO_STAGE, STAGES, TIER_LABEL, TIER_PILL, UNRECOGNISED, groupOf, money, orderDate, percentLabel } from '../format/pipeline.js';
import useUsers from '../hooks/useUsers.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import UserOptions from './UserOptions.jsx';

const PAGE = 10;
const SEARCH_DELAY_MS = 300;

function Deal({ row }) {
  return (
    <div className="deal" data-company={row.companyId}>
      <Link to={`/company?id=${row.companyId}`} className="fw-semibold text-break d-block">{row.displayName}</Link>
      <div className="small text-secondary mb-2">{row.countryCode ? market(row.countryCode) : 'Country unknown'}{row.primaryProductCategory ? ` · ${row.primaryProductCategory}` : ''}</div>
      <div className="fw-bold deal-value">{money(row.opportunityValue, row.currency)}</div>
      <div className="small text-secondary">Chance {percentLabel(row.probability)} · Expected order {orderDate(row.expectedOrderDate)}</div>
      {row.stageRecognised === false && <div className="small text-warning-emphasis mt-1">Saved before the current stages: shown as saved.</div>}
      <div className="small mt-2 d-flex flex-wrap gap-2 align-items-center">
        {Number.isFinite(row.latestScore) ? <span>Score {row.latestScore}</span> : <span className="text-secondary">Score unknown</span>}
        {TIER_LABEL[row.priorityTier] && <span className={`pill ${TIER_PILL[row.priorityTier]}`}>{TIER_LABEL[row.priorityTier]}</span>}
        <span className="text-secondary ms-auto">{row.ownerName || 'Unassigned'}</span>
      </div>
    </div>
  );
}

// One column: the first rows of one stage, newest page appended on "Show more". The biggest opportunities come first; the group with no stage
// is in name order. Remounts (so starts again) whenever the filters change or Refresh is pressed.
function Column({ column, title, filters, group, currency }) {
  const [state, setState] = useState({ rows: [], page: 0, total: null, loading: true, error: null });
  const [more, setMore] = useState(1);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchPipeline({ ...filters, stage: column, page: more, limit: PAGE, sortBy: column === NO_STAGE ? 'displayName' : 'opportunityValue', sortOrder: column === NO_STAGE ? 'asc' : 'desc' }, { signal: controller.signal })
      .then((result) => setState((current) => ({ rows: more === 1 ? result.data : [...current.rows, ...result.data], page: result.presentPage, total: result.totalCount, loading: false, error: null })))
      .catch((error) => { if (!axios.isCancel(error)) setState((current) => ({ ...current, loading: false, error })); });
    return () => controller.abort();
  }, [more, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  const { rows, total, loading, error } = state;
  const count = group?.count;
  return (
    <div className="kanban-col" data-stage={column} aria-busy={loading}>
      <h6>{title}<span className="float-end stage-count">{Number.isInteger(count) ? count : UNKNOWN}</span></h6>
      {column !== NO_STAGE && column !== UNRECOGNISED && (
        <div className="small text-secondary mb-2 stage-totals">
          Value {money(group?.totalValue, currency)}<br />Weighted {money(group?.weightedValue, currency)}
        </div>
      )}
      {error && <div className="mb-2"><ApiErrorAlert error={error} /></div>}
      {loading && rows.length === 0 && !error && <LoadingState label="Loading…" />}
      {!loading && !error && rows.length === 0 && <p className="small text-secondary mb-2 stage-empty">{column === NO_STAGE ? 'Every company has a stage.' : 'Nothing here.'}</p>}
      {rows.map((row) => <Deal key={row.companyId} row={row} />)}
      {Number.isInteger(total) && rows.length < total && (
        <button type="button" className="btn btn-sm btn-outline-brand w-100 stage-more" disabled={loading} onClick={() => setMore((current) => current + 1)}>{loading ? 'Loading…' : `Show more (${total - rows.length} left)`}</button>
      )}
      {error && <button type="button" className="btn btn-sm btn-outline-brand w-100 mt-2" onClick={() => setTries((current) => current + 1)}>Try again</button>}
    </div>
  );
}

// The Opportunity pipeline: one column per stage with the companies in it, bound to companies/pipeline/get_all/ and summary/get/. Read-only:
// a stage is changed on the company page (profile field "Opportunity Stage"). There is one opportunity per company.
export default function PipelineBoard() {
  const users = useUsers();
  const [filters, setFilters] = useState({ search: '', ownerId: '' });
  const [searchText, setSearchText] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [summary, setSummary] = useState({ loading: true, error: null, data: null });

  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (current.search === searchText.trim() ? current : { ...current, search: searchText.trim() })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const controller = new AbortController();
    setSummary((current) => ({ ...current, loading: true, error: null }));
    fetchPipelineSummary(filters, { signal: controller.signal })
      .then((data) => setSummary({ loading: false, error: null, data }))
      .catch((error) => { if (!axios.isCancel(error)) setSummary({ loading: false, error, data: null }); });
    return () => controller.abort();
  }, [filters, reloadKey]);

  const { data, error, loading } = summary;
  const currency = data?.currency;
  const extra = [];
  if (data?.unrecognised?.count > 0) extra.push(UNRECOGNISED);
  const filtered = Boolean(filters.search || filters.ownerId);
  const columnKey = `${filters.search}|${filters.ownerId}|${reloadKey}`;

  return (
    <>
      <div className="card p-3 mb-3">
        <div className="d-flex flex-wrap gap-2 align-items-center">
          <input type="search" id="pipelineSearch" aria-label="Search companies" className="form-control form-control-sm" style={{ maxWidth: '16rem' }} placeholder="Search name, domain or alias" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
          <select id="pipelineOwner" aria-label="Owner" className="form-select form-select-sm" style={{ maxWidth: '14rem' }} value={filters.ownerId} onChange={(event) => setFilters((current) => ({ ...current, ownerId: event.target.value }))}>
            <option value="">All owners</option>
            {users && <UserOptions users={users} />}
          </select>
          <button type="button" className="btn btn-sm btn-outline-brand" id="pipelineRefresh" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
          <span className="small text-secondary ms-auto" id="pipelineTotal" aria-live="polite">
            {data ? `${data.totalCompanies?.toLocaleString?.() ?? UNKNOWN} ${filtered ? 'matching ' : ''}${data.totalCompanies === 1 ? 'company' : 'companies'} · amounts in ${currency || UNKNOWN}` : error ? UNKNOWN : '…'}
          </span>
        </div>
        <div className="small text-secondary mt-2" id="pipelineHow">One opportunity per company. “Weighted” counts only opportunities that have a value and a chance of winning. To move a company, change its Opportunity Stage on the company page.</div>
      </div>
      {error && <div className="mb-3"><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="pipelineRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>}
      {!error && !data && <LoadingState label="Loading the pipeline…" />}
      {data && (
        <div className="kanban" id="pipelineBoard">
          {STAGES.map((stage) => <Column key={`${stage}|${columnKey}`} column={stage} title={stage} filters={filters} group={groupOf(data, stage)} currency={currency} />)}
          <Column key={`${NO_STAGE}|${columnKey}`} column={NO_STAGE} title="No stage yet" filters={filters} group={groupOf(data, NO_STAGE)} currency={currency} />
          {extra.map((column) => <Column key={`${column}|${columnKey}`} column={column} title="Other stage" filters={filters} group={groupOf(data, column)} currency={currency} />)}
        </div>
      )}
    </>
  );
}
