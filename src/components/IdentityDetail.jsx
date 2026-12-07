import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchCompany } from '../api/companies.js';
import { fetchLegalEntities, lookupEntities } from '../api/resolution.js';
import { canMergeCompanies } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import { useMayEditCompany } from '../auth/useMayEditCompany.js';
import { UNKNOWN, confidenceLabel, market } from '../format/company.js';
import { stateLabel } from '../format/resolution.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import { Aliases, Relationships } from './IdentityLists.jsx';
import LegalEntityCard from './LegalEntityCard.jsx';
import LoadingState from './LoadingState.jsx';
import MergeCompany from './MergeCompany.jsx';

// The identity of one company: its registry candidates (confirm, reject, look up in GLEIF), other names, relationships, and merging a duplicate.
export default function IdentityDetail({ companyId, onBack }) {
  const { user } = useSession();
  const may = useMayEditCompany(companyId);
  const [company, setCompany] = useState({ loading: true, error: null, data: null });
  const [entities, setEntities] = useState({ loading: true, error: null, list: null });
  const [lookup, setLookup] = useState({ busy: false, error: null, done: null });
  const [merged, setMerged] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const looking = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setCompany((current) => ({ ...current, loading: true, error: null }));
    fetchCompany(companyId, { signal: controller.signal })
      .then((data) => setCompany({ loading: false, error: null, data }))
      .catch((error) => { if (!axios.isCancel(error)) setCompany({ loading: false, error, data: null }); });
    return () => controller.abort();
  }, [companyId, reloadKey]);
  useEffect(() => {
    const controller = new AbortController();
    setEntities((current) => ({ ...current, loading: true, error: null }));
    fetchLegalEntities(companyId, { signal: controller.signal })
      .then((data) => setEntities({ loading: false, error: null, list: data.legalEntities }))
      .catch((error) => { if (!axios.isCancel(error)) setEntities({ loading: false, error, list: null }); });
    return () => controller.abort();
  }, [companyId, reloadKey]);
  useEffect(() => { setMerged(null); setLookup({ busy: false, error: null, done: null }); }, [companyId]);

  const changed = (data) => { setEntities({ loading: false, error: null, list: data.legalEntities }); setLookup((current) => ({ ...current, done: null })); fetchCompany(companyId).then((fresh) => setCompany({ loading: false, error: null, data: fresh })).catch(() => {}); };
  const ask = async () => {
    if (looking.current) return;
    looking.current = true;
    setLookup({ busy: true, error: null, done: null });
    try {
      const data = await lookupEntities(companyId);
      setEntities({ loading: false, error: null, list: data.legalEntities });
      setLookup({ busy: false, error: null, done: { found: data.legalEntities.length } });
    } catch (error) {
      setLookup({ busy: false, error, done: null });
    } finally {
      looking.current = false;
    }
  };

  const hiddenNow = merged && merged.duplicateId === Number(companyId);
  const c = company.data;
  const list = entities.list || [];
  const primary = list.find((entity) => entity.linkType === 'PRIMARY');
  const candidates = list.filter((entity) => entity.linkType === 'CANDIDATE').length;
  const derived = !entities.list ? null : primary ? 'RESOLVED' : candidates > 0 ? 'NEEDS_REVIEW' : 'NO_CANDIDATES';
  const [stateText, statePill] = stateLabel(derived);
  const mayDecide = may === 'yes';
  const mayTitle = may === 'checking' ? 'Checking whether you may decide…' : 'Only the person who created this company, its owner, a manager or an admin can decide.';
  const lookupFailed = lookup.error;
  const lookupText = lookupFailed
    ? lookupFailed.status === 503 ? 'GLEIF cannot be asked right now. Try again in a moment.'
      : lookupFailed.status === 409 ? lookupFailed.message : null
    : null;

  if (company.error) {
    return (
      <div id="identityLoadError">
        {company.error.status === 404 ? <div className="alert alert-warning small" role="alert">This company was not found. It may have been deleted or merged into another one.</div> : <ApiErrorAlert error={company.error} />}
        <button type="button" className="btn btn-sm btn-outline-brand mt-2" onClick={onBack}>Back to the list</button>
      </div>
    );
  }
  if (company.loading && !c) return <LoadingState label="Loading the company…" />;

  return (
    <div id="identityDetail" data-company={companyId}>
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div>
          <button type="button" className="btn btn-link p-0 small" id="identityBack" onClick={onBack}>← All companies</button>
          <h2 className="h4 mb-0" id="identityName">{c?.displayName}</h2>
          <small className="text-secondary">{[c?.primaryDomain, c?.countryCode ? market(c.countryCode) : null, c?.ownerName ? `Owner: ${c.ownerName}` : 'No owner'].filter(Boolean).join(' · ')}</small>
        </div>
        <Link className="btn btn-sm btn-outline-brand" to={`/company?id=${companyId}`} id="identityToCompany">Open the company page</Link>
      </div>

      {!hiddenNow && (
        <>
          <div className="card p-3">
            <div className="d-flex flex-wrap align-items-center gap-3">
              <div><small className="text-secondary d-block">Identity</small>{derived ? <span className={`pill ${statePill}`} id="identityState">{stateText}</span> : <span className="text-secondary">…</span>}</div>
              <div><small className="text-secondary d-block">Identity confidence</small><b id="identityConfidence">{c ? confidenceLabel(c.identityConfidence) : UNKNOWN}</b></div>
              <div className="ms-auto">
                <button type="button" className="btn btn-sm btn-outline-brand" id="identityLookup" disabled={lookup.busy || !mayDecide} title={mayDecide ? 'Search GLEIF for this company’s name (free, takes a few seconds)' : mayTitle} onClick={ask}>{lookup.busy ? 'Asking GLEIF…' : 'Look up in GLEIF'}</button>
              </div>
            </div>
            {lookup.done && <p className="small mt-2 mb-0" role="status" id="lookupDone">{lookup.done.found === 0 ? 'GLEIF has no entity with exactly this name. Many companies have no LEI.' : `GLEIF lookup finished: ${lookup.done.found} ${lookup.done.found === 1 ? 'entity is' : 'entities are'} linked to this company. Nothing is confirmed until you decide.`}</p>}
            {lookupFailed && (lookupText ? <div className="alert alert-warning small mt-2 mb-0" role="alert" id="lookupFailed">{lookupText}</div> : <ApiErrorAlert error={lookupFailed} />)}
          </div>

          <div className="card p-3 mt-3" id="identityEntities">
            <div className="panel-title mb-1">Registered legal entities</div>
            <p className="small text-secondary">Candidates come from the GLEIF registry. A match is a hypothesis until a person confirms it. “Not known” means there was nothing to compare, not a mismatch. Confirming does not fill the company profile: the next research run or lookup does. Values already taken from an entity stay after it is rejected or replaced.</p>
            {!mayDecide && <p className="small text-secondary" id="identityReadOnly">{mayTitle}</p>}
            {entities.loading && !entities.list && <LoadingState label="Loading the candidates…" />}
            {entities.error && <><ApiErrorAlert error={entities.error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></>}
            {entities.list && list.length === 0 && <p className="small text-secondary mb-0" id="identityNoEntities">No registry entity is linked to this company yet. Use “Look up in GLEIF”; many companies are not listed.</p>}
            {list.map((entity) => <LegalEntityCard key={entity.legalEntityId} entity={entity} companyId={companyId} mayDecide={mayDecide} busyElsewhere={lookup.busy} onChanged={changed} />)}
          </div>

          <Aliases companyId={companyId} />
          <Relationships companyId={companyId} />
        </>
      )}
      {canMergeCompanies(user) && c && <MergeCompany company={c} onMerged={setMerged} />}
      {hiddenNow && <button type="button" className="btn btn-sm btn-outline-brand mt-3" onClick={onBack}>Back to the list</button>}
    </div>
  );
}
