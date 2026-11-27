import { loadProfile } from '../api/profile.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { SCORE_TILES, fieldMap } from '../format/opportunity.js';
import SectionState from './SectionState.jsx';
import StatusBadge from './StatusBadge.jsx';

// The four headline scores, from GET profile/get/. A score the server has not worked out says so; it is never shown as 0.
export default function CompanyScoreTiles() {
  const id = useCompanyId();
  const { data, error, retry } = useCompanySection(id, loadProfile);
  if (!id) return null;
  if (!data) return <div className="card p-3 mb-3" id="companyScores"><SectionState data={data} error={error} retry={retry} loading="Loading scores…" /></div>;
  const fields = fieldMap(data);
  return (
    <div className="row g-3 mb-3" id="companyScores">
      {SCORE_TILES.map(([key, label]) => {
        const field = fields.get(key);
        const known = Number.isFinite(field?.value);
        return (
          <div className="col-md-3 col-6" key={key}>
            <div className="card p-3 h-100" data-score={key}>
              <small className="text-secondary">{label}</small>
              <div className={known ? 'metric-number' : 'score-missing'}>{known ? field.value.toLocaleString() : 'Not scored yet'}</div>
              {field?.verificationStatus && <div><StatusBadge status={field.verificationStatus} /></div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
