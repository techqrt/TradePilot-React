import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { fetchContacts } from '../api/contacts.js';
import { fetchCompanyTimeline, fetchContactTimeline } from '../api/timeline.js';
import { useSession } from '../auth/session.js';
import { ACTION_CHANNEL, ACTION_OUTCOME, ACTION_PRIORITY, ACTION_STATUS, ACTION_TYPE, STATUS_PILL, closedByLabel, closedVerb, dateTimeLabel, humanizeOrigin, pick, pillOf } from '../format/action.js';
import { UNKNOWN } from '../format/company.js';
import { NOTE_TYPE, SUGGESTION_PILL, SUGGESTION_STATE, TIMELINE_KINDS, changedAt, replyLabel } from '../format/timeline.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import ContactNoteForm from './ContactNoteForm.jsx';
import LoadingState from './LoadingState.jsx';
import LongText from './LongText.jsx';
import NoteDeleteConfirm from './NoteDeleteConfirm.jsx';
import NoteThread from './NoteThread.jsx';
import StatusBadge from './StatusBadge.jsx';
import { Pager } from './listParts.jsx';

const LIMIT = 10;
const FIRST = { kind: '', sortOrder: 'desc', page: 1 };

const when = (iso) => dateTimeLabel(iso) || UNKNOWN;
const joined = (parts) => parts.filter(Boolean).join(' · ');
const followupLink = (id) => `/followup-detail?id=${id}`;

