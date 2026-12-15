import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { createCompany } from '../api/companies.js';
import { fetchRuns } from '../api/research.js';
import { MAX_SEARCH, searchAll, usableTerm } from '../api/search.js';
import { useSession } from '../auth/session.js';
import { UNKNOWN, market } from '../format/company.js';
import { dateTimeLabel } from '../format/action.js';
import { RUN_PILL, RUN_STATUS } from '../format/research.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Asked only after a search, and only when the person chooses to: saving a company can start a paid research run.
function CreateConfirm({ name, exact, onCancel }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const go = async () => {
    if (sending.current || !user?.userId) return;
    sending.current = true; setBusy(true); setError(null);
    try {
      const company = await createCompany({ display_name: name, owner_id: user.userId });
      navigate(`/company?id=${company.companyId}`, { state: { created: true } });
    } catch (failure) { sending.current = false; setBusy(false); setError(failure); }
  };
  return (
    <div className="alert alert-warning mt-3 mb-0" role="alertdialog" id="discoverCreateConfirm">
      <b>Add &ldquo;{name}&rdquo; as a new company and research it?</b>
      <ul className="small mt-1 mb-2">
        {exact && <li id="discoverExact"><b>A company with this exact name already exists.</b> Open it above instead, unless this really is a different company: the server allows duplicates.</li>}
        <li>The company is saved with you as its owner.</li>
        <li>Depending on how the server is set up, saving may start a research run by itself, which costs money (about half a dollar for one company). If it does, the run shows on the company page under Research runs, where it can be stopped.</li>
      </ul>
      <ApiErrorAlert error={error} />
      {error?.status === 0 && <p className="small mb-2" id="discoverUnsure">If you are not sure it was saved, search again before trying twice, so the company is not added twice.</p>}
      <div className="d-flex gap-2">
        <button type="button" className="btn btn-sm btn-brand text-white" id="discoverCreateYes" disabled={busy || !user?.userId} onClick={go}>{busy ? 'Saving…' : 'Yes, add and research'}</button>
        <button type="button" className="btn btn-sm btn-light" id="discoverCreateNo" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function RecentRuns() {
  const [state, setState] = useState({ loading: true, rows: null, error: null });
  useEffect(() => {
    const controller = new AbortController();
    fetchRuns({ page: 1, limit: 5, sortBy: 'createdAt', sortOrder: 'desc' }, { signal: controller.signal })
      .then((result) => setState({ loading: false, rows: result.data, error: null }))
      .catch((error) => { if (!axios.isCancel(error)) setState({ loading: false, rows: null, error }); });
    return () => controller.abort();
  }, []);
  return (
    <div className="card p-3 mt-3" id="discoverRuns">
      <div className="d-flex justify-content-between align-items-center mb-2"><div className="fw-bold">Latest research runs</div><Link to="/research" className="small">All runs</Link></div>
      {state.loading && <LoadingState label="Loading research runs…" />}
      {state.error && <ApiErrorAlert error={state.error} />}
      {state.rows && state.rows.length === 0 && <p className="small text-secondary mb-0" id="discoverRunsEmpty">No research has been run yet.</p>}
      {state.rows && state.rows.length > 0 && (
        <ul className="list-unstyled mb-0 small">
          {state.rows.map((run) => (
            <li key={run.runId} className="d-flex flex-wrap gap-2 align-items-center border-top py-1" data-run={run.runId}>
              {run.companyId ? <Link to={`/company?id=${run.companyId}`}>{run.companyName || `Company #${run.companyId}`}</Link> : UNKNOWN}
              <span className={`pill ${RUN_PILL[run.status] || 'pill-grey'}`}>{RUN_STATUS[run.status] || UNKNOWN}</span>
              <span className="text-secondary">{dateTimeLabel(run.createdAt) || UNKNOWN}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Discover: type a company name, see what is already stored, and (only on request) add the company and research it.
// Reads companies/search/get/ (any signed-in role); adding uses companies/company/create/, the same call as Add company.
export default function DiscoverPanel() {
  const location = useLocation();
  const initial = [...(new URLSearchParams(location.search).get('q') || '')].slice(0, MAX_SEARCH).join('');
  const [text, setText] = useState(initial);
  const [searched, setSearched] = useState({ term: '', loading: false, result: null, error: null });
  const [asking, setAsking] = useState(false);
  const seq = useRef(0);

  const run = async (raw) => {
    const term = usableTerm(raw);
    if (!term) return;
    const mine = ++seq.current;
    setAsking(false);
    setSearched({ term, loading: true, result: null, error: null });
    try {
      const result = await searchAll(term, { limit: 10 });
      if (mine === seq.current) setSearched({ term, loading: false, result, error: null });
    } catch (error) { if (mine === seq.current) setSearched({ term, loading: false, result: null, error }); }
  };
  useEffect(() => { if (initial) run(initial); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { term, loading, result, error } = searched;
  const items = result?.companies?.items || [];
  const total = result?.companies?.totalCount;
  const people = result?.contacts?.totalCount;
  const tooShort = text.trim() !== '' && !usableTerm(text);
  return (
    <div id="discoverRoot">
      <form className="card p-4" onSubmit={(event) => { event.preventDefault(); run(text); }}>
        <h5 className="fw-bold">Which company are you looking for?</h5>
        <p className="text-secondary small">Type a company name, its website or a contact. Companies already stored are shown first; if it is new you can add it and research it.</p>
        <div className="input-group input-group-lg">
          <input className="form-control" id="discoverInput" placeholder="e.g. Nordic Nest" value={text} maxLength={MAX_SEARCH} aria-label="Company name" onChange={(event) => setText(event.target.value)} />
          <button type="submit" className="btn btn-brand text-white" id="discoverGo" disabled={!usableTerm(text) || loading}>{loading ? 'Searching…' : 'Search'}</button>
        </div>
        {tooShort && <div className="small text-secondary mt-1" id="discoverShort">Type at least 2 characters.</div>}
      </form>
      {term && (
        <div className="card p-3 mt-3" id="discoverResult" aria-busy={loading ? 'true' : 'false'}>
          {loading && <LoadingState label="Searching…" />}
          {error && <div><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="discoverRetry" onClick={() => run(term)}>Try again</button></div>}
          {result && (
            <>
              <div className="fw-bold" id="discoverCount">{Number.isInteger(total) ? total.toLocaleString() : UNKNOWN} {total === 1 ? 'company matches' : 'companies match'} &ldquo;{term}&rdquo;{Number.isInteger(people) && people > 0 ? ` · ${people.toLocaleString()} contact${people === 1 ? '' : 's'}` : ''}</div>
              {items.length === 0 && <p className="small text-secondary mt-2 mb-0" id="discoverNone">Nothing stored under that name yet.</p>}
              {items.length > 0 && (
                <ul className="list-unstyled mt-2 mb-0" id="discoverList">
                  {items.map((company) => (
                    <li key={company.companyId} className="d-flex flex-wrap gap-2 align-items-center border-top py-2" data-company={company.companyId}>
                      <Link to={`/company?id=${company.companyId}`}><b>{company.displayName || UNKNOWN}</b></Link>
                      <span className="small text-secondary">{company.primaryDomain || 'No website'} · {company.countryCode ? market(company.countryCode) : 'No country'}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="d-flex flex-wrap gap-2 mt-3">
                {Number.isInteger(total) && total > items.length && <Link className="btn btn-sm btn-outline-brand" id="discoverSeeAll" to={`/search-results?q=${encodeURIComponent(term)}`}>See all {total.toLocaleString()}</Link>}
                <button type="button" className="btn btn-sm btn-outline-brand" id="discoverAdd" disabled={asking} onClick={() => setAsking(true)}>Add &ldquo;{term}&rdquo; as a new company and research it</button>
              </div>
              {asking && <CreateConfirm name={term} exact={items.some((company) => sameName(company.displayName, term))} onCancel={() => setAsking(false)} />}
            </>
          )}
        </div>
      )}
      <RecentRuns />
    </div>
  );
}
