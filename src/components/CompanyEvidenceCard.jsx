import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { announceClaimVerified, loadClaims, loadConflicts } from '../api/evidence.js';
import { useMayEditCompany } from '../auth/useMayEditCompany.js';
import { canVerifyClaim } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import { canOfferConfirm } from '../format/claimVerify.js';
import { loadProfile } from '../api/profile.js';
import { UNKNOWN, confidenceLabel, dateLabel } from '../format/company.js';
import { SOURCE_TYPE, isReplaced, pagesUsed } from '../format/evidence.js';
import { fieldMap } from '../format/opportunity.js';
import { dayLabel } from '../format/profile.js';
import { readable } from '../format/research.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { ClaimSource, ClaimValue } from './ClaimParts.jsx';
import ClaimVerifyForm from './ClaimVerifyForm.jsx';
import EvidenceAddForm from './EvidenceAddForm.jsx';
import CompanyConflicts from './CompanyConflicts.jsx';
import LongText from './LongText.jsx';
import SectionState from './SectionState.jsx';
import StatusBadge from './StatusBadge.jsx';

const PAGE = 8;
const FIRST = { field: '', source: '', replaced: false, page: 1 };

function Claim({ claim, openConflict, chosen, confirm }) {
  const facts = [
    claim.sourcePublisher, Object.hasOwn(SOURCE_TYPE, claim.sourceType) ? SOURCE_TYPE[claim.sourceType] : UNKNOWN,
    claim.retrievedAt && `Read ${dateLabel(claim.retrievedAt)}`, claim.sourceDate && `Published ${dayLabel(claim.sourceDate)}`,
    claim.complianceStatus && readable(claim.complianceStatus),
  ].filter(Boolean);
  const origin = [
    claim.isAiGenerated ? `Extracted by AI${claim.extractedBy ? ` (${claim.extractedBy})` : ''}` : claim.sourceType === 'USER_ENTRY' ? 'Entered by a person' : '',
    claim.researchRunId && `Research run #${claim.researchRunId}`, `Confidence ${confidenceLabel(claim.confidence)}`, `Recorded ${dateLabel(claim.createdAt)}`,
  ].filter(Boolean);
  return (
    <li className="claim" data-claim={claim.claimId}>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <b>{claim.fieldLabel || claim.fieldKey || UNKNOWN}</b>
        <StatusBadge status={claim.verificationStatus} />
        {isReplaced(claim) && <span className="pill pill-grey">Replaced</span>}
        {claim.conflictSetId && !isReplaced(claim) && <span className={`pill ${openConflict ? 'pill-red' : 'pill-grey'}`}>{openConflict ? 'In an open conflict' : 'Was in a conflict'}</span>}
        {chosen && <span className="pill pill-blue">Chosen in the conflict</span>}
      </div>
      <ClaimValue claim={claim} />
      {claim.supportingEvidence && <blockquote className="claim-quote"><LongText content={claim.supportingEvidence} what="quote" textClass="claim-quote-text" buttonClass="claim-more" /></blockquote>}
      <ClaimSource claim={claim} />
      <small>{facts.join(' · ')}</small>
      <small>{origin.join(' · ')}</small>
      {confirm && (confirm.open
        ? <ClaimVerifyForm claim={claim} onDone={confirm.done} onCancel={confirm.close} onReload={confirm.reload} />
        : <div><button type="button" className="btn btn-sm btn-outline-brand mt-1 claim-confirm" disabled={confirm.held} onClick={confirm.start}>Confirm this value</button></div>)}
    </li>
  );
}

