import { useState } from 'react';
import { loadClaims, loadConflicts } from '../api/evidence.js';
import { fetchSuggestion } from '../api/suggestions.js';
import { UNKNOWN } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import { ClaimSource, ClaimValue } from './ClaimParts.jsx';
import LoadingState from './LoadingState.jsx';
import StatusBadge from './StatusBadge.jsx';

// The evidence a suggestion cites, read only when asked for: GET suggestion/get/ names the entries, and the company's evidence list
// supplies them. An entry that list does not show (restricted source) is counted, not silently dropped. The server leaves a
// suggestion waiting after its conflict has been decided, so that is pointed out here.
export default function SuggestionEvidence({ companyId, suggestion }) {
  const [shown, setShown] = useState(false);
  const [state, setState] = useState({ loading: false, error: null, cited: null, missing: 0, settled: false });
  const total = suggestion.evidenceClaimCount;

  if (!(total > 0)) return <div className="suggestion-no-evidence text-secondary">Cites no evidence.</div>;

  const load = async () => {
    setState({ loading: true, error: null, cited: null, missing: 0, settled: false });
    try {
      // Without the conflicts the entries are still worth showing; only the note is lost.
      const [detail, claims, conflicts] = await Promise.all([fetchSuggestion(suggestion.suggestionId), loadClaims(companyId), loadConflicts(companyId).catch(() => [])]);
      const ids = detail.evidenceClaimIds || [];
      const cited = ids.map((id) => claims.find((claim) => claim.claimId === id)).filter(Boolean);
      const settled = conflicts.some((conflict) => conflict.status !== 'OPEN' && cited.some((claim) => claim.conflictSetId === conflict.conflictId));
      setState({ loading: false, error: null, cited, missing: ids.length - cited.length, settled });
    } catch (error) {
      setState({ loading: false, error, cited: null, missing: 0, settled: false });
    }
  };
  // Read afresh on every opening, so it never shows entries that have since changed.
  const toggle = () => { setShown(!shown); if (!shown) load(); };

  return (
    <div className="mt-1">
      <button type="button" className="btn btn-sm btn-outline-brand suggestion-cites" aria-expanded={shown} onClick={toggle}>
        {shown ? 'Hide' : 'Show'} the {total} evidence entr{total === 1 ? 'y' : 'ies'} it cites
      </button>
      {shown && (
        <div className="suggestion-evidence">
          {state.loading && <LoadingState label="Loading evidence…" />}
          {state.error && (
            <>
              <ApiErrorAlert error={state.error} />
              <button type="button" className="btn btn-sm btn-outline-brand mt-2 suggestion-retry" onClick={load}>Try again</button>
            </>
          )}
          {state.settled && suggestion.state === 'SUGGESTED' && <div className="alert alert-warning py-1 px-2 mb-2 suggestion-settled">The conflict between these entries has already been decided, although this suggestion is still listed as waiting.</div>}
          {state.cited && (
            <ul className="list-unstyled mb-0">
              {state.cited.map((claim) => (
                <li key={claim.claimId} data-cited={claim.claimId}>
                  <div className="d-flex flex-wrap align-items-center gap-2"><b>{claim.fieldLabel || claim.fieldKey || UNKNOWN}</b><StatusBadge status={claim.verificationStatus} /></div>
                  <ClaimValue claim={claim} />
                  <ClaimSource claim={claim} />
                </li>
              ))}
            </ul>
          )}
          {state.missing > 0 && <div className="text-secondary suggestion-unlisted">{state.missing} cited entr{state.missing === 1 ? 'y is' : 'ies are'} not listed here: evidence from restricted sources is left out.</div>}
        </div>
      )}
    </div>
  );
}
