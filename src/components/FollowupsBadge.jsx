import { useEffect, useState } from 'react';
import axios from 'axios';
import { useLocation } from 'react-router-dom';
import { FOLLOWUPS_CHANGED, fetchActionCount } from '../api/actions.js';
import { canSeePage } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';

// The number next to "Follow-ups" in the sidebar, bound to GET notes-actions/action/count/?assigned_to=me.
// It counts the signed-in user's OPEN and IN-PROGRESS follow-ups (the work waiting for them), the same set as "Assigned to me" on the
// Follow-ups screen; the tooltip adds how many are overdue and the badge turns red when any are. It shows NOTHING while loading, when
// the call fails, and when there is no open work, never a made-up number. It refreshes on every page change and when the tab regains focus.
export default function FollowupsBadge() {
  const { user } = useSession();
  const location = useLocation();
  const allowed = canSeePage(user?.role, 'followups');
  const [counts, setCounts] = useState(null);

  useEffect(() => {
    if (!allowed) { setCounts(null); return undefined; }
    let controller = new AbortController();
    const load = () => {
      controller.abort();
      controller = new AbortController();
      fetchActionCount({ assignedTo: 'me' }, { signal: controller.signal })
        .then((data) => setCounts(data))
        .catch((error) => { if (!axios.isCancel(error)) setCounts(null); });
    };
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(FOLLOWUPS_CHANGED, load);
    return () => { controller.abort(); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener(FOLLOWUPS_CHANGED, load); };
  }, [allowed, location.pathname, location.search]);

  if (!counts || !counts.byStatus) return null;
  const open = (counts.byStatus.OPEN || 0) + (counts.byStatus.IN_PROGRESS || 0);
  if (!Number.isInteger(open) || open <= 0) return null;
  const overdue = Number.isInteger(counts.overdue) ? counts.overdue : 0;
  const label = `${open} open or in progress and assigned to you${overdue > 0 ? `, ${overdue} overdue` : ''}`;
  return <span className={`badge-count${overdue > 0 ? ' badge-count-overdue' : ''}`} id="followupsBadge" title={label} aria-label={label}>{open > 99 ? '99+' : open}</span>;
}
