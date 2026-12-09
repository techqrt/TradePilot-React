import { Link } from 'react-router-dom';
import { useLoadedCompany } from '../api/companyStore.js';
import { loadIdentity } from '../api/identity.js';
import { loadProfile } from '../api/profile.js';
import { UNKNOWN, dateLabel, kindLabel, market } from '../format/company.js';
import { aliasTypeLabel, duplicateCounts, duplicateReason, linkSentence, registryLine } from '../format/identity.js';
import { useCompanyId, useCompanySection } from '../hooks/useCompanySection.js';
import { GapLine } from './ProfileFieldCard.jsx';
import SectionState from './SectionState.jsx';
import StatusBadge from './StatusBadge.jsx';

function Row({ name, label, children }) {
  return <div className="research-fact" data-identity={name}><dt>{label}</dt><dd>{children}</dd></div>;
}

const Name = ({ id, children }) => (/^[1-9]\d{0,14}$/.test(String(id ?? '')) ? <Link to={`/company?id=${id}`}>{children}</Link> : <>{children}</>);

function Registry({ identity }) {
  const entity = identity.legalEntity;
  const side = (list, label, name) => (
    <div className="mt-2" data-identity-registry={name}>
      <div className="small text-secondary">{label}</div>
      {list.length === 0 ? <div className="small" data-registry-none={name}>None in the registry data we hold.</div>
        : list.map((item) => <div key={item.legalEntityId} className="small" data-registry-entity={name}>{registryLine(item).join(' · ')}</div>)}
    </div>
  );
  return (
    <>
      <h2 className="profile-group-title mt-3">Registry entity</h2>
      {entity ? (
        <>
          <div className="small" id="identityEntity">{registryLine(entity).join(' · ')}{entity.lei ? <span className="text-secondary"> · LEI {entity.lei}</span> : null}</div>
          {side(identity.parents, 'Registry parents', 'parents')}
          {side(identity.subsidiaries, 'Registry subsidiaries', 'subsidiaries')}
        </>
      ) : <p className="small text-secondary mb-0" id="identityNoEntity">No registry entity is confirmed yet, so no parents or subsidiaries are shown. That does not mean there are none.</p>}
      {Number.isInteger(identity.candidateCount) && identity.candidateCount > 0 && (
        <p className="small mb-0 mt-2" id="identityCandidates">{identity.candidateCount} registry {identity.candidateCount === 1 ? 'candidate is' : 'candidates are'} waiting for a decision on the <Link to={`/entity-resolution?company=${identity.companyId}`}>Entity Resolution</Link> screen.</p>
      )}
    </>
  );
}

function Links({ identity }) {
  const links = Array.isArray(identity.links) ? identity.links : [];
  const mergedFrom = Array.isArray(identity.mergedFrom) ? identity.mergedFrom : [];
  return (
    <>
      <h2 className="profile-group-title mt-3">Other names</h2>
      {identity.names.length === 0 ? <p className="small text-secondary mb-0" id="identityNoNames">None recorded.</p>
        : <div id="identityNames">{identity.names.map((name) => (
          <div key={name.aliasId} className="small d-flex flex-wrap gap-2 align-items-center" data-identity-name>
            <span className="text-secondary">{aliasTypeLabel(name.aliasType)}</span><span className="text-break">{name.value}</span><StatusBadge status={name.verificationStatus} />
          </div>))}</div>}
      <h2 className="profile-group-title mt-3">Group links</h2>
      {links.length === 0 ? <p className="small text-secondary mb-0" id="identityNoLinks">No parent, subsidiary, brand or duplicate link is recorded.</p>
        : <div id="identityLinks">{links.map((link) => {
          const sentence = linkSentence(link);
          return (
            <div key={link.relationshipId} className="small d-flex flex-wrap gap-2 align-items-center" data-identity-link>
              {sentence ? (
                <span>
                  {sentence.subjectFirst ? sentence.subject : <Name id={sentence.subjectId}>{sentence.subject}</Name>}{' '}{sentence.text}{' '}
                  {sentence.subjectFirst ? <Name id={sentence.objectId}>{sentence.object}</Name> : sentence.object}
                </span>
              ) : <span>Link to {link.otherName || 'another company'} (type not known)</span>}
              <StatusBadge status={link.verificationStatus} />
            </div>
          );
        })}</div>}
      {mergedFrom.length > 0 && (
        <p className="small mb-0 mt-2" id="identityMergedFrom">Merged into this company: {mergedFrom.map((item, index) => <span key={item.companyId}>{index > 0 ? ', ' : ''}{item.companyName}</span>)}.</p>
      )}
    </>
  );
}