// The buttons are given only for the signed-in user's own notes; `editor` replaces the text while it is open, `confirm` sits under it.
function NoteItem({ item, editButton, deleteButton, replyButton, replyForm, editor, confirm, updated }) {
  const changed = changedAt(item);
  const replies = replyLabel(item.replyCount);
  return (
    <>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <b>{item.parentNoteId ? 'Reply' : 'Note'} · {pick(NOTE_TYPE, item.noteType)}</b>
        <StatusBadge status={item.verificationStatus} />
        {!editor && !confirm && editButton}
        {!editor && !confirm && deleteButton}
        {!editor && !confirm && replyButton}
      </div>
      {editor || <LongText content={item.content} what="note" textClass="timeline-text" buttonClass="timeline-more" />}
      {confirm}
      <small>
        {joined([when(item.occurredAt), `by ${item.actorName || UNKNOWN}`])}
        {changed && <span className="note-changed"> · updated {when(changed)}</span>}
        {replies && <span className="note-replies"> · {replies}</span>}
      </small>
      {updated && !editor && <div className="small text-success fw-bold note-updated" role="status">Note updated.</div>}
      {!item.parentNoteId && Number.isInteger(item.replyCount) && item.replyCount > 0 && <NoteThread key={`${item.id}-${item.replyCount}`} noteId={item.id} count={item.replyCount} />}
      {replyForm}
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
      <small>{joined([`${item.status === 'DONE' ? 'Finished' : 'Added'} ${when(item.occurredAt)}`, `${item.status === 'DONE' ? 'added by' : 'by'} ${item.actorName || UNKNOWN}`, closedByLabel(item) !== null && `${closedVerb(item.status).toLowerCase()} by ${closedByLabel(item)}`])}</small>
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

// On the company's history each item says which contact it is about (a deleted contact keeps its name; its page then says not found).
function About({ item }) {
  return (
    <div className="timeline-about small text-secondary" data-about={item.contactId ?? 'company'}>
      {item.contactId ? <>About <Link to={`/contact-detail?id=${item.contactId}`}>{item.contactName || `Contact #${item.contactId}`}</Link></> : 'About the company (no contact)'}
    </div>
  );
}

function Item({ item, showContact, ...noteProps }) {
  const Body = Object.hasOwn(ITEMS, item.kind) ? ITEMS[item.kind] : null;
  return (
    <li className="timeline-item" data-kind={item.kind} data-item-id={item.id}>
      {showContact && <About item={item} />}
      {Body ? <Body item={item} {...(item.kind === 'NOTE' ? noteProps : {})} /> : <><b>Unknown activity</b><small>{when(item.occurredAt)}</small></>}
    </li>
  );
}

// The history card, bound to GET notes-actions/timeline/get_all/. On the contact page (scope "contact"): that contact's history, with
// "Add note" (note/create) and "Edit" and "Delete" on the signed-in user's own notes (note/update, note/delete; the server allows only the
// author). On the company page (scope "company", `CompanyTimeline`): every contact's items and the company's own, each saying which
// contact it is about, with the same Add note (about the company, or one of its contacts chosen under "About"), Edit and Delete.
// Give it a key per contact or company, so another one starts again with no filter on page 1.
export default function ContactTimeline({ contactId, companyId, scope = 'contact' }) {
  const company = scope === 'company';
  // The company's contacts for "About" in Add note (company history only): undefined = not asked, null = loading, false = failed.
  const [people, setPeople] = useState(undefined);
  const [query, setQuery] = useState(FIRST);
  const [state, setState] = useState({ loading: true, error: null, result: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [writing, setWriting] = useState(false);
  const [added, setAdded] = useState(false);
  const { user } = useSession();
  // The note being edited or deleted, and the last change made. While one is open the filters and pages are held, so typed text
  // is not lost and a confirmation cannot move away from its note.
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [replying, setReplying] = useState(null); // the top-level note being answered
  const [updatedId, setUpdatedId] = useState(null);
  const [deleted, setDeleted] = useState(false);
  const held = editing !== null || deleting !== null || replying !== null;
  const clearNotices = () => { setAdded(false); setUpdatedId(null); setDeleted(false); setReplied(false); };
  const [replied, setReplied] = useState(false);
  const { kind, sortOrder, page } = query;

  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ loading: true, error: null, result: current.result }));
    const read = company ? fetchCompanyTimeline({ companyId, kind, sortOrder, page, limit: LIMIT }, { signal: controller.signal })
      : fetchContactTimeline({ contactId, kind, sortOrder, page, limit: LIMIT }, { signal: controller.signal });
    read
      .then((result) => setState({ loading: false, error: null, result }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        // The history got shorter and this page no longer exists: go back to the first one.
        if (error.status === 400 && error.fieldErrors?.page_num && page > 1) { setQuery((current) => ({ ...current, page: 1 })); return; }
        setState({ loading: false, error, result: null });
      });
    return () => controller.abort();
  }, [company, companyId, contactId, kind, sortOrder, page, reloadKey]);

  // The first 100 contacts of the company, by name, read once when Add note is first opened on the company's history. Not aborted: the
  // card is keyed per company, and a ref (kept through StrictMode's second effect run) makes it one request.
  const askedPeople = useRef(false);
  useEffect(() => {
    if (!company || !writing || askedPeople.current) return;
    askedPeople.current = true;
    setPeople(null);
    fetchContacts({ companyId, limit: 100, sortBy: 'fullName', sortOrder: 'asc' })
      .then((page) => setPeople(Array.isArray(page?.data) ? page.data : false))
      .catch(() => setPeople(false));
  }, [company, writing, companyId]);

  const { loading, error, result } = state;
  const rows = result?.data || [];
  // Any change of filter or order starts again from the first page.
  const change = (patch) => { clearNotices(); setQuery((current) => ({ ...current, page: 1, ...patch })); };
  const turn = (step) => { clearNotices(); setQuery((current) => ({ ...current, page: current.page + step })); };
  // The server answers with the note; its place in the history does not change, so only that entry is replaced.
  const onUpdated = (note) => {
    setState((current) => (current.result ? {
      ...current,
      result: { ...current.result, data: current.result.data.map((row) => (row.kind === 'NOTE' && row.id === note.noteId ? { ...row, noteType: note.noteType, content: note.content, verificationStatus: note.verificationStatus, updatedAt: note.updatedAt, replyCount: note.replyCount } : row)) },
    } : current));
    setEditing(null);
    setUpdatedId(note.noteId);
  };
  const reload = () => { setEditing(null); setDeleting(null); setReplying(null); clearNotices(); setReloadKey((key) => key + 1); };
  // The history is read again: the page and filters stay, and a page that no longer exists falls back to the first.
  const onDeleted = () => { reload(); setDeleted(true); };
  // Any signed-in person may reply to a top-level note (a reply to a reply is refused by the server); only the author edits or deletes.
  const noteProps = (item) => {
    if (item.kind !== 'NOTE') return {};
    const reply = item.parentNoteId ? {} : {
      replyButton: <button type="button" className="btn btn-link btn-sm p-0 note-edit" data-reply-note={item.id} aria-label="Reply to this note" disabled={writing || held || loading} onClick={() => { clearNotices(); setReplying(item.id); }}>Reply</button>,
      replyForm: replying === item.id ? <ContactNoteForm companyId={companyId ?? item.companyId} parent={item} onSaved={onReplied} onCancel={() => setReplying(null)} onReload={reload} /> : null,
    };
    if (!user?.userId || item.actorId !== user.userId) return reply;
    return {
      ...reply,
      updated: updatedId === item.id,
      editButton: <button type="button" className="btn btn-link btn-sm p-0 note-edit" data-edit-note={item.id} aria-label="Edit this note" disabled={writing || held || loading} onClick={() => { clearNotices(); setEditing(item.id); }}>Edit</button>,
      deleteButton: <button type="button" className="btn btn-link btn-sm p-0 note-edit text-danger" data-delete-note={item.id} aria-label="Delete this note" disabled={writing || held || loading} onClick={() => { clearNotices(); setDeleting(item.id); }}>Delete</button>,
      editor: editing === item.id ? <ContactNoteForm note={item} onSaved={onUpdated} onCancel={() => setEditing(null)} onReload={reload} /> : null,
      confirm: deleting === item.id ? <NoteDeleteConfirm noteId={item.id} onDeleted={onDeleted} onKeep={() => setDeleting(null)} onReload={reload} /> : null,
    };
  };
  // A reply is read back with the history (the parent's count and the reply's own entry); the page and filters stay.
  const onReplied = () => { setReplying(null); setEditing(null); setDeleting(null); setAdded(false); setUpdatedId(null); setDeleted(false); setReplied(true); setReloadKey((key) => key + 1); };
  // A new note is shown where it can be seen: all activity, newest first, page 1, read again from the server.
  const onSaved = () => { setWriting(false); clearNotices(); setAdded(true); setQuery(FIRST); setReloadKey((key) => key + 1); };

  return (
    <div className="card p-3 mb-3 contact-timeline" id={company ? 'companyTimeline' : 'contactTimeline'}>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>
          <div className="panel-title">{company ? 'Company timeline' : 'Engagement timeline'}</div>
          <p className="text-secondary small mb-0">{company ? 'Notes, follow-ups and suggestion decisions for this company and all its contacts, including people who were removed.' : 'Notes, follow-ups and suggestion decisions for this contact.'}</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          {error?.status !== 404 && <button type="button" className="btn btn-sm btn-outline-brand" id="timelineAddNote" disabled={writing || held} onClick={() => { clearNotices(); setWriting(true); }}>Add note</button>}
          <select className="form-select form-select-sm w-auto" id="timelineKind" aria-label="Show" disabled={held} value={kind} onChange={(event) => change({ kind: event.target.value })}>
            <option value="">All activity</option>
            {Object.entries(TIMELINE_KINDS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
          <select className="form-select form-select-sm w-auto" id="timelineOrder" aria-label="Order" disabled={held} value={sortOrder} onChange={(event) => change({ sortOrder: event.target.value })}>
            <option value="desc">Newest first</option>
            <option value="asc">Oldest first</option>
          </select>
        </div>
      </div>

      {writing && <ContactNoteForm companyId={companyId} contactId={company ? undefined : contactId} contacts={company ? people : undefined} onSaved={onSaved} onCancel={() => setWriting(false)} />}
      {added && <div className="alert alert-success small mt-3 mb-0" role="status" id="noteAddedNote">Note added.</div>}
      {deleted && <div className="alert alert-success small mt-3 mb-0" role="status" id="noteDeletedNote">Note deleted.</div>}
      {replied && <div className="alert alert-success small mt-3 mb-0" role="status" id="noteRepliedNote">Reply added.</div>}

      {error?.status === 404 && <p className="small text-secondary mt-3 mb-0" id="timelineGone">This history is not available: the {company ? 'company' : 'contact'} was not found.</p>}
      {error && error.status !== 404 && (
        <div className="mt-3">
          <ApiErrorAlert error={error} />
          <button type="button" className="btn btn-sm btn-outline-brand mt-3" id="timelineRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </div>
      )}
      {!error && !result && <LoadingState label="Loading history…" />}
      {result && rows.length === 0 && <p className="small text-secondary mt-3 mb-0" id="timelineEmpty">{kind ? `Nothing of this kind for this ${company ? 'company' : 'contact'}.` : `No notes or follow-ups for this ${company ? 'company' : 'contact'} yet.`}</p>}
      {result && rows.length > 0 && (
        <div aria-busy={loading} style={{ opacity: loading ? 0.55 : 1 }}>
          <ol className="timeline list-unstyled mt-3 mb-0" id="timelineList">
            {rows.map((item) => <Item key={`${item.kind}-${item.id}`} item={item} showContact={company} {...noteProps(item)} />)}
          </ol>
          <div className="mx-n3 mb-n3">
            <Pager result={result} rows={rows} limit={LIMIT} loading={loading || held} rangeId="timelineRange" onPrevious={() => turn(-1)} onNext={() => turn(1)} />
          </div>
        </div>
      )}
    </div>
  );
}
