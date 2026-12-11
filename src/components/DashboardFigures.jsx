import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchDashboard } from '../api/dashboard.js';
import { UNKNOWN, dateLabel, market } from '../format/company.js';
import { enumLabel } from '../format/profile.js';
import { STAGES, TIER_LABEL, TIER_PILL, money } from '../format/pipeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';

const TOP = 5;
const whole = (value) => (Number.isInteger(value) && value >= 0 ? value.toLocaleString() : UNKNOWN);
const percent = (value) => (typeof value === 'number' && Number.isFinite(value) ? `${value}%` : UNKNOWN);

function Tile({ name, label, value, children }) {
  return (
    <div className="col-xl-3 col-md-6">
      <div className="card metric-card p-3 h-100" data-figure={name}>
        <div className="metric-label">{label}</div>
        <div className="metric-number">{value}</div>
        <div className="metric-note">{children}</div>
      </div>
    </div>
  );
}

function Score({ row }) {
  return (
    <>
      <b>{Number.isFinite(row.score) ? row.score : UNKNOWN}</b>
      {TIER_LABEL[row.priorityTier] && <span className={`pill ms-1 ${TIER_PILL[row.priorityTier]}`}>{TIER_LABEL[row.priorityTier]}</span>}
    </>
  );
}

const name = (row) => row.displayName || `Company #${row.companyId}`;

