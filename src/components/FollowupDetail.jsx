import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { announceFollowupsChanged, fetchAction } from '../api/actions.js';
import { canChangeStatus } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import {
  ACTION_CHANNEL, ACTION_OUTCOME, ACTION_PRIORITY, ACTION_SENTIMENT, ACTION_STATUS, ACTION_TYPE, PRIORITY_PILL, STATUS_PILL,
  assigneeLabel, closedByLabel, closedVerb, dateTimeLabel, humanizeOrigin, moneyLabel, pick, pillOf,
} from '../format/action.js';
import { UNKNOWN, dateLabel } from '../format/company.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';
import FollowupDeleteConfirm from './FollowupDeleteConfirm.jsx';
import FollowupEditForm from './FollowupEditForm.jsx';
import FollowupNotes from './FollowupNotes.jsx';
import FollowupSendConfirm from './FollowupSendConfirm.jsx';
import FollowupStatusForm from './FollowupStatusForm.jsx';
import LoadingState from './LoadingState.jsx';

// action_id must be a positive integer. The digit cap keeps it exact as a JavaScript number.
const VALID_ID = /^[1-9]\d{0,14}$/;

function Detail({ label, children }) {
  return <div><span>{label}</span><b style={{ overflowWrap: 'anywhere' }}>{children}</b></div>;
}

