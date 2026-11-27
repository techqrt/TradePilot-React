import { useMemo, useState } from 'react';
import { loadProfile } from '../api/profile.js';
import { loadGaps } from '../api/research.js';
import { dateLabel } from '../format/company.js';
import { GAP_STATUS, byReason, fieldCoverage, gapMatches, gapSubject, reasonLabel, statusLabel, valuedFields } from '../format/gaps.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import SectionState from './SectionState.jsx';

const PAGE = 8;
const FIRST = { status: 'OPEN', reason: '', search: '', page: 1 };

function Coverage({ profile }) {
  const counts = fieldCoverage(profile);
  if (!counts.total) return null;
  const without = [
    counts.gap && `${counts.gap} with an open gap`,
    counts.conflict && `${counts.conflict} in conflict`,
    counts.restricted && `${counts.restricted} withheld (restricted source)`,
    counts.unexplained && `${counts.unexplained} with no recorded reason`,
  ].filter(Boolean);
  return (
    <p className="small mb-2" id="gapCoverage">
      <b>{counts.filled} of {counts.total} research fields have a value.</b>{without.length > 0 && ` Without one: ${without.join(', ')}.`}
    </p>
  );
}

function Gap({ gap, hasValue }) {
  const facts = [
    gap.runId && `Research run #${gap.runId}`,
    `Recorded ${dateLabel(gap.createdAt)}`,
    gap.resolvedByClaimId && `Answered by evidence entry #${gap.resolvedByClaimId}`,
  ].filter(Boolean);
  return (
    <li className="gap" data-gap={gap.gapId}>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <b>{gapSubject(gap)}</b>
        <span className="pill pill-yellow gap-reason">{reasonLabel(gap.reason)}</span>
        {gap.status !== 'OPEN' && <span className="pill pill-grey gap-status">{statusLabel(gap.status)}</span>}
        {gap.status === 'OPEN' && hasValue && <span className="pill pill-blue gap-has-value">Field has a value</span>}
      </div>
      {gap.description && <div className="gap-text">{gap.description}</div>}
      {gap.recommendedResearch && <div className="gap-next"><span className="text-secondary">Suggested next step:</span> {gap.recommendedResearch}</div>}
      <small>{facts.join(' · ')}</small>
    </li>
  );
}

// What research could not settle about a company, bound to GET research/gap/get_all/?company_id=<n>. Every gap is read; the
// filters and pages work on what is loaded. Read-only.
export default function CompanyGapsCard() {
  const id = useCompanyId();
  const gaps = useCompanySection(id, loadGaps);
  const profile = useCompanySection(id, loadProfile);
  const [view, setView] = useState({ id, ...FIRST });
  const { status, reason, search, page } = view.id === id ? view : FIRST;
  const change = (patch) => setView({ id, status, reason, search, page: 1, ...patch });

  const all = gaps.data;
  const inStatus = useMemo(() => (all || []).filter((gap) => !status || gap.status === status), [all, status]);

  if (!id) return null;

  const wanted = search.trim().toLowerCase();
  const shown = inStatus
    .filter((gap) => (!reason || gap.reason === reason) && (!wanted || gapMatches(gap, wanted)))
    .sort((a, b) => b.gapId - a.gapId);
  const pages = Math.max(Math.ceil(shown.length / PAGE), 1);
  const current = Math.min(page, pages);
  const rows = shown.slice((current - 1) * PAGE, current * PAGE);
  const openCount = (all || []).filter((gap) => gap.status === 'OPEN').length;
  const valued = valuedFields(profile.data);

  return (
    <div className="card p-3 mb-3" id="companyGaps">
      <div className="eyebrow">STILL UNKNOWN</div>
      <div className="panel-title">Research gaps</div>
      <p className="text-secondary small mb-0">What research could not settle about this company, and why. A field that already has a value can still have an open gap; it is marked.</p>
      <SectionState data={all} error={gaps.error} retry={gaps.retry} loading="Loading research gaps…" />
      {all && all.length === 0 && <p className="small text-secondary mt-3 mb-0" id="gapsEmpty">No research gaps are recorded for this company.</p>}
      {all && all.length > 0 && (
        <>
          <p className="small mt-2 mb-1" id="gapTotals">{openCount.toLocaleString()} open · {(all.length - openCount).toLocaleString()} closed</p>
          {profile.data && <Coverage profile={profile.data} />}
          <div className="row g-2 align-items-center mb-2">
            <div className="col-md-3">
              <select className="form-select form-select-sm" id="gapStatus" aria-label="Gap status" value={status} onChange={(event) => change({ status: event.target.value, reason: '' })}>
                <option value="">All statuses</option>
                {Object.entries(GAP_STATUS).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </div>
            <div className="col-md-4">
              <select className="form-select form-select-sm" id="gapReason" aria-label="Gap reason" value={reason} onChange={(event) => change({ reason: event.target.value })}>
                <option value="">All reasons ({inStatus.length})</option>
                {byReason(inStatus).map((item) => <option key={item.reason} value={item.reason}>{reasonLabel(item.reason)} ({item.count})</option>)}
              </select>
            </div>
            <div className="col-md-5">
              <input type="search" className="form-control form-control-sm" id="gapSearch" aria-label="Search research gaps" placeholder="Search field or text" value={search} onChange={(event) => change({ search: event.target.value })} />
            </div>
          </div>
          {rows.length === 0 && <p className="small text-secondary mb-0" id="gapNoMatch">No gaps match.</p>}
          <ul className="list-unstyled mb-0" id="gapList">{rows.map((gap) => <Gap key={gap.gapId} gap={gap} hasValue={valued.has(gap.fieldKey)} />)}</ul>
          {rows.length > 0 && (
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-3 small">
              <span className="text-secondary" id="gapRange">Showing {(current - 1) * PAGE + 1}–{(current - 1) * PAGE + rows.length} of {shown.length.toLocaleString()}</span>
              <div className="d-flex align-items-center gap-2">
                <button type="button" className="btn btn-sm btn-outline-brand" id="gapPrevious" disabled={current <= 1} onClick={() => change({ page: current - 1 })}>Previous</button>
                <span>Page {current} of {pages}</span>
                <button type="button" className="btn btn-sm btn-outline-brand" id="gapNext" disabled={current >= pages} onClick={() => change({ page: current + 1 })}>Next</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
