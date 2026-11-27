import { useMemo, useState } from 'react';
import { loadClaims } from '../api/evidence.js';
import { loadProfile } from '../api/profile.js';
import { UNKNOWN, confidenceLabel, dateLabel } from '../format/company.js';
import { safeUrl } from '../format/contact.js';
import { SOURCE_TYPE, isReplaced, pagesUsed } from '../format/evidence.js';
import { fieldMap } from '../format/opportunity.js';
import { dayLabel, isEmptyValue } from '../format/profile.js';
import { readable } from '../format/research.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import LongText from './LongText.jsx';
import SectionState from './SectionState.jsx';
import StatusBadge from './StatusBadge.jsx';

const PAGE = 8;
const FIRST = { field: '', source: '', replaced: false, page: 1 };

function ClaimValue({ claim }) {
  const { value } = claim;
  if (isEmptyValue(value)) return <div className="claim-value text-secondary">{claim.sourceType === 'USER_ENTRY' ? 'Emptied: no value' : UNKNOWN}</div>;
  if (Array.isArray(value)) return <ul className="claim-value mb-0 ps-3">{value.map((entry, index) => <li key={index}>{typeof entry === 'object' ? JSON.stringify(entry) : String(entry)}</li>)}</ul>;
  if (typeof value === 'boolean') return <div className="claim-value">{value ? 'Yes' : 'No'}</div>;
  return <div className="claim-value">{typeof value === 'object' ? JSON.stringify(value) : String(value)}</div>;
}

function Claim({ claim, openConflict }) {
  const href = safeUrl(claim.sourceUrl);
  const title = claim.sourceTitle || claim.sourcePublisher || claim.sourceUrl;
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
      </div>
      <ClaimValue claim={claim} />
      {claim.supportingEvidence && <blockquote className="claim-quote"><LongText content={claim.supportingEvidence} what="quote" textClass="claim-quote-text" buttonClass="claim-more" /></blockquote>}
      {claim.sourceType !== 'USER_ENTRY' && (
        <div className="claim-source">{title ? (href ? <a href={href} target="_blank" rel="noopener noreferrer">{title}</a> : title) : 'Source not recorded'}</div>
      )}
      <small>{facts.join(' · ')}</small>
      <small>{origin.join(' · ')}</small>
    </li>
  );
}

// The evidence behind the profile, bound to GET evidence/claim/get_all/?company_id=<n>. Every claim is read; the filters and pages
// work on what is loaded. Read-only: conflicts cannot be settled here.
export default function CompanyEvidenceCard() {
  const id = useCompanyId();
  const claims = useCompanySection(id, loadClaims);
  const profile = useCompanySection(id, loadProfile);
  const [view, setView] = useState({ id, ...FIRST });
  const { field, source, replaced, page } = view.id === id ? view : FIRST;
  const change = (patch) => setView({ id, field, source, replaced, page: 1, ...patch });

  const all = claims.data;
  const fields = useMemo(() => fieldMap(profile.data), [profile.data]);
  const conflicted = [...fields.values()].filter((item) => item.hasConflict);
  const options = useMemo(() => [...new Map((all || []).map((claim) => [claim.fieldKey, claim.fieldLabel || claim.fieldKey])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), [all]);
  const types = useMemo(() => [...new Set((all || []).map((claim) => claim.sourceType))], [all]);

  if (!id) return null;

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
      <SectionState data={all} error={claims.error} retry={claims.retry} loading="Loading evidence…" />
      {all && all.length === 0 && <p className="small text-secondary mt-3 mb-0" id="evidenceEmpty">No evidence has been recorded for this company.</p>}
      {all && all.length > 0 && (
        <>
          <p className="small mt-2 mb-2" id="evidenceTotals">{all.length.toLocaleString()} entr{all.length === 1 ? 'y' : 'ies'} · {replacedCount.toLocaleString()} replaced · {pagesUsed(all).length.toLocaleString()} web pages in use</p>
          {conflicted.length > 0 && (
            <div className="alert alert-warning small" id="evidenceConflicts">
              <b>{conflicted.length} field{conflicted.length === 1 ? ' has' : 's have'} conflicting values, so the profile shows no value for {conflicted.length === 1 ? 'it' : 'them'}.</b> Choosing between them is not possible in this app yet.
              <div className="d-flex flex-wrap gap-2 mt-2">
                {conflicted.map((item) => <button type="button" className="btn btn-sm btn-outline-secondary" key={item.fieldKey} data-conflict-field={item.fieldKey} onClick={() => change({ field: item.fieldKey, source: '' })}>{item.label}</button>)}
              </div>
            </div>
          )}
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
          <ul className="list-unstyled mb-0" id="evidenceList">{rows.map((claim) => <Claim key={claim.claimId} claim={claim} openConflict={Boolean(fields.get(claim.fieldKey)?.hasConflict)} />)}</ul>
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
