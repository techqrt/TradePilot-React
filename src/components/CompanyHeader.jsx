import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { RESEARCH_FINISHED, announceCompanyChanged, fetchCompany } from '../api/companies.js';
import { publishCompany } from '../api/companyStore.js';
import { canDeleteCompany, canEditCompany } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import { UNKNOWN, confidenceLabel, creatorLabel, dateLabel, initials, kindLabel, market, ownerLabel } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import CompanyDeleteConfirm from './CompanyDeleteConfirm.jsx';
import CompanyEditForm from './CompanyEditForm.jsx';
import LoadingState from './LoadingState.jsx';

// company_id must be a positive integer. The digit cap keeps it exact as a JavaScript number.
const VALID_ID = /^[1-9]\d{0,14}$/;

function Fact({ label, value }) {
  return (
    <div className="col-6 col-md-3 col-xxl">
      <div className="card p-3 h-100">
        <small className="text-secondary">{label}</small>
        <div className="fw-semibold text-break">{value}</div>
      </div>
    </div>
  );
}

// Header of the company detail, bound to GET companies/company/get/. Only the fields this endpoint returns appear here.
export default function CompanyHeader() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Arriving from the Add company form: show "created" once, then drop it from the history entry so a reload does not repeat it.
  const [justCreated] = useState(() => location.state?.created === true);
  useEffect(() => {
    if (justCreated) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [state, setState] = useState({ loading: Boolean(id), error: null, company: null });
  const [reloadKey, setReloadKey] = useState(0);
  const { user } = useSession();
  const [editing, setEditing] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setState({ loading: true, error: null, company: null });
    setEditing(false);
    setDeleting(false);
    setUpdated(false);
    fetchCompany(id, { signal: controller.signal })
      .then((company) => setState({ loading: false, error: null, company }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        setState({ loading: false, error, company: null });
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  // Other sections of the page show details of the same company without asking for it again.
  useEffect(() => { publishCompany(state.company); return () => publishCompany(null); }, [state.company]);

  // A finished research run may have changed the company: read it again without clearing the page.
  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    const refresh = () => {
      fetchCompany(id, { signal: controller.signal })
        .then((company) => setState((current) => (current.company && String(current.company.companyId) === id ? { ...current, company } : current)))
        .catch(() => {});
    };
    window.addEventListener(RESEARCH_FINISHED, refresh);
    return () => { controller.abort(); window.removeEventListener(RESEARCH_FINISHED, refresh); };
  }, [id]);

  // The sections below only make sense next to a real company, so they stay hidden while loading, on an error and for a company
  // that was not found.
  const loaded = Boolean(state.company);
  useEffect(() => {
    const sections = document.getElementById('companySections');
    if (sections) sections.hidden = !loaded;
  }, [loaded]);

  const back = <Link className="btn btn-sm btn-outline-brand" to="/companies">Back to companies</Link>;

  if (!id) {
    return (
      <div className="card p-4 mb-3" id="companyNotice">
        <p className="mb-3">{raw ? 'That is not a valid company link.' : 'No company selected.'} Open a company from the list.</p>
        <div>{back}</div>
      </div>
    );
  }
  if (state.loading) return <LoadingState label="Loading company…" />;
  if (state.error?.status === 404) {
    return (
      <div className="card p-4 mb-3" id="companyNotice">
        <p className="mb-3">This company was not found. It may have been deactivated or the link may be wrong.</p>
        <div>{back}</div>
      </div>
    );
  }
  if (state.error) {
    return (
      <div className="card p-4 mb-3">
        <ApiErrorAlert error={state.error} />
        <div className="d-flex gap-2 mt-3">
          <button type="button" className="btn btn-sm btn-outline-brand" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
          {back}
        </div>
      </div>
    );
  }

  const company = state.company;
  const mayEdit = canEditCompany(user, company);
  const editTitle = !user?.userId ? 'Loading your profile…' : mayEdit ? 'Edit this company' : 'Only the person who created this company, its owner, a manager or an admin can edit it.';
  const mayDelete = canDeleteCompany(user);
  const deleteTitle = !user?.userId ? 'Loading your profile…' : mayDelete ? 'Delete this company' : 'Only a manager or an admin can delete a company.';
  const subtitle = [market(company.countryCode), kindLabel(company.entityKind), company.primaryDomain || UNKNOWN].join(' · ');
  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3" id="companyHeader">
        <div className="d-flex gap-3 align-items-center">
          <span className="avatar" style={{ width: 56, height: 56, borderRadius: 14, fontSize: '1rem' }} aria-hidden="true">{initials(company.displayName)}</span>
          <div>
            <div className="eyebrow">COMPANY</div>
            <h1 className="mb-1">{company.displayName || UNKNOWN}</h1>
            <p className="text-secondary small mb-0">{subtitle}</p>
          </div>
        </div>
        <div>
          <button type="button" className="btn btn-outline-brand me-2" id="companyEditButton" disabled={!mayEdit || editing || deleting} title={editTitle} onClick={() => { setUpdated(false); setEditing(true); }}>Edit</button>
          <button type="button" className="btn btn-outline-danger me-2" id="companyDeleteButton" disabled={!mayDelete || editing || deleting} title={deleteTitle} onClick={() => { setUpdated(false); setDeleting(true); }}>Delete</button>
          <Link className="btn btn-brand text-white" to={`/followup-new?company_id=${company.companyId}`}>Start follow-up</Link>
        </div>
      </div>
      {deleting && (
        <CompanyDeleteConfirm
          key={company.companyId}
          company={company}
          onCancel={() => setDeleting(false)}
          onDeleted={(hidden) => navigate('/companies', { state: { deleted: true, deletedCompany: { id: company.companyId, name: company.displayName }, hidden } })}
        />
      )}
      {updated && <div className="alert alert-success small" role="status" id="companyUpdatedNote">Company updated.</div>}
      {justCreated && <div className="alert alert-success small" role="status" id="companyCreatedNote">Company created.</div>}
      {company.mergedIntoId && (
        <div className="alert alert-info small" role="note">
          This company was merged into <Link to={`/company?id=${company.mergedIntoId}`}>company #{company.mergedIntoId}</Link>.
        </div>
      )}
      {editing && (
        <CompanyEditForm
          company={company}
          onCancel={() => setEditing(false)}
          onReload={() => setReloadKey((key) => key + 1)}
          onSaved={(saved) => { setState({ loading: false, error: null, company: saved }); setEditing(false); setUpdated(true); announceCompanyChanged(); }}
        />
      )}
      {!editing && (
      <div className="row g-3 mb-3">
        <Fact label="Identity confidence" value={confidenceLabel(company.identityConfidence)} />
        <Fact label="Identity resolved" value={dateLabel(company.identityResolvedAt)} />
        <Fact label="Owner" value={ownerLabel(company)} />
        <Fact label="Created by" value={creatorLabel(company)} />
        <Fact label="External reference" value={company.externalRef || UNKNOWN} />
        <Fact label="Added" value={dateLabel(company.createdAt)} />
        <Fact label="Last updated" value={dateLabel(company.updatedAt)} />
      </div>
      )}
    </>
  );
}
