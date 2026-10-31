import { useEffect, useState } from 'react';
import { loadCurrentUser } from '../auth/currentUser.js';
import { roleLabel } from '../auth/permissions.js';
import { useSession } from '../auth/session.js';

function initials(person) {
  const source = (person?.name || person?.email || '').trim();
  if (!source) return '?';
  return source.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
}

// Header user chip. Renders the signed-in user from auth/me/. Every value is rendered as React
// text, so a hostile name cannot inject markup.
export default function UserChip() {
  const { user, userLoaded } = useSession();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (userLoaded) return;
    setFailed(false);
    loadCurrentUser().catch(() => setFailed(true));
  }, [userLoaded]);

  if (!user) {
    return (
      <>
        <span className="avatar" aria-hidden="true">{failed ? '!' : '…'}</span>
        <div className="d-none d-md-block" role="status">
          <b className="small">{failed ? 'Profile unavailable' : 'Loading…'}</b>
        </div>
      </>
    );
  }

  return (
    <>
      <span className="avatar" aria-hidden="true">{initials(user)}</span>
      <div className="d-none d-md-block">
        <b className="small">{user.name || 'Unknown'}</b>
        <small className="d-block text-secondary" style={{ fontSize: '.55rem' }}>{roleLabel(user.role)}</small>
      </div>
    </>
  );
}
