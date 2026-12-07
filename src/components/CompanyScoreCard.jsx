import { useState } from 'react';
import { Link } from 'react-router-dom';
import { announceBriefChanged } from '../api/research.js';
import { loadLatestScore } from '../api/scoring.js';
import { useMayEditCompany } from '../auth/useMayEditCompany.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { dateTimeLabel, pick } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { NEXT_ACTIONS, SCORED_BY, TIERS, orderComponents, valueText, weightText } from '../format/score.js';
import LongText from './LongText.jsx';
import ScoreConfirm from './ScoreConfirm.jsx';
import SectionState from './SectionState.jsx';

function Dimension({ component }) {
  const claims = component.evidenceClaimIds?.length || 0;
  const why = component.value === null ? component.insufficientDataReason : component.rationale;
  return (
    <li className="score-row" data-dimension={component.dimension}>
      <div className="d-flex justify-content-between align-items-baseline gap-2">
        <span className="score-name">{component.label}</span>
        <span className={component.value === null ? 'score-value score-none' : 'score-value'}>{valueText(component.value)}</span>
      </div>
      <small>{weightText(component.weightUsed)}{claims > 0 && ` · ${claims} evidence ${claims === 1 ? 'entry' : 'entries'}`}</small>
      <details>
        <summary>Why</summary>
        <div className="score-why">{why || UNKNOWN}</div>
      </details>
    </li>
  );
}

function Score({ score, systemScore }) {
  const tier = score.priorityTier && Object.hasOwn(TIERS, score.priorityTier) ? TIERS[score.priorityTier] : ['Priority unknown', 'pill-grey'];
  const facts = [
    `Scored ${dateTimeLabel(score.computedAt) || UNKNOWN}`,
    `Scoring setup version ${score.configVersion ?? UNKNOWN}`,
    pick(SCORED_BY, score.scoredByType) + (score.scoredByType === 'MANUAL' && score.scoredByName ? ` (${score.scoredByName})` : ''),
    score.researchRunId && `Research run #${score.researchRunId}`,
    score.scoredByType === 'MANUAL' && Number.isFinite(systemScore) && `The server's own score is ${systemScore}`,
  ].filter(Boolean);
  const advice = [
    score.recommendedProduct && ['Recommended product', score.recommendedProduct],
    score.recommendedNextAction && ['Next action', Object.hasOwn(NEXT_ACTIONS, score.recommendedNextAction) ? NEXT_ACTIONS[score.recommendedNextAction] : UNKNOWN],
    score.pitchAngle && ['Pitch angle', score.pitchAngle],
  ].filter(Boolean);
  return (
    <>
      <div className="d-flex flex-wrap align-items-center gap-3 mt-2">
        <div>
          <small className="text-secondary d-block">Overall</small>
          <div id="companyScoreOverall" className={score.overallScore === null ? 'score-missing' : 'metric-number'}>{valueText(score.overallScore, 'No overall score')}</div>
        </div>
        <span className={`pill ${tier[1]}`} id="companyScoreTier">{tier[0]}</span>
      </div>
      <p className="small text-secondary mb-1" id="companyScoreFacts">{facts.join(' · ')}</p>
      {advice.length > 0 && (
        <dl className="small mb-1" id="companyScoreAdvice">
          {advice.map(([label, text]) => <div key={label}><dt className="d-inline text-secondary fw-normal">{label}: </dt><dd className="d-inline text-break">{text}</dd></div>)}
        </dl>
      )}
      <LongText content={score.explanation} what="explanation" textClass="score-explanation" buttonClass="score-more" />
      <ul className="list-unstyled row g-0 mt-2 mb-2" id="companyScoreDimensions">
        {orderComponents(score.components).map((component) => <Dimension key={component.dimension} component={component} />)}
      </ul>
      <p className="small text-secondary mb-0">The scores elsewhere on this page (such as Opportunity and Account fit) are separate profile fields; this score does not fill them.</p>
    </>
  );
}

// The company's CURRENT score (the latest manual one, else the latest system one), from the brief and GET scoring/score/get/, and "Score this company" (POST scoring/score/create/,
// behind a confirmation because a score is permanent).
export default function CompanyScoreCard() {
  const id = useCompanyId();
  const { data, error, retry } = useCompanySection(id, loadLatestScore);
  const mayScore = useMayEditCompany(id);
  // The company each belongs to, so that neither follows the user to another company.
  const [askingFor, setAskingFor] = useState(null);
  const [scoredFor, setScoredFor] = useState(null);
  if (!id) return null;
  const asking = askingFor === id;
  const title = mayScore === 'checking' ? 'Checking whether you may score this company…'
    : mayScore === 'no' ? 'Only the person who created this company, its owner, a manager or an admin can score it.'
      : 'Calculate a new score';
  const open = () => { setScoredFor(null); setAskingFor(id); };
  const close = () => setAskingFor(null);
  const reread = () => { close(); announceBriefChanged(); retry(); };
  const scored = () => { reread(); setScoredFor(id); };
  return (
    <div className="card p-3 mb-3" id="companyScore">
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
        <div>
          <div className="eyebrow">SCORING</div>
          <div className="panel-title">Profile score</div>
          <p className="small text-secondary mb-0" id="companyScoreMeaning">A server score shows how complete and reliable this company’s profile is, not how good a customer it is. A score entered by a person is that person’s judgement.</p>
        </div>
        {error?.status !== 404 && <div className="d-flex flex-wrap gap-2"><Link className="btn btn-sm btn-outline-brand" id="companyScoreEnter" to={`/opportunity-score-detail?id=${id}`} title="Enter your own score, dimension by dimension">Enter a score</Link><button type="button" className="btn btn-sm btn-brand text-white" id="companyScoreStart" disabled={!data || asking || mayScore !== 'yes'} title={title} onClick={open}>Score this company</button></div>}
      </div>
      {asking && <ScoreConfirm key={id} companyId={id} onScored={scored} onCancel={close} onCheck={reread} />}
      {scoredFor === id && <div className="alert alert-success small mt-3 mb-0" role="status" id="companyScoreSaved">Company scored.</div>}
      <SectionState data={data} error={error} retry={retry} loading="Loading the latest score…" />
      {data && !data.score && <p className="small mt-2 mb-0" id="companyScoreEmpty">This company has not been scored yet.</p>}
      {data?.score && <Score score={data.score} systemScore={data.systemScore} />}
    </div>
  );
}
