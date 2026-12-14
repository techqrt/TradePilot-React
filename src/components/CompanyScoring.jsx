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

// Opportunity scoring and the recommended sales action, from the company profile (GET profile/get/). The scores come from the company's
// current score (read only here); the recommended action fields are filled in by the sales team with Edit in the profile below.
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
          <Group id="companyScoreList" title="Scores" fields={scores} note={none(scores) ? 'These come from the company\'s current score and its latest research run. There is none for this company yet.' : 'From the company\'s current score (the latest one entered by a person, else the server\'s) and its latest research run.'} />
          <Group id="companyActionList" title="Recommended sales action" fields={actions} note={none(actions) ? 'Nobody has filled these in yet. The sales team edits them in the company profile below.' : 'Filled in by the sales team; edit them in the company profile below.'} />
        </>
      )}
    </div>
  );
}
