import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { fetchWorkflowSummary } from '../api/workflow.js';
import { UNKNOWN } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// A count is shown only when the server sent a whole number; anything else reads "Unknown", never 0.
const n = (value) => (Number.isInteger(value) && value >= 0 ? value.toLocaleString() : UNKNOWN);
const avg = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(Math.round(value * 10) / 10) : 'none yet');
const yesNo = (value) => (value === true ? 'saved' : value === false ? 'not saved yet' : UNKNOWN);
const when = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : null; };

// The lines for each of the eight stage cards, from the summary block of that stage.
function lines(data) {
  const g = (key) => data?.[key] || {};
  const imp = g('userImport'); const er = g('entityResolution'); const se = g('sourceEnrichment'); const sc = g('scoring'); const sa = g('salesAction');
  const last = when(imp.lastImportAt);
  return [
    [`${n(g('tanshuSetup').capabilities)} products`, `Company profile ${yesNo(g('tanshuSetup').profileSaved)}`],
    [`${n(imp.batches)} uploads (${n(imp.processed)} imported, ${n(imp.failed)} failed)`, `${n(imp.rowsImported)} rows imported`, last ? `Last upload ${last}` : 'No upload yet'],
    [`${n(er.resolved)} resolved`, `${n(er.needsReview)} need review`, `${n(er.noCandidates)} with no candidates`],
    [`${n(g('researchCriteria').saved)} saved sets`],
    [`${n(se.activeRuns)} runs active`, `${n(se.companiesResearched)} companies researched`, `${n(se.companiesNeverResearched)} never researched`, `${n(se.runsFinished?.count)} runs finished in the last ${Number.isInteger(se.runsFinished?.days) ? se.runsFinished.days : 30} days`],
    [`${n(g('evidence').openConflicts)} open conflicts`, `${n(g('evidence').openGaps)} open gaps`],
    [`${n(sc.records)} companies, ${n(sc.scored)} scored, ${n(sc.pending)} waiting`, `Average score ${avg(sc.averageScore)}`],
    [`${n(sa.openFollowUps)} open follow-ups (${n(sa.overdueFollowUps)} overdue)`, `${n(sa.waitingSuggestions)} suggestions waiting`, `${n(sa.openPipeline)} open in the pipeline`],
  ];
}

// The Workflow page's stage counts, bound to GET companies/workflow/summary/get/. Read-only. The eight lists sit inside the static stage cards;
// this component fills them by portal, and keeps its own loading and error state above the cards.
export default function WorkflowCounts() {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [targets, setTargets] = useState([]);

  useEffect(() => { setTargets([1, 2, 3, 4, 5, 6, 7, 8].map((i) => document.getElementById(`wfStage${i}`))); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, data: null, error: null });
    fetchWorkflowSummary({ signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: null }); })
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ loading: false, data: null, error }); });
    return () => controller.abort();
  }, [reloadKey]);

  const { loading, data, error } = state;
  const all = data ? lines(data) : null;
  return (
    <div id="workflowLive" aria-busy={loading ? 'true' : 'false'}>
      {error && (
        <div className="mb-3">
          <ApiErrorAlert error={error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-2" id="workflowRetry" onClick={() => setReloadKey((k) => k + 1)}>Try again</button>
        </div>
      )}
      {targets.map((target, index) => target && createPortal(
        loading ? <li className="text-secondary">Loading…</li>
          : all ? all[index].map((line) => <li key={line}>{line}</li>)
            : <li>{UNKNOWN}</li>,
        target, `wf${index}`))}
    </div>
  );
}
