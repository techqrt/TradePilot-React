import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useSearchParams } from 'react-router-dom';
import { COMPANY_CHANGED } from '../api/companies.js';
import { fetchProfile } from '../api/profile.js';
import { groupFields, hasInformation } from '../format/profile.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import ProfileFieldCard, { GapLine } from './ProfileFieldCard.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;
const NO_FILTERS = { search: '', group: '', onlyKnown: false };

// The company page's profile, bound to GET profile/get/. Read-only: every live dictionary field comes in one response,
// so the search and filters work on what is already loaded.
export default function CompanyProfileCard() {
  const [params] = useSearchParams();
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [state, setState] = useState({ id, loading: Boolean(id), error: null, profile: null });
  const [filters, setFilters] = useState({ id, ...NO_FILTERS });
  const [reloadKey, setReloadKey] = useState(0);

  // Editing the company can change what the profile says (Sales Owner is the company owner), so read it again.
  useEffect(() => {
    const reload = () => setReloadKey((key) => key + 1);
    window.addEventListener(COMPANY_CHANGED, reload);
    return () => window.removeEventListener(COMPANY_CHANGED, reload);
  }, []);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    // Keep the loaded profile on screen while the same company is read again; never show another company's.
    setState((current) => ({ id, loading: true, error: null, profile: current.id === id ? current.profile : null }));
    fetchProfile(id, { signal: controller.signal })
      .then((profile) => setState({ id, loading: false, error: null, profile }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        setState({ id, loading: false, error, profile: null });
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  const profile = state.id === id ? state.profile : null;
  const error = state.id === id ? state.error : null;
  const groups = useMemo(() => groupFields(profile?.modules), [profile]);

  if (!id) return null;

  const { search, group, onlyKnown } = filters.id === id ? filters : NO_FILTERS;
  const change = (patch) => setFilters({ id, search, group, onlyKnown, ...patch });
  const total = groups.reduce((sum, item) => sum + item.fields.length, 0);
  const known = groups.reduce((sum, item) => sum + item.fields.filter(hasInformation).length, 0);
  const wanted = search.trim().toLowerCase();
  const visible = groups
    .filter((item) => !group || item.name === group)
    .map((item) => ({
      ...item,
      shown: item.fields.filter((field) => (!wanted || String(field.label).toLowerCase().includes(wanted)) && (!onlyKnown || hasInformation(field))),
    }))
    .filter((item) => item.shown.length > 0);
  const shownCount = visible.reduce((sum, item) => sum + item.shown.length, 0);

  return (
    <div className="card p-3 mb-3" id="companyProfile">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <div className="eyebrow">COMPLETE COMPANY RECORD</div>
          <div className="panel-title">Company intelligence profile</div>
          <p className="text-secondary small mb-0">Values come from research and evidence. They cannot be edited here.</p>
        </div>
        {profile && total > 0 && <span className="pill pill-blue" id="companyProfileCount">{known} of {total} fields have information</span>}
      </div>

      {error?.status === 404 && <p className="small text-secondary mb-0">This company was not found.</p>}
      {error && error.status !== 404 && (
        <div>
          <ApiErrorAlert error={error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-3" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      )}
      {!error && !profile && <LoadingState label="Loading profile…" />}
      {profile && total === 0 && <p className="small text-secondary mb-0" id="companyProfileEmpty">The server has no profile fields defined yet.</p>}

      {profile?.companyGaps?.length > 0 && (
        <div className="alert alert-light border small" id="companyProfileGaps">
          <b>Open research gaps for this company</b>
          {profile.companyGaps.map((gap) => <GapLine key={gap.gapId} gap={gap} />)}
        </div>
      )}

      {profile && total > 0 && (
        <>
          <div className="row g-2 align-items-center mb-3">
            <div className="col-md-5">
              <input type="search" className="form-control form-control-sm" id="companyProfileSearch" aria-label="Search profile fields" placeholder="Search field names" value={search} onChange={(event) => change({ search: event.target.value })} />
            </div>
            <div className="col-md-4">
              <select className="form-select form-select-sm" id="companyProfileGroup" aria-label="Field group" value={group} onChange={(event) => change({ group: event.target.value })}>
                <option value="">All groups</option>
                {groups.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
              </select>
            </div>
            <div className="col-md-3">
              <div className="form-check small mb-0">
                <input type="checkbox" className="form-check-input" id="companyProfileKnown" checked={onlyKnown} onChange={(event) => change({ onlyKnown: event.target.checked })} />
                <label className="form-check-label" htmlFor="companyProfileKnown">Only fields with information</label>
              </div>
            </div>
          </div>

          <div aria-busy={state.loading} style={{ opacity: state.loading ? 0.55 : 1 }}>
            {shownCount === 0 && <p className="small text-secondary mb-0" id="companyProfileNoMatch">No fields match.</p>}
            {visible.map((item) => (
              <section className="mb-3" key={item.name} data-profile-group={item.name} aria-label={item.name}>
                <div className="d-flex justify-content-between align-items-baseline mb-2">
                  <h2 className="profile-group-title">{item.name}</h2>
                  <small className="text-secondary">{item.shown.length === item.fields.length ? `${item.fields.length} fields` : `${item.shown.length} of ${item.fields.length} fields`}</small>
                </div>
                <div className="row g-2">
                  {item.shown.map((field) => (
                    <div className="col-xl-3 col-lg-4 col-md-6" key={field.fieldKey}><ProfileFieldCard field={field} /></div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
