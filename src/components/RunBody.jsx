import { dateTimeLabel } from '../format/action.js';
import { UNKNOWN, personName } from '../format/company.js';
import { count, isActive, readable, sentence, used } from '../format/research.js';

const when = (iso) => dateTimeLabel(iso) || UNKNOWN;
const percent = (value) => (Number.isInteger(value) ? `${value}%` : UNKNOWN);

function Fact({ name, label, children }) {
  return <div className="research-fact" data-run-fact={name}><dt>{label}</dt><dd>{children}</dd></div>;
}

function Steps({ steps }) {
  if (!steps?.length) return <p className="small text-secondary mb-0" id="researchNoSteps">No steps yet.</p>;
  return (
    <ol className="list-unstyled mb-0" id="researchSteps">
      {[...steps].sort((a, b) => a.position - b.position).map((step) => (
        <li className="research-step" key={step.stepId} data-step={step.stepId}>
          <div className="d-flex flex-wrap justify-content-between gap-2">
            <b>{readable(step.agentType)}</b>
            <span className="pill pill-grey">{readable(step.status)}</span>
          </div>
          <small>
            {[count(step.attempts, 'attempt'), count(step.queriesUsed, 'search', 'searches'), step.addedEvidence === true ? 'added evidence' : 'no evidence added', step.failureCode && `Problem: ${readable(step.failureCode)}`].filter(Boolean).join(' · ')}
          </small>
        </li>
      ))}
    </ol>
  );
}

// Why one run ended, its facts, its cost and its steps (a run from GET research/run/get/). Shared by the company page's research card
// and the run details on the AI Research screen; only one run is shown on a page, so the element ids stay unique.
// The two search counts are different things on real runs: groundedQueriesUsed is held against maxGroundedQueries, while cost.searches
// is what the server calls "grounded searches that ran (the paid ones)". They can differ widely, so each keeps its own line.
export default function RunBody({ run }) {
  const cost = run.cost;
  return (
    <>
      {run.stopReason && <p className="small mb-0 mt-1" id="researchStopReason">{sentence(run.stopReason)}</p>}
      <div className="row g-3 mt-0">
        <div className="col-lg-5">
          <dl className="mb-0">
            <Fact name="requested" label="Requested">{when(run.createdAt)}</Fact>
            <Fact name="requestedBy" label="Requested by">{personName(run.requestedByName, run.requestedById)}</Fact>
            {run.criteriaName !== undefined && run.criteriaName !== null && <Fact name="criteria" label="Research choices">{run.criteriaName}{Array.isArray(run.criteriaQuestions) ? ` (${run.criteriaQuestions.length} questions, ${String(run.criteriaDepth || '').toLowerCase().replace('_', ' ')} depth)` : ''}</Fact>}
            <Fact name="started" label="Started">{when(run.startedAt)}</Fact>
            <Fact name="finished" label="Finished">{run.finishedAt ? when(run.finishedAt) : isActive(run) ? 'Not yet' : UNKNOWN}</Fact>
            <Fact name="identity" label="Identity confidence">{percent(run.identityConfidenceAtStart)} → {percent(run.identityConfidenceAtEnd)}</Fact>
            {run.identityOverrideReason && <Fact name="override" label="Continued because">{run.identityOverrideReason}</Fact>}
            <Fact name="searches" label="Searches used">{used(run.queriesUsed, run.maxSourceQueries)}</Fact>
            <Fact name="paid" label="Grounded searches counted">{used(run.groundedQueriesUsed, run.maxGroundedQueries)}</Fact>
            <Fact name="billed" label="Paid searches that ran">{used(cost?.searches)}</Fact>
            <Fact name="cost" label="Estimated cost">{cost?.estimatedUsd || UNKNOWN}</Fact>
          </dl>
          {cost && <p className="research-note" id="researchCostNote">An estimate at list price; the provider’s invoice is what counts.{cost.unpricedCalls > 0 ? ` ${cost.unpricedCalls} paid call${cost.unpricedCalls === 1 ? ' has' : 's have'} no known price and ${cost.unpricedCalls === 1 ? 'is' : 'are'} counted as zero.` : ''}</p>}
        </div>
        <div className="col-lg-7"><Steps steps={run.steps} /></div>
      </div>
    </>
  );
}
