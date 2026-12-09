import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { useSession } from '../auth/session.js';
import { canChangeCriteria } from '../auth/permissions.js';
import { deleteCriteria, fetchCriteria, fetchOptions } from '../api/criteria.js';
import { labelOf } from '../format/criteria.js';
import { dateTimeLabel } from '../format/action.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import CriteriaForm from './CriteriaForm.jsx';
import { Pager } from './listParts.jsx';

const DELAY = 300;

function DeleteConfirm({ set, onDone, onCancel }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const gone = error?.status === 404;
  const remove = async () => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setError(null);
    try { await deleteCriteria(set.criteriaId); onDone(); } catch (failure) { sending.current = false; setBusy(false); if (failure.status === 404) onDone(); else setError(failure); }
  };
  return (
    <div className="border border-danger-subtle rounded p-3 mb-3" id="criteriaDeleteConfirm">
      <div className="fw-bold">Delete &ldquo;{set.name}&rdquo;?</div>
      <p className="small text-secondary mb-2">The set leaves the list. Runs that already used it keep their own copy of what it said.</p>
      <ApiErrorAlert error={error} />
      <div className="d-flex gap-2">
        {!gone && <button type="button" className="btn btn-danger btn-sm" id="criteriaDeleteYes" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Yes, delete'}</button>}
        <button type="button" className="btn btn-light btn-sm" id="criteriaDeleteNo" disabled={busy} onClick={onCancel}>Keep it</button>
      </div>
    </div>
  );
}

// The Research Criteria screen: saved sets of research choices (research/criteria/*). A set is used when a run is started from a company's page.
export default function CriteriaPanel() {
  const { user } = useSession();
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState(null);
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const limit = 10;
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [depth, setDepth] = useState('');
  const [mode, setMode] = useState(null); // {kind:'new'} | {kind:'edit'|'delete', set}
  const [note, setNote] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => { const t = setTimeout(() => { setTerm(search.trim()); setPage(1); }, DELAY); return () => clearTimeout(t); }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    fetchOptions({ signal: controller.signal }).then(setOptions).catch((e) => { if (!axios.isCancel(e)) setOptionsError(e); });
    return () => controller.abort();
  }, [reloadKey]);
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    fetchCriteria({ page, limit, depth, search: term }, { signal: controller.signal }).then(setList).catch((e) => {
      if (axios.isCancel(e)) return;
      if (e.status === 400 && page > 1) setPage(1); else setError(e);
    });
    return () => controller.abort();
  }, [page, limit, depth, term, reloadKey]);

  const after = (message) => { setMode(null); setNote(message); setReloadKey((k) => k + 1); };
  if (optionsError) return <ApiErrorAlert error={optionsError} />;
  if (!options) return <LoadingState label="Loading the research choices…" />;

  return (
    <div id="criteriaPanel">
      <p className="text-secondary small" id="criteriaIntro">A set saves your research choices so the same ones can be used again. Everyone signed in can use any set; only its creator, a manager or an admin can change or delete it. Saving a set starts nothing and costs nothing. To use one, choose it when you start research on a company&apos;s page (<Link to="/companies">Companies</Link>).</p>
      {note && <div className="alert alert-success small" role="status" id="criteriaNote">{note}</div>}
      {mode?.kind === 'new' && <CriteriaForm options={options} onSaved={() => after('Set saved.')} onCancel={() => setMode(null)} />}
      {mode?.kind === 'edit' && <CriteriaForm key={mode.set.criteriaId} options={options} set={mode.set} onSaved={() => after('Set changed.')} onCancel={() => setMode(null)} />}
      {mode?.kind === 'delete' && <DeleteConfirm set={mode.set} onDone={() => after('Set deleted.')} onCancel={() => setMode(null)} />}
      <div className="d-flex flex-wrap gap-2 align-items-end mb-3">
        <div><label className="form-label small mb-0" htmlFor="criteriaSearch">Search by name</label><input className="form-control form-control-sm" id="criteriaSearch" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div><label className="form-label small mb-0" htmlFor="criteriaDepthFilter">Depth</label>
          <select className="form-select form-select-sm" id="criteriaDepthFilter" value={depth} onChange={(e) => { setDepth(e.target.value); setPage(1); }}><option value="">All</option>{options.depths.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></div>
        <button type="button" className="btn btn-brand text-white ms-auto" id="criteriaNew" disabled={Boolean(mode)} onClick={() => { setNote(''); setMode({ kind: 'new' }); }}>+ New set</button>
      </div>
      {error && <ApiErrorAlert error={error} />}
      {!list && !error && <LoadingState label="Loading saved sets…" />}
      {list && list.data.length === 0 && <p className="text-secondary" id="criteriaEmpty">{term || depth ? 'No set matches.' : 'No sets saved yet.'}</p>}
      {list && list.data.length > 0 && (
        <div className="table-responsive">
          <table className="table align-middle" id="criteriaTable">
            <thead><tr><th>Name</th><th>Questions</th><th>Depth</th><th>Recency</th><th>Created by</th><th>Saved</th><th /></tr></thead>
            <tbody>
              {list.data.map((set) => {
                const may = canChangeCriteria(user, set);
                return (
                  <tr key={set.criteriaId} data-criteria={set.criteriaId}>
                    <td className="fw-semibold">{set.name}</td>
                    <td>{set.questions.length} of {options.questions.length}</td>
                    <td>{labelOf(options.depths, set.depth)}</td>
                    <td>{labelOf(options.recencies, set.recency)}</td>
                    <td>{set.createdByName || (set.createdById ? `User #${set.createdById}` : 'Unknown')}</td>
                    <td>{dateTimeLabel(set.updatedAt)}</td>
                    <td className="text-nowrap">
                      <button type="button" className="btn btn-sm btn-outline-brand me-1" data-edit={set.criteriaId} disabled={!may || Boolean(mode)} title={may ? undefined : 'Only its creator, a manager or an admin can change this set'} onClick={() => { setNote(''); setMode({ kind: 'edit', set }); }}>Edit</button>
                      <button type="button" className="btn btn-sm btn-outline-danger" data-delete={set.criteriaId} disabled={!may || Boolean(mode)} title={may ? undefined : 'Only its creator, a manager or an admin can delete this set'} onClick={() => { setNote(''); setMode({ kind: 'delete', set }); }}>Delete</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {list && list.data.length > 0 && <Pager result={list} rows={list.data} limit={limit} loading={false} rangeId="criteriaRange" onPrevious={() => setPage((p) => p - 1)} onNext={() => setPage((p) => p + 1)} />}
    </div>
  );
}
