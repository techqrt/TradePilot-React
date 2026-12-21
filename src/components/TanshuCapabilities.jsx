import { useEffect, useState } from 'react';
import axios from 'axios';
import { createCapability, deleteCapability, fetchCapabilities, updateCapability } from '../api/tanshu.js';
import { CAPABILITY_SERVER_FIELDS, capabilityBody, capabilityForm, capabilityProblems, emptyCapability, priceLabel, rangeLabel, SPEC_KEYS, SPEC_LABELS, specLines } from '../format/tanshu.js';
import { UNKNOWN } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import { Field } from './CompanyFormParts.jsx';
import { Pager } from './listParts.jsx';

// Add or edit one product Tanshu can make (POST / PUT tanshu/capability/). Update sends only what changed.
function CapabilityForm({ capability, onSaved, onCancel }) {
  const [values, setValues] = useState(() => (capability ? capabilityForm(capability) : emptyCapability));
  const [problems, setProblems] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const body = capabilityBody(values, capability ? capabilityForm(capability) : null);
  const changed = Object.keys(body).length > 0;
  const set = (field) => (event) => { setValues((current) => ({ ...current, [field]: event.target.value })); setProblems((current) => ({ ...current, [field]: undefined })); };
  const shown = (field) => (problems[field] ? { message: problems[field] } : undefined);
  const input = (field, props = {}) => ({ id: `cap_${field}`, className: `form-control${problems[field] ? ' is-invalid' : ''}`, value: values[field], onChange: set(field), disabled: busy, ...props });

  const save = async (event) => {
    event.preventDefault();
    if (busy || !changed) return;
    const found = capabilityProblems(values);
    setProblems(found);
    if (Object.keys(found).length) return;
    setBusy(true); setError(null);
    try {
      onSaved(capability ? await updateCapability({ capability_id: capability.capabilityId, ...body }) : await createCapability(body), Boolean(capability));
    } catch (failure) {
      const fields = Object.entries(failure.fieldErrors || {}).filter(([key]) => CAPABILITY_SERVER_FIELDS[key]);
      fields.forEach(([key, messages]) => setProblems((current) => ({ ...current, [CAPABILITY_SERVER_FIELDS[key]]: [].concat(messages).join(' ') })));
      if (fields.length === 0) setError(failure);
      setBusy(false);
    }
  };

  return (
    <form className="border rounded p-3 mb-3 bg-light" id="capabilityForm" noValidate onSubmit={save}>
      <div className="fw-semibold mb-2">{capability ? `Edit ${capability.productName}` : 'Add a product'}</div>
      <div className="row g-3">
        <Field id="cap_productName" label="Product name *" error={shown('productName')}><input {...input('productName')} autoComplete="off" /></Field>
        <Field id="cap_category" label="Category *" error={shown('category')} hint="For example Home textiles. Matching a buyer's product category uses this."><input {...input('category')} autoComplete="off" /></Field>
        <Field id="cap_description" label="Description" className="col-12" error={shown('description')} hint="Descriptive words help match buyers' product categories."><textarea {...input('description', { rows: 2 })} /></Field>
        <Field id="cap_differentiators" label="What makes it different" className="col-12" error={shown('differentiators')}><textarea {...input('differentiators', { rows: 2 })} /></Field>
        <Field id="cap_materials" label="Materials" className="col-md-4" error={shown('materials')} hint="One per line."><textarea {...input('materials', { rows: 3 })} /></Field>
        <Field id="cap_targetMarkets" label="Target markets" className="col-md-4" error={shown('targetMarkets')} hint="One per line."><textarea {...input('targetMarkets', { rows: 3 })} /></Field>
        <Field id="cap_certifications" label="Certifications" className="col-md-4" error={shown('certifications')} hint="One per line."><textarea {...input('certifications', { rows: 3 })} /></Field>
        {SPEC_KEYS.map((key) => (
          <Field key={key} id={`cap_spec_${key}`} label={SPEC_LABELS[key]} className="col-md-3" error={shown(`spec_${key}`)} hint="One per line."><textarea {...input(`spec_${key}`, { rows: 2 })} /></Field>
        ))}
        <Field id="cap_moqMin" label="Minimum order (lowest)" className="col-md-3" error={shown('moqMin')}><input {...input('moqMin', { inputMode: 'numeric' })} /></Field>
        <Field id="cap_moqMax" label="Minimum order (highest)" className="col-md-3" error={shown('moqMax')}><input {...input('moqMax', { inputMode: 'numeric' })} /></Field>
        <Field id="cap_leadTimeDays" label="Lead time (days)" className="col-md-3" error={shown('leadTimeDays')}><input {...input('leadTimeDays', { inputMode: 'numeric' })} /></Field>
        <div className="col-md-3" />
        <Field id="cap_priceMin" label="Price (lowest)" className="col-md-3" error={shown('priceMin')}><input {...input('priceMin', { inputMode: 'decimal' })} /></Field>
        <Field id="cap_priceMax" label="Price (highest)" className="col-md-3" error={shown('priceMax')}><input {...input('priceMax', { inputMode: 'decimal' })} /></Field>
        <Field id="cap_priceCurrency" label="Currency" className="col-md-3" error={shown('priceCurrency')} hint="Three letters, for example USD. Needed with a price."><input {...input('priceCurrency', { maxLength: 3 })} autoComplete="off" /></Field>
      </div>
      <ApiErrorAlert error={error} />
      <div className="d-flex gap-2 mt-3">
        <button type="button" className="btn btn-light" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-brand text-white" id="capabilitySave" disabled={busy || !changed} title={changed ? undefined : 'Nothing has been changed yet'}>{busy ? 'Saving…' : capability ? 'Save changes' : 'Add product'}</button>
      </div>
    </form>
  );
}

