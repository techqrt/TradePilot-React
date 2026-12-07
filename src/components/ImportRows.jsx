import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchImportRows } from '../api/imports.js';
import { IMPORT_FIELDS, duplicateText, stateLabel } from '../format/importData.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import { Pager } from './listParts.jsx';

const FIELD_LABEL = Object.fromEntries(IMPORT_FIELDS.map(([key, label]) => [key, label]));
const PAGE_SIZES = [10, 25, 50, 100];

// The rows of one upload, in file order, filtered by state, with a count on each filter. In "review" mode (before the run) a likely duplicate
// can be ticked to import anyway; in "result" mode (after it) an imported row links to its company.
export default function ImportRows({ upload, tabs, review = false, included, onToggle, counts }) {
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [load, setLoad] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);
  const column = (field) => upload.mapping?.[field];

  useEffect(() => {
    const controller = new AbortController();
    setLoad((current) => ({ ...current, loading: true, error: null }));
    fetchImportRows(upload.batchId, { state, page, limit }, { signal: controller.signal })
      .then((result) => setLoad({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        if (error.fieldErrors?.page_num && page > 1) { setPage(1); return; }
        setLoad((current) => ({ loading: false, error, result: current.result }));
      });
    return () => controller.abort();
  }, [upload.batchId, state, page, limit, reloadKey]);

  const { loading, error, result } = load;
  const rows = result?.data || [];
  const pick = (next) => { setState(next); setPage(1); };

  return (
    <div className="card p-0 overflow-hidden mt-3" id="importRows">
      <div className="toolbar">
        <div className="btn-group btn-group-sm" role="group" aria-label="Show rows">
          {tabs.map(([value, label]) => (
            <button key={value || 'all'} type="button" className={`btn ${state === value ? 'btn-brand text-white' : 'btn-outline-brand'}`} data-state={value} onClick={() => pick(value)}>
              {label}{counts && Number.isFinite(counts[value || 'ALL']) ? ` (${counts[value || 'ALL']})` : ''}
            </button>
          ))}
        </div>
        <select className="form-select form-select-sm" style={{ maxWidth: '7.5rem' }} aria-label="Rows per page" id="importLimit" value={limit} onChange={(event) => { setLimit(Number(event.target.value)); setPage(1); }}>
          {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
        </select>
      </div>
      {error && <div className="p-3"><ApiErrorAlert error={error} /><button type="button" className="btn btn-sm btn-outline-brand mt-3" onClick={() => setReloadKey((key) => key + 1)}>Try again</button></div>}
      {!error && loading && !result && <div className="p-3"><LoadingState label="Loading the rows…" /></div>}
      {!error && result && rows.length === 0 && !loading && <p className="small text-secondary p-3 mb-0" id="importRowsEmpty">No rows here.</p>}
      {!error && rows.length > 0 && (
        <>
          <div className="table-responsive" aria-busy={loading}>
            <table className="table table-hover align-middle mb-0" id="importRowsTable">
              <thead><tr><th>Row</th><th>Company</th><th>Website</th><th>{review ? 'Check' : 'Result'}</th><th>Details</th>{review && <th>Import anyway</th>}</tr></thead>
              <tbody>
                {rows.map((row) => {
                  const [label, pill] = stateLabel(row.state);
                  const name = column('company_name') ? row.values?.[column('company_name')] : '';
                  return (
                    <tr key={row.rowId} data-row={row.rowNumber} data-state={row.state}>
                      <td>{row.rowNumber ?? '—'}</td>
                      <td className="text-break">{name || <span className="text-secondary">No name</span>}</td>
                      <td className="text-break">{(column('website') && row.values?.[column('website')]) || <span className="text-secondary">—</span>}</td>
                      <td><span className={`pill ${pill}`}>{label}</span></td>
                      <td className="small">
                        {(row.errors || []).map((item, index) => <div key={index} className="text-danger">{item.field ? `${FIELD_LABEL[item.field] || item.field}: ` : ''}{item.message}</div>)}
                        {row.duplicate && <div>{duplicateText(row.duplicate)}{row.duplicate.companyId && <> (<Link to={`/company?id=${row.duplicate.companyId}`}>open it</Link>)</>}</div>}
                        {row.companyId && <Link to={`/company?id=${row.companyId}`}>Open the new company</Link>}
                      </td>
                      {review && (
                        <td>
                          {row.state === 'DUPLICATE' && (
                            <div className="form-check">
                              <input className="form-check-input" type="checkbox" id={`include-${row.rowNumber}`} checked={included.has(row.rowNumber)} onChange={() => onToggle(row.rowNumber)} />
                              <label className="form-check-label small" htmlFor={`include-${row.rowNumber}`}>Import it anyway</label>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager result={result} rows={rows} limit={limit} loading={loading} rangeId="importRange" onPrevious={() => setPage((current) => current - 1)} onNext={() => setPage((current) => current + 1)} />
        </>
      )}
    </div>
  );
}