// One follow-up, bound to GET notes-actions/action/get/. Read-only: changing the status or the content is a later endpoint, so the
// button for it is disabled and says so. Every string comes from the server and is rendered as TEXT (a message keeps its line breaks).
export default function FollowupDetail() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const raw = params.get('id');
  const id = VALID_ID.test(raw || '') ? raw : null;
  const [state, setState] = useState({ loading: Boolean(id), error: null, action: null });
  const [reloadKey, setReloadKey] = useState(0);
  const { user } = useSession();
  const [changing, setChanging] = useState(false);
  const [changed, setChanged] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentNote, setSentNote] = useState(false);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setState({ loading: true, error: null, action: null });
    setChanging(false);
    setChanged(false);
    setEditing(false);
    setUpdated(false);
    setDeleting(false);
    setSending(false);
    setSentNote(false);
    fetchAction(id, { signal: controller.signal })
      .then((action) => setState({ loading: false, error: null, action }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        setState({ loading: false, error, action: null });
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  const back = <Link className="btn btn-sm btn-outline-brand" to="/followups">Back to follow-ups</Link>;

  if (!id) {
    return (
      <div className="card p-4 mb-3" id="followupNotice">
        <p className="mb-3">{raw ? 'That is not a valid follow-up link.' : 'No follow-up selected.'} Open a follow-up from the list.</p>
        <div>{back}</div>
      </div>
    );
  }
  if (state.loading) return <LoadingState label="Loading follow-up…" />;
  if (state.error?.status === 404) {
    return (
      <div className="card p-4 mb-3" id="followupNotice">
        <p className="mb-3">This follow-up was not found. It may have been deactivated or the link may be wrong.</p>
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

  const a = state.action;
  const mayChange = canChangeStatus(user, a);
  const deleteTitle = !user?.userId ? 'Loading your profile…' : mayChange ? 'Delete this follow-up' : 'Only the creator, the assignee, a manager or an admin can delete it.';
  const editTitle = !user?.userId ? 'Loading your profile…' : mayChange ? 'Edit this follow-up' : 'Only the creator, the assignee, a manager or an admin can edit it.';
  const changeTitle = !user?.userId ? 'Loading your profile…' : mayChange ? 'Move this follow-up to another status' : 'Only the creator, the assignee, a manager or an admin can change its status.';
  const due = dateTimeLabel(a.dueAt);
  const done = dateTimeLabel(a.completedAt);
  // "Send email" exists only for an open or in-progress EMAIL follow-up; the server checks every rule again.
  const sendable = a.channel === 'EMAIL' && (a.status === 'OPEN' || a.status === 'IN_PROGRESS');
  const sendTitle = !user?.userId ? 'Loading your profile…' : !mayChange ? 'Only the creator, the assignee, a manager or an admin can send it.'
    : !a.contactId ? 'Choose a contact first.' : !a.subject || !a.message ? 'Write a subject and a message first.' : 'Email this follow-up to the contact';
  const mayStartSend = mayChange && Boolean(a.contactId) && Boolean(a.subject) && Boolean(a.message);
  const busyAny = changing || editing || deleting || sending;
  const hasQuotation = a.actionType === 'SEND_QUOTATION' || a.quotationValue !== null || a.quotationCurrency !== null;
  const hasOutcome = a.status === 'DONE' || a.outcome || a.responseSentiment || a.outcomeNote;
  return (
    <>
      <div className="profile-hero card" id="followupHeader">
        <div>
          <div className="eyebrow">FOLLOW-UP · {pick(ACTION_TYPE, a.actionType).toUpperCase()}</div>
          <h1 className="mb-2">{a.title || UNKNOWN}</h1>
          <p className="mb-2 text-secondary">
            {a.companyId ? <Link to={`/company?id=${a.companyId}`}>{a.companyName || UNKNOWN}</Link> : UNKNOWN}
            {' · '}
            {a.contactId ? <Link to={`/contact-detail?id=${a.contactId}`}>{a.contactName || UNKNOWN}</Link> : <span>Not linked to a contact</span>}
          </p>
          <div>
            <span className={`pill ${pillOf(STATUS_PILL, a.status)}`} id="followupStatus">{pick(ACTION_STATUS, a.status)}</span>
            <span className={`pill ${pillOf(PRIORITY_PILL, a.priority)} ms-1`}>{pick(ACTION_PRIORITY, a.priority)} priority</span>
            {a.isOverdue === true && <span className="pill pill-red ms-1" id="followupOverdue">Overdue</span>}
          </div>
        </div>
        <div className="profile-actions">
          {sendable && <button type="button" className="btn btn-brand text-white" id="followupSend" disabled={!mayStartSend || busyAny} title={sendTitle} onClick={() => { setChanged(false); setUpdated(false); setSentNote(false); setSending(true); }}>Send email</button>}
          <button type="button" className="btn btn-brand text-white" id="followupChangeStatus" disabled={!mayChange || busyAny} title={changeTitle} onClick={() => { setChanged(false); setUpdated(false); setEditing(false); setDeleting(false); setChanging(true); }}>Change status</button>
          <button type="button" className="btn btn-outline-brand" id="followupEdit" disabled={!mayChange || busyAny} title={editTitle} onClick={() => { setChanged(false); setUpdated(false); setChanging(false); setDeleting(false); setEditing(true); }}>Edit</button>
          <button type="button" className="btn btn-outline-danger" id="followupDelete" disabled={!mayChange || busyAny} title={deleteTitle} onClick={() => { setChanged(false); setUpdated(false); setChanging(false); setEditing(false); setDeleting(true); }}>Delete</button>
        </div>
      </div>

      {sentNote && <div className="alert alert-success small mt-3 mb-0" role="status" id="followupSentNote">Email sent to {a.contactName || 'the contact'}. The follow-up is now Done, waiting for a reply.</div>}
      {sending && (
        <FollowupSendConfirm
          action={a}
          onCancel={() => setSending(false)}
          onReload={() => setReloadKey((key) => key + 1)}
          onSent={(saved) => { setState({ loading: false, error: null, action: saved }); setSending(false); setSentNote(true); announceFollowupsChanged(); }}
        />
      )}
      {changed && <div className="alert alert-success small mt-3 mb-0" role="status" id="followupStatusChanged">Status changed to {pick(ACTION_STATUS, a.status)}.</div>}
      {deleting && (
        <FollowupDeleteConfirm
          action={a}
          onCancel={() => setDeleting(false)}
          onDeleted={() => { announceFollowupsChanged(); navigate('/followups', { state: { deleted: true } }); }}
        />
      )}
      {updated && <div className="alert alert-success small mt-3 mb-0" role="status" id="followupUpdatedNote">Follow-up updated.</div>}
      {editing && (
        <FollowupEditForm
          action={a}
          onCancel={() => setEditing(false)}
          onReload={() => setReloadKey((key) => key + 1)}
          onSaved={(saved) => { setState({ loading: false, error: null, action: saved }); setEditing(false); setUpdated(true); announceFollowupsChanged(); }}
        />
      )}
      {changing && (
        <FollowupStatusForm
          action={a}
          onCancel={() => setChanging(false)}
          onReload={() => setReloadKey((key) => key + 1)}
          onSaved={(saved) => { setState({ loading: false, error: null, action: saved }); setChanging(false); setChanged(true); announceFollowupsChanged(); }}
        />
      )}
      <div className="row g-3 mt-0 mb-3">
        <div className="col-lg-4">
          <div className="card p-3 h-100" id="followupSchedule">
            <div className="panel-title">Schedule</div>
            <div className="detail-list">
              <Detail label="Due">{due || 'No due date'}</Detail>
              <Detail label="Completed">{done || (a.status === 'DONE' ? UNKNOWN : 'Not done')}</Detail>
              {a.sentAt && <Detail label="Sent by email">{dateTimeLabel(a.sentAt) || UNKNOWN}</Detail>}
              {closedByLabel(a) !== null && <Detail label={`${closedVerb(a.status)} by`}>{closedByLabel(a)}</Detail>}
              <Detail label="Assigned to">{assigneeLabel(a)}</Detail>
              <Detail label="Priority">{pick(ACTION_PRIORITY, a.priority)}</Detail>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card p-3 h-100" id="followupWho">
            <div className="panel-title">Who and how</div>
            <div className="detail-list">
              <Detail label="Company">{a.companyId ? <Link to={`/company?id=${a.companyId}`}>{a.companyName || UNKNOWN}</Link> : UNKNOWN}</Detail>
              <Detail label="Contact">{a.contactId ? <Link to={`/contact-detail?id=${a.contactId}`}>{a.contactName || UNKNOWN}</Link> : 'Not linked'}</Detail>
              <Detail label="Type">{pick(ACTION_TYPE, a.actionType)}</Detail>
              <Detail label="Channel">{a.channel ? pick(ACTION_CHANNEL, a.channel) : 'None'}</Detail>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card p-3 h-100" id="followupRecord">
            <div className="panel-title">Record</div>
            <div className="detail-list">
              <Detail label="Created by">{a.createdByName || (a.createdById ? `User #${a.createdById}` : UNKNOWN)}</Detail>
              <Detail label="Origin">{humanizeOrigin(a.origin)}</Detail>
              {a.sourceSuggestionId && <Detail label="From suggestion">{`Suggestion #${a.sourceSuggestionId}`}</Detail>}
              <Detail label="Added">{dateLabel(a.createdAt)}</Detail>
              <Detail label="Last updated">{dateLabel(a.updatedAt)}</Detail>
            </div>
          </div>
        </div>
      </div>

      <div className="row g-3 mb-3">
        <div className={hasQuotation || hasOutcome ? 'col-lg-6' : 'col-12'}>
          <div className="card p-3 h-100" id="followupMessage">
            <div className="panel-title">Message</div>
            {a.subject || a.message ? (
              <>
                {a.subject && <p className="mt-2 mb-1"><b>Subject:</b> {a.subject}</p>}
                {a.message && <p className="mb-0 mt-2" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{a.message}</p>}
              </>
            ) : <p className="small text-secondary mt-2 mb-0">No message was drafted.</p>}
            <p className="small text-secondary mt-3 mb-0">An email follow-up can be sent from here with "Send email". For every other channel the message is only a stored draft that a person sends elsewhere.</p>
          </div>
        </div>
        {(hasQuotation || hasOutcome) && (
          <div className="col-lg-6">
            {hasOutcome && (
              <div className={`card p-3${hasQuotation ? ' mb-3' : ' h-100'}`} id="followupOutcome">
                <div className="panel-title">Outcome</div>
                <div className="detail-list">
                  <Detail label="Outcome">{a.outcome ? pick(ACTION_OUTCOME, a.outcome) : 'None yet'}</Detail>
                  <Detail label="Their response">{a.responseSentiment ? pick(ACTION_SENTIMENT, a.responseSentiment) : 'Not recorded'}</Detail>
                  <Detail label="Note"><span style={{ whiteSpace: 'pre-wrap' }}>{a.outcomeNote || 'None'}</span></Detail>
                </div>
              </div>
            )}
            {hasQuotation && (
              <div className={`card p-3${hasOutcome ? '' : ' h-100'}`} id="followupQuotation">
                <div className="panel-title">Quotation</div>
                <div className="detail-list">
                  <Detail label="Value">{moneyLabel(a.quotationValue, a.quotationCurrency)}</Detail>
                  <Detail label="Currency">{a.quotationCurrency || UNKNOWN}</Detail>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <FollowupNotes key={a.actionId} action={a} />
    </>
  );
}
