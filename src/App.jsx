import { createElement, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { pageMarkup } from './pageMarkup.js';
import { sidebarMarkup, overlayMarkup, headerMarkup } from './shell.js';
import { pageRoutes } from './routes.js';
import RequireAuth from './auth/RequireAuth.jsx';
import { signOut } from './auth/signOut.js';
import { useSession } from './auth/session.js';
import { canSeePage } from './auth/permissions.js';
import { BOUND_PAGES, DEMO_BADGE_HTML } from './boundPages.js';
import ChangePasswordCard from './components/ChangePasswordCard.jsx';
import CompaniesPanel from './components/CompaniesPanel.jsx';
import CompanyContactsCard from './components/CompanyContactsCard.jsx';
import CompanyHeader from './components/CompanyHeader.jsx';
import CompanyNewForm from './components/CompanyNewForm.jsx';
import ContactDetail from './components/ContactDetail.jsx';
import FollowupDetail from './components/FollowupDetail.jsx';
import FollowupNewForm from './components/FollowupNewForm.jsx';
import FollowupsBadge from './components/FollowupsBadge.jsx';
import FollowupsPanel from './components/FollowupsPanel.jsx';
import ContactNewForm from './components/ContactNewForm.jsx';
import ContactsPanel from './components/ContactsPanel.jsx';
import CreateUserCard from './components/CreateUserCard.jsx';
import LoginForm from './components/LoginForm.jsx';
import RegisterForm from './components/RegisterForm.jsx';
import UserChip from './components/UserChip.jsx';
import LoadingState from './components/LoadingState.jsx';
import { restoreSession } from './auth/restore.js';

function cleanMarkup(markup) {
  return markup || '<div class="alert alert-warning">This screen has no content yet.</div>';
}

// Public screens (login, register): static card markup with one React form mounted into it.
function PublicPage({ markupName, rootId, Form }) {
  const { status } = useSession();
  const location = useLocation();
  const ref = useRef(null);
  const [formRoot, setFormRoot] = useState(null);
  useEffect(() => {
    setFormRoot(ref.current?.querySelector(`#${rootId}`) || null);
  }, [status, rootId]);
  // A reload with a surviving refresh token should continue the session, not ask again.
  useEffect(() => {
    if (status === 'restoring') restoreSession();
  }, [status]);
  if (status === 'restoring') return <LoadingState label="Restoring your session…" />;
  if (status === 'authenticated') {
    const from = location.state?.from;
    return <Navigate to={from ? `${from.pathname}${from.search || ''}` : '/dashboard'} replace />;
  }
  return (
    <>
      <div className="login-page" ref={ref} dangerouslySetInnerHTML={{ __html: cleanMarkup(pageMarkup[markupName]) }} />
      {formRoot && createPortal(createElement(Form), formRoot)}
    </>
  );
}

function AppShell({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const shellRef = useRef(null);
  const { user } = useSession();
  const [userRoot, setUserRoot] = useState(null);
  const [badgeRoot, setBadgeRoot] = useState(null);
  const role = user?.role;

  // The header and sidebar stay static markup; the user chip is a React component mounted into it.
  useEffect(() => {
    setUserRoot(shellRef.current?.querySelector('#headerUserRoot') || null);
    setBadgeRoot(shellRef.current?.querySelector('#followupsBadgeRoot') || null);
  }, []);

  // Menu visibility by role. Unknown or missing role gets the least access (see permissions.js).
  useEffect(() => {
    const root = shellRef.current;
    if (!root) return;
    root.querySelectorAll('.sidebar .side-link[href]').forEach((link) => {
      const page = (link.getAttribute('href') || '').split('/').pop().replace(/\.html$/, '');
      link.classList.toggle('d-none', page !== 'login' && !canSeePage(role, page));
    });
    root.querySelectorAll('.sidebar-scroll .nav-title').forEach((title) => {
      let node = title.nextElementSibling;
      let visible = false;
      while (node && !node.classList.contains('nav-title')) {
        if (node.classList.contains('side-link') && !node.classList.contains('d-none')) visible = true;
        node = node.nextElementSibling;
      }
      title.classList.toggle('d-none', !visible);
    });
  }, [role]);

  useEffect(() => {
    const root = shellRef.current;
    if (!root) return undefined;
    const current = location.pathname.split('/').filter(Boolean).pop() || 'dashboard';
    root.querySelectorAll('.side-link[href]').forEach((link) => {
      link.classList.remove('active');
      const target = (link.getAttribute('href') || '').split('/').pop().replace(/\.html$/, '');
      if (target === current) link.classList.add('active');
    });
    const sidebar = root.querySelector('.sidebar');
    const overlay = root.querySelector('.sidebar-overlay');
    const close = () => { sidebar?.classList.remove('open'); overlay?.classList.remove('show'); };
    const toggle = root.querySelector('#sidebarToggle');
    const onToggle = () => {
      if (sidebar?.classList.contains('open')) close();
      else { sidebar?.classList.add('open'); overlay?.classList.add('show'); }
    };
    toggle?.addEventListener('click', onToggle);
    overlay?.addEventListener('click', close);

    const onClick = (event) => {
      const link = event.target.closest('a[href]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('#') || link.target === '_blank') return;
      const path = href.split('?')[0];
      if (path.endsWith('.html')) {
        event.preventDefault();
        if (path === 'login.html') {
          signOut().finally(() => navigate('/login', { replace: true }));
          close();
          return;
        }
        navigate(`/${path.replace(/^.*\//, '').replace(/\.html$/, '')}${href.includes('?') ? `?${href.split('?').slice(1).join('?')}` : ''}`);
        close();
      }
    };
    root.addEventListener('click', onClick);
    const onSubmit = (event) => {
      const form = event.target;
      if (!form.matches('form[data-demo-submit]')) return;
      event.preventDefault();
      showToast(form.dataset.demoSubmit || 'Saved');
    };
    root.addEventListener('submit', onSubmit);
    const onAction = (event) => {
      const target = event.target.closest('[data-toast]');
      if (target) { event.preventDefault(); showToast(target.dataset.toast); }
      const color = event.target.closest('[data-color]');
      if (color) { document.documentElement.style.setProperty('--brand', color.dataset.color); localStorage.setItem('tp_color', color.dataset.color); showToast('UI color updated'); }
      const scale = event.target.closest('[data-scale]');
      if (scale) { document.documentElement.style.setProperty('--fontScale', scale.dataset.scale); localStorage.setItem('tp_scale', scale.dataset.scale); showToast('Font size updated'); }
    };
    root.addEventListener('click', onAction);
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); root.querySelector('.top-search input')?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const savedColor = localStorage.getItem('tp_color');
    const savedScale = localStorage.getItem('tp_scale');
    if (savedColor) document.documentElement.style.setProperty('--brand', savedColor);
    if (savedScale) document.documentElement.style.setProperty('--fontScale', savedScale);
    return () => {
      toggle?.removeEventListener('click', onToggle);
      overlay?.removeEventListener('click', close);
      root.removeEventListener('click', onClick);
      root.removeEventListener('click', onAction);
      root.removeEventListener('submit', onSubmit);
      document.removeEventListener('keydown', onKey);
    };
  }, [location.pathname, navigate]);

  useEffect(() => {
    const root = shellRef.current;
    if (!root) return undefined;
    const timer = window.setTimeout(() => {
      if (location.pathname === '/schema') buildSchema(root);
      if (location.pathname === '/company') { buildCompanyProfile(root); hydrateCompanyScores(root); }
      if (location.pathname === '/opportunity-scoring') initScoringQueue(root, navigate);
      if (location.pathname === '/opportunity-score-detail') hydrateScoreDetail(root);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [location.pathname, navigate]);

  return (
    <div className="react-app-shell" ref={shellRef}>
      <div dangerouslySetInnerHTML={{ __html: sidebarMarkup + overlayMarkup }} />
      <main className="main">
        <div dangerouslySetInnerHTML={{ __html: headerMarkup }} />
        {userRoot && createPortal(<UserChip />, userRoot)}
        {badgeRoot && createPortal(<FollowupsBadge />, badgeRoot)}
        {children}
      </main>
      <div className="toast bg-dark text-white px-3 py-2 rounded small" id="toast" role="status" />
    </div>
  );
}

// Screens are static HTML; a bound region is a React component mounted into a placeholder element.
const pagePanels = {
  settings: [
    { rootId: 'changePasswordRoot', Component: ChangePasswordCard },
    { rootId: 'createUserRoot', Component: CreateUserCard },
  ],
  companies: [{ rootId: 'companiesRoot', Component: CompaniesPanel }],
  company: [
    { rootId: 'companyHeaderRoot', Component: CompanyHeader },
    { rootId: 'companyContactsRoot', Component: CompanyContactsCard },
  ],
  'company-new': [{ rootId: 'companyNewRoot', Component: CompanyNewForm }],
  contacts: [{ rootId: 'contactsRoot', Component: ContactsPanel }],
  followups: [{ rootId: 'followupsRoot', Component: FollowupsPanel }],
  'followup-new': [{ rootId: 'followupNewRoot', Component: FollowupNewForm }],
  'followup-detail': [{ rootId: 'followupDetailRoot', Component: FollowupDetail }],
  'contact-new': [{ rootId: 'contactNewRoot', Component: ContactNewForm }],
  'contact-detail': [{ rootId: 'contactDetailRoot', Component: ContactDetail }],
};

function PageView({ name }) {
  const markup = pageMarkup[name];
  const ref = useRef(null);
  const [mounts, setMounts] = useState([]);
  useEffect(() => {
    const section = ref.current;
    setMounts((pagePanels[name] || []).map(({ rootId, Component }) => ({ node: section?.querySelector(`#${rootId}`), Component })).filter((mount) => mount.node));
  }, [name]);
  return (
    <>
      <section className="page" ref={ref} dangerouslySetInnerHTML={{ __html: (BOUND_PAGES.has(name) ? '' : DEMO_BADGE_HTML) + cleanMarkup(markup) }} />
      {mounts.map(({ node, Component }) => createPortal(createElement(Component), node, node.id))}
    </>
  );
}

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(window.__tanshuToastTimer);
  window.__tanshuToastTimer = window.setTimeout(() => toast.classList.remove('show'), 2400);
}

const schemaGroups = {
  'Basic Company Details': ['Client ID','Company Name','Contact Person','Status','Website Domain','Corporate Office Address','Business Type','Business Model','Distribution Model','City','State / Province','Country','Company LinkedIn Page','Existing Prospect LinkedIn'],
  'Contact & Decision Makers': ['Phone 1','Phone 2','Phone 3','Email 1','Email 2','Email 3','Executive Decision Maker','Executive Role','Executive LinkedIn','Buying / Sourcing Decision Maker','Buying / Sourcing Role','Decision Maker Public Email','Decision Maker Public Phone','Economic Buyer','Procurement Buyer','Category Buyer','Technical / Quality Influencer','Final Approver','Decision-Maker Seniority','Decision-Maker Influence','Procurement Team Size','Other Relevant Decision Makers','Decision-Maker Verification','Preferred Contact Channel'],
  'Market, Products & Commercial Profile': ['Product Categories','Retail / Store Presence','E-commerce Presence','Marketplaces','Key Retail Customers','Countries Served','Sourcing Countries','Private Label / Own Brand','Primary Product Category','Secondary Product Categories','Estimated Company Size','Estimated Annual Revenue','Number of Stores','Online Store URL','Major Sales Channels','Target Customer Segment','Price Positioning','Product Positioning','Current Supplier Type','Main Competitor Brands'],
  'Research & Intelligence': ['Prospect Potential','Lead Score','Research Confidence','Last Researched Date','Recent Product Launches','Recent Expansion','Recent Sourcing Signals','Sustainability Positioning','Certifications / Compliance Requirements','Likely Buying Need','Evidence of Buying Trigger','Competitive Situation','Research Status'],
  'Opportunity & Product Fit': ['Products We Can Supply','Product–Customer Fit','Likely Annual Purchase Potential','Estimated Order Size','Expected MOQ','Expected Buying Frequency','Seasonality','Potential India Sourcing Opportunity','Supplier Switching Signal','New Category Opportunity','Private Label Opportunity','OEM Opportunity','Urgency / Buying Timing','Buying Trigger'],
  'Sales Strategy & Recommendations': ['Ideal Customer Fit Score','Product Fit Score','Volume Potential Score','Buying Signal Score','Decision-Maker Accessibility Score','Strategic Value Score','Sales Priority','Sales Thesis','Why Us','Recommended Product Selection','Recommended Sales Angle','Key Customer Pain Point','Likely Objections','Recommended Offer','Recommended MOQ','Recommended Price Position','Recommended Sample Strategy','Recommended Outreach Channel','Recommended Outreach Sequence','Next Best Action'],
  'Outreach & Engagement': ['Best Email Day Range','Suggested Email Time UTC','Best WhatsApp Day Range','Suggested WhatsApp Time UTC','Email Outreach Template','WhatsApp Outreach Template','First Outreach Date','Last Contact Date','Last Contact Channel','Outreach Attempts','Email Status','LinkedIn Status','WhatsApp Status','Response Status','Response Sentiment'],
  'Meetings, Samples & Quotation': ['Meeting Status','Meeting Date','Requirement Received','Sample Requested','Sample Sent','Sample Feedback','Quotation Sent','Quotation Value','Negotiation Status','Objection','Next Follow-Up Date','Next Action'],
  'Opportunity Pipeline & Order': ['Sales Owner','Opportunity Stage','Opportunity Value','Opportunity Probability','Expected Order Date','PO Status','First Order Value','Repeat Order Potential','Customer Status'],
  'Overall Account & Buying Scores': ['Account Fit Score','Buying Intent Score','Opportunity Score'],
};

function buildSchema(root) {
  const grid = root.querySelector('#schemaGrid');
  if (!grid || grid.dataset.rendered) return;
  grid.dataset.rendered = 'true';
  grid.innerHTML = Object.entries(schemaGroups).map(([group, fields]) => `<div class="col-xl-6"><div class="schema-group"><div class="schema-group-header">${group}<span class="float-end text-secondary">${fields.length} fields</span></div><div class="schema-list">${fields.map((field, index) => `<div><span>${index + 1}. ${field}</span><span>${/status|date|action|follow|quotation|meeting|sample|outreach|response|owner|stage|value|probability|order|po|customer/i.test(field) ? 'Team / CRM' : 'Research'}</span></div>`).join('')}</div></div></div>`).join('');
}

function buildCompanyProfile(root) {
  const grid = root.querySelector('#profileFields');
  if (!grid || grid.dataset.rendered) return;
  grid.dataset.rendered = 'true';
  const values = {'Company Name':'Westfield Home','Status':'Active','Website Domain':'westfieldhome.com','Business Type':'Retailer / Importer','Business Model':'B2B + D2C','Distribution Model':'Multi-channel','City':'Chicago','Country':'USA','Primary Product Category':'Furniture','Estimated Company Size':'500–1,000','Estimated Annual Revenue':'$50M–$100M','Number of Stores':'120','Sourcing Countries':'China, Vietnam','Recent Sourcing Signals':'246 shipments','Likely Buying Need':'Private-label wooden furniture','Potential India Sourcing Opportunity':'High','Private Label Opportunity':'High','OEM Opportunity':'High','Buying Trigger':'Assortment expansion','Sales Priority':'A','Recommended MOQ':'100–250 units','Recommended Outreach Channel':'Email + LinkedIn','Next Best Action':'Send sourcing deck','Research Confidence':'89%','Account Fit Score':'96','Buying Intent Score':'94','Opportunity Score':'94','Executive Decision Maker':'James Davis','Executive Role':'VP Procurement','Buying / Sourcing Decision Maker':'Sarah Miller','Buying / Sourcing Role':'Sourcing Manager','Decision Maker Public Email':'james.davis@westfieldhome.com','Preferred Contact Channel':'Email'};
  const fields = Object.values(schemaGroups).flat();
  grid.innerHTML = fields.map((field) => `<div class="col-xl-3 col-lg-4 col-md-6"><div class="field-card"><label>${field}</label><b>${values[field] || 'Not researched'}</b>${values[field] ? '<em> · Verified</em>' : ''}</div></div>`).join('');
}

function initScoringQueue(root, navigate) {
  const queue = root.querySelector('#scoreQueue');
  if (!queue || queue.dataset.rendered) return;
  queue.dataset.rendered = 'true';
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem('tanshuOpportunityRecords') || '[]'); } catch { rows = []; }
  if (!rows.length) rows = Array.from({ length: 250 }, (_, index) => ({ id: `TV-${String(index + 1).padStart(4, '0')}`, company: ['Westfield Home', 'Nikko Living GmbH', 'Haven & Ash', 'Northstar Retail', 'Parklife Design'][index % 5] + (index >= 5 ? ` ${Math.floor(index / 5) + 1}` : ''), country: ['USA', 'Germany', 'United Kingdom', 'Canada', 'Australia'][index % 5], product: ['Home textiles', 'Upholstery fabric', 'Lifestyle products', 'Retail sourcing', 'Decorative fabric'][index % 5], status: 'Pending', scores: [] }));
  localStorage.setItem('tanshuOpportunityRecords', JSON.stringify(rows));
  const draw = () => {
    const search = (root.querySelector('#scoreSearch')?.value || '').toLowerCase();
    const filter = root.querySelector('#scoreFilter')?.value || 'all';
    const filtered = rows.filter((row) => `${row.company} ${row.country} ${row.product}`.toLowerCase().includes(search) && (filter === 'all' || String(row.status || 'Pending').toLowerCase() === filter));
    queue.innerHTML = filtered.slice(0, 50).map((row) => `<tr><td>${row.id}</td><td><a href="/opportunity-score-detail?record=${encodeURIComponent(row.id)}" data-record="${row.id}">${row.company}</a></td><td>${row.country}</td><td>${row.product}</td><td><span class="badge ${row.status === 'Scored' ? 'text-bg-success' : 'text-bg-warning'}">${row.status || 'Pending'}</span></td><td>${Array.isArray(row.scores) && row.scores.length ? Math.round(row.scores.reduce((a,b)=>a+Number(b||0),0)/row.scores.length) : '—'}</td><td><button class="btn btn-sm btn-outline-primary" data-open-score="${row.id}">Score record</button></td></tr>`).join('');
    root.querySelector('#batchTotal')?.replaceChildren(document.createTextNode(String(rows.length)));
    root.querySelector('#batchScored')?.replaceChildren(document.createTextNode(String(rows.filter((row) => row.status === 'Scored').length)));
    root.querySelector('#batchPending')?.replaceChildren(document.createTextNode(String(rows.filter((row) => row.status !== 'Scored').length)));
    root.querySelector('#queueCount')?.replaceChildren(document.createTextNode(`${filtered.length} records`));
  };
  draw();
  root.querySelector('#scoreSearch')?.addEventListener('input', draw);
  root.querySelector('#scoreFilter')?.addEventListener('change', draw);
  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-open-score]');
    const link = event.target.closest('a[data-record]');
    const id = button?.dataset.openScore || link?.dataset.record;
    if (id) { event.preventDefault(); navigate(`/opportunity-score-detail?record=${encodeURIComponent(id)}`); }
    if (event.target.closest('#loadDemoRecords')) { localStorage.setItem('tanshuOpportunityRecords', JSON.stringify(rows)); showToast('Demo records loaded'); draw(); }
    if (event.target.closest('#exportScores')) {
      const csv = ['ID,Company,Country,Product,Status,Score', ...rows.map((row) => [row.id,row.company,row.country,row.product,row.status || 'Pending',Array.isArray(row.scores) ? row.scores.join('|') : ''].map((v) => `"${String(v ?? '').replaceAll('"','""')}"`).join(','))].join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' })); const a = document.createElement('a'); a.href = url; a.download = 'tanshu-opportunity-scores.csv'; a.click(); URL.revokeObjectURL(url);
    }
  });
}



