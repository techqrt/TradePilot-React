import { loadProfile } from '../api/profile.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { ACTION_FIELDS, SCORE_FIELDS, pickFields } from '../format/opportunity.js';
import { isEmptyValue } from '../format/profile.js';
import ProfileFieldCard from './ProfileFieldCard.jsx';
import SectionState from './SectionState.jsx';

function Group({ title, note, fields, id }) {
  return (
    <section className="mt-3" id={id} aria-label={title}>
      <h2 className="profile-group-title">{title}</h2>
      {note && <p className="small text-secondary mb-2">{note}</p>}
      <div className="row g-2">
        {fields.map((field) => <div className="col-xl-4 col-md-6" key={field.fieldKey}><ProfileFieldCard field={field} /></div>)}
      </div>
    </section>
  );
}

// Opportunity scoring and the recommended sales action, from the company profile (GET profile/get/). Neither can be typed in:
// scores are worked out by the server and the recommendations come from research.
export default function CompanyScoring() {
  const id = useCompanyId();
  const { data, error, retry } = useCompanySection(id, loadProfile);
  if (!id) return null;
  const scores = data ? pickFields(data, SCORE_FIELDS) : [];
  const actions = data ? pickFields(data, ACTION_FIELDS) : [];
  const none = (list) => list.every((field) => isEmptyValue(field.value));
  return (
    <div className="card p-3 mb-3" id="companyScoring">
      <div className="eyebrow">RECORD-LEVEL SCORING</div>
      <div className="panel-title">Opportunity scoring</div>
      <SectionState data={data} error={error} retry={retry} loading="Loading scoring…" />
      {data && (
        <>
          <Group id="companyScoreList" title="Scores" fields={scores} note={none(scores) ? 'The server works these out. It has not calculated any for this company.' : 'Worked out by the server.'} />
          <Group id="companyActionList" title="Recommended sales action" fields={actions} note={none(actions) ? 'The research has not recommended an action for this company yet.' : ''} />
        </>
      )}
    </div>
  );
}
