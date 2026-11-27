import { useEffect, useState } from 'react';
import axios from 'axios';
import { fetchCompany } from '../api/companies.js';
import { canEditCompany } from './permissions.js';
import { useSession } from './session.js';

// May the signed-in user change this company's records (its creator, its owner, a manager or an admin)? For cards that do not
// already hold the company: anyone who is not a manager or admin needs it read once. Returns 'yes', 'no' or 'checking'; if that
// read fails the answer is 'yes' and the server's 403 speaks. Cosmetic only.
export function useMayEditCompany(id, reloadKey = 0) {
  const { user } = useSession();
  const [lookup, setLookup] = useState({ id: null, company: null });
  const manager = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const needsLookup = Boolean(id && user?.userId && !manager);

  useEffect(() => {
    if (!needsLookup) return undefined;
    const controller = new AbortController();
    fetchCompany(id, { signal: controller.signal })
      .then((company) => setLookup({ id, company }))
      .catch((error) => { if (!axios.isCancel(error)) setLookup({ id, company: null }); });
    return () => controller.abort();
  }, [id, needsLookup, reloadKey]);

  if (!user?.userId) return 'checking';
  if (manager) return 'yes';
  if (lookup.id !== id) return 'checking';
  return !lookup.company || canEditCompany(user, lookup.company) ? 'yes' : 'no';
}
