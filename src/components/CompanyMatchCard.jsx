import { useMemo, useState } from 'react';
import { loadMatches } from '../api/research.js';
import { dateLabel } from '../format/company.js';
import { MATCH_LEVELS, bestFirst, countByLevel, levelHint, levelLabel, levelPill, matchMatches, percentLabel, reasonText } from '../format/match.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import StatusBadge from './StatusBadge.jsx';
import SectionState from './SectionState.jsx';

const PAGE = 8;
const FIRST = { level: '', search: '', page: 1 };

// Each product the company sells, compared with Tanshu's products, bound to GET research/match/get_all/?company_id=<n> (the newest
// research run only). Read-only. Always a recommendation: it is worked out by the research, never a statement of buyer intent.
export default function CompanyMatchCard() {
  const id = useCompanyId();
  const matches = useCompanySection(id, loadMatches);
  const [view, setView] = useState({ id, ...FIRST });
  const { level, search, page } = view.id === id ? view : FIRST;
  const change = (patch) => setView({ id, level, search, page: 1, ...patch });

  const all = matches.data;
  const counts = useMemo(() => countByLevel(all || []), [all]);

  if (!id) return null;

  const wanted = search.trim().toLowerCase();
  const shown = bestFirst((all || []).filter((row) => (!level || row.matchLevel === level) && (!wanted || matchMatches(row, wanted))));
  const pages = Math.max(Math.ceil(shown.length / PAGE), 1);
  const current = Math.min(page, pages);
  const rows = shown.slice((current - 1) * PAGE, current * PAGE);
  const run = all && all.length ? all[0].runId : null;

  return (
    <div className="card p-3 mb-3" id="companyMatch">
      <div className="eyebrow">PRODUCT FIT</div>
      <div className="panel-title">Product match with Tanshu</div>
      <p className="text-secondary small mb-0">Each product this company sells, compared with Tanshu's products by material, size and features. Colours are not compared. This is a recommendation from research, not a sign that the company wants to buy.</p>
      <SectionState data={all} error={matches.error} retry={matches.retry} loading="Loading product matches…" />
      {all && all.length === 0 && <p className="small text-secondary mt-3 mb-0" id="matchEmpty">No product matches are recorded for this company. They appear after a research run that finds its products.</p>}
      {all && all.length > 0 && (
        <>
          <p className="small mt-2 mb-2" id="matchTotals">
            {all.length.toLocaleString()} {all.length === 1 ? 'product' : 'products'}
            {Object.keys(MATCH_LEVELS).map((code) => ` · ${counts[code]} ${levelLabel(code).toLowerCase()}`).join('')}
            {run ? ` · from research run #${run}` : ''}
          </p>
          <div className="row g-2 align-items-center mb-2">
            <div className="col-md-4">
              <select className="form-select form-select-sm" id="matchLevel" aria-label="Match level" value={level} onChange={(event) => change({ level: event.target.value })}>
                <option value="">All levels ({all.length})</option>
                {Object.keys(MATCH_LEVELS).map((code) => <option key={code} value={code}>{levelLabel(code)} ({counts[code]})</option>)}
              </select>
            </div>
            <div className="col-md-8">
              <input type="search" className="form-control form-control-sm" id="matchSearch" aria-label="Search product matches" placeholder="Search product, Tanshu product or reason" value={search} onChange={(event) => change({ search: event.target.value })} />
            </div>
          </div>
          {rows.length === 0 && <p className="small text-secondary mb-0" id="matchNoMatch">No products match.</p>}
          <ul className="list-unstyled mb-0" id="matchList">{rows.map((row) => (
            <li key={row.matchId} className="gap" data-match={row.matchId}>
              <div><b className="match-title">{row.title}</b></div>
              <div className="d-flex flex-wrap align-items-center gap-2 mt-1">
                <span className={`pill ${levelPill(row.matchLevel)} match-level`} title={levelHint(row.matchLevel)}>{levelLabel(row.matchLevel)}</span>
                <span className="small match-percent">{percentLabel(row.matchPercent)}</span>
                <StatusBadge status={row.verificationStatus} />
              </div>
              <div className="small match-tanshu"><span className="text-secondary">Tanshu product:</span> {row.capabilityName || 'None: Tanshu has no such product'}</div>
              {row.rationale && <div className="gap-text match-why">{reasonText(row)}</div>}
              <small>Recorded {dateLabel(row.createdAt)}</small>
            </li>
          ))}</ul>
          {rows.length > 0 && (
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-3 small">
              <span className="text-secondary" id="matchRange">Showing {(current - 1) * PAGE + 1}–{(current - 1) * PAGE + rows.length} of {shown.length.toLocaleString()}</span>
              <div className="d-flex align-items-center gap-2">
                <button type="button" className="btn btn-sm btn-outline-brand" id="matchPrevious" disabled={current <= 1} onClick={() => change({ page: current - 1 })}>Previous</button>
                <span>Page {current} of {pages}</span>
                <button type="button" className="btn btn-sm btn-outline-brand" id="matchNext" disabled={current >= pages} onClick={() => change({ page: current + 1 })}>Next</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
