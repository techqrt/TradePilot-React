import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { loadCompany } from '../api/companies.js';
import { loadClaims, loadConflicts } from '../api/evidence.js';
import { loadProfile } from '../api/profile.js';
import { loadGaps } from '../api/research.js';
import { UNKNOWN } from '../format/company.js';
import { isReplaced } from '../format/evidence.js';
import { groupFields, isEmptyValue } from '../format/profile.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import CompanyEvidenceCard from './CompanyEvidenceCard.jsx';
import CompanyPicker from './CompanyPicker.jsx';
import LoadingState from './LoadingState.jsx';

function Chooser({ note }) {
  const navigate = useNavigate();
  return (
    <div className="card form-card" id="reviewChooser">
      {note && <div className="alert alert-warning small" role="alert" id="reviewNote">{note}</div>}
      <label className="form-label" htmlFor="contactCompanySearch">Choose a company to review</label>
      <CompanyPicker value={null} onChange={(company) => { if (company) navigate(`/evidence-review?id=${company.companyId}`); }} />
    </div>
  );
}

// One count. A read that failed says "Unknown", never 0.
function Tile({ name, label, section, text }) {
  return (
    <div className="col-6 col-lg-3">
      <div className="detail-kpi h-100" data-tile={name}>
        <small>{label}</small>
        <b>{section.data ? text(section.data) : section.error ? UNKNOWN : '…'}</b>
      </div>
    </div>
  );
}

const fieldsWithValue = (profile) => {
  const fields = groupFields(profile.modules).flatMap((group) => group.fields);
  return `${fields.filter((field) => !isEmptyValue(field.value)).length.toLocaleString()} of ${fields.length.toLocaleString()}`;
};

// The counts above the evidence. They share their reads with the list below.
function Tiles({ id }) {
  const profile = useCompanySection(id, loadProfile);
  const claims = useCompanySection(id, loadClaims);
  const conflicts = useCompanySection(id, loadConflicts);
  const gaps = useCompanySection(id, loadGaps);
  const failed = [profile, claims, conflicts, gaps].filter((section) => section.error);
  return (
    <div className="mb-3">
      <div className="row g-3" id="reviewTiles">
        <Tile name="fields" label="Fields with a value" section={profile} text={fieldsWithValue} />
        <Tile name="conflicts" label="Conflicts waiting" section={conflicts} text={(list) => list.filter((conflict) => conflict.status === 'OPEN').length.toLocaleString()} />
        <Tile name="gaps" label="Open research gaps" section={gaps} text={(list) => list.filter((gap) => gap.status === 'OPEN').length.toLocaleString()} />
        <Tile name="claims" label="Evidence entries in use" section={claims} text={(list) => list.filter((claim) => !isReplaced(claim)).length.toLocaleString()} />
      </div>
      {failed.length > 0 && (
        <div className="small mt-2" id="reviewTilesFailed">
          <span className="text-danger">Some counts could not be read.</span>{' '}
          <button type="button" className="btn btn-sm btn-link p-0 align-baseline" onClick={() => failed.forEach((section) => section.retry())}>Try again</button>
        </div>
      )}
    </div>
  );
}

function Review({ id }) {
  const company = useCompanySection(id, loadCompany);

  if (company.error?.status === 404) return <Chooser note="That company was not found. It may have been deleted." />;
  if (company.error) {
    return (
      <div className="card form-card">
        <ApiErrorAlert error={company.error} />
        <button type="button" className="btn btn-sm btn-outline-brand mt-3 align-self-start" id="reviewRetry" onClick={company.retry}>Try again</button>
      </div>
    );
  }
  if (!company.data) return <div className="card form-card"><LoadingState label="Loading company…" /></div>;

  return (
    <>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3" id="reviewCompany">
        <h2 className="h5 mb-0 text-break">{company.data.displayName || UNKNOWN}</h2>
        <div className="d-flex flex-wrap gap-2">
          <Link className="btn btn-sm btn-outline-brand" id="reviewOpenCompany" to={`/company?id=${id}`}>Open the company page</Link>
          <Link className="btn btn-sm btn-outline-brand" id="reviewChange" to="/evidence-review">Change company</Link>
        </div>
      </div>
      <Tiles key={id} id={id} />
      <CompanyEvidenceCard />
    </>
  );
}

// The Evidence review screen: one company's evidence, conflicts and counts, from the same reads as the company page
// (companies/company/get, profile/get, evidence/claim and conflict, research/gap). The company is the ?id= in the address.
export default function EvidenceReview() {
  const [params] = useSearchParams();
  const id = useCompanyId();
  if (id) return <Review key={id} id={id} />;
  return <Chooser note={params.has('id') ? 'That is not a valid company link.' : null} />;
}
