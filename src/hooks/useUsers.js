import { useEffect, useState } from 'react';
import { loadUsers } from '../api/users.js';

// The active people for a picker. `users` is null while loading AND when the list could not be read: forms then fall back to the
// choices that need no list ("me", "keep", "remove"), so a failed list never blocks a save.
export default function useUsers() {
  const [users, setUsers] = useState(null);
  useEffect(() => {
    let live = true;
    loadUsers().then((list) => { if (live) setUsers(list); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return users;
}
