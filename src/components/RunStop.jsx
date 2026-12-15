import { useEffect, useRef, useState } from 'react';
import { loadCompany } from '../api/companies.js';
import { cancelRun } from '../api/research.js';
import { canCancelRun } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';
import { isActive } from '../format/research.js';
import ApiErrorAlert from './ApiErrorAlert.jsx';

// May the signed-in user stop this run? A manager, an admin and the person who asked for it can at once; anyone else only if they own
// the company, which needs the company read once (shared with the rest of the page). If that read fails the button stays enabled and
// the server's 403 speaks. Cosmetic only.
function useMayStop(run) {
  const { user } = useSession();
  const [owner, setOwner] = useState({ companyId: null, ownerId: undefined, createdById: null });
  const quick = Boolean(user?.userId && run && (user.role === 'ADMIN' || user.role === 'MANAGER' || run.requestedById === user.userId));
  const companyId = run?.companyId ?? null;
  const needsLookup = Boolean(user?.userId && companyId && isActive(run) && !quick);

  useEffect(() => {
    if (!needsLookup) return undefined;
    let live = true;
    loadCompany(companyId)
      .then((company) => { if (live) setOwner({ companyId, ownerId: company?.ownerId ?? null, createdById: company?.createdById ?? null }); })
      .catch(() => { if (live) setOwner({ companyId, ownerId: 'unknown' }); });
    return () => { live = false; };
  }, [companyId, needsLookup]);

  if (!user?.userId) return 'checking';
  if (quick) return 'yes';
  if (owner.companyId !== companyId) return 'checking';
  if (owner.ownerId === 'unknown') return 'yes';
  return canCancelRun(user, run, owner.ownerId, owner.createdById) ? 'yes' : 'no';
}

// "Stop research" for an active run (PUT research/run/cancel/), behind a confirmation. `onStopped(run)` gets the server's answer (the
// cancelled run); `onEnded()` is called when the run turns out to be over already (409) or gone (404), so the caller reads it again.
export default function RunStop({ run, onStopped, onEnded }) {
  const may = useMayStop(run);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const sending = useRef(false); // clicks can arrive faster than the button is disabled

  useEffect(() => { setAsking(false); setError(null); }, [run?.runId]);
  if (!isActive(run)) return null;

  const stop = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const next = await cancelRun(run.runId);
      setAsking(false);
      onStopped(next);
    } catch (failure) {
      if (failure?.status === 409 || failure?.status === 404) { setAsking(false); onEnded(failure.status); }
      else setError(failure);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const title = may === 'checking' ? 'Checking whether you may stop this run…'
    : may === 'no' ? 'Only the person who asked for this run, the company’s owner, a manager or an admin can stop it.' : 'Stop this research run';
  // No answer at all: the run may already be stopped; a second request is harmless (409), so "Try again" stays.
  const unsure = error?.status === 0 || error?.status >= 500;

  return (
    <div className="run-stop">
      {!asking && <button type="button" className="btn btn-sm btn-outline-danger" id="researchStop" data-run-id={run.runId} disabled={may !== 'yes'} title={title} onClick={() => setAsking(true)}>Stop research</button>}
      {asking && (
        <div className="border border-danger-subtle rounded p-3 mt-2" id="researchStopConfirm" role="group" aria-labelledby="researchStopTitle">
          <div className="small fw-bold" id="researchStopTitle">Stop run #{run.runId}?</div>
          <p className="small text-secondary mb-2" id="researchStopText">Steps that have not started are skipped. What it has already found stays saved, and searches it has already made are still paid for. A stopped run saves no score. It cannot be resumed; you can start a new run later.</p>
          <ApiErrorAlert error={error} />
          {unsure && <p className="small text-secondary mt-2 mb-0" id="researchStopMaybe">The run may already have stopped. Trying again is safe.</p>}
          <div className="d-flex flex-wrap gap-2 mt-2">
            <button type="button" className="btn btn-sm btn-danger" id="researchStopYes" disabled={busy} onClick={stop}>{busy ? 'Stopping…' : unsure ? 'Try again' : 'Yes, stop it'}</button>
            <button type="button" className="btn btn-sm btn-light" id="researchStopKeep" disabled={busy} onClick={() => { setAsking(false); setError(null); }}>Keep it running</button>
          </div>
        </div>
      )}
    </div>
  );
}
