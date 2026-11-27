// Route names that label their own demo content: either fully connected to the server (companies, company-new,
// contact-detail, contact-new, contacts, followup-detail, followup-new, followups, schema, settings) or only partly, with
// a scoped "Demo data" notice inside the page (company). Every other screen still shows sample data and gets a visible badge from PageView, so nobody mistakes it for real
// data. Add a name here in the same change that binds the screen and removes or labels its sample data.
export const BOUND_PAGES = new Set(['companies', 'company', 'company-new', 'contact-detail', 'contact-new', 'contacts', 'followup-detail', 'followup-new', 'followups', 'schema', 'settings']);

export const DEMO_BADGE_HTML = '<div class="alert alert-warning py-2 small d-flex align-items-center gap-2 mb-3" role="note"><i class="bi bi-info-circle"></i><span><b>Demo data.</b> This screen is not connected to the server yet; the names and figures below are samples.</span></div>';
