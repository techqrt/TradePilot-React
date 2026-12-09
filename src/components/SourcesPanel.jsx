import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchSources } from '../api/sources.js';
import { safeUrl } from '../format/contact.js';
import { STATE_ORDER, SOURCE_STATE, sourceFacts, stateOf } from '../format/sources.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

const SEARCH_DELAY_MS = 300;

function SourceCard({ source }) {
  const [label, dot, meaning] = stateOf(source.state);
  const facts = sourceFacts(source);
  const terms = source.termsUrl ? safeUrl(source.termsUrl) : null;
  return (
    <article className="source-card" data-source={source.sourceKey} data-source-state={source.state}>
      <div className="source-card-top">
        <span className={`source-status ${dot}`} title={meaning}><span /> {label}</span>
      </div>
      <h2>{source.name}</h2>
      <p>{source.description}</p>
      {(facts.length > 0 || terms || source.licenseNotes) && (
        <dl className="source-facts small">
          {facts.map(([name, value]) => (<div key={name}><dt>{name}</dt><dd>{value}</dd></div>))}
          {terms && <div><dt>Terms</dt><dd><a href={terms} target="_blank" rel="noopener noreferrer">Open the terms</a></dd></div>}
          {source.licenseNotes && <div><dt>Licence notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{source.licenseNotes}</dd></div>}
        </dl>
      )}
      <div className="source-card-bottom"><span className="text-secondary small">{meaning}</span></div>
    </article>
  );
}

// The research sources the server knows (GET research/source/get_all/), read-only. Switching a source on or off is done in the admin
// site; a key is never shown. `compact` (the Source Enrichment screen) groups them as "a run can use these" and "not built yet".
export default function SourcesPanel({ compact = false }) {
  const [filters, setFilters] = useState({ state: '', search: '', sortOrder: '' });
  const [searchText, setSearchText] = useState('');
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((current) => (current.search === searchText.trim() ? current : { ...current, search: searchText.trim() })), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchSources(compact ? {} : filters, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => { if (!axios.isCancel(error)) setState({ loading: false, error, result: null }); });
    return () => controller.abort();
  }, [compact, filters, reloadKey]);

  const rows = state.result?.data || [];
  const ready = rows.filter((row) => row.state === 'AVAILABLE').length;
  const filtered = Boolean(filters.state || filters.search);
  const clear = () => { setSearchText(''); setFilters((current) => ({ ...current, state: '', search: '' })); };
  const usable = rows.filter((row) => row.state !== 'NO_ADAPTER');
  const notBuilt = rows.filter((row) => row.state === 'NO_ADAPTER');

  return (
    <div id="sourcesPanel">
      <div className="source-intro">
        <div>
          <strong>Source coverage</strong>
          <p className="text-secondary mb-0 small">
            Sources are switched on or off in the admin site, not here, and no key is ever shown. Apollo&apos;s people search needs a paid plan.
          </p>
        </div>
        <span className="source-count" id="sourceCount">
          <i className="bi bi-grid-3x3-gap" /> {state.result ? `${(state.result.totalCount ?? rows.length).toLocaleString()} sources${filtered ? ' match' : ''}, ${ready} ready` : 'Loading…'}
        </span>
      </div>

      {!compact && (
        <div className="d-flex flex-wrap gap-2 align-items-center mb-3" id="sourceFilters">
          <input className="form-control form-control-sm" style={{ maxWidth: 260 }} aria-label="Search sources" placeholder="Search name or description" maxLength={100} value={searchText} onChange={(event) => setSearchText(event.target.value)} />
          <select className="form-select form-select-sm" style={{ maxWidth: 190 }} aria-label="Filter by state" value={filters.state} onChange={(event) => setFilters((current) => ({ ...current, state: event.target.value }))}>
            <option value="">All states</option>
            {STATE_ORDER.map((code) => <option key={code} value={code}>{SOURCE_STATE[code][0]}</option>)}
          </select>
          <select className="form-select form-select-sm" style={{ maxWidth: 190 }} aria-label="Order" value={filters.sortOrder} onChange={(event) => setFilters((current) => ({ ...current, sortOrder: event.target.value }))}>
            <option value="">Ready ones first</option>
            <option value="asc">Name A to Z</option>
            <option value="desc">Name Z to A</option>
          </select>
          {filtered && <button type="button" className="btn btn-sm btn-outline-secondary" id="sourceClear" onClick={clear}>Clear filters</button>}
          <button type="button" className="btn btn-sm btn-outline-brand ms-auto" id="sourceRefresh" onClick={() => setReloadKey((key) => key + 1)}>Refresh</button>
        </div>
      )}

      {state.loading && !state.result && <LoadingState label="Loading sources…" />}
      {state.error && (
        <div id="sourceError">
          <ApiErrorAlert error={state.error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-2" id="sourceRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      )}
      {!state.error && state.result && rows.length === 0 && (
        <p className="text-secondary small" id="sourceEmpty">{filtered ? 'No source matches these filters.' : 'The server lists no sources.'}</p>
      )}
      {!state.error && rows.length > 0 && !compact && <div className="source-grid" id="sourceGrid">{rows.map((row) => <SourceCard key={row.sourceKey} source={row} />)}</div>}
      {!state.error && rows.length > 0 && compact && (
        <>
          <h2 className="h6 mt-2 mb-2">A research run can use these</h2>
          <div className="source-grid" id="sourceGrid">{usable.map((row) => <SourceCard key={row.sourceKey} source={row} />)}</div>
          {notBuilt.length > 0 && (
            <>
              <h2 className="h6 mt-4 mb-2">Not built yet</h2>
              <div className="source-grid" id="sourceGridNotBuilt">{notBuilt.map((row) => <SourceCard key={row.sourceKey} source={row} />)}</div>
            </>
          )}
          <p className="small text-secondary mt-3 mb-0" id="sourceRunNote">
            Which sources a run uses is chosen in a saved set on the <Link to="/research-criteria">Research Criteria</Link> screen, then picked when a run is started from a company&apos;s page (<Link to="/companies">Companies</Link>); the <Link to="/research">AI Research</Link> screen lists every run.
          </p>
        </>
      )}
    </div>
  );
}

export const SourcesOverview = () => <SourcesPanel compact />;
