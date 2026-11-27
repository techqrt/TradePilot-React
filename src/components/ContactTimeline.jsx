import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchContactTimeline } from '../api/timeline.js';
import { ACTION_CHANNEL, ACTION_OUTCOME, ACTION_PRIORITY, ACTION_STATUS, ACTION_TYPE, STATUS_PILL, dateTimeLabel, humanizeOrigin, pick, pillOf } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { NOTE_PREVIEW, NOTE_TYPE, SUGGESTION_PILL, SUGGESTION_STATE, TIMELINE_KINDS } from '../format/timeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import LoadingState from './LoadingState.jsx';
import StatusBadge from './StatusBadge.jsx';
import { Pager } from './listParts.jsx';

const LIMIT = 10;
const FIRST = { kind: '', sortOrder: 'desc', page: 1 };

const when = (iso) => dateTimeLabel(iso) || UNKNOWN;
const joined = (parts) => parts.filter(Boolean).join(' · ');
const followupLink = (id) => `/followup-detail?id=${id}`;

// The server's text, always rendered as text. Line breaks are kept.
function NoteText({ content }) {
  const [open, setOpen] = useState(false);
  const text = content || '';
  const long = text.length > NOTE_PREVIEW;
  if (!text) return <div className="timeline-text text-secondary">{UNKNOWN}</div>;
  return (
    <>
      <div className="timeline-text">{long && !open ? `${text.slice(0, NOTE_PREVIEW)}…` : text}</div>
      {long && <button type="button" className="btn btn-link btn-sm p-0 timeline-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show the whole note'}</button>}
    </>
  );
}

function NoteItem({ item }) {
  return (
    <>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <b>{item.parentNoteId ? 'Reply' : 'Note'} · {pick(NOTE_TYPE, item.noteType)}</b>
        <StatusBadge status={item.verificationStatus} />
      </div>
      <NoteText content={item.content} />
      <small>{joined([when(item.occurredAt), `by ${item.actorName || UNKNOWN}`])}</small>
    </>
  );
}

function ActionItem({ item }) {
  const type = pick(ACTION_TYPE, item.actionType);
  // The channel is said only when it adds something to the type ("Call · Call" would not).
  const channel = item.channel ? pick(ACTION_CHANNEL, item.channel) : '';
  const due = dateTimeLabel(item.dueAt);
  return (
    <>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <b><Link to={followupLink(item.id)}>{item.title || type}</Link></b>
        <span className={`pill ${pillOf(STATUS_PILL, item.status)}`}>{pick(ACTION_STATUS, item.status)}</span>
        {item.isOverdue === true && <span className="pill pill-red">Overdue</span>}
      </div>
      <div className="timeline-facts">
        {joined([
          type,
          channel && channel !== type && channel,
          `${pick(ACTION_PRIORITY, item.priority)} priority`,
          item.outcome && `Outcome: ${pick(ACTION_OUTCOME, item.outcome)}`,
          due && `Due ${due}`,
          item.assignedToName && `Assigned to ${item.assignedToName}`,
        ])}
      </div>
      <small>{joined([`${item.status === 'DONE' ? 'Finished' : 'Added'} ${when(item.occurredAt)}`, `${item.status === 'DONE' ? 'added by' : 'by'} ${item.actorName || UNKNOWN}`])}</small>
    </>
  );
}

function DecisionItem({ item }) {
  return (
    <>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <b>Suggestion: {item.title || UNKNOWN}</b>
        <span className={`pill ${pillOf(SUGGESTION_PILL, item.state)}`}>{pick(SUGGESTION_STATE, item.state)}</span>
      </div>
      <div className="timeline-facts">{joined([item.suggestionType && humanizeOrigin(item.suggestionType), item.decisionReason && `Reason: ${item.decisionReason}`])}</div>
      {item.acceptedActionId && <div className="timeline-facts"><Link to={followupLink(item.acceptedActionId)}>Open the follow-up it became</Link></div>}
      <small>{joined([`Decided ${when(item.occurredAt)}`, `by ${item.actorName || UNKNOWN}`])}</small>
    </>
  );
}

const ITEMS = { NOTE: NoteItem, ACTION: ActionItem, SUGGESTION_DECISION: DecisionItem };

function Item({ item }) {
  const Body = Object.hasOwn(ITEMS, item.kind) ? ITEMS[item.kind] : null;
  return (
    <li className="timeline-item" data-kind={item.kind} data-item-id={item.id}>
      {Body ? <Body item={item} /> : <><b>Unknown activity</b><small>{when(item.occurredAt)}</small></>}
    </li>
  );
}

// The contact page's history card, bound to GET notes-actions/timeline/get_all/. Read-only. Give it a key per contact, so another
// contact starts again with no filter on page 1.
export default function ContactTimeline({ contactId }) {
  const [query, setQuery] = useState(FIRST);
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);
  const { kind, sortOrder, page } = query;

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ loading: true, error: null, result: current.result }));
    fetchContactTimeline({ contactId, kind, sortOrder, page, limit: LIMIT }, { signal: controller.signal })
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        // The history got shorter and this page no longer exists: go back to the first one.
        if (error.status === 400 && error.fieldErrors?.page_num && page > 1) { setQuery((current) => ({ ...current, page: 1 })); return; }
        setState({ loading: false, error, result: null });
      });
    return () => controller.abort();
  }, [contactId, kind, sortOrder, page, reloadKey]);

  const { loading, error, result } = state;
  const rows = result?.data || [];
  // Any change of filter or order starts again from the first page.
  const change = (patch) => setQuery((current) => ({ ...current, page: 1, ...patch }));

  return (
    <div className="card p-3 mb-3 contact-timeline" id="contactTimeline">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <div className="panel-title">Engagement timeline</div>
          <p className="text-secondary small mb-0">Notes, follow-ups and suggestion decisions for this contact.</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <select className="form-select form-select-sm w-auto" id="timelineKind" aria-label="Show" value={kind} onChange={(event) => change({ kind: event.target.value })}>
            <option value="">All activity</option>
            {Object.entries(TIMELINE_KINDS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
          <select className="form-select form-select-sm w-auto" id="timelineOrder" aria-label="Order" value={sortOrder} onChange={(event) => change({ sortOrder: event.target.value })}>
            <option value="desc">Newest first</option>
            <option value="asc">Oldest first</option>
          </select>
        </div>
      </div>

      {error?.status === 404 && <p className="small text-secondary mt-3 mb-0" id="timelineGone">This history is not available: the contact was not found.</p>}
      {error && error.status !== 404 && (
        <div className="mt-3">
          <ApiErrorAlert error={error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-3" id="timelineRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      )}
      {!error && !result && <LoadingState label="Loading history…" />}
      {result && rows.length === 0 && <p className="small text-secondary mt-3 mb-0" id="timelineEmpty">{kind ? 'Nothing of this kind for this contact.' : 'No notes or follow-ups for this contact yet.'}</p>}
      {result && rows.length > 0 && (
        <div aria-busy={loading} style={{ opacity: loading ? 0.55 : 1 }}>
          <ol className="timeline list-unstyled mt-3 mb-0" id="timelineList">
            {rows.map((item) => <Item key={`${item.kind}-${item.id}`} item={item} />)}
          </ol>
          <div className="mx-n3 mb-n3">
            <Pager result={result} rows={rows} limit={LIMIT} loading={loading} rangeId="timelineRange" onPrevious={() => setQuery((current) => ({ ...current, page: current.page - 1 }))} onNext={() => setQuery((current) => ({ ...current, page: current.page + 1 }))} />
          </div>
        </div>
      )}
    </div>
  );
}
