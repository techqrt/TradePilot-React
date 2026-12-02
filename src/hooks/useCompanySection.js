import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { COMPANY_CHANGED } from '../api/companies.js';
import { EVIDENCE_CHANGED } from '../api/evidence.js';

const VALID_ID = /^[1-9]\d{0,14}$/;

// The company id in the address, or null when it is missing or not a positive whole number.
export function useCompanyId() {
  const [params] = useSearchParams();
  const raw = params.get('id');
  return VALID_ID.test(raw || '') ? raw : null;
}

// Loads one thing about a company for a section of the company page, and reads it again when the company or its evidence changes
// (and on one more event, if the section names it).
// What is on screen stays while the same company is read again; another company's data is never shown.
export function useCompanySection(id, load, alsoOn) {
  const [state, setState] = useState({ id: null, data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const reload = () => setReloadKey((key) => key + 1);
    const events = [COMPANY_CHANGED, EVIDENCE_CHANGED, alsoOn].filter(Boolean);
    events.forEach((name) => window.addEventListener(name, reload));
    return () => events.forEach((name) => window.removeEventListener(name, reload));
  }, [alsoOn]);

  useEffect(() => {
    if (!id) return undefined;
    let wanted = true;
    setState((current) => ({ id, error: null, data: current.id === id ? current.data : null }));
    load(id)
      .then((data) => { if (wanted) setState({ id, data, error: null }); })
      .catch((error) => { if (wanted) setState({ id, data: null, error }); });
    return () => { wanted = false; };
  }, [id, load, reloadKey]);

  const own = state.id === id ? state : { data: null, error: null };
  return { data: own.data, error: own.error, retry: () => setReloadKey((key) => key + 1) };
}
