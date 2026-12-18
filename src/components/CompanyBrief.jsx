import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { loadClaims } from '../api/evidence.js';
import { loadProfile } from '../api/profile.js';
import { BRIEF_CHANGED, loadBrief } from '../api/research.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { ACTION_PRIORITY, PRIORITY_PILL, pick, pillOf } from '../format/action.js';
import { OPPORTUNITY_KIND, factField, listOf, openCount } from '../format/brief.js';
import { UNKNOWN, dateLabel } from '../format/company.js';
import { currentClaims, withProductList } from '../format/profile.js';
import { BUYING_ROLE, label } from '../format/contact.js';
import { TIERS, valueText } from '../format/score.js';
import { SUGGESTION_TYPE } from '../format/suggestions.js';
import LongText from './LongText.jsx';
import ProfileFieldCard from './ProfileFieldCard.jsx';
import SectionState from './SectionState.jsx';
import StatusBadge from './StatusBadge.jsx';

function Part({ id, title, hint, items, empty, children }) {
  return (
    <div className="brief-part" id={id}>
      <div className="brief-heading">{title}</div>
      {hint && <div className="brief-note">{hint}</div>}
      {items === null && <p className="brief-item mb-0">{UNKNOWN}</p>}
      {items?.length === 0 && <p className="brief-item brief-none mb-0">{empty}</p>}
      {items?.length > 0 && <ul className="list-unstyled mb-0">{items.map(children)}</ul>}
    </div>
  );
}

function Recommendation({ item }) {
  const claims = item.claimCount;
  return (
    <li className="brief-item">
      <div><b>{pick(OPPORTUNITY_KIND, item.kind)}{item.rank ? ` ${item.rank}` : ''}:</b> {item.title || UNKNOWN}</div>
      <div className="d-flex flex-wrap align-items-center gap-1">
        <StatusBadge status={item.verificationStatus} />
        <span className="brief-note">{Number.isInteger(claims) ? `${claims} evidence ${claims === 1 ? 'entry' : 'entries'}` : 'Evidence count unknown'}</span>
      </div>
      <LongText content={item.rationale} what="reason" textClass="brief-text" buttonClass="brief-more" />
      {item.gapDescription && <LongText content={`Gap: ${item.gapDescription}`} what="gap" textClass="brief-text" buttonClass="brief-more" />}
    </li>
  );
}

function ScoreLine({ score }) {
  if (score === null) return <p className="brief-item mb-0">Not scored yet.</p>;
  if (!score) return <p className="brief-item mb-0">{UNKNOWN}</p>;
  const tier = score.priorityTier && Object.hasOwn(TIERS, score.priorityTier) ? TIERS[score.priorityTier][0] : 'Priority unknown';
  return (
    <p className="brief-item mb-0">
      <b>{valueText(score.overallScore, 'No overall score')}</b> · {tier} · setup version {score.configVersion ?? UNKNOWN} · {dateLabel(score.computedAt)}
    </p>
  );
}

// The company's opportunity brief (GET research/brief/get/): the server puts it together from stored data, without a model.
export default function CompanyBrief() {
  const id = useCompanyId();
  const { data, error, retry } = useCompanySection(id, loadBrief, BRIEF_CHANGED);
  // The product list and the sources come from the profile and the evidence; if either cannot be read the card is as before.
  const profile = useCompanySection(id, loadProfile).data;
  const claims = useCompanySection(id, loadClaims).data;
  const current = useMemo(() => currentClaims(claims), [claims]);
  if (!id) return null;
  const facts = data ? listOf(data.facts) : null;
  return (
    <div className="card p-3 h-100" id="companyBrief">
      <div className="panel-title">Opportunity brief</div>
      <SectionState data={data} error={error} retry={retry} loading="Loading brief…" />
      {data && (
        <>
          {data.note && <p className="brief-note mb-1" id="companyBriefNote">{data.note}</p>}
          <div className="row g-2" id="companyBriefFacts">
            {facts === null && <p className="brief-item mb-0">{UNKNOWN}</p>}
            {facts?.map((fact) => {
              const field = withProductList(factField(fact), profile);
              return <div className="col-md-6" key={fact.fieldKey}><ProfileFieldCard field={field} claim={current.get(field.sourceKey || field.fieldKey)} /></div>;
            })}
          </div>
          <Part id="companyBriefRecommendations" title="Product recommendations" hint="From the newest research run. Recommendations, not confirmed buyer interest." items={listOf(data.opportunities)} empty="No product recommendation is stored for this company.">
            {(item, index) => <Recommendation key={index} item={item} />}
          </Part>
          <Part id="companyBriefSuggestions" title="Waiting suggestions" hint="Up to 3 of the newest. Decide on them under Suggestions below." items={listOf(data.suggestions)} empty="No suggestion is waiting.">
            {(item) => (
              <li className="brief-item" key={item.suggestionId} data-brief-suggestion={item.suggestionId}>
                <div>{item.title || 'Untitled suggestion'}</div>
                <div className="d-flex flex-wrap align-items-center gap-1">
                  <span className="brief-note">{pick(SUGGESTION_TYPE, item.suggestionType)}</span>
                  {item.priorityHint && <span className={`pill ${pillOf(PRIORITY_PILL, item.priorityHint)}`}>{pick(ACTION_PRIORITY, item.priorityHint)} priority</span>}
                  <StatusBadge status={item.verificationStatus} />
                </div>
              </li>
            )}
          </Part>
          <Part id="companyBriefContacts" title="Contacts" hint="Up to 5, in name order (not ranked). People marked Do not contact are left out." items={listOf(data.keyContacts)} empty="No contact to show.">
            {(contact) => {
              const role = [contact.jobTitle, label(BUYING_ROLE, contact.buyingRole)].filter((text) => text && text !== UNKNOWN).join(' · ');
              return (
                <li className="brief-item" key={contact.contactId} data-brief-contact={contact.contactId}>
                  <Link to={`/contact-detail?id=${contact.contactId}`}><b>{contact.fullName || UNKNOWN}</b></Link> <span className="text-secondary">{role || UNKNOWN}</span>
                </li>
              );
            }}
          </Part>
          <div className="brief-part">
            <div className="brief-heading">Latest profile score</div>
            <div className="brief-note">How complete and reliable the profile is, not how good a customer this is.</div>
            <div id="companyBriefScore"><ScoreLine score={data.score} /></div>
          </div>
          <p className="brief-part brief-item mb-0" id="companyBriefOpen">
            {openCount(data.openConflicts, 'open conflict', 'open conflicts')} · {openCount(data.openGaps, 'open research gap', 'open research gaps')}
          </p>
        </>
      )}
    </div>
  );
}
