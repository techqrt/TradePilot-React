import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { FOLLOWUPS_CHANGED } from '../api/actions.js';
import { fetchEngagement } from '../api/engagement.js';
import { UNKNOWN } from '../format/company.js';
import { ENGAGEMENT_GROUPS, engagementText, hasEngagement } from '../format/engagement.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import LongText from './LongText.jsx';

const VALID_ID = /^[1-9]\d{0,14}$/;
const many = (count, word) => (count === 1 ? `a ${word}` : `${count.toLocaleString()} ${word}s`);

// Where a value came from. One follow-up can be opened; several are only counted. Notes have no page of their own.
function Source({ actions = [], notes = [] }) {
  if (actions.length === 0 && notes.length === 0) return null;
  return (
    <div className="engagement-source">
      {actions.length === 1 && <Link to={`/followup-detail?id=${actions[0]}`}>View follow-up</Link>}
      {actions.length > 1 && `From ${many(actions.length, 'follow-up')}`}
      {actions.length > 0 && notes.length > 0 && ' · '}
      {notes.length > 0 && `From ${many(notes.length, 'note')}`}
    </div>
  );
}

function Row({ name, label, kind, field }) {
  const text = engagementText(kind, field?.value);
  const prose = kind === 'text' && text !== UNKNOWN; // written text reads better under its label, aligned left
  return (
    <div className={`engagement-row${prose ? ' engagement-row-text' : ''}`} data-engagement={name}>
      <dt>{label}</dt>
      <dd>
        {prose
          ? <LongText content={text} what="note" textClass="engagement-value engagement-text" buttonClass="engagement-more" />
          : <div className={`engagement-value${text === UNKNOWN ? ' text-secondary fw-normal' : ''}`}>{text}</div>}
        <Source actions={field?.sourceActionIds} notes={field?.sourceNoteIds} />
      </dd>
    </div>
  );
}

// The company page's engagement summary, bound to GET notes-actions/engagement/get/. Read-only: the server works it out from the
// company's follow-ups and notes.
export default function CompanyEngagementCard() {
  const [params] = useSearchParams();
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [state, setState] = useState({ id, error: null, summary: null });
  const [reloadKey, setReloadKey] = useState(0);

  // A follow-up created on this page (an accepted suggestion) can change the summary.
  useEffect(() => {
    const reload = () => setReloadKey((key) => key + 1);
    window.addEventListener(FOLLOWUPS_CHANGED, reload);
    return () => window.removeEventListener(FOLLOWUPS_CHANGED, reload);
  }, []);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setState({ id, error: null, summary: null });
    fetchEngagement(id, { signal: controller.signal })
      .then((summary) => setState({ id, error: null, summary }))
      .catch((error) => { if (!axios.isCancel(error)) setState({ id, error, summary: null }); });
    return () => controller.abort();
  }, [id, reloadKey]);

  if (!id) return null;
  // Never show another company's summary while this one is on its way.
  const { error, summary } = state.id === id ? state : { error: null, summary: null };
  const fields = summary?.fields;

  return (
    <div className="card p-3 mb-3" id="companyEngagement">
      <div className="eyebrow">SALES ACTIVITY</div>
      <div className="panel-title">Engagement summary</div>
      <p className="text-secondary small mb-0">Worked out by the server from this company’s follow-ups and notes. It cannot be edited, and the company profile below does not hold these values.</p>

      {error?.status === 404 && <p className="small text-secondary mt-3 mb-0">This company was not found.</p>}
      {error && error.status !== 404 && (
        <div className="mt-3">
          <ApiErrorAlert error={error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-3" id="engagementRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      )}
      {!error && !summary && <LoadingState label="Loading engagement…" />}
      {summary && !fields && <p className="small text-secondary mt-3 mb-0">{UNKNOWN}</p>}
      {fields && !hasEngagement(fields) && <p className="small text-secondary mt-3 mb-0" id="engagementEmpty">No outreach, meeting, next step or note has been recorded for this company yet.</p>}
      {fields && hasEngagement(fields) && (
        <div className="row g-3 mt-0">
          {ENGAGEMENT_GROUPS.map(([group, rows]) => (
            <section className="col-xl-4 col-md-6" key={group} data-engagement-group={group} aria-label={group}>
              <h2 className="profile-group-title mb-2">{group}</h2>
              <dl className="mb-0">
                {rows.map(([name, label, kind]) => <Row key={`${id}-${name}`} name={name} label={label} kind={kind} field={fields[name]} />)}
              </dl>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
