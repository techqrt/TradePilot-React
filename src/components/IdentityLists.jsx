import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchAliases, fetchRelationships } from '../api/resolution.js';
import { UNKNOWN } from '../format/company.js';
import { ALIAS_TYPE, SCOPE, relationText } from '../format/resolution.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import StatusBadge from './StatusBadge.jsx';

// Reads one page (the 100 newest) of something the company owns; says when there is more.
function useList(load, companyId) {
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [key, setKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, error: null, result: null });
    load(companyId, { page: 1, limit: 100 }, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => { if (!axios.isCancel(error)) setState({ loading: false, error, result: null }); });
    return () => controller.abort();
  }, [load, companyId, key]);
  return { ...state, retry: () => setKey((current) => current + 1) };
}

function Block({ title, id, state, empty, children }) {
  return (
    <div className="card p-3 mt-3" id={id}>
      <div className="panel-title mb-2">{title}</div>
      {state.loading && <LoadingState label="Loading…" />}
      {state.error && <><ApiErrorAlert error={state.error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" onClick={state.retry}>Try again</button></>}
      {state.result && state.result.data.length === 0 && <p className="small text-secondary mb-0" data-role="empty">{empty}</p>}
      {state.result && state.result.data.length > 0 && children(state.result.data)}
      {state.result && state.result.totalCount > state.result.data.length && <p className="small text-secondary mt-2 mb-0">Showing the first {state.result.data.length} of {state.result.totalCount}.</p>}
    </div>
  );
}

export function Aliases({ companyId }) {
  const state = useList(fetchAliases, companyId);
  return (
    <Block title="Other names" id="identityAliases" state={state} empty="No other names are recorded for this company.">
      {(rows) => (
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead><tr><th>Name</th><th>Kind</th><th>Evidence</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.aliasId} data-alias={row.aliasId}>
                  <td className="text-break">{row.value}</td>
                  <td>{ALIAS_TYPE[row.aliasType] || UNKNOWN}</td>
                  <td><StatusBadge status={row.verificationStatus} />{row.evidenceClaimCount > 0 && <small className="text-secondary ms-1">{row.evidenceClaimCount} {row.evidenceClaimCount === 1 ? 'claim' : 'claims'}</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Block>
  );
}

export function Relationships({ companyId }) {
  const state = useList(fetchRelationships, companyId);
  return (
    <Block title="Relationships" id="identityRelationships" state={state} empty="No relationships are recorded for this company.">
      {(rows) => (
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead><tr><th>Relationship</th><th>Recorded on</th><th>Scope</th><th>Evidence</th></tr></thead>
            <tbody>
              {rows.map((row) => {
                const other = row.relatedCompanyName || row.relatedName || UNKNOWN;
                return (
                  <tr key={row.relationshipId} data-relationship={row.relationshipId} data-direction={row.direction}>
                    <td className="text-break">
                      <b>{row.companyName}</b> {relationText(row)}{' '}
                      {row.relatedCompanyId ? <Link to={`/entity-resolution?company=${row.relatedCompanyId}`}>{other}</Link> : <span>{other} <small className="text-secondary">(not in the company list)</small></span>}
                    </td>
                    <td>{row.direction === 'INCOMING' ? 'The other company' : 'This company'}</td>
                    <td>{row.channelScope ? SCOPE[row.channelScope] || UNKNOWN : '—'}{row.geography && <small className="d-block text-secondary">{row.geography}</small>}</td>
                    <td><StatusBadge status={row.verificationStatus} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Block>
  );
}