function hydrateCompanyScores(root) {
  const cards = root.querySelector('#companyScoreCards');
  if (!cards || cards.dataset.rendered) return;
  cards.dataset.rendered = 'true';
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem('tanshuOpportunityRecords') || '[]'); } catch { rows = []; }
  const params = new URLSearchParams(window.location.search);
  const companyName = (params.get('company') || 'Westfield Home').toLowerCase();
  const row = rows.find((item) => String(item.id) === params.get('record') || String(item.company || item.name || '').toLowerCase() === companyName);
  const dimensions = ['Company Fit','Product Fit','Market Fit','Sourcing Fit','Price Fit','Channel Fit','Sustainability Fit','Growth / Trigger Score','Decision-Maker Access','Existing Relationship Strength','Data / Evidence Confidence'];
  const demo = [94,91,86,82,78,90,74,88,68,72,89];
  const scores = dimensions.map((name, index) => ({ name, score: Number(row?.scores?.[index] ?? demo[index]), rationale: row?.rationales?.[index] || 'Review supporting evidence and research confidence for this dimension.' }));
  const average = row?.overallScore ?? Math.round(scores.reduce((sum, item) => sum + item.score, 0) / scores.length);
  cards.innerHTML = `<div class="score-summary"><span>Overall opportunity score</span><strong>${average}<small>/100</small></strong><em>${row?.status === 'Scored' ? 'Individually scored' : 'Demo / preliminary score'}</em></div>` + scores.map((item) => `<div class="score-item"><div class="d-flex justify-content-between gap-2"><b>${item.name}</b><strong>${item.score}/100</strong></div><div class="progress my-2" role="progressbar" aria-valuenow="${item.score}" aria-valuemin="0" aria-valuemax="100"><div class="progress-bar" style="width:${item.score}%"></div></div><small>${item.rationale}</small></div>`).join('');
  const rationales = root.querySelector('#scoreRationales');
  if (rationales) rationales.innerHTML = scores.map((item) => `<div class="detail-list"><b>${item.name}</b><span>${item.rationale}</span></div>`).join('');
  const recommendation = root.querySelector('#salesRecommendation');
  if (recommendation && !recommendation.textContent.trim()) recommendation.textContent = row?.nextAction || 'Send a tailored product catalogue and request a sourcing discovery meeting.';
  const status = root.querySelector('#companyRecordStatus');
  if (status) status.textContent = row?.status === 'Scored' ? 'Scored record' : 'Research preview';
}

