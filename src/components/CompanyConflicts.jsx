import { useState } from 'react';
import { announceConflictDecided, reopenConflict } from '../api/evidence.js';
import { canResolveConflict } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import { UNKNOWN, dateLabel } from '../format/company.js';
import { CONFLICT_STATUS, isReplaced } from '../format/evidence.js';
import { ClaimSource, ClaimValue } from './ClaimParts.jsx';
import ConflictDecisionForm, { Choice } from './ConflictDecisionForm.jsx';
import DecisionNoteForm from './DecisionNoteForm.jsx';
import SectionState from './SectionState.jsx';

const NOTHING = { id: null, open: null, saved: null, reopen: null, reopened: null };
const name = (conflict) => conflict.fieldLabel || conflict.fieldKey || UNKNOWN;

const claimsOf = (conflict, claims) => claims.filter((claim) => claim.conflictSetId === conflict.conflictId && !isReplaced(claim));

function EarlierDecisions({ conflict }) {
  const list = conflict.earlierDecisions;
  if (!Array.isArray(list) || list.length === 0) return null;
  return (
    <div className="small mt-1" data-earlier={conflict.conflictId}>
      <b>Earlier decisions ({list.length})</b>
      <ul className="mb-0 ps-3">{list.map((item, index) => (
        <li key={index}>{item.outcome === 'ACCEPTED_AS_UNRESOLVED' ? 'Left unresolved' : item.selectedClaimId ? `Chose entry #${item.selectedClaimId}` : 'Decided'}{item.resolutionNote ? `: ${item.resolutionNote}` : ''} ({dateLabel(item.resolvedAt)}). Reopened {dateLabel(item.reopenedAt)}{item.reopenNote ? `: ${item.reopenNote}` : ''}.</li>
      ))}</ul>
    </div>
  );
}

function Decided({ conflict, claims, userId, may, reopening, holdOthers, onReopen, onCancel, onDone, onReload }) {
  const selected = claims.find((claim) => claim.claimId === conflict.selectedClaimId);
  const who = conflict.resolvedById ? (conflict.resolvedById === userId ? 'by you' : 'by another user') : '';
  return (
    <li className="conflict" data-decided={conflict.conflictId}>
      <div className="d-flex flex-wrap align-items-center gap-2">
        <b>{name(conflict)}</b>
        <span className="pill pill-grey">{Object.hasOwn(CONFLICT_STATUS, conflict.status) ? CONFLICT_STATUS[conflict.status] : UNKNOWN}</span>
      </div>
      {conflict.selectedClaimId && (selected ? <ClaimValue claim={selected} /> : <div className="claim-value text-secondary">The chosen value is not listed here.</div>)}
      {conflict.resolutionNote && <div className="mt-1">Reason: {conflict.resolutionNote}</div>}
      <small>{[`Decided ${dateLabel(conflict.resolvedAt)}`, who].filter(Boolean).join(' ')}</small>
      <EarlierDecisions conflict={conflict} />
      {may && !reopening && <button type="button" className="btn btn-sm btn-outline-secondary mt-1" data-reopen={conflict.conflictId} disabled={holdOthers} onClick={onReopen}>Reopen</button>}
      {reopening && (
        <DecisionNoteForm idPrefix="conflictReopen" label="Why reopen this conflict? * (saved with it)" confirmLabel="Reopen the conflict"
          warning="The conflict becomes open again and the profile shows no value for the field until a manager decides. The earlier decision stays listed. The server refuses if a newer conflict exists for the field or the evidence no longer disagrees."
          run={(note) => reopenConflict({ conflictId: conflict.conflictId, note })} onDone={onDone} onCancel={onCancel} onReload={onReload} />
      )}
    </li>
  );
}