// New prospects by lead source (prospectsBySource, since 2026-12-10): every choice in the dictionary's order, zeros included, plus the ones
// with no lead source. Bars are drawn against the total of the period; the counts are the server's.
function SourceBars({ block }) {
  const rows = Array.isArray(block?.bySource) ? block.bySource : null;
  const total = Number.isInteger(block?.total) ? block.total : null;
  if (!rows) return <p className="small text-secondary mb-0" id="dashboardSourcesUnknown">Not available from the server.</p>;
  const all = [...rows.map((row) => ({ key: row.value, label: enumLabel(row.value), count: row.count })), { key: 'NOT_SET', label: 'Not set', count: block.notSet }];
  return (
    <div id="dashboardSourceBars">
      {all.map((row) => {
        const share = total && Number.isInteger(row.count) ? Math.round((row.count / total) * 100) : null;
        return (
          <div key={row.key} className="source-bar-row" data-source={row.key}>
            <div className="d-flex justify-content-between small"><span>{row.label}</span><span><b>{whole(row.count)}</b>{share !== null && <span className="text-secondary"> · {share}%</span>}</span></div>
            <div className="source-bar-track" aria-hidden="true"><div className={`source-bar-fill${row.key === 'NOT_SET' ? ' source-bar-unset' : ''}`} style={{ width: `${share || 0}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

// Prospect, pipeline and score figures, bound to GET companies/dashboard/get/. Unknown figures read "Unknown" (never 0); a high-intent count
// the server cannot work out (no HIGH threshold in the active setup) says so.
export default function DashboardFigures({ reloadKey }) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchDashboard({ top: TOP }, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: null }); })
      .catch((error) => { if (!axios.isCancel(error) && !controller.signal.aborted) setState({ loading: false, data: null, error }); });
    return () => controller.abort();
  }, [reloadKey]);

  const { loading, data, error } = state;
  if (loading && !data) return <div className="mb-3" id="dashboardFigures" aria-busy="true"><LoadingState label="Loading pipeline figures…" /></div>;
  if (error) return <div className="mb-3" id="dashboardFigures"><p className="small text-secondary mb-0" id="dashboardFiguresFailed">The pipeline figures could not be loaded.</p><ApiErrorAlert error={error} /></div>;
  if (!data) return null;

  const { prospects, highIntent, pipeline } = data;
  const open = pipeline?.open;
  const stages = Array.isArray(pipeline?.stages) ? pipeline.stages : [];
  const priority = Array.isArray(data.priorityAccounts) ? data.priorityAccounts : [];
  const recent = Array.isArray(data.recentProspects) ? data.recentProspects : [];
  const change = prospects?.changePercent;

  return (
    <div id="dashboardFigures" aria-busy={loading}>
      <div className="row g-3 mb-3">
        <Tile name="prospects" label="Total prospects" value={whole(prospects?.total)}>
          {typeof change === 'number' ? `${change > 0 ? '+' : ''}${change}% since the start of this month (${whole(prospects?.atStartOfMonth)} then)` : 'No change figure: there were none at the start of this month.'}
        </Tile>
        <Tile name="highIntent" label="High-score buyers" value={Number.isInteger(highIntent?.count) ? highIntent.count.toLocaleString() : 'Not set up'}>
          {Number.isInteger(highIntent?.count)
            ? `Current score ${highIntent.threshold} or more${typeof highIntent.shareOfProspects === 'number' ? ` · ${percent(highIntent.shareOfProspects)} of prospects` : ''}`
            : 'Needs an active scoring setup with a High level.'}
        </Tile>
        <Tile name="pipeline" label="Open pipeline value" value={open && open.totalValue !== null ? money(open.totalValue, data.currency) : UNKNOWN}>
          {open ? `${whole(open.count)} open · weighted ${open.weightedValue !== null ? money(open.weightedValue, data.currency) : UNKNOWN} · ${whole(open.countWithValue)} with a value` : UNKNOWN}
        </Tile>
        <Tile name="trade" label="Trade records" value="No data">
          The server holds no trade records yet.
        </Tile>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-xl-8">
          <div className="card p-3 h-100" id="dashboardStages">
            <div className="panel-title">Pipeline by stage</div>
            <div className="text-secondary small mb-2">Open means every stage except Won and Lost. <Link to="/pipeline">Open the board</Link></div>
            <div className="table-responsive">
              <table className="table table-sm mb-0">
                <thead><tr><th>Stage</th><th className="text-end">Companies</th><th className="text-end">Value</th><th className="text-end">Weighted</th></tr></thead>
                <tbody>
                  {STAGES.map((stage) => {
                    const group = stages.find((item) => item.stage === stage);
                    return (
                      <tr key={stage} data-stage={stage}>
                        <td>{stage}</td>
                        <td className="text-end">{whole(group?.count)}</td>
                        <td className="text-end">{group && group.totalValue !== null ? money(group.totalValue, data.currency) : UNKNOWN}</td>
                        <td className="text-end">{group && group.weightedValue !== null ? money(group.weightedValue, data.currency) : UNKNOWN}</td>
                      </tr>
                    );
                  })}
                  <tr data-stage="NONE"><td>No stage yet</td><td className="text-end">{whole(pipeline?.noStage?.count)}</td><td className="text-end">{UNKNOWN}</td><td className="text-end">{UNKNOWN}</td></tr>
                  {pipeline?.unrecognised?.count > 0 && <tr data-stage="UNRECOGNISED"><td>Stage not recognised</td><td className="text-end">{whole(pipeline.unrecognised.count)}</td><td className="text-end">{UNKNOWN}</td><td className="text-end">{UNKNOWN}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div className="col-xl-4">
          <div className="card p-3 h-100" id="dashboardPriority">
            <div className="panel-title">Priority accounts</div>
            <div className="text-secondary small mb-2">Highest current scores. Companies with no score are left out.</div>
            {priority.length === 0 && <p className="small text-secondary mb-0" id="dashboardPriorityEmpty">No company has a score yet.</p>}
            <div className="list-group list-group-flush">
              {priority.map((row) => (
                <div key={row.companyId} className="list-group-item px-0 py-2 d-flex gap-2 justify-content-between" data-priority={row.companyId}>
                  <span className="text-break"><Link to={`/company?id=${row.companyId}`}><b>{name(row)}</b></Link><small className="d-block text-secondary">{market(row.countryCode)}{row.stage ? ` · ${row.stage}` : ''}</small></span>
                  <span className="text-nowrap"><Score row={row} /></span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="card p-3 mb-4" id="dashboardSources">
        <div className="panel-title">Prospects by source</div>
        <div className="text-secondary small mb-3">
          {Number.isInteger(data.prospectsBySource?.days)
            ? `Companies added in the last ${data.prospectsBySource.days} days${data.prospectsBySource.since ? ` (since ${dateLabel(data.prospectsBySource.since)})` : ''}: ${whole(data.prospectsBySource.total)}. The source is the Lead Source on each company's profile; an import sets Import when the file has none.`
            : 'Companies added recently, by lead source.'}
        </div>
        <SourceBars block={data.prospectsBySource} />
      </div>

      <div className="card p-0 overflow-hidden mb-4" id="dashboardRecent">
        <div className="p-3"><div className="panel-title">Recent prospects</div><div className="text-secondary small">The last {TOP} companies added, with stage and score. <Link to="/prospects">Open the list</Link></div></div>
        {recent.length === 0 ? <p className="small text-secondary px-3 pb-3 mb-0">No companies yet.</p> : (
          <div className="table-responsive">
            <table className="table table-hover mb-0">
              <thead><tr><th>Company</th><th>Market</th><th>Owner</th><th>Stage</th><th>Score</th></tr></thead>
              <tbody>
                {recent.map((row) => (
                  <tr key={row.companyId} data-recent={row.companyId}>
                    <td className="text-break"><Link to={`/company?id=${row.companyId}`}><b>{name(row)}</b></Link></td>
                    <td>{market(row.countryCode)}</td>
                    <td>{row.ownerName || 'Unassigned'}</td>
                    <td>{row.stage || 'No stage yet'}</td>
                    <td>{Number.isFinite(row.score) ? <Score row={row} /> : 'Not scored'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
