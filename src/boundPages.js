// Route names connected to the server, with no sample data left on them. Every other screen still shows sample data and gets a
// visible "Demo data" badge from PageView, so nobody mistakes it for real data. Add a name here in the same change that binds the
// screen and removes (or labels) its sample data. The dashboard shows server numbers and ALSO keeps sample panels (the owner's
// choice): its own markup carries the "Demo data below" notice and a "Sample" tag on each of those panels.
export const BOUND_PAGES = new Set(['companies', 'company', 'company-new', 'contact-detail', 'contact-new', 'contacts', 'dashboard', 'entity-resolution', 'evidence-review', 'followup-detail', 'followup-new', 'followups', 'import-data', 'opportunity-new', 'opportunity-score-detail', 'opportunity-scoring', 'pipeline', 'prospects', 'research', 'research-criteria', 'schema', 'settings', 'source-enrichment', 'sources', 'tanshu-setup', 'workflow', 'discover', 'search-results', 'saved-searches']);

export const DEMO_BADGE_HTML = '<div class="alert alert-warning py-2 small d-flex align-items-center gap-2 mb-3" role="note"><i class="bi bi-info-circle"></i><span><b>Demo data.</b> This screen is not connected to the server yet; the names and figures below are samples.</span></div>';