// The company's evidence conflicts, bound to GET evidence/conflict/get_all/ and PUT evidence/conflict/resolve/. Everyone sees them;
// a manager or an admin decides one at a time. After a decision the profile and evidence are read again.
export default function CompanyConflicts({ companyId, conflicts, claims, onShowEvidence }) {
  const { user } = useSession();
  const [view, setView] = useState(NOTHING);
  const { open: openId, saved, reopen: reopenId, reopened } = view.id === companyId ? view : NOTHING;

  if (!conflicts.data) return <SectionState data={null} error={conflicts.error} retry={conflicts.retry} loading="Loading conflicts…" />;

  // The server's answer to a decision stands until the list has been read again.
  const list = conflicts.data.map((conflict) => (saved && conflict.conflictId === saved.conflictId ? saved : conflict));
  const open = list.filter((conflict) => conflict.status === 'OPEN');
  const decided = list.filter((conflict) => conflict.status !== 'OPEN');
  const may = canResolveConflict(user);
  const close = () => setView({ id: companyId, open: null, saved, reopen: null, reopened });
  const finish = (conflict) => { setView({ id: companyId, open: null, saved: conflict, reopen: null, reopened: null }); announceConflictDecided(); };
  const finishReopen = (conflict) => { setView({ id: companyId, open: null, saved: null, reopen: null, reopened: conflict }); announceConflictDecided(); };
  const reload = () => { setView(NOTHING); announceConflictDecided(); };

  return (
    <>
      {reopened && <div className="alert alert-success small" role="status" id="conflictReopened">{name(reopened)}: the conflict is open again. The earlier decision stays listed below.</div>}
      {saved && (
        <div className="alert alert-success small" role="status" id="conflictSaved">
          {saved.status === 'ACCEPTED_AS_UNRESOLVED' ? `${name(saved)}: the conflict is left unresolved.` : `${name(saved)}: your choice is saved.`}
        </div>
      )}
      {open.length > 0 && (
        <div className="alert alert-warning small" id="evidenceConflicts">
          <b>{open.length} field{open.length === 1 ? ' has' : 's have'} conflicting values, so the profile shows no value for {open.length === 1 ? 'it' : 'them'}.</b>
          <div className="mb-2" id="conflictWho">{may ? 'Choose the right value, or leave a conflict unresolved. One at a time.' : user ? 'A manager or an admin can decide them.' : 'Checking whether you may decide them…'}</div>
          {open.map((conflict) => {
            const competing = claimsOf(conflict, claims);
            const unlisted = Math.max((conflict.claimCount || 0) - competing.length, 0);
            const deciding = openId === conflict.conflictId;
            return (
              <div className="conflict" key={conflict.conflictId} data-conflict={conflict.conflictId}>
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <b>{name(conflict)}</b>
                  <button type="button" className="btn btn-sm btn-outline-secondary" data-conflict-field={conflict.fieldKey} aria-label={`Show evidence for ${name(conflict)}`} onClick={() => onShowEvidence(conflict.fieldKey)}>Show evidence</button>
                  {may && <button type="button" className="btn btn-sm btn-brand text-white" data-decide={conflict.conflictId} aria-label={`Decide ${name(conflict)}`} disabled={Boolean(openId)} onClick={() => setView({ id: companyId, open: conflict.conflictId, saved: null })}>Decide</button>}
                </div>
                {!deciding && <ul className="conflict-values mb-0 ps-3">{competing.map((claim) => <li key={claim.claimId} data-competing={claim.claimId}><Choice claim={claim} /><ClaimSource claim={claim} /></li>)}</ul>}
                <EarlierDecisions conflict={conflict} />
                {unlisted > 0 && <small className="conflict-unlisted">{unlisted} competing value{unlisted === 1 ? ' is' : 's are'} not listed here: evidence from restricted sources is left out.</small>}
                {deciding && may && <ConflictDecisionForm conflict={conflict} claims={competing} onDecided={finish} onCancel={close} onReload={reload} />}
              </div>
            );
          })}
        </div>
      )}
      {decided.length > 0 && (
        <details className="conflict-decided small mb-3" id="conflictsDecided">
          <summary>Decided conflicts ({decided.length})</summary>
          <ul className="list-unstyled mb-0 mt-1">{decided.map((conflict) => <Decided key={conflict.conflictId} conflict={conflict} claims={claims} userId={user?.userId} may={may} reopening={reopenId === conflict.conflictId} holdOthers={Boolean(openId || reopenId)} onReopen={() => setView({ id: companyId, open: null, saved: null, reopen: conflict.conflictId, reopened: null })} onCancel={close} onDone={finishReopen} onReload={reload} />)}</ul>
        </details>
      )}
    </>
  );
}
