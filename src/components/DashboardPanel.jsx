import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchActionCount } from '../api/actions.js';
import { fetchCompanies } from '../api/companies.js';
import { fetchContacts } from '../api/contacts.js';
import { countWaitingSuggestions } from '../api/suggestions.js';
import { UNKNOWN, dateLabel, kindLabel, market, ownerLabel } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import DashboardFigures from './DashboardFigures.jsx';
import LoadingState from './LoadingState.jsx';

const NEWEST = 5;

const loadCompanies = (signal) => fetchCompanies({ page: 1, limit: NEWEST, sortBy: 'createdAt', sortOrder: 'desc' }, { signal });
const loadContacts = (signal) => fetchContacts({ page: 1, limit: 1 }, { signal });
const loadFollowups = async (signal) => {
  const [everyone, mine] = await Promise.all([fetchActionCount({}, { signal }), fetchActionCount({ assignedTo: 'me' }, { signal })]);
  return { everyone, mine };
};
const loadSuggestionCount = (signal) => countWaitingSuggestions({ signal });

// One read of its own, so a failure leaves the other numbers on screen.
function useRead(load, reloadKey) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    load(controller.signal)
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: null }); })
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ loading: false, data: null, error }); });
    return () => controller.abort();
  }, [load, reloadKey]);
  return state;
}

// Only a whole number from the server is shown; anything else is "Unknown", never 0.
const number = (value) => (Number.isInteger(value) && value >= 0 ? value.toLocaleString() : UNKNOWN);
// "To do" means open or in progress, the same set as the sidebar badge.
const toDo = (counts) => {
  const { OPEN, IN_PROGRESS } = counts?.byStatus || {};
  return Number.isInteger(OPEN) && Number.isInteger(IN_PROGRESS) ? OPEN + IN_PROGRESS : null;
};

function Count({ name, label, read, value, children }) {
  return (
    <div className="col-xl-3 col-md-6">
      <div className="card metric-card p-3 h-100" data-count={name}>
        <div className="metric-label">{label}</div>
        <div className="metric-number" aria-live="polite">{read.loading && !read.data ? '…' : read.error ? UNKNOWN : number(value)}</div>
        {read.data && !read.error && <div className="metric-note position-relative">{children}</div>}
      </div>
    </div>
  );
}

// The Dashboard's server numbers, bound to GET companies/company/get_all/ (total and the newest five), companies/contact/get_all/
// (total), notes-actions/action/count/ (everyone's and the signed-in user's) and notes-actions/suggestion/get_all/ (waiting).
// Read-only. The panels below it in the page markup are samples and say so.
export default function DashboardPanel() {
  const [reloadKey, setReloadKey] = useState(0);
  const companies = useRead(loadCompanies, reloadKey);
  const contacts = useRead(loadContacts, reloadKey);
  const followups = useRead(loadFollowups, reloadKey);
  const suggestions = useRead(loadSuggestionCount, reloadKey);
  const reads = [companies, contacts, followups, suggestions];
  const loading = reads.some((read) => read.loading);
  const failed = reads.find((read) => read.error);
  const rows = companies.data?.data;

  return (
    <div id="dashboardLive" aria-busy={loading}>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <div className="eyebrow">NOW ON THE SERVER</div>
        <button type="button" className="btn btn-sm btn-outline-brand" id="dashboardRefresh" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
      </div>
      {failed && !loading && (
        <div className="mb-3" id="dashboardError">
          <ApiErrorAlert error={failed.error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-2" id="dashboardRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      )}
      <div className="row g-3 mb-3">
        <Count name="companies" label="Companies" read={companies} value={companies.data?.totalCount}>
          <Link to="/companies">Open the list</Link>
        </Count>
        <Count name="contacts" label="Contacts" read={contacts} value={contacts.data?.totalCount}>
          <Link to="/contacts">Open the list</Link>
        </Count>
        <Count name="followups" label="Follow-ups to do (everyone)" read={followups} value={toDo(followups.data?.everyone)}>
          <span className="d-block" data-count-note="overdue">{number(followups.data?.everyone?.overdue)} overdue</span>
          <span className="d-block" data-count-note="mine">{number(toDo(followups.data?.mine))} assigned to you</span>
          <Link to="/followups">Open the list</Link>
        </Count>
        <Count name="suggestions" label="Suggestions waiting" read={suggestions} value={suggestions.data}>
          Across all companies. Decide them on each company’s page.
        </Count>
      </div>

      <DashboardFigures reloadKey={reloadKey} />

      <div className="card p-0 overflow-hidden mb-4" id="dashboardNewest">
        <div className="p-3">
          <div className="panel-title">Newest companies</div>
          <div className="text-secondary small">The last {NEWEST} added</div>
        </div>
        {companies.loading && !companies.data && <div className="px-3 pb-3"><LoadingState label="Loading companies…" /></div>}
        {companies.error && <p className="small text-secondary px-3 pb-3 mb-0" id="dashboardNewestFailed">The newest companies could not be loaded.</p>}
        {!companies.error && rows && rows.length === 0 && (
          <p className="small text-secondary px-3 pb-3 mb-0" id="dashboardNewestEmpty">No companies yet. <Link to="/company-new">Add a company</Link></p>
        )}
        {!companies.error && rows?.length > 0 && (
          <div className="table-responsive">
            <table className="table table-hover mb-0" id="dashboardNewestTable">
              <thead><tr><th>Company</th><th>Market</th><th>Type</th><th>Owner</th><th>Added</th></tr></thead>
              <tbody>
                {rows.map((company) => (
                  <tr key={company.companyId} data-company={company.companyId}>
                    <td className="text-break">
                      <Link to={`/company?id=${company.companyId}`}><b>{company.displayName || `Company #${company.companyId}`}</b></Link>
                      {company.primaryDomain && <small className="d-block text-secondary">{company.primaryDomain}</small>}
                    </td>
                    <td>{market(company.countryCode)}</td>
                    <td>{kindLabel(company.entityKind)}</td>
                    <td>{ownerLabel(company)}</td>
                    <td>{dateLabel(company.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
