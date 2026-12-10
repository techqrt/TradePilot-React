import { useEffect, useState } from 'react';
import axios from 'axios';
import { fetchScore, fetchScores } from '../api/scoring.js';
import { dateTimeLabel, pick } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { NEXT_ACTIONS, SCORED_BY, TIERS, orderComponents, valueText } from '../format/score.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import { Pager } from './listParts.jsx';
import { Dimension } from './ScoreParts.jsx';

const LIMIT = 5;
const TYPES = [['', 'All scores'], ['MANUAL', 'Entered by a person'], ['SYSTEM', 'Calculated by the server']];
const pageTooLarge = (error) => error?.status === 400 && Boolean(error.fieldErrors?.page_num);

// One score's dimensions, read with GET scoring/score/get/ when the row is opened.
function Dimensions({ scoreId }) {
  const [state, setState] = useState({ score: null, error: null });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ score: null, error: null });
    fetchScore(scoreId, { signal: controller.signal })
      .then((score) => setState({ score, error: null }))
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ score: null, error }); });
    return () => controller.abort();
  }, [scoreId, retry]);
  if (state.error) return <div className="mt-2"><ApiErrorAlert error={state.error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" onClick={() => setRetry((key) => key + 1)}>Try again</button></div>;
  if (!state.score) return <LoadingState label="Loading the dimensions…" />;
  return (
    <ul className="list-unstyled row g-0 mt-2 mb-0" data-history-dimensions={scoreId}>
      {orderComponents(state.score.components).map((component) => <Dimension key={component.dimension} component={component} manual={state.score.scoredByType === 'MANUAL'} />)}
    </ul>
  );
}

function Row({ score, current }) {
  const [open, setOpen] = useState(false);
  const tier = score.priorityTier && Object.hasOwn(TIERS, score.priorityTier) ? TIERS[score.priorityTier] : ['Priority unknown', 'pill-grey'];
  const who = pick(SCORED_BY, score.scoredByType) + (score.scoredByType === 'MANUAL' ? ` (${score.scoredByName || UNKNOWN})` : '');
  const facts = [
    who,
    `Setup version ${score.configVersion ?? UNKNOWN}`,
    score.researchRunId && `Research run #${score.researchRunId}`,
    score.recommendedNextAction && `Next action: ${Object.hasOwn(NEXT_ACTIONS, score.recommendedNextAction) ? NEXT_ACTIONS[score.recommendedNextAction] : UNKNOWN}`,
  ].filter(Boolean);
  return (
    <li className="border-top py-2" data-history-score={score.scoreId}>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <b className="me-1">{dateTimeLabel(score.computedAt) || UNKNOWN}</b>
        <span className={score.overallScore === null ? 'text-secondary' : 'fw-semibold'} data-overall>{valueText(score.overallScore, 'No overall score')}</span>
        <span className={`pill ${tier[1]}`}>{tier[0]}</span>
        {current && <span className="pill pill-blue" data-current>Current score</span>}
      </div>
      <div className="small text-secondary text-break">{facts.join(' · ')}</div>
      {score.recommendedProduct && <div className="small text-break">Recommended product: {score.recommendedProduct}</div>}
      <button type="button" className="btn btn-link btn-sm p-0" aria-expanded={open} onClick={() => setOpen((was) => !was)}>{open ? 'Hide dimensions' : 'Show dimensions'}</button>
      {open && <Dimensions scoreId={score.scoreId} />}
    </li>
  );
}

// Every score the company has had, newest first (GET scoring/score/get_all/ with company_id), read only when opened. Scores are never
// edited or deleted, so this is the full record. `version` changes when the current score is read again (after a new score), which
// reads the history again too.
export default function ScoreHistory({ companyId, currentScoreId, version }) {
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState({ page: 1, type: '' });
  const [state, setState] = useState({ loading: false, error: null, result: null });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setState((was) => ({ ...was, loading: true, error: null }));
    fetchScores(companyId, { page: filters.page, limit: LIMIT, type: filters.type }, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error) || controller.signal.aborted) return;
        if (pageTooLarge(error) && filters.page > 1) { setFilters((was) => ({ ...was, page: 1 })); return; } // fewer scores now
        setState({ loading: false, error, result: null });
      });
    return () => controller.abort();
  }, [open, companyId, filters, retry, version]);

  const { loading, error, result } = state;
  const rows = result?.data || [];
  return (
    <div className="mt-3" id="scoreHistory">
      <button type="button" className="btn btn-sm btn-outline-brand" id="scoreHistoryToggle" aria-expanded={open} onClick={() => setOpen((was) => !was)}>{open ? 'Hide score history' : 'Show score history'}</button>
      {open && (
        <div className="mt-2" aria-busy={loading}>
          <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
            <label className="small text-secondary" htmlFor="scoreHistoryType">Show</label>
            <select className="form-select form-select-sm w-auto" id="scoreHistoryType" value={filters.type} onChange={(event) => setFilters({ page: 1, type: event.target.value })}>
              {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            {result && <span className="small text-secondary" id="scoreHistoryCount">{result.totalCount.toLocaleString()} {result.totalCount === 1 ? 'score' : 'scores'}</span>}
          </div>
          <p className="small text-secondary mb-2">Scores are kept for good: each one is how the company looked when it was scored. The newest is not always the current one, because a score entered by a person stays current until a newer score is entered by a person.</p>
          {error && <div><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="scoreHistoryRetry" onClick={() => setRetry((key) => key + 1)}>Try again</button></div>}
          {!error && !result && <LoadingState label="Loading the score history…" />}
          {!error && result && rows.length === 0 && <p className="small mb-0" id="scoreHistoryEmpty">{filters.type ? 'No scores of this kind.' : 'No scores yet.'}</p>}
          {!error && rows.length > 0 && (
            <>
              <ul className="list-unstyled mb-0" id="scoreHistoryList">
                {rows.map((score) => <Row key={score.scoreId} score={score} current={score.scoreId === currentScoreId} />)}
              </ul>
              {result.totalPage > 1 && <Pager result={result} rows={rows} limit={LIMIT} loading={loading} rangeId="scoreHistoryRange"
                onPrevious={() => setFilters((was) => ({ ...was, page: was.page - 1 }))} onNext={() => setFilters((was) => ({ ...was, page: was.page + 1 }))} />}
            </>
          )}
        </div>
      )}
    </div>
  );
}