function hydrateScoreDetail(root) {
  const form = root.querySelector('#individualScoreForm');
  if (!form || form.dataset.bound) return;
  form.dataset.bound = 'true';
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('record');
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem('tanshuOpportunityRecords') || '[]'); } catch { rows = []; }
  let index = rows.findIndex((row) => String(row.id) === String(requested));
  if (index < 0 && /^\d+$/.test(requested || '') && rows[Number(requested)]) index = Number(requested);
  const record = rows[index] || { id: requested || 'TV-0001', company: 'Westfield Home', country: 'USA', product: 'Home textiles', status: 'Pending' };
  const title = root.querySelector('#recordTitle');
  const meta = root.querySelector('#recordMeta');
  if (title) title.textContent = `${record.company || record.name || 'Selected lead'} · ${record.id || ''}`;
  if (meta) meta.textContent = `${record.country || 'Country not researched'} · ${record.product || 'Product fit not researched'} · Scores are stored only against this company record.`;
  const savedScores = Array.isArray(record.scores) ? record.scores : [];
  const savedRationales = Array.isArray(record.rationales) ? record.rationales : [];
  const ranges = [...form.querySelectorAll('input[type="range"]')];
  const rationales = [...form.querySelectorAll('input.form-control')];
  ranges.forEach((range, i) => {
    if (savedScores[i] !== undefined) range.value = savedScores[i];
    const value = root.querySelector(`#scoreVal${i}`);
    if (value) value.textContent = `${range.value}/100`;
    range.addEventListener('input', () => { if (value) value.textContent = `${range.value}/100`; });
  });
  rationales.forEach((input, i) => { if (savedRationales[i]) input.value = savedRationales[i]; });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const scores = ranges.map((range) => Number(range.value));
    const rationaleValues = rationales.map((input) => input.value.trim());
    const currentRows = (() => { try { return JSON.parse(localStorage.getItem('tanshuOpportunityRecords') || '[]'); } catch { return []; } })();
    const rowIndex = currentRows.findIndex((row) => String(row.id) === String(record.id));
    const updated = { ...record, scores, rationales: rationaleValues, status: 'Scored', overallScore: Math.round(scores.reduce((sum, score) => sum + score, 0) / Math.max(scores.length, 1)), scoredAt: new Date().toISOString() };
    if (rowIndex >= 0) currentRows[rowIndex] = { ...currentRows[rowIndex], ...updated };
    else currentRows.push(updated);
    localStorage.setItem('tanshuOpportunityRecords', JSON.stringify(currentRows));
    showToast('Scores saved for this company record');
  });
}

function RoutedPage({ name }) {
  if (name === 'login') return <PublicPage markupName="login" rootId="loginFormRoot" Form={LoginForm} />;
  if (name === 'register') return <PublicPage markupName="register" rootId="registerFormRoot" Form={RegisterForm} />;
  return <RequireAuth><AppShell><PageView name={name} key={name} /></AppShell></RequireAuth>;
}

export default function App() {
  return <Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    {pageRoutes.map((route) => <Route key={route.name} path={`/${route.name}`} element={<RoutedPage name={route.name} />} />)}
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>;
}