// The evidence behind the profile, bound to GET evidence/claim/get_all/?company_id=<n>. Every claim is read; the filters and pages
// work on what is loaded. Conflicts are listed and decided above the entries (CompanyConflicts).
export default function CompanyEvidenceCard() {
  const id = useCompanyId();
  const { pathname } = useLocation();
  const claims = useCompanySection(id, loadClaims);
  const profile = useCompanySection(id, loadProfile);
  const conflicts = useCompanySection(id, loadConflicts);
  const { user } = useSession();
  const [confirming, setConfirming] = useState({ id, claimId: null });
  const [confirmed, setConfirmed] = useState(null);
  const [adding, setAdding] = useState({ id, open: false, added: null });
  const mayAdd = useMayEditCompany(id) === 'yes';
  const [view, setView] = useState({ id, ...FIRST });
  const { field, source, replaced, page } = view.id === id ? view : FIRST;
  const change = (patch) => setView({ id, field, source, replaced, page: 1, ...patch });

  const all = claims.data;
  const fields = useMemo(() => fieldMap(profile.data), [profile.data]);
  const chosen = new Set((conflicts.data || []).map((conflict) => conflict.selectedClaimId).filter(Boolean));
  const options = useMemo(() => [...new Map((all || []).map((claim) => [claim.fieldKey, claim.fieldLabel || claim.fieldKey])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), [all]);
  const types = useMemo(() => [...new Set((all || []).map((claim) => claim.sourceType))], [all]);

  if (!id) return null;
  const openClaim = confirming.id === id ? confirming.claimId : null;
  const addState = adding.id === id ? adding : { id, open: false, added: null };
  const closeAdd = () => setAdding({ id, open: false, added: addState.added });
  const may = canVerifyClaim(user);
  const confirmOf = (claim) => {
    if (!may || !canOfferConfirm(claim)) return null;
    return {
      open: openClaim === claim.claimId, held: openClaim !== null || addState.open,
      start: () => { setConfirmed(null); setConfirming({ id, claimId: claim.claimId }); },
      close: () => setConfirming({ id, claimId: null }),
      reload: () => { setConfirming({ id, claimId: null }); announceClaimVerified(); },
      done: (made) => { setConfirming({ id, claimId: null }); setConfirmed(made); announceClaimVerified(); },
    };
  };

  const shown = (all || [])
    .filter((claim) => (replaced || !isReplaced(claim)) && (!field || claim.fieldKey === field) && (!source || claim.sourceType === source))
    .sort((a, b) => b.claimId - a.claimId);
  const pages = Math.max(Math.ceil(shown.length / PAGE), 1);
  const current = Math.min(page, pages);
  const rows = shown.slice((current - 1) * PAGE, current * PAGE);
  const replacedCount = (all || []).filter(isReplaced).length;

  return (
    <div className="card p-3 mb-3" id="companyEvidence">
      <div className="panel-title">Evidence, confidence &amp; compliance</div>
      <p className="text-secondary small mb-0">Where each profile value came from. Evidence from restricted sources is not listed.</p>
      {pathname === '/company' && all && <Link className="small d-inline-block mt-1" id="evidenceReviewLink" to={`/evidence-review?id=${id}`}>Open the evidence review</Link>}
      {mayAdd && all && (
        <div className="mt-2">
          {!addState.open && <button type="button" className="btn btn-sm btn-outline-brand" id="evidenceAddButton" disabled={openClaim !== null} onClick={() => { setConfirmed(null); setAdding({ id, open: true, added: null }); }}>Add a value</button>}
          {addState.open && profile.data && <EvidenceAddForm companyId={id} profile={profile.data} onCancel={closeAdd} onReload={() => { closeAdd(); announceClaimVerified(); }} onDone={(made, info) => { setAdding({ id, open: false, added: { ...made, opensConflict: info.opensConflict } }); announceClaimVerified(); }} />}
          {addState.open && !profile.data && <p className="small text-secondary mb-0">Loading the fields…</p>}
        </div>
      )}
      {addState.added && <div className="alert alert-success small mt-2 mb-0" role="status" id="evidenceAdded">Added: {addState.added.fieldLabel || addState.added.fieldKey} (entry #{addState.added.claimId}), recorded as yours and not yet verified.{addState.added.opensConflict ? ' If it differs from what research found, the field is now in conflict until a manager decides.' : ''}</div>}
      <SectionState data={all} error={claims.error} retry={claims.retry} loading="Loading evidence…" />
      {confirmed && confirmed.companyId === Number(id) && <div className="alert alert-success small mt-2 mb-0" role="status" id="claimConfirmed">Confirmed: {confirmed.fieldLabel || confirmed.fieldKey} is now verified (entry #{confirmed.claimId}).</div>}
      {all && all.length === 0 && <p className="small text-secondary mt-3 mb-0" id="evidenceEmpty">No evidence has been recorded for this company.</p>}
      {all && all.length > 0 && (
        <>
          <p className="small mt-2 mb-2" id="evidenceTotals">{all.length.toLocaleString()} entr{all.length === 1 ? 'y' : 'ies'} · {replacedCount.toLocaleString()} replaced · {pagesUsed(all).length.toLocaleString()} web pages in use</p>
          <CompanyConflicts companyId={id} conflicts={conflicts} claims={all} onShowEvidence={(fieldKey) => change({ field: fieldKey, source: '' })} />
          <div className="row g-2 align-items-center mb-2">
            <div className="col-md-4">
              <select className="form-select form-select-sm" id="evidenceField" aria-label="Field" value={field} onChange={(event) => change({ field: event.target.value })}>
                <option value="">All fields</option>
                {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </div>
            <div className="col-md-4">
              <select className="form-select form-select-sm" id="evidenceSource" aria-label="Source type" value={source} onChange={(event) => change({ source: event.target.value })}>
                <option value="">All source types</option>
                {types.map((type) => <option key={type} value={type}>{SOURCE_TYPE[type] || UNKNOWN}</option>)}
              </select>
            </div>
            <div className="col-md-4">
              <div className="form-check small mb-0">
                <input type="checkbox" className="form-check-input" id="evidenceReplaced" checked={replaced} onChange={(event) => change({ replaced: event.target.checked })} />
                <label className="form-check-label" htmlFor="evidenceReplaced">Include replaced values</label>
              </div>
            </div>
          </div>
          {rows.length === 0 && <p className="small text-secondary mb-0" id="evidenceNoMatch">No evidence matches.</p>}
          <ul className="list-unstyled mb-0" id="evidenceList">{rows.map((claim) => <Claim key={claim.claimId} claim={claim} openConflict={Boolean(fields.get(claim.fieldKey)?.hasConflict)} confirm={confirmOf(claim)} chosen={chosen.has(claim.claimId)} />)}</ul>
          {rows.length > 0 && (
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-3 small">
              <span className="text-secondary" id="evidenceRange">Showing {(current - 1) * PAGE + 1}–{(current - 1) * PAGE + rows.length} of {shown.length.toLocaleString()}</span>
              <div className="d-flex align-items-center gap-2">
                <button type="button" className="btn btn-sm btn-outline-brand" id="evidencePrevious" disabled={current <= 1} onClick={() => change({ page: current - 1 })}>Previous</button>
                <span>Page {current} of {pages}</span>
                <button type="button" className="btn btn-sm btn-outline-brand" id="evidenceNext" disabled={current >= pages} onClick={() => change({ page: current + 1 })}>Next</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
