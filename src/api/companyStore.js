import { useSyncExternalStore } from 'react';

// The company the page header has loaded, shared with other sections of the page so they do not ask for it again.
let current = null;
const listeners = new Set();

const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

export function publishCompany(company) {
  current = company;
  listeners.forEach((listener) => listener());
}

// The loaded company, only if it is the one with this id.
export function useLoadedCompany(id) {
  const company = useSyncExternalStore(subscribe, () => current);
  return company && String(company.companyId) === String(id) ? company : null;
}
