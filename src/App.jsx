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
import MyNameCard from './components/MyNameCard.jsx';
import ScoringSetupCard from './components/ScoringSetupCard.jsx';
import ChangePasswordCard from './components/ChangePasswordCard.jsx';
import CompaniesPanel from './components/CompaniesPanel.jsx';
import CompanyContactsCard from './components/CompanyContactsCard.jsx';
import CompanyBrief from './components/CompanyBrief.jsx';
import CompanyEvidenceCard from './components/CompanyEvidenceCard.jsx';
import CompanyGapsCard from './components/CompanyGapsCard.jsx';
import CompanyMatchCard from './components/CompanyMatchCard.jsx';
import CompanySuggestionsCard from './components/CompanySuggestionsCard.jsx';
import CompanyIdentityCard from './components/CompanyIdentityCard.jsx';
import DiscoverPanel from './components/DiscoverPanel.jsx';
import SearchResultsPanel from './components/SearchResultsPanel.jsx';
import WorkflowCounts from './components/WorkflowCounts.jsx';
import FitSetupCard from './components/FitSetupCard.jsx';
import CompanyFitCard from './components/CompanyFitCard.jsx';
import CompanyScoreCard from './components/CompanyScoreCard.jsx';
import CompanyScoreTiles from './components/CompanyScoreTiles.jsx';
import CompanyScoring from './components/CompanyScoring.jsx';
import CompanySourcesCard from './components/CompanySourcesCard.jsx';
import CompanyEngagementCard from './components/CompanyEngagementCard.jsx';
import CompanyTimeline from './components/CompanyTimeline.jsx';
import CompanyResearchCard from './components/CompanyResearchCard.jsx';
import CompanyHeader from './components/CompanyHeader.jsx';
import CompanyNewForm from './components/CompanyNewForm.jsx';
import CompanyProfileCard from './components/CompanyProfileCard.jsx';
import ContactDetail from './components/ContactDetail.jsx';
import EvidenceReview from './components/EvidenceReview.jsx';
import FollowupDetail from './components/FollowupDetail.jsx';
import FollowupNewForm from './components/FollowupNewForm.jsx';
import FollowupsBadge from './components/FollowupsBadge.jsx';
import HeaderSearch from './components/HeaderSearch.jsx';
import SourcesPanel, { SourcesOverview } from './components/SourcesPanel.jsx';
import CriteriaPanel from './components/CriteriaPanel.jsx';
import FollowupsPanel from './components/FollowupsPanel.jsx';
import ContactNewForm from './components/ContactNewForm.jsx';
import ContactsPanel from './components/ContactsPanel.jsx';
import CreateUserCard from './components/CreateUserCard.jsx';
import UserManagementCard from './components/UserManagementCard.jsx';
import PipelineBoard from './components/PipelineBoard.jsx';
import ProspectsPanel from './components/ProspectsPanel.jsx';
import ImportPanel from './components/ImportPanel.jsx';
import ManualScoreForm from './components/ManualScoreForm.jsx';
import ResolutionPanel from './components/ResolutionPanel.jsx';
import ScoringQueuePanel from './components/ScoringQueuePanel.jsx';
import TanshuSetupPanel from './components/TanshuSetupPanel.jsx';
import DashboardGreeting from './components/DashboardGreeting.jsx';
import OpportunityNewForm from './components/OpportunityNewForm.jsx';
import DashboardPanel from './components/DashboardPanel.jsx';
import LoginForm from './components/LoginForm.jsx';
import RegisterForm from './components/RegisterForm.jsx';
import ForgotPasswordForm from './components/ForgotPasswordForm.jsx';
import ResetPasswordForm from './components/ResetPasswordForm.jsx';
import ResearchRunsPanel from './components/ResearchRunsPanel.jsx';
import SchemaPanel from './components/SchemaPanel.jsx';
import UserChip from './components/UserChip.jsx';
import LoadingState from './components/LoadingState.jsx';
import { restoreSession } from './auth/restore.js';

function cleanMarkup(markup) {
  return markup || '<div class="alert alert-warning">This screen has no content yet.</div>';
}

