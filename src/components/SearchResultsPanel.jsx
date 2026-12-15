import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import { fetchCompanies } from '../api/companies.js';
import { fetchRuns } from '../api/research.js';
import { MAX_SEARCH, usableTerm } from '../api/search.js';
import { UNKNOWN, currentScoreLabel, market, ownerLabel } from '../format/company.js';
import { RUN_PILL, RUN_STATUS } from '../format/research.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import { Pager } from './listParts.jsx';

const LIMIT = 10;

// Search results: every stored company matching the typed name (companies/company/get_all/ with search_key), 10 a page, each with the state of its latest
// research run (the newest 100 runs, read once). A company with no run among those shows "No recent run", never "never researched".
export default function SearchResultsPanel() {
  const location = useLocation();
  const term = usableTerm([...(new URLSearchParams(location.search).get('q') || '')].slice(0, MAX_SEARCH).join(''));
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: Boolean(term), result: null, runs: null, error: null });
  useEffect(() => { setPage(1); }, [term]);
  useEffect(() => {
    if (!term) return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    Promise.all([
      fetchCompanies({ page, limit: LIMIT, search: term, sortBy: 'displayName', sortOrder: 'asc' }, { signal: controller.signal }),
      fetchRuns({ page: 1, limit: 100, sortBy: 'createdAt', sortOrder: 'desc' }, { signal: controller.signal }).catch(() => null),
    ]).then(([result, runs]) => setState({ loading: false, result, runs, error: null }))
      .catch((error) => { if (!axios.isCancel(error)) setState({ loading: false, result: null, runs: null, error }); });
    return () => controller.abort();
  }, [term, page]);

  if (!term) {
    return <div className="card p-4" id="resultsNoTerm"><p className="mb-2">Nothing was searched yet.</p><Link className="btn btn-sm btn-brand text-white align-self-start" to="/discover">Go to Discover</Link></div>;
  }
  const { loading, result, runs, error } = state;
  const latest = new Map();
  (runs?.data || []).forEach((run) => { if (run.companyId && !latest.has(run.companyId)) latest.set(run.companyId, run); });
  const rows = result?.data || [];
  return (
    <div className="card" id="resultsCard" aria-busy={loading ? 'true' : 'false'}>
      <div className="p-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div className="fw-bold" id="resultsTitle">{result ? `${result.totalCount.toLocaleString()} ${result.totalCount === 1 ? 'company' : 'companies'}` : 'Companies'} matching &ldquo;{term}&rdquo;</div>
        <Link className="btn btn-sm btn-outline-brand" id="resultsAgain" to={`/discover?q=${encodeURIComponent(term)}`}>Search again or add it</Link>
      </div>
      {loading && !result && <div className="p-3"><LoadingState label="Searching…" /></div>}
      {error && <div className="p-3"><ApiErrorAlert error={error} /></div>}
      {result && rows.length === 0 && <p className="p-3 small text-secondary mb-0" id="resultsEmpty">No company matches. Use &ldquo;Search again or add it&rdquo; to add it and research it.</p>}
      {rows.length > 0 && (
        <div className="table-responsive">
          <table className="table align-middle mb-0" id="resultsTable">
            <thead><tr><th>Company</th><th>Country</th><th>Owner</th><th>Current score</th><th>Latest research</th><th /></tr></thead>
            <tbody>
              {rows.map((company) => {
                const run = latest.get(company.companyId);
                return (
                  <tr key={company.companyId} data-company={company.companyId}>
                    <td><Link to={`/company?id=${company.companyId}`}><b>{company.displayName || UNKNOWN}</b></Link><div className="small text-secondary">{company.primaryDomain || 'No website'}</div></td>
                    <td>{company.countryCode ? market(company.countryCode) : UNKNOWN}</td>
                    <td>{ownerLabel(company)}</td>
                    <td>{currentScoreLabel(company.currentScore)}</td>
                    <td>{!runs ? UNKNOWN : run ? <span className={`pill ${RUN_PILL[run.status] || 'pill-grey'}`}>{RUN_STATUS[run.status] || UNKNOWN}</span> : <span className="small text-secondary">No recent run</span>}</td>
                    <td><Link className="btn btn-sm btn-light" to={`/company?id=${company.companyId}`}>View</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {result && rows.length > 0 && <Pager result={result} rows={rows} limit={LIMIT} loading={loading} rangeId="resultsRange" onPrevious={() => setPage((p) => p - 1)} onNext={() => setPage((p) => p + 1)} />}
    </div>
  );
}
