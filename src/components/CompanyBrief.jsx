import { loadProfile } from '../api/profile.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { BRIEF_FIELDS, pickFields } from '../format/opportunity.js';
import { isEmptyValue } from '../format/profile.js';
import ProfileFieldCard from './ProfileFieldCard.jsx';
import SectionState from './SectionState.jsx';

// The opportunity brief: the thesis, angle and buying trigger as the company profile holds them (GET profile/get/).
export default function CompanyBrief() {
  const id = useCompanyId();
  const { data, error, retry } = useCompanySection(id, loadProfile);
  if (!id) return null;
  const fields = data ? pickFields(data, BRIEF_FIELDS) : [];
  return (
    <div className="card p-3 h-100" id="companyBrief">
      <div className="panel-title">AI opportunity brief</div>
      <SectionState data={data} error={error} retry={retry} loading="Loading brief…" />
      {data && fields.every((field) => isEmptyValue(field.value)) && <p className="small text-secondary mt-2 mb-0" id="companyBriefEmpty">The research has not produced a brief for this company yet.</p>}
      {data && (
        <div className="row g-2 mt-1">
          {fields.map((field) => <div className="col-md-6" key={field.fieldKey}><ProfileFieldCard field={field} /></div>)}
        </div>
      )}
    </div>
  );
}
