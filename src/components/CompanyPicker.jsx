import { useEffect, useState } from 'react';
import axios from 'axios';
import { fetchCompanies } from '../api/companies.js';
import { UNKNOWN, market } from '../format/company.js';
import LoadingState from './LoadingState.jsx';

const RESULTS = 8;
const SEARCH_DELAY_MS = 300;

// Chooses one company. The API has no picker endpoint, so this searches the Companies list (name, domain, alias) as the
// user types; with nothing typed it offers the newest companies. `value` is { companyId, displayName } or null.
export default function CompanyPicker({ value, onChange, error, disabled }) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [state, setState] = useState({ loading: true, error: null, rows: [] });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (value) return undefined;
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchCompanies({ search: query, limit: RESULTS, sortBy: query ? '' : 'createdAt', sortOrder: query ? '' : 'desc' }, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, rows: result.data || [], total: result.totalCount }))
      .catch((failure) => {
        if (axios.isCancel(failure)) return;
        setState({ loading: false, error: failure, rows: [] });
      });
    return () => controller.abort();
  }, [query, value, reloadKey]);

  if (value) {
    return (
      <div>
        <div className="d-flex align-items-center gap-2" id="contactCompanyChosen">
          <span className="form-control bg-light" style={{ flex: 1 }}>{value.displayName || UNKNOWN}</span>
          {!disabled && <button type="button" className="btn btn-sm btn-outline-brand" onClick={() => onChange(null)}>Change</button>}
        </div>
        {error && <div className="invalid-feedback d-block fw-normal">{error}</div>}
      </div>
    );
  }

  const { loading, error: failure, rows, total } = state;
  return (
    <div id="contactCompanyPicker">
      <input
        id="contactCompanySearch" className={`form-control${error ? ' is-invalid' : ''}`} placeholder="Search a company by name or domain"
        autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} aria-label="Search companies" disabled={disabled}
      />
      {error && <div className="invalid-feedback d-block fw-normal">{error}</div>}
      <div className="border rounded mt-2" style={{ maxHeight: 240, overflowY: 'auto' }} aria-busy={loading}>
        {loading && rows.length === 0 && <LoadingState label="Searching companies…" />}
        {failure && (
          <div className="p-2 small">
            <span className="text-danger">{failure.message}</span>{' '}
            <button type="button" className="btn btn-sm btn-link p-0" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          </div>
        )}
        {!failure && !loading && rows.length === 0 && <div className="p-2 small text-secondary" id="contactCompanyNone">{query ? 'No company matches that search.' : 'There are no companies yet.'}</div>}
        {!failure && rows.map((company) => (
          <button
            key={company.companyId} type="button" className="d-block w-100 text-start btn btn-light rounded-0 border-0 border-bottom py-2"
            data-company-id={company.companyId} onClick={() => { setText(''); setQuery(''); onChange({ companyId: company.companyId, displayName: company.displayName }); }}
          >
            <b>{company.displayName || UNKNOWN}</b>
            <small className="d-block text-secondary">{[company.primaryDomain, company.countryCode ? market(company.countryCode) : null].filter(Boolean).join(' · ') || UNKNOWN}</small>
          </button>
        ))}
        {!failure && total > rows.length && <div className="p-2 small text-secondary">Showing {rows.length} of {total.toLocaleString()}. Type to narrow the list.</div>}
      </div>
    </div>
  );
}
