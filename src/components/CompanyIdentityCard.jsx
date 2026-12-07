import { Link } from 'react-router-dom';
import { useLoadedCompany } from '../api/companyStore.js';
import { loadProfile } from '../api/profile.js';
import { UNKNOWN, dateLabel, kindLabel, market } from '../format/company.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { GapLine } from './ProfileFieldCard.jsx';
import SectionState from './SectionState.jsx';

function Row({ name, label, children }) {
  return <div className="research-fact" data-identity={name}><dt>{label}</dt><dd>{children}</dd></div>;
}

// Who the company is, as far as the server knows: the company record the header loaded (GET companies/company/get/) and the open
// questions about it (the profile's company gaps). The server has no parent, subsidiary or duplicate check.
export default function CompanyIdentityCard() {
  const id = useCompanyId();
  const company = useLoadedCompany(id);
  const profile = useCompanySection(id, loadProfile);
  if (!id) return null;
  const gaps = profile.data?.companyGaps || [];
  return (
    <div className="card p-3 h-100" id="companyIdentity">
      <div className="panel-title">Entity relationships &amp; duplicate checks</div>
      {company ? (
        <dl className="mt-2 mb-0">
          <Row name="kind" label="Entity type">{kindLabel(company.entityKind)}</Row>
          <Row name="confidence" label="Identity confidence">{Number.isInteger(company.identityConfidence) ? `${company.identityConfidence}%` : UNKNOWN}</Row>
          <Row name="resolved" label="Identity resolved">{dateLabel(company.identityResolvedAt)}</Row>
          <Row name="domain" label="Website domain">{company.primaryDomain || UNKNOWN}</Row>
          <Row name="country" label="Country">{market(company.countryCode)}</Row>
          <Row name="reference" label="External reference">{company.externalRef || UNKNOWN}</Row>
          <Row name="merged" label="Merged into">{company.mergedIntoId ? <Link to={`/company?id=${company.mergedIntoId}`}>Company #{company.mergedIntoId}</Link> : 'Not merged'}</Row>
        </dl>
      ) : <p className="small text-secondary mt-2 mb-0">Waiting for the company…</p>}
      <h2 className="profile-group-title mt-3">Open questions about the company</h2>
      <SectionState data={profile.data} error={profile.error} retry={profile.retry} loading="Loading…" />
      {profile.data && gaps.length === 0 && <p className="small text-secondary mb-0" id="identityNoGaps">None recorded.</p>}
      <div id="identityGaps">{gaps.map((gap) => <GapLine key={gap.gapId} gap={gap} />)}</div>
      <p className="research-note mb-0" id="identityLimit">Registry candidates, other names, relationships and merging a duplicate are on the <Link to={`/entity-resolution?company=${id}`} id="identityReview">Entity Resolution</Link> screen.</p>
    </div>
  );
}
