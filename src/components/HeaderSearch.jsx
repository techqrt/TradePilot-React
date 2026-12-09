import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import { MAX_SEARCH, MIN_SEARCH, searchAll, usableTerm } from '../api/search.js';

const DELAY_MS = 300;
const joined = (parts) => parts.filter(Boolean).join(' · ');
const shortcut = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl K';
const seeAll = (path, term) => `${path}?search=${encodeURIComponent(term)}`;

function Group({ title, group, noun, path, term, onPick, children }) {
  if (!group || group.totalCount === 0) return null;
  return (
    <div className="header-search-group" data-search-group={noun}>
      <div className="header-search-title">{title}</div>
      {children}
      {group.totalCount > group.items.length && (
        <Link className="header-search-all" data-search-item to={seeAll(path, term)} onClick={onPick}>
          {`See all ${group.totalCount.toLocaleString()} ${noun}`}
        </Link>
      )}
    </div>
  );
}

// The header's search box, bound to GET companies/search/get/. It asks only once the text is 2 characters long, after a short pause,
// shows up to five companies and five contacts, and every name is text (never markup). The text is not kept anywhere.
export default function HeaderSearch() {
  const location = useLocation();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ status: 'idle', data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const box = useRef(null);
  const input = useRef(null);
  const quiet = useRef(false); // focusing the box on purpose (after Escape) must not open the results again

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(usableTerm(text)), DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (!query) { setState({ status: 'idle', data: null, error: null }); return undefined; }
    const controller = new AbortController();
    setState((current) => ({ status: 'loading', data: current.data, error: null }));
    searchAll(query, { signal: controller.signal })
      .then((data) => setState({ status: 'done', data, error: null }))
      .catch((error) => { if (!axios.isCancel(error)) setState({ status: 'error', data: null, error }); });
    return () => controller.abort();
  }, [query, reloadKey]);

  const close = useCallback(() => setOpen(false), []);
  useEffect(() => { close(); }, [location.pathname, location.search, close]);
  useEffect(() => {
    const away = (event) => { if (box.current && !box.current.contains(event.target)) close(); };
    const key = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); input.current?.focus(); setOpen(true); }
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [close]);

  const move = (event) => {
    if (event.key === 'Escape') { close(); quiet.current = true; input.current?.focus(); quiet.current = false; return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...(box.current?.querySelectorAll('[data-search-item]') || [])];
    if (!items.length) return;
    event.preventDefault();
    const at = items.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? items[at + 1] || items[0] : at <= 0 ? input.current : items[at - 1];
    next?.focus();
  };

  const trimmed = text.trim();
  const { status, data, error } = state;
  const shown = data && query === usableTerm(text);
  const empty = shown && data.companies.totalCount === 0 && data.contacts.totalCount === 0;

  return (
    <div className="header-search" ref={box} onKeyDown={move}>
      <i className="bi bi-search" aria-hidden="true" />
      <input
        id="headerSearchInput" ref={input} aria-label="Global search" autoComplete="off" maxLength={MAX_SEARCH} placeholder="Search companies and contacts"
        aria-expanded={open && trimmed.length > 0} aria-controls="headerSearchPanel" value={text}
        onChange={(event) => { setText(event.target.value); setOpen(true); }} onFocus={() => { if (!quiet.current) setOpen(true); }}
      />
      <span className="text-secondary small header-search-key">{shortcut}</span>
      {open && trimmed.length > 0 && (
        <div className="header-search-panel" id="headerSearchPanel" role="region" aria-label="Search results" aria-live="polite">
          {!query && <p className="small text-secondary m-0 p-3" id="headerSearchHint">{`Type at least ${MIN_SEARCH} characters.`}</p>}
          {query && status === 'loading' && !shown && <p className="small text-secondary m-0 p-3" id="headerSearchLoading">Searching…</p>}
          {query && status === 'error' && (
            <div className="p-3 small" id="headerSearchError">
              <div className="text-danger">{error?.message || 'Search is not available right now.'}</div>
              <button type="button" className="btn btn-sm btn-outline-brand mt-2" id="headerSearchRetry" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
            </div>
          )}
          {query && status !== 'error' && empty && <p className="small text-secondary m-0 p-3" id="headerSearchNone">{`Nothing found for “${query}”.`}</p>}
          {query && status !== 'error' && shown && !empty && (
            <>
              <Group title="Companies" group={data.companies} noun="companies" path="/companies" term={query} onPick={close}>
                {data.companies.items.map((company) => (
                  <Link key={company.companyId} className="header-search-item" data-search-item to={`/company?id=${company.companyId}`} onClick={close}>
                    <span className="header-search-name">{company.displayName}</span>
                    <small>{joined([company.primaryDomain, company.countryCode])}</small>
                  </Link>
                ))}
              </Group>
              <Group title="Contacts" group={data.contacts} noun="contacts" path="/contacts" term={query} onPick={close}>
                {data.contacts.items.map((contact) => (
                  <Link key={contact.contactId} className="header-search-item" data-search-item to={`/contact-detail?id=${contact.contactId}`} onClick={close}>
                    <span className="header-search-name">{contact.fullName}</span>
                    <small>{joined([contact.jobTitle, contact.companyName, contact.email])}</small>
                  </Link>
                ))}
              </Group>
            </>
          )}
        </div>
      )}
    </div>
  );
}