function DeleteCapability({ capability, onDeleted, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const gone = error?.status === 404;
  const remove = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await deleteCapability(capability.capabilityId); onDeleted(); } catch (failure) { setError(failure); setBusy(false); }
  };
  return (
    <div className="border border-danger rounded p-3 mb-3" id="capabilityDelete" role="alertdialog">
      <div className="fw-semibold text-danger">Delete “{capability.productName}”?</div>
      <p className="small text-secondary mb-2">It leaves every list and is no longer used to suggest products on company pages. This cannot be undone from here.</p>
      {error && !gone && <ApiErrorAlert error={error} />}
      {gone && <div className="alert alert-warning small" role="alert">It is already gone. Close this and refresh the list.</div>}
      <div className="d-flex gap-2">
        <button type="button" className="btn btn-light" onClick={gone ? onDeleted : onCancel} disabled={busy}>{gone ? 'Close' : 'Keep it'}</button>
        {!gone && <button type="button" className="btn btn-danger" id="capabilityDeleteYes" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Yes, delete'}</button>}
      </div>
    </div>
  );
}

// A brochure product may have no price, minimum order or lead time yet: say so, never show 0.
const entered = (text) => (text === UNKNOWN ? 'Not entered' : text);

// The products and capabilities list. Everyone reads; `canEdit` shows Add, Edit and Delete.
export default function TanshuCapabilities({ canEdit }) {
  const [filters, setFilters] = useState({ search: '', page: 1, limit: 10 });
  const [searchText, setSearchText] = useState('');
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [panel, setPanel] = useState(null); // { kind: 'add' | 'edit' | 'delete', capability? }
  const [note, setNote] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => (current.search === searchText.trim() ? current : { ...current, search: searchText.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchCapabilities(filters, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        if (error.fieldErrors?.page_num && filters.page > 1) { setFilters((current) => ({ ...current, page: 1 })); return; }
        setState((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [filters, reloadKey]);

  const { loading, error, result } = state;
  const rows = result?.data || [];
  const refresh = () => setReloadKey((key) => key + 1);
  const done = (text) => { setPanel(null); setNote(text); refresh(); };

  return (
    <div className="form-section" id="tanshuCapabilities">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <div className="form-section-title mb-0">Products and capabilities</div>
        {canEdit && <button type="button" className="btn btn-sm btn-outline-brand ms-auto" id="capabilityAdd" disabled={Boolean(panel)} onClick={() => { setNote(null); setPanel({ kind: 'add' }); }}>+ Add a product</button>}
      </div>
      <p className="small text-secondary">What Tanshu can make. After a company's next research run, products whose category, name or description share words with the company's product categories are suggested on its page.</p>
      {note && <div className="alert alert-success small" role="status" id="capabilityNote">{note}</div>}
      {panel?.kind === 'add' && <CapabilityForm onSaved={() => done('Product added.')} onCancel={() => setPanel(null)} />}
      {panel?.kind === 'edit' && <CapabilityForm key={panel.capability.capabilityId} capability={panel.capability} onSaved={() => done('Product updated.')} onCancel={() => setPanel(null)} />}
      {panel?.kind === 'delete' && <DeleteCapability capability={panel.capability} onDeleted={() => done('Product deleted.')} onCancel={() => setPanel(null)} />}
      <input type="search" id="capabilitySearch" aria-label="Search products" className="form-control form-control-sm mb-3" style={{ maxWidth: '18rem' }} placeholder="Search product, category or description" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
      {error && <div className="mb-3"><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-2" id="capabilityRetry" onClick={refresh}>Try again</button></div>}
      {!error && loading && !result && <LoadingState label="Loading products…" />}
      {!error && result && rows.length === 0 && !loading && <p className="small text-secondary mb-0" id="capabilityEmpty">{filters.search ? 'No products match.' : 'No products have been added yet.'}</p>}
      {!error && rows.length > 0 && (
        <>
          <div className="table-responsive" aria-busy={loading}>
            <table className="table table-sm align-middle" id="capabilityTable">
              <thead><tr><th>Product</th><th>Category</th><th>Minimum order</th><th>Price</th><th>Lead time</th>{canEdit && <th />}</tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.capabilityId} data-capability={c.capabilityId}>
                    <td className="text-break"><b>{c.productName}</b>{c.description && <small className="d-block text-secondary">{c.description}</small>}{specLines(c).map((line) => <small key={line} className="d-block text-secondary cap-spec">{line}</small>)}</td>
                    <td>{c.category}</td>
                    <td>{entered(rangeLabel(c.moqMin, c.moqMax))}</td>
                    <td>{entered(priceLabel(c))}</td>
                    <td>{Number.isFinite(c.leadTimeDays) ? `${c.leadTimeDays} days` : 'Not entered'}</td>
                    {canEdit && (
                      <td className="text-end text-nowrap">
                        <button type="button" className="btn btn-sm btn-outline-brand me-1 cap-edit" disabled={Boolean(panel)} onClick={() => { setNote(null); setPanel({ kind: 'edit', capability: c }); }}>Edit</button>
                        <button type="button" className="btn btn-sm btn-outline-danger cap-delete" disabled={Boolean(panel)} onClick={() => { setNote(null); setPanel({ kind: 'delete', capability: c }); }}>Delete</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager result={result} rows={rows} limit={filters.limit} loading={loading} rangeId="capabilityRange" onPrevious={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} onNext={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} />
        </>
      )}
    </div>
  );
}
