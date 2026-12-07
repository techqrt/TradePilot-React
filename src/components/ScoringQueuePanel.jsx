import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchQueue, fetchQueueSummary, fetchWholeQueue } from '../api/scoring.js';
import { dateLabel, market, UNKNOWN } from '../format/company.js';
import { TIER_LABEL, TIER_PILL } from '../format/pipeline.js';
import { NEXT_ACTIONS, SCORE_TYPE, queueCsv, queueScoreText } from '../format/score.js';
import useUsers from '../hooks/useUsers.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import UserOptions from './UserOptions.jsx';
import { Pager, SortHeader } from './listParts.jsx';

const PAGE_SIZES = [10, 25, 50, 100];
const SEARCH_DELAY_MS = 300;

function download(name, text) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const Metric = ({ id, label, value, foot }) => (
  <div className="col-sm-6 col-xl-3">
    <div className="metric-card"><div className="metric-label">{label}</div><div className="metric-number" id={id}>{value}</div><div className="metric-foot">{foot}</div></div>
  </div>
);

// The scoring queue: every company with its CURRENT score (the latest manual one, else the latest system one), from
// GET scoring/queue/get_all/ and summary/get/, plus a CSV export built from the whole filtered list. Read-only.
export default function ScoringQueuePanel() {
  const users = useUsers();
  const [filters, setFilters] = useState({ search: '', state: '', category: '', ownerId: '', sortBy: 'displayName', sortOrder: 'asc', page: 1, limit: 10 });
  const [searchText, setSearchText] = useState('');
  const [categoryText, setCategoryText] = useState('');
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [summary, setSummary] = useState({ error: null, data: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState({ busy: false, error: null });
  const change = (patch) => setFilters((current) => ({ ...current, page: 1, ...patch }));

  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (
      current.search === searchText.trim() && current.category === categoryText.trim() ? current
        : { ...current, search: searchText.trim(), category: categoryText.trim(), page: 1 })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText, categoryText]);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchQueue(filters, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        if (error.fieldErrors?.page_num && filters.page > 1) { change({}); return; }
        setState((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [filters, reloadKey]);

  // The four figures follow the search, category and owner but not the status filter (the server's summary takes none).
  const { search, category, ownerId } = filters;
  useEffect(() => {
    const controller = new AbortController();
    setSummary((current) => ({ ...current, error: null }));
    fetchQueueSummary({ search, category, ownerId }, { signal: controller.signal })
      .then((data) => setSummary({ error: null, data }))
      .catch((error) => { if (!axios.isCancel(error)) setSummary({ error, data: null }); });
    return () => controller.abort();
  }, [search, category, ownerId, reloadKey]);

  const sort = (field) => change(filters.sortBy === field
    ? { sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc' }
    : { sortBy: field, sortOrder: field === 'displayName' ? 'asc' : 'desc' });
  const sortProps = { sortBy: filters.sortBy, sortOrder: filters.sortOrder, onSort: sort };
  const { loading, error, result } = state;
  const rows = result?.data || [];
  const filtered = Boolean(filters.search || filters.state || filters.category || filters.ownerId);
  const figure = (key, format = (value) => value.toLocaleString()) => (summary.data && Number.isFinite(summary.data[key]) ? format(summary.data[key]) : summary.error ? UNKNOWN : summary.data ? '—' : '…');

  const exportCsv = async () => {
    setExporting({ busy: true, error: null });
    try {
      const all = await fetchWholeQueue(filters);
      download('tanshu-scoring-queue.csv', queueCsv(all));
      setExporting({ busy: false, error: null });
    } catch (error) {
      setExporting({ busy: false, error });
    }
  };

  return (
    <>
      <div className="row g-3 mb-3" id="queueSummary" aria-live="polite">
        <Metric id="batchTotal" label="Companies" value={figure('records')} foot="One row per company" />
        <Metric id="batchScored" label="Scored" value={figure('scored')} foot="With an overall score" />
        <Metric id="batchPending" label="Pending scoring" value={figure('pending')} foot="No overall score yet" />
        <Metric id="batchAverage" label="Average score" value={figure('averageScore', (value) => String(Math.round(value * 10) / 10))} foot="Across scored companies" />
      </div>
      {summary.error && <div className="mb-3"><ApiErrorAlert error={summary.error} /></div>}
      <div className="card p-0 overflow-hidden" id="scoringQueue">
        <div className="toolbar">
          <input type="search" id="scoreSearch" aria-label="Search companies" className="form-control form-control-sm" style={{ maxWidth: '16rem' }} placeholder="Search name, domain or alias" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
          <input type="search" id="scoreCategory" aria-label="Product category" className="form-control form-control-sm" style={{ maxWidth: '12rem' }} placeholder="Product category" value={categoryText} onChange={(event) => setCategoryText(event.target.value)} />
          <select id="scoreFilter" aria-label="Status" className="form-select form-select-sm" style={{ maxWidth: '10rem' }} value={filters.state} onChange={(event) => change({ state: event.target.value })}>
            <option value="">All companies</option>
            <option value="PENDING">Pending</option>
            <option value="SCORED">Scored</option>
          </select>
          <select id="scoreOwner" aria-label="Owner" className="form-select form-select-sm" style={{ maxWidth: '14rem' }} value={filters.ownerId} onChange={(event) => change({ ownerId: event.target.value })}>
            <option value="">All owners</option>
            {users && <UserOptions users={users} />}
          </select>
          <select id="scoreLimit" aria-label="Rows per page" className="form-select form-select-sm" style={{ maxWidth: '7.5rem' }} value={filters.limit} onChange={(event) => change({ limit: Number(event.target.value) })}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
          </select>
          <button type="button" className="btn btn-sm btn-outline-brand" id="scoreRefresh" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
          <button type="button" className="btn btn-sm btn-outline-brand" id="exportScores" disabled={exporting.busy || !result || result.totalCount === 0} onClick={exportCsv}>{exporting.busy ? 'Preparing…' : 'Export CSV'}</button>
        </div>
        {exporting.error && <div className="p-3 pb-0"><ApiErrorAlert error={exporting.error} /><p className="small text-secondary">The file was not made. Try again.</p></div>}
        {error && (
          <div className="p-3">
            <ApiErrorAlert error={error} />
            <button type="button" className="btn btn-sm btn-outline-brand mt-3" id="scoreRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          </div>
        )}
        {!error && loading && !result && <div className="p-3"><LoadingState label="Loading the scoring queue…" /></div>}
        {!error && result && rows.length === 0 && !loading && (
          <p className="small text-secondary p-3 mb-0" id="scoreEmpty">{filtered ? 'No companies match these filters.' : 'There are no companies yet.'}</p>
        )}
        {!error && rows.length > 0 && (
          <>
            <div className="table-responsive" aria-busy={loading}>
              <table className="table table-hover align-middle" id="scoreTable">
                <thead>
                  <tr>
                    <SortHeader field="displayName" label="Company" {...sortProps} />
                    <th>Country</th>
                    <th>Category</th>
                    <SortHeader field="currentScore" label="Score" {...sortProps} />
                    <SortHeader field="scoredAt" label="Scored" {...sortProps} />
                    <th>Recommendation</th>
                    <th>Status</th>
                    <th>Owner</th>
                    <th><span className="visually-hidden">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.companyId} data-company={row.companyId}>
                      <td className="text-break"><Link to={`/company?id=${row.companyId}`}><b>{row.displayName}</b></Link>{row.primaryDomain && <small className="d-block text-secondary">{row.primaryDomain}</small>}</td>
                      <td>{row.countryCode ? market(row.countryCode) : UNKNOWN}</td>
                      <td>{row.productCategory || UNKNOWN}</td>
                      <td>
                        <span className={Number.isFinite(row.currentScore) ? 'fw-semibold' : 'text-secondary'}>{queueScoreText(row)}</span>
                        {TIER_LABEL[row.priorityTier] && <span className={`pill ms-1 ${TIER_PILL[row.priorityTier]}`}>{TIER_LABEL[row.priorityTier]}</span>}
                        {row.currentScoreType && <small className="d-block text-secondary">{SCORE_TYPE[row.currentScoreType] || UNKNOWN}</small>}
                        {row.currentScoreType === 'MANUAL' && Number.isFinite(row.systemScore) && <small className="d-block text-secondary">System score {row.systemScore}</small>}
                      </td>
                      <td>{row.scoredAt ? dateLabel(row.scoredAt) : UNKNOWN}{row.scoredByName && <small className="d-block text-secondary">{row.scoredByName}</small>}</td>
                      <td>
                        {row.recommendedProduct || row.recommendedNextAction || row.pitchAngle ? (
                          <>
                            {row.recommendedProduct && <div>{row.recommendedProduct}</div>}
                            {row.recommendedNextAction && <small className="d-block text-secondary">{NEXT_ACTIONS[row.recommendedNextAction] || UNKNOWN}</small>}
                            {row.pitchAngle && <small className="d-block text-secondary">{row.pitchAngle}</small>}
                          </>
                        ) : <span className="text-secondary">None</span>}
                      </td>
                      <td><span className={`badge ${row.state === 'SCORED' ? 'text-bg-success' : 'text-bg-warning'}`}>{row.state === 'SCORED' ? 'Scored' : 'Pending'}</span></td>
                      <td>{row.ownerName || 'Unassigned'}</td>
                      <td><Link className="btn btn-sm btn-outline-brand text-nowrap" to={`/opportunity-score-detail?id=${row.companyId}`} data-score-company={row.companyId}>Enter a score</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager result={result} rows={rows} limit={filters.limit} loading={loading} rangeId="scoreRange" onPrevious={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} onNext={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} />
          </>
        )}
      </div>
    </>
  );
}
