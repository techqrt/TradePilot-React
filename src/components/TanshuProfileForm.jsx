import { useEffect, useState } from 'react';
import axios from 'axios';
import { fetchTanshuProfile, updateTanshuProfile } from '../api/tanshu.js';
import { PROFILE_TEXT, PROFILE_LISTS, profileChanges, profileForm, profileProblems } from '../format/tanshu.js';
import { UNKNOWN } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import { Field } from './CompanyFormParts.jsx';

const SERVER_TO_FORM = { ...Object.fromEntries(Object.entries(PROFILE_TEXT).map(([field, key]) => [key, field])), ...Object.fromEntries(Object.entries(PROFILE_LISTS).map(([field, key]) => [key, field])) };

// Tanshu's own company profile (GET and PUT tanshu/profile/). One profile for the whole workspace. Everyone reads; `canEdit` (MANAGER, ADMIN)
// can save. Nothing is saved as a draft: Save writes it. Only changed fields are sent.
export default function TanshuProfileForm({ canEdit }) {
  const [state, setState] = useState({ loading: true, error: null, profile: null });
  const [values, setValues] = useState(null);
  const [problems, setProblems] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchTanshuProfile({ signal: controller.signal })
      .then((profile) => { setState({ loading: false, error: null, profile }); setValues(profileForm(profile)); })
      .catch((failure) => { if (!axios.isCancel(failure)) setState({ loading: false, error: failure, profile: null }); });
    return () => controller.abort();
  }, [reloadKey]);

  const { loading, profile } = state;
  if (state.error) return <div className="mb-3"><ApiErrorAlert error={state.error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="tanshuProfileRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>;
  if (loading || !profile || !values) return <LoadingState label="Loading the Tanshu profile…" />;

  const pending = profileChanges(values, profile);
  const changed = Object.keys(pending).length > 0;
  const set = (field) => (event) => { setValues((current) => ({ ...current, [field]: event.target.value })); setSaved(false); setProblems((current) => ({ ...current, [field]: undefined })); };
  const shown = (field) => (problems[field] ? { message: problems[field] } : undefined);

  const save = async (event) => {
    event.preventDefault();
    if (busy || !changed) return;
    const found = profileProblems(values);
    setProblems(found);
    if (Object.keys(found).length) return;
    setBusy(true); setError(null); setSaved(false);
    try {
      const next = await updateTanshuProfile(pending);
      setState({ loading: false, error: null, profile: next });
      setValues(profileForm(next));
      setSaved(true);
    } catch (failure) {
      const fields = Object.entries(failure.fieldErrors || {}).filter(([key]) => SERVER_TO_FORM[key]);
      fields.forEach(([key, messages]) => setProblems((current) => ({ ...current, [SERVER_TO_FORM[key]]: [].concat(messages).join(' ') })));
      if (fields.length === 0) setError(failure);
    }
    setBusy(false);
  };

  const control = (field, props = {}) => ({ id: `tanshu_${field}`, className: `form-control${problems[field] ? ' is-invalid' : ''}`, value: values[field], onChange: set(field), disabled: !canEdit || busy, ...props });
  return (
    <form className="form-section" id="tanshuProfileForm" noValidate onSubmit={save}>
      <div className="form-section-title">Company and brand profile</div>
      {!canEdit && <div className="alert alert-secondary small" id="tanshuReadOnly">Only a Manager or an Admin can change this. You can read it.</div>}
      <div className="row g-3">
        <Field id="tanshu_companyName" label="Company name" error={shown('companyName')}><input {...control('companyName')} autoComplete="off" /></Field>
        <Field id="tanshu_website" label="Website" error={shown('website')} hint="Starting with https://"><input {...control('website')} placeholder="https://" autoComplete="off" /></Field>
        <Field id="tanshu_overview" label="Company overview" className="col-12" error={shown('overview')} hint="What you make, certifications, production strengths."><textarea {...control('overview', { rows: 4 })} /></Field>
        <Field id="tanshu_targetCustomerTypes" label="Target customer types" error={shown('targetCustomerTypes')} hint="One per line, for example Importers, Wholesalers, Retailers."><textarea {...control('targetCustomerTypes', { rows: 4 })} /></Field>
        <Field id="tanshu_targetMarkets" label="Target markets" error={shown('targetMarkets')} hint="One per line: countries or regions."><textarea {...control('targetMarkets', { rows: 4 })} /></Field>
        <Field id="tanshu_salesStrengths" label="Sales strengths" error={shown('salesStrengths')}><textarea {...control('salesStrengths', { rows: 3 })} /></Field>
        <Field id="tanshu_sourcingStrengths" label="Sourcing strengths" error={shown('sourcingStrengths')} hint="Lead time, MOQ, certifications, sustainability…"><textarea {...control('sourcingStrengths', { rows: 3 })} /></Field>
      </div>
      <p className="small text-secondary mt-3 mb-0" id="tanshuProfileMeta">{profile.updatedAt ? `Last saved ${new Date(profile.updatedAt).toLocaleString()} by ${profile.updatedByName || UNKNOWN}.` : 'Nothing has been saved yet.'}</p>
      <ApiErrorAlert error={error} />
      {saved && <div className="alert alert-success small mt-3 mb-0" role="status" id="tanshuProfileSaved">Profile saved.</div>}
      {canEdit && (
        <div className="form-actions">
          <button type="submit" className="btn btn-brand text-white" id="tanshuProfileSave" disabled={busy || !changed} title={changed ? undefined : 'Nothing has been changed yet'}>{busy ? 'Saving…' : 'Save profile'}</button>
        </div>
      )}
    </form>
  );
}