function Duplicates({ identity }) {
  const { listed, total } = duplicateCounts(identity);
  const rows = Array.isArray(identity.possibleDuplicates) ? identity.possibleDuplicates : [];
  return (
    <>
      <h2 className="profile-group-title mt-3">Possible duplicates</h2>
      {total === null ? <p className="small text-secondary mb-0" id="identityDupUnknown">Unknown.</p>
        : total === 0 ? <p className="small text-secondary mb-0" id="identityNoDups">None found by website or by name and country.</p>
          : (
            <>
              <p className="small mb-1" id="identityDupCount">{total === 1 ? '1 company shares' : `${total} companies share`} this company&rsquo;s website or its name and country{listed !== null && listed < total ? ` (showing ${listed})` : ''}. This is only a hint.</p>
              <div id="identityDuplicates">{rows.map((row) => (
                <div key={row.companyId} className="small d-flex flex-wrap gap-2 align-items-center" data-identity-dup>
                  <Name id={row.companyId}>{row.companyName}</Name>
                  <span className="text-secondary">{[row.primaryDomain, row.countryCode].filter(Boolean).join(' · ') || UNKNOWN}</span>
                  <span className="pill pill-yellow">{duplicateReason(row.reason)}</span>
                </div>))}</div>
            </>
          )}
    </>
  );
}

// Who the company is, as far as the server knows: the company record the header loaded (GET companies/company/get/), its identity
// block (GET companies/company/identity/get/: registry entity, other names, group links, duplicate hints) and the open questions
// about it (the profile's company gaps). Read-only: confirming a registry entity and merging are on the Entity Resolution screen.
export default function CompanyIdentityCard() {
  const id = useCompanyId();
  const company = useLoadedCompany(id);
  const profile = useCompanySection(id, loadProfile);
  const identity = useCompanySection(id, loadIdentity);
  if (!id) return null;
  const block = identity.data;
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
          <Row name="merged" label="Merged into">{company.mergedIntoId ? <Link to={`/company?id=${company.mergedIntoId}`}>{block?.mergedInto?.companyName || `Company #${company.mergedIntoId}`}</Link> : 'Not merged'}</Row>
        </dl>
      ) : <p className="small text-secondary mt-2 mb-0">Waiting for the company…</p>}
      <SectionState data={block} error={identity.error} retry={identity.retry} loading="Loading identity…" />
      {block && block.mergedInto && (
        <div className="alert alert-warning small mt-3 mb-0" id="identityMergedInto">This company was merged into <Name id={block.mergedInto.companyId}>{block.mergedInto.companyName}</Name>. Look there for its names, links and duplicates.</div>
      )}
      {block && !block.mergedInto && (<><Registry identity={block} /><Links identity={block} /><Duplicates identity={block} /></>)}
      <h2 className="profile-group-title mt-3">Open questions about the company</h2>
      <SectionState data={profile.data} error={profile.error} retry={profile.retry} loading="Loading…" />
      {profile.data && gaps.length === 0 && <p className="small text-secondary mb-0" id="identityNoGaps">None recorded.</p>}
      <div id="identityGaps">{gaps.map((gap) => <GapLine key={gap.gapId} gap={gap} />)}</div>
      <p className="research-note mb-0" id="identityLimit">Choosing the registry entity, looking one up and merging a duplicate are done on the <Link to={`/entity-resolution?company=${id}`} id="identityReview">Entity Resolution</Link> screen.</p>
    </div>
  );
}
