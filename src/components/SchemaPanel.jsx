import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { fetchAllFields } from '../api/dictionary.js';
import { ENUM_LABELS } from '../format/profile.js';
import { DATA_TYPE, OWNER_TYPE, groupBySortOrder, schemaCsv } from '../format/schema.js';
import { downloadCsv } from '../format/csv.js';
import { UNKNOWN } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import StatusBadge from './StatusBadge.jsx';

const VERIFICATION_FIELD = 'people.decision_maker_verification';
const NO_FILTERS = { search: '', group: '', owner: '', notes: false };

const named = (labels, value) => (value ? (Object.hasOwn(labels, value) ? labels[value] : value) : UNKNOWN);

function Choices({ field }) {
  if (!Array.isArray(field.enumValues) || field.enumValues.length === 0) return null;
  const verification = field.fieldKey === VERIFICATION_FIELD;
  return (
    <span className="schema-sub d-block">
      Choices:{' '}
      {field.enumValues.map((value, index) => (verification
        ? <span className="me-1" key={String(value)}><StatusBadge status={value} /></span>
        : <span key={String(value)}>{index > 0 && ', '}{named(ENUM_LABELS, String(value))}</span>))}
    </span>
  );
}

function Row({ field, notes }) {
  return (
    <li className="schema-row" data-field-key={field.fieldKey}>
      <div className="schema-main">
        <span className="schema-label d-block">{field.position}. {field.label}</span>
        <span className="schema-sub d-block">{field.fieldKey}</span>
        <Choices field={field} />
        {notes && field.description && <span className="schema-sub schema-note d-block">{field.description}</span>}
      </div>
      <div className="schema-meta">
        <span className="d-block fw-bold">{named(OWNER_TYPE, field.ownerType)}</span>
        <span className="d-block">{named(DATA_TYPE, field.dataType)}{field.cardinality === 'MANY' && field.dataType !== 'LIST' ? ' · several values' : ''}</span>
        {field.allowUserEntry === true && <span className="d-block">User entry allowed</span>}
        {field.dictionaryStatus !== 'APPROVED' && <span className="badge text-bg-warning">{field.dictionaryStatus === 'DRAFT' ? 'Draft' : named({ DEPRECATED: 'Deprecated' }, field.dictionaryStatus)}</span>}
      </div>
    </li>
  );
}

// The field schema screen, bound to GET dictionary/field/get_all/. Read-only: the dictionary is changed in the server's admin site.
// The whole dictionary is loaded once, so search and filters work on what is already here.
export default function SchemaPanel() {
  const [state, setState] = useState({ loading: true, error: null, fields: null });
  const [filters, setFilters] = useState(NO_FILTERS);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, error: null, fields: null });
    fetchAllFields({ signal: controller.signal })
      .then((fields) => setState({ loading: false, error: null, fields }))
      .catch((error) => { if (!axios.isCancel(error)) setState({ loading: false, error, fields: null }); });
    return () => controller.abort();
  }, [reloadKey]);

  const { loading, error, fields } = state;
  const groups = useMemo(() => groupBySortOrder(fields || []), [fields]);
  const owners = useMemo(() => [...new Set((fields || []).map((field) => field.ownerType).filter(Boolean))], [fields]);

  if (loading) return <LoadingState label="Loading the field schema…" />;
  if (error) {
    return (
      <div className="card p-3">
        <ApiErrorAlert error={error} />
        <div><button type="button" className="btn btn-sm btn-outline-brand mt-3" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>
      </div>
    );
  }
  if (fields.length === 0) return <div className="card p-4 text-center text-secondary" id="schemaEmpty">The server has no fields defined yet.</div>;

  const change = (patch) => setFilters((current) => ({ ...current, ...patch }));
  const wanted = filters.search.trim().toLowerCase();
  const visible = groups
    .filter((group) => !filters.group || group.name === filters.group)
    .map((group) => ({
      ...group,
      shown: group.fields.filter((field) => (!filters.owner || field.ownerType === filters.owner)
        && (!wanted || String(field.label).toLowerCase().includes(wanted) || String(field.fieldKey).toLowerCase().includes(wanted))),
    }))
    .filter((group) => group.shown.length > 0);
  const shownCount = visible.reduce((sum, group) => sum + group.shown.length, 0);

  return (
    <>
      <div className="card p-3 mb-3">
        <div className="row g-2 align-items-center">
          <div className="col-lg-4 col-md-6">
            <input type="search" className="form-control form-control-sm" id="schemaSearch" aria-label="Search fields" placeholder="Search by name or key" value={filters.search} onChange={(event) => change({ search: event.target.value })} />
          </div>
          <div className="col-lg-3 col-md-6">
            <select className="form-select form-select-sm" id="schemaGroupFilter" aria-label="Field group" value={filters.group} onChange={(event) => change({ group: event.target.value })}>
              <option value="">All groups</option>
              {groups.map((group) => <option key={group.name} value={group.name}>{group.name}</option>)}
            </select>
          </div>
          <div className="col-lg-2 col-md-4">
            <select className="form-select form-select-sm" id="schemaOwnerFilter" aria-label="Filled by" value={filters.owner} onChange={(event) => change({ owner: event.target.value })}>
              <option value="">All owners</option>
              {owners.map((owner) => <option key={owner} value={owner}>{named(OWNER_TYPE, owner)}</option>)}
            </select>
          </div>
          <div className="col-lg-3 col-md-8 d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div className="form-check small mb-0">
              <input type="checkbox" className="form-check-input" id="schemaNotes" checked={filters.notes} onChange={(event) => change({ notes: event.target.checked })} />
              <label className="form-check-label" htmlFor="schemaNotes">Show design notes</label>
            </div>
            <button type="button" className="btn btn-sm btn-outline-brand" id="schemaExport" disabled={shownCount === 0}
              title={shownCount === fields.length ? 'Download every field as a CSV file' : `Download the ${shownCount} fields shown as a CSV file`}
              onClick={() => downloadCsv(shownCount === fields.length ? 'tanshu-field-schema.csv' : 'tanshu-field-schema-filtered.csv',
                schemaCsv(visible, { notes: filters.notes, labelOf: (value) => (value in ENUM_LABELS ? ENUM_LABELS[value] : value) }))}>Export schema</button>
          </div>
        </div>
        <p className="small text-secondary mb-0 mt-2" id="schemaCount" aria-live="polite">
          {shownCount === fields.length ? `${fields.length} fields in ${groups.length} groups` : `${shownCount} of ${fields.length} fields`}
          {' · '}Export saves the fields shown{filters.notes ? ', with the design notes' : ''}.
        </p>
      </div>

      {shownCount === 0 && <div className="card p-4 text-center text-secondary" id="schemaNoMatch">No fields match.</div>}
      <div className="row g-3" id="schemaGrid">
        {visible.map((group) => (
          <div className="col-xl-6" key={group.name}>
            <section className="schema-group" data-schema-group={group.name} aria-label={group.name}>
              <div className="schema-group-header d-flex justify-content-between gap-2">
                <span>{group.name}</span>
                <span className="text-secondary text-nowrap">{group.shown.length === group.fields.length ? `${group.fields.length} fields` : `${group.shown.length} of ${group.fields.length} fields`}</span>
              </div>
              <ul className="schema-rows">
                {group.shown.map((field) => <Row key={field.fieldDefinitionId} field={field} notes={filters.notes} />)}
              </ul>
            </section>
          </div>
        ))}
      </div>
    </>
  );
}