// Public screens (login, register): static card markup with one React form mounted into it.
function PublicPage({ markupName, rootId, Form, allowSignedIn = false }) {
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
  // The reset page stays open for a signed-in person: the link in the email is for the account's owner and ends every session.
  if (status === 'authenticated' && !allowSignedIn) {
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
  const [searchRoot, setSearchRoot] = useState(null);
  const role = user?.role;

  // The header and sidebar stay static markup; the user chip is a React component mounted into it.
  useEffect(() => {
    setUserRoot(shellRef.current?.querySelector('#headerUserRoot') || null);
    setBadgeRoot(shellRef.current?.querySelector('#followupsBadgeRoot') || null);
    setSearchRoot(shellRef.current?.querySelector('#headerSearchRoot') || null);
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
        {searchRoot && createPortal(<HeaderSearch />, searchRoot)}
        {children}
      </main>
      <div className="toast bg-dark text-white px-3 py-2 rounded small" id="toast" role="status" />
    </div>
  );
}

// Screens are static HTML; a bound region is a React component mounted into a placeholder element.
const pagePanels = {
  dashboard: [
    { rootId: 'dashboardGreetingRoot', Component: DashboardGreeting },
    { rootId: 'dashboardRoot', Component: DashboardPanel },
  ],
  settings: [
    { rootId: 'myNameRoot', Component: MyNameCard },
    { rootId: 'changePasswordRoot', Component: ChangePasswordCard },
    { rootId: 'createUserRoot', Component: CreateUserCard },
    { rootId: 'manageUsersRoot', Component: UserManagementCard },
    { rootId: 'scoringSetupRoot', Component: ScoringSetupCard },
    { rootId: 'fitSetupRoot', Component: FitSetupCard },
  ],
  workflow: [{ rootId: 'workflowRoot', Component: WorkflowCounts }],
  discover: [{ rootId: 'discoverPanelRoot', Component: DiscoverPanel }],
  'search-results': [{ rootId: 'searchResultsRoot', Component: SearchResultsPanel }],
  'saved-searches': [{ rootId: 'criteriaRoot', Component: CriteriaPanel }],
  companies: [{ rootId: 'companiesRoot', Component: CompaniesPanel }],
  sources: [{ rootId: 'sourcesRoot', Component: SourcesPanel }],
  'research-criteria': [{ rootId: 'criteriaRoot', Component: CriteriaPanel }],
  'source-enrichment': [{ rootId: 'sourceEnrichmentRoot', Component: SourcesOverview }],
  pipeline: [{ rootId: 'pipelineRoot', Component: PipelineBoard }],
  prospects: [{ rootId: 'prospectsRoot', Component: ProspectsPanel }],
  'tanshu-setup': [{ rootId: 'tanshuSetupRoot', Component: TanshuSetupPanel }],
  'entity-resolution': [{ rootId: 'resolutionRoot', Component: ResolutionPanel }],
  'opportunity-new': [{ rootId: 'opportunityNewRoot', Component: OpportunityNewForm }],
  'import-data': [{ rootId: 'importRoot', Component: ImportPanel }],
  'opportunity-scoring': [{ rootId: 'scoringQueueRoot', Component: ScoringQueuePanel }],
  'opportunity-score-detail': [{ rootId: 'manualScoreRoot', Component: ManualScoreForm }],
  company: [
    { rootId: 'companyHeaderRoot', Component: CompanyHeader },
    { rootId: 'companyScoresRoot', Component: CompanyScoreTiles },
    { rootId: 'companyBriefRoot', Component: CompanyBrief },
    { rootId: 'companyContactsRoot', Component: CompanyContactsCard },
    { rootId: 'companyScoreRoot', Component: CompanyScoreCard },
    { rootId: 'companyFitRoot', Component: CompanyFitCard },
    { rootId: 'companyScoringRoot', Component: CompanyScoring },
    { rootId: 'companyMatchRoot', Component: CompanyMatchCard },
    { rootId: 'companySuggestionsRoot', Component: CompanySuggestionsCard },
    { rootId: 'companyResearchRoot', Component: CompanyResearchCard },
    { rootId: 'companyGapsRoot', Component: CompanyGapsCard },
    { rootId: 'companyEngagementRoot', Component: CompanyEngagementCard },
    { rootId: 'companyTimelineRoot', Component: CompanyTimeline },
    { rootId: 'companyProfileRoot', Component: CompanyProfileCard },
    { rootId: 'companyEvidenceRoot', Component: CompanyEvidenceCard },
    { rootId: 'companyIdentityRoot', Component: CompanyIdentityCard },
    { rootId: 'companySourcesRoot', Component: CompanySourcesCard },
  ],
  'company-new': [{ rootId: 'companyNewRoot', Component: CompanyNewForm }],
  contacts: [{ rootId: 'contactsRoot', Component: ContactsPanel }],
  followups: [{ rootId: 'followupsRoot', Component: FollowupsPanel }],
  'followup-new': [{ rootId: 'followupNewRoot', Component: FollowupNewForm }],
  'followup-detail': [{ rootId: 'followupDetailRoot', Component: FollowupDetail }],
  'contact-new': [{ rootId: 'contactNewRoot', Component: ContactNewForm }],
  'contact-detail': [{ rootId: 'contactDetailRoot', Component: ContactDetail }],
  schema: [{ rootId: 'schemaRoot', Component: SchemaPanel }],
  'evidence-review': [{ rootId: 'evidenceReviewRoot', Component: EvidenceReview }],
  research: [{ rootId: 'researchRunsRoot', Component: ResearchRunsPanel }],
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


// Old duplicate screens that open their connected twin instead; anything after "?" (e.g. ?company_id=) goes along.
const REDIRECTS = {
  'add-prospect': '/company-new', 'prospect-new': '/company-new', 'add-company': '/company-new', // a prospect IS a company
  'add-deal': '/opportunity-new', 'add-contact': '/contact-new', 'start-followup': '/followup-new',
  // trade intelligence has no data of its own: it is the same discover-and-research flow under another name
  trade: '/discover', 'trade-search': '/discover', 'trade-results': '/search-results',
};
const REDIRECTED = new Set(Object.keys(REDIRECTS));

function Redirect({ to }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

function RoutedPage({ name }) {
  if (name === 'login') return <PublicPage markupName="login" rootId="loginFormRoot" Form={LoginForm} />;
  if (name === 'forgot-password') return <PublicPage markupName="forgot-password" rootId="forgotFormRoot" Form={ForgotPasswordForm} />;
  if (name === 'reset-password') return <PublicPage markupName="reset-password" rootId="resetFormRoot" Form={ResetPasswordForm} allowSignedIn />;
  if (name === 'register') return <PublicPage markupName="register" rootId="registerFormRoot" Form={RegisterForm} />;
  return <RequireAuth><AppShell><PageView name={name} key={name} /></AppShell></RequireAuth>;
}

export default function App() {
  return <Routes>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />
    {Object.entries(REDIRECTS).map(([name, to]) => <Route key={name} path={`/${name}`} element={<Redirect to={to} />} />)}
    {pageRoutes.filter((route) => !REDIRECTED.has(route.name)).map((route) => <Route key={route.name} path={`/${route.name}`} element={<RoutedPage name={route.name} />} />)}
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>;
}
