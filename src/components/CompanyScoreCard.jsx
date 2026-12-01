import { loadLatestScore } from '../api/scoring.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { dateTimeLabel, pick } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { SCORED_BY, TIERS, orderComponents, valueText, weightText } from '../format/score.js';
import LongText from './LongText.jsx';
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

function Score({ score, total }) {
  const tier = score.priorityTier && Object.hasOwn(TIERS, score.priorityTier) ? TIERS[score.priorityTier] : ['Priority unknown', 'pill-grey'];
  const facts = [
    `Scored ${dateTimeLabel(score.computedAt) || UNKNOWN}`,
    `Scoring setup version ${score.configVersion ?? UNKNOWN}`,
    pick(SCORED_BY, score.scoredByType),
    score.researchRunId && `Research run #${score.researchRunId}`,
    total > 1 && `Latest of ${total} scores`,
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
      <LongText content={score.explanation} what="explanation" textClass="score-explanation" buttonClass="score-more" />
      <ul className="list-unstyled row g-0 mt-2 mb-2" id="companyScoreDimensions">
        {orderComponents(score.components).map((component) => <Dimension key={component.dimension} component={component} />)}
      </ul>
      <p className="small text-secondary mb-0">The scores elsewhere on this page (such as Opportunity and Account fit) are separate profile fields; this score does not fill them.</p>
    </>
  );
}

// The company's latest score, from GET scoring/score/get_all/ and /get/. Read-only: scoring is not started from this screen.
export default function CompanyScoreCard() {
  const id = useCompanyId();
  const { data, error, retry } = useCompanySection(id, loadLatestScore);
  if (!id) return null;
  return (
    <div className="card p-3 mb-3" id="companyScore">
      <div className="eyebrow">SCORING</div>
      <div className="panel-title">Profile score</div>
      <p className="small text-secondary mb-0" id="companyScoreMeaning">Shows how complete and reliable this company’s profile is, not how good a customer it is.</p>
      <SectionState data={data} error={error} retry={retry} loading="Loading the latest score…" />
      {data && !data.score && <p className="small mt-2 mb-0" id="companyScoreEmpty">This company has not been scored yet. Scoring cannot be started from this page yet.</p>}
      {data?.score && <Score score={data.score} total={data.total} />}
    </div>
  );
}
